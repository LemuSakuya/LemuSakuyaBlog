import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtemp, writeFile, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { syncSnapshot } from "./export-online.mjs";

test("monthly sync rejects incomplete sources and writes only validated changes", async (t) => {
	const dir = await mkdtemp(join(tmpdir(), "sync-content-"));
	t.after(() => rm(dir, { recursive: true, force: true }));
	for (const kind of ["articles", "projects", "timeline"])
		await writeFile(join(dir, kind + ".json"), "[]\n");
	const article = {
		id: "topic/第一篇",
		revision: randomUUID(),
		title: "文章",
		category: "主題",
		content: "測試",
		published: "2026-01-01",
		updated: "2026-11-01",
	};
	const sample = {
		articles: [article, { id: "old-post", deleted: true }],
		projects: [],
		timeline: [],
	};
	const run = (data, origin = "dmit") =>
		syncSnapshot(dir, async () =>
			Response.json(data, { headers: { "x-blog-origin": origin } }),
		);
	await assert.rejects(run(sample, "unknown"));
	await assert.rejects(run({ articles: [] }));
	await assert.rejects(run({ ...sample, secret: "private" }));
	for (const item of [
		{ id: "../bad" },
		{ password: "secret" },
		{ draft: true },
		{ encrypted: true },
	])
		await assert.rejects(
			run({ ...sample, articles: [{ ...article, ...item }] }),
		);
	await assert.rejects(run({ ...sample, articles: [article, article] }));
	assert.deepEqual(await run(sample), ["articles"]);
	assert.deepEqual(await run(sample), []);
	assert.equal(
		JSON.parse(await readFile(join(dir, "articles.json")))[0].title,
		article.title,
	);
});
