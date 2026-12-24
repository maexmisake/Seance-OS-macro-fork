/**
 * The job service of a self-hosted installation, in place of index.ts.
 *
 * In Macro's cloud docx_unzip_service takes an uploaded Word file apart and
 * convert_service makes a PDF of it. Neither runs here: document storage can
 * also open the whole file, once it is kept as the document's original.
 */

interface WordUpload {
  id: string;
  owner: string;
  version: string;
  job: string | null;
}

const env = process.env;
const sql = new Bun.SQL(env.DATABASE_URL!);
const bucket = (name?: string) =>
  new Bun.S3Client({ endpoint: env.LOCAL_AWS_URL, bucket: name });
const uploads = bucket(env.DOCX_DOCUMENT_UPLOAD_BUCKET);
const documents = bucket(env.DOCUMENT_STORAGE_BUCKET);

/** The app's address, under both names of this computer. */
const { origin: app } = new URL(env.FRONTEND_ORIGIN!);
const appOrigins = [app, app.replace("localhost", "127.0.0.1")];

/** A job goes by the id the app gave its request. */
const answer = (job: string, data: object) =>
  JSON.stringify({ macroRequestId: job, jobId: job, status: "Success", data });

const server = Bun.serve({
  port: 6969,
  fetch(request, server) {
    // Nobody signs in here, so any page open in the browser could connect.
    const origin = request.headers.get("origin");
    if (origin && !appOrigins.includes(origin)) {
      return new Response("Only the app may connect", { status: 403 });
    }
    if (server.upgrade(request)) return;
    return new Response("WebSocket server running on port 6969");
  },
  websocket: {
    async message(ws, message) {
      try {
        const { action, requestId } = JSON.parse(String(message));
        if (action === "wsping") {
          ws.send("pong");
        } else if (action === "docx_upload") {
          // The document made next names this job, and is refused without it.
          await sql`INSERT INTO "UploadJob" ("jobId", "jobType") VALUES (${requestId}, 'docx_upload')`;
          ws.subscribe(requestId);
          ws.send(answer(requestId, { error: false, data: { success: true } }));
        } else {
          // The PDF jobs. Told so, the app falls back to the file as it is.
          ws.send(
            JSON.stringify({
              macroRequestId: requestId,
              status: "Error",
              error: `${action} is not available here`,
            }),
          );
        }
      } catch (error) {
        console.error(error);
      }
    },
  },
});

/** Why a file is no Word document, in the reasons the app has a text for. */
function whyUnreadable(file: Buffer) {
  // Word wraps a password-protected document in a file with a part of this name.
  if (file.includes(Buffer.from("EncryptedPackage", "utf16le"))) {
    return "password_protected";
  }
  const isZip = file.subarray(0, 2).toString() === "PK";
  return isZip && file.includes("word/") ? "damaged" : "not_word_document";
}

/** Through the app's address, the only way from here to the sync service. */
const syncIsUp = () =>
  fetch("http://web/sync/health").then(
    ({ ok }) => ok,
    () => false,
  );

/** Has document storage open one upload. False while it is still on its way. */
async function open({ id, owner, version, job }: WordUpload, missed: number) {
  const upload = uploads.file(`${owner}/${id}/${version}.docx`);
  if (!(await upload.exists())) return false;

  const file = Buffer.from(await upload.arrayBuffer());
  await documents.write(`${owner}/${id}/original.docx`, file);
  const opened = await fetch(
    `${env.OVERRIDE_DOCUMENT_STORAGE_SERVICE_URL}/documents/${id}/office/open`,
    {
      method: "POST",
      headers: {
        "x-internal-auth-key": env.INTERNAL_API_SECRET_KEY!,
        // Without a name it asks as a stand-in user, who may see nothing.
        "x-internal-macro-user-id": owner,
      },
    },
  );

  let result: object = { error: false, data: { converted: true } };
  const failure = whyUnreadable(file);
  // A 500 can pass, but not for a file that is no Word document at all: a
  // password-protected one gets that answer too. One that still gets it after
  // some minutes is broken inside, unless the sync service is away: then every
  // file gets it.
  if (
    opened.status === 400 ||
    (opened.status === 500 &&
      (failure !== "damaged" || (missed > 7 && (await syncIsUp()))))
  ) {
    await sql`
      UPDATE "Document"
      SET "uploaded" = false, "contentState" = 'failed', "contentLocation" = NULL,
          "contentFailure" = ${failure}, "updatedAt" = NOW()
      WHERE id = ${id} AND "contentState" = 'pending'`;
    result = { error: true, message: failure };
  } else if (!opened.ok && opened.status !== 413) {
    // Too large (413) stays that way, and the app says so when it is opened.
    throw new Error(`document storage answered ${opened.status}`);
  }

  await upload.delete();
  if (job) server.publish(job, answer(job, result));
  return true;
}

// Uploads that nothing waits for any more: the app opened the file first, or it
// was deleted for good. Macro's cloud empties this bucket every day.
for (const { key } of (await uploads.list()).contents ?? []) {
  const [waits] = await sql`
    SELECT 1 FROM "Document"
    WHERE id = ${key.split("/")[1]} AND "contentState" = 'pending'`;
  if (!waits) await uploads.delete(key);
}

/** Tries that came too early or failed, by document. Each doubles its wait. */
const misses = new Map<string, number>();

// Asks the database rather than waiting for a message, so an upload that a
// restart interrupted is picked up too.
for (let second = 0; ; second++) {
  const waiting: WordUpload[] = await sql`
    SELECT d.id, d.owner, b.id AS version, j."jobId" AS job
    FROM "Document" d
    JOIN "DocumentBom" b ON b."documentId" = d.id
    LEFT JOIN "UploadJob" j ON j."documentId" = d.id
    WHERE d."fileType" = 'docx' AND d."contentState" = 'pending' AND d."deletedAt" IS NULL`;
  for (const upload of waiting) {
    const missed = misses.get(upload.id) ?? 0;
    if (second % 2 ** missed) continue;
    try {
      if (await open(upload, missed)) misses.delete(upload.id);
      else misses.set(upload.id, missed + 1);
    } catch (error) {
      console.error(`Word file ${upload.id} could not be opened yet:`, error);
      misses.set(upload.id, missed + 1);
    }
  }
  await Bun.sleep(1000);
}
