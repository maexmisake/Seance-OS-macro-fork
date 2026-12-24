// node --test services/websocket_service/src/self-hosted.test.ts
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";

const OWNER = "macro|me@seance.local";
const WORD = Buffer.from("PK\x03\x04 word/document.xml");

/** The file store, by `bucket/key`. */
const files = new Map<string, Buffer>();
/** What the database says is waiting, and what it was told. */
let waiting: object[] = [];
let written: { text: string; values: unknown[] }[] = [];
/** What document storage answers, and what it was asked. */
let status = 200;
let opened: { url: string; init: RequestInit }[] = [];
/** What the sync service answers when asked how it is. */
let sync = 200;
/** What the app hears about its jobs. */
let heard: object[] = [];

let connect: any;
let handlers: any;
let wake = () => {};
let slept = () => {};

/** One round of the loop. */
async function second() {
  const round = new Promise<void>((resolve) => (slept = resolve));
  wake();
  await round;
}

const topics = new Set<string>();
const socket = {
  send: (message: string) => {
    heard.push(message === "pong" ? { pong: true } : JSON.parse(message));
  },
  subscribe: (topic: string) => topics.add(topic),
};
const say = (message: object) =>
  handlers.message(socket, JSON.stringify(message));

const upload = (id: string, file?: Buffer) => {
  if (file) files.set(`docx-upload/${OWNER}/${id}/7.docx`, file);
  return { id, owner: OWNER, version: "7", job: `job-${id}` };
};

Object.assign(process.env, {
  DATABASE_URL: "postgres://database",
  DOCX_DOCUMENT_UPLOAD_BUCKET: "docx-upload",
  DOCUMENT_STORAGE_BUCKET: "doc-storage",
  FRONTEND_ORIGIN: "http://localhost:8090",
  INTERNAL_API_SECRET_KEY: "key",
  OVERRIDE_DOCUMENT_STORAGE_SERVICE_URL: "http://storage",
});
(globalThis as any).Bun = {
  SQL: function () {
    return async (text: TemplateStringsArray, ...values: unknown[]) => {
      if (text[0].includes("SELECT 1"))
        return values[0] === "trash" ? [{}] : [];
      if (text[0].includes("SELECT")) return waiting;
      written.push({ text: text.join("?"), values });
    };
  },
  S3Client: class {
    bucket: string;
    constructor(options: { bucket: string }) {
      this.bucket = options.bucket;
    }
    file(key: string) {
      const at = `${this.bucket}/${key}`;
      return {
        exists: async () => files.has(at),
        arrayBuffer: async () => new Uint8Array(files.get(at)!).buffer,
        delete: async () => files.delete(at),
      };
    }
    async write(key: string, file: Buffer) {
      files.set(`${this.bucket}/${key}`, file);
    }
    async list() {
      const keys = [...files.keys()].filter((at) => at.startsWith(this.bucket));
      return {
        contents: keys.map((at) => ({ key: at.slice(this.bucket.length + 1) })),
      };
    }
    async delete(key: string) {
      files.delete(`${this.bucket}/${key}`);
    }
  },
  serve: (options: any) => {
    connect = options.fetch;
    handlers = options.websocket;
    return {
      publish: (topic: string, message: string) => {
        if (topics.has(topic)) heard.push(JSON.parse(message));
      },
    };
  },
  sleep: () => {
    slept();
    return new Promise<void>((resolve) => (wake = resolve));
  },
};
globalThis.fetch = (async (url: string, init: RequestInit) => {
  if (url === "http://web/sync/health") {
    return new Response(null, { status: sync });
  }
  opened.push({ url, init });
  return new Response(null, { status });
}) as typeof fetch;

upload("gone", WORD);
upload("trash", WORD);
// Never settles: the module ends in an endless loop.
const started = new Promise<void>((resolve) => (slept = resolve));
void import("./self-hosted.ts");
await started;
const leftAtStart = [...files.keys()];

beforeEach(() => {
  files.clear();
  waiting = [];
  written = [];
  status = 200;
  opened = [];
  sync = 200;
  heard = [];
});

test("clears away uploads that nothing waits for when it starts", () => {
  assert.deepEqual(leftAtStart, [`docx-upload/${OWNER}/trash/7.docx`]);
});

test("lets no other website connect", () => {
  const from = (origin: string) => {
    let upgraded = false;
    const refused = connect(
      new Request("http://web", { headers: { origin } }),
      {
        upgrade: () => (upgraded = true),
      },
    );
    return { upgraded, status: refused?.status };
  };
  for (const app of ["http://localhost:8090", "http://127.0.0.1:8090"]) {
    assert.deepEqual(from(app), { upgraded: true, status: undefined });
  }
  assert.deepEqual(from("https://elsewhere.example"), {
    upgraded: false,
    status: 403,
  });
});

test("answers the app's heartbeat, Word jobs and jobs it cannot do", async () => {
  await say({ action: "wsping" });
  await say({ action: "docx_upload", requestId: "job-a", data: {} });
  await say({ action: "pdf_export", requestId: "job-b", data: {} });
  await handlers.message(socket, "not json");

  assert.deepEqual(heard, [
    { pong: true },
    {
      macroRequestId: "job-a",
      jobId: "job-a",
      status: "Success",
      data: { error: false, data: { success: true } },
    },
    {
      macroRequestId: "job-b",
      status: "Error",
      error: "pdf_export is not available here",
    },
  ]);
  assert.equal(written.length, 1);
  assert.match(written[0].text, /INSERT INTO "UploadJob"/);
  assert.deepEqual(written[0].values, ["job-a"]);
});

test("opens a Word file once its upload has arrived", async () => {
  topics.add("job-arrives");
  waiting = [upload("arrives")];
  await second();
  assert.equal(opened.length, 0);

  upload("arrives", WORD);
  await second();
  await second();
  assert.equal(opened.length, 1);
  assert.equal(opened[0].url, "http://storage/documents/arrives/office/open");
  assert.deepEqual(opened[0].init, {
    method: "POST",
    headers: {
      "x-internal-auth-key": "key",
      "x-internal-macro-user-id": OWNER,
    },
  });
  assert.deepEqual(
    [...files],
    [[`doc-storage/${OWNER}/arrives/original.docx`, WORD]],
  );
  assert.deepEqual(heard, [
    {
      macroRequestId: "job-arrives",
      jobId: "job-arrives",
      status: "Success",
      data: { error: false, data: { converted: true } },
    },
  ]);
});

test("says why a file cannot be opened", async () => {
  status = 400;
  waiting = [upload("broken", WORD), upload("picture", Buffer.from("GIF89a"))];
  await second();
  status = 500;
  waiting = [upload("locked", Buffer.from("EncryptedPackage", "utf16le"))];
  await second();

  assert.deepEqual(
    written.map(({ values }) => values),
    [
      ["damaged", "broken"],
      ["not_word_document", "picture"],
      ["password_protected", "locked"],
    ],
  );
  assert.match(written[0].text, /"contentState" = 'failed'/);
});

test("keeps a file that failed, and tries it less and less often", async () => {
  status = 500;
  waiting = [upload("fails", WORD)];
  for (let i = 0; i < 64; i++) await second();
  assert.ok(opened.length >= 6 && opened.length <= 8, `${opened.length} tries`);
  assert.ok(files.has(`docx-upload/${OWNER}/fails/7.docx`));

  // One bad file holds up no other.
  status = 200;
  waiting = [...waiting, upload("next", WORD)];
  await second();
  assert.match(opened.at(-1)!.url, /next/);
  assert.ok(!files.has(`docx-upload/${OWNER}/next/7.docx`));

  // Without the sync service every file fails, however long that takes.
  status = 500;
  sync = 502;
  waiting = waiting.slice(0, 1);
  for (let i = 0; i < 1024; i++) await second();
  assert.equal(written.length, 0);
  assert.ok(files.has(`docx-upload/${OWNER}/fails/7.docx`));

  // With it, and minutes later, it is the file.
  sync = 200;
  for (let i = 0; i < 1024; i++) await second();
  assert.deepEqual(written.at(-1)!.values, ["damaged", "fails"]);
  assert.ok(!files.has(`docx-upload/${OWNER}/fails/7.docx`));
});
