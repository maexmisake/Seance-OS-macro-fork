// A picture in a spreadsheet is one update, too large for the operation log.
import { randomBytes } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { LoroDoc } from "loro-crdt";
import type { Miniflare } from "miniflare";
import { afterAll, beforeAll, expect, it } from "vitest";
import {
	FromPeer,
	InitializeFromSnapshotRequest,
} from "../bebop/generated/schema";
import { createTestUser, getTokenForDocument, setupMiniflare } from "./utils";

type User = Awaited<ReturnType<typeof createTestUser>>;
let mf: Miniflare;
const persistPath = mkdtempSync(join(tmpdir(), "large-update-"));
beforeAll(async () => {
	mf = await setupMiniflare({ persistPath });
}, 60_000);
afterAll(async () => {
	await mf?.dispose();
	rmSync(persistPath, { recursive: true, force: true });
});

const picture = `data:image/png;base64,${randomBytes(2_000_000).toString("base64")}`;

async function seed() {
	const id = crypto.randomUUID();
	const response = await mf.dispatchFetch(
		`http://localhost/document/${id}/initialize`,
		{
			method: "POST",
			headers: {
				Authorization: `Bearer ${getTokenForDocument(id, "alice", "owner")}`,
			},
			body: InitializeFromSnapshotRequest.encode({
				snapshot: new LoroDoc().export({ mode: "snapshot" }),
			}),
		},
	);
	expect(response.status).toBe(200);
	return id;
}

/** Writes one cell and returns the update holding only that. */
function write(user: User, cell: string, value: string) {
	const from = user.doc.version();
	user.doc.getMap("spreadsheetValues").set(cell, value);
	user.doc.commit();
	return user.doc.export({ mode: "update", from });
}

function send(user: User, id: string, ...updates: Uint8Array[]) {
	user.send(FromPeer.fromPeerUpdate({ updates, id }).encode());
}

async function nextAck(user: User) {
	const message = await user.readNextMessage();
	return message.isRemoteUpdateAck() && message.value.id;
}

it("stores large pictures and the edits after them", async () => {
	const id = await seed();
	const user = await createTestUser(mf, id);
	send(
		user,
		"pictures",
		write(user, "A1", picture),
		write(user, "B1", "typed between"),
		write(user, "C1", picture),
	);
	expect(await nextAck(user)).toBe("pictures");
	send(user, "typed", write(user, "D1", "typed afterwards"));
	expect(await nextAck(user)).toBe("typed");

	// At once, so nothing but the updates themselves has been stored.
	user.getWebSocket().close();
	await mf.dispose();
	mf = await setupMiniflare({ persistPath, migrate: false });
	const restored = await createTestUser(mf, id);
	expect(restored.doc.toJSON()).toEqual(user.doc.toJSON());
	restored.getWebSocket().close();
}, 30_000);

it("does not confirm a large picture while an edit before it is missing", async () => {
	const user = await createTestUser(mf, await seed());
	const earlier = write(user, "A1", "typed before");
	const later = write(user, "B1", picture);
	send(user, "picture", later);
	send(user, "both", earlier, later);
	expect(await nextAck(user)).toBe("both");
	user.getWebSocket().close();
}, 30_000);
