import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { BlobPreconditionFailedError } from "@vercel/blob";
import { openStore } from "../deploy/dmit-test/store.mjs";

test("test-site data survives restarts and rejects stale updates", async (t) => {
	const dir = await mkdtemp(join(tmpdir(), "blog-store-"));
	t.after(() => rm(dir, { recursive: true, force: true }));
	const database = join(dir, "blog.sqlite");
	const name = "diary/announcement.json";
	const options = { contentType: "application/json" };
	await writeFile(join(dir, "diary.json"), '{"entries":[]}');
	await writeFile(
		join(dir, "announcement.json"),
		'{"announcement":{"title":"seed"}}',
	);
	const store = openStore(database, dir);
	const original = store.read(name);
	assert.equal((await new Response(original.stream).json()).title, "seed");
	const update = { ...options, ifMatch: original.blob.etag };
	store.write(name, '{"title":"edited"}', update);
	assert.throws(
		() => store.write(name, "{}", update),
		BlobPreconditionFailedError,
	);
	assert.throws(
		() => store.write(name, "{}", options),
		BlobPreconditionFailedError,
	);
	assert.equal(store.read("missing"), null);
	store.close();
	const reopened = openStore(database, dir);
	assert.equal(
		(await new Response(reopened.read(name).stream).json()).title,
		"edited",
	);
	reopened.close();
});
