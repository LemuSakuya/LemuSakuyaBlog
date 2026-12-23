import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import { updateBangumiData } from "./update-bangumi.mjs";

async function createSnapshot(t) {
	const directory = await fs.mkdtemp(path.join(os.tmpdir(), "bangumi-test-"));
	t.after(() => fs.rm(directory, { recursive: true, force: true }));
	const file = path.join(directory, "bangumi-data.json");
	const original = '[{"title":"Existing collection"}]\n';
	await fs.writeFile(file, original);
	return { file, original };
}

function jsonResponse(data, status = 200) {
	return new Response(JSON.stringify(data), {
		status,
		headers: { "Content-Type": "application/json" },
	});
}

test("an invalid user leaves the existing collection untouched", async (t) => {
	const { file, original } = await createSnapshot(t);
	t.mock.method(globalThis, "fetch", async () => jsonResponse({}, 404));
	await assert.rejects(updateBangumiData("missing-user", file), /404/);
	assert.equal(await fs.readFile(file, "utf-8"), original);
});

test("a failed later page cannot save a partial collection", async (t) => {
	const { file, original } = await createSnapshot(t);
	t.mock.method(globalThis, "fetch", async (url) => {
		const offset = new URL(url).searchParams.get("offset");
		return offset === "0"
			? jsonResponse({
					data: Array.from({ length: 50 }, (_, id) => ({
						subject_id: id,
					})),
					total: 51,
				})
			: jsonResponse({}, 403);
	});
	await assert.rejects(updateBangumiData("713599", file), /403/);
	assert.equal(await fs.readFile(file, "utf-8"), original);
});

test("a malformed API response cannot overwrite the snapshot", async (t) => {
	const { file, original } = await createSnapshot(t);
	t.mock.method(globalThis, "fetch", async () =>
		jsonResponse({ message: "Unavailable" }),
	);
	await assert.rejects(
		updateBangumiData("713599", file),
		/Invalid Bangumi collection/,
	);
	assert.equal(await fs.readFile(file, "utf-8"), original);
});

test("a successfully fetched empty collection clears an old snapshot", async (t) => {
	const { file } = await createSnapshot(t);
	t.mock.method(globalThis, "fetch", async (_url, options) => {
		assert.match(
			options.headers["User-Agent"],
			/LemuSakuya\/LemuSakuyaBlog/,
		);
		assert.ok(options.signal instanceof AbortSignal);
		return jsonResponse({ data: [], total: 0 });
	});
	await updateBangumiData("713599", file);
	assert.deepEqual(JSON.parse(await fs.readFile(file, "utf-8")), []);
});

test("transient failures retry and a missing optional subject detail keeps the entry", async (t) => {
	const { file } = await createSnapshot(t);
	let collectionAttempts = 0;
	t.mock.method(globalThis, "fetch", async (url) => {
		const endpoint = new URL(url);
		if (endpoint.pathname.includes("/subjects/"))
			return jsonResponse({}, 404);
		if (endpoint.searchParams.get("type") !== "3") {
			return jsonResponse({ data: [], total: 0 });
		}
		collectionAttempts++;
		if (collectionAttempts === 1) return jsonResponse({}, 503);
		return jsonResponse({
			total: 1,
			data: [
				{
					subject_id: 42,
					rate: 8,
					ep_status: 3,
					subject: {
						id: 42,
						name_cn: "测试番剧",
						name: "Test anime",
						date: "2026-10-01",
						eps: 12,
						score: 7.5,
						short_summary: "测试简介",
						tags: [{ name: "日常" }],
					},
				},
			],
		});
	});
	await updateBangumiData("713599", file);
	assert.equal(collectionAttempts, 2);
	const [item] = JSON.parse(await fs.readFile(file, "utf-8"));
	assert.equal(item.title, "测试番剧");
	assert.equal(item.status, "watching");
	assert.equal(item.rating, 8);
	assert.equal(item.progress, 3);
	assert.equal(item.totalEpisodes, 12);
	assert.equal(item.description, "测试简介");
	assert.equal(item.link, "https://bgm.tv/subject/42");
});

const cached = {
	title: "缓存番剧",
	link: "https://bgm.tv/subject/42",
	status: "watching",
	progress: 2,
	studio: "Example",
	description: "完整介绍",
};

async function prepareBuild(t) {
	const { file, original } = await createSnapshot(t);
	const snapshotFile = path.join(path.dirname(file), "snapshot.json");
	await fs.writeFile(
		snapshotFile,
		JSON.stringify({ userId: "713599", items: [cached] }),
	);
	return { file, original, options: { snapshotFile, allowCached: true } };
}

test("a cold build can recover from a timeout and update matching progress", async (t) => {
	const { file, options } = await prepareBuild(t);
	await fs.unlink(file);
	let attempts = 0;
	t.mock.method(globalThis, "fetch", async (url) => {
		if (url.includes("cat=watching")) {
			return jsonResponse([
				{ subject_id: 42, ep_status: 5, subject: { type: 2 } },
			]);
		}
		attempts++;
		throw new DOMException("Timed out", "TimeoutError");
	});
	await updateBangumiData("713599", file, options);
	assert.equal(attempts, 2);
	assert.deepEqual(JSON.parse(await fs.readFile(file)), [
		{ ...cached, progress: 5 },
	]);
});

test("a partial collection and changed progress list cannot replace the last full sync", async (t) => {
	const { file, options } = await prepareBuild(t);
	let failed = false;
	t.mock.method(globalThis, "fetch", async (url) => {
		if (url.includes("cat=watching")) {
			return jsonResponse([
				{ subject_id: 43, ep_status: 9, subject: { type: 2 } },
			]);
		}
		if (url.includes("/subjects/"))
			assert.fail("Should reuse existing details");
		const type = new URL(url).searchParams.get("type");
		if (type === "3")
			return jsonResponse({
				total: 1,
				data: [
					{
						subject_id: 42,
						subject: { id: 42, name_cn: "更新后的标题" },
						ep_status: failed ? 6 : 4,
					},
				],
			});
		return failed
			? jsonResponse({}, 504)
			: jsonResponse({ total: 0, data: [] });
	});
	await updateBangumiData("713599", file, options);
	const latest = await fs.readFile(file, "utf8");
	const [item] = JSON.parse(latest);
	assert.equal(item.description, cached.description);
	assert.equal(item.studio, cached.studio);
	assert.equal(item.progress, 4);
	failed = true;
	await updateBangumiData("713599", file, options);
	assert.equal(await fs.readFile(file, "utf8"), latest);
});

test("build cache never masks permanent errors or applies to another account", async (t) => {
	const { file, original, options } = await prepareBuild(t);
	let status = 404;
	t.mock.method(globalThis, "fetch", async () => jsonResponse({}, status));
	await assert.rejects(updateBangumiData("713599", file, options), /404/);
	status = 503;
	await assert.rejects(updateBangumiData("other", file, options), /503/);
	assert.equal(await fs.readFile(file, "utf8"), original);
});

test("the committed fallback is a complete set of unique public subject links", async () => {
	const { userId, items } = JSON.parse(
		await fs.readFile(new URL("./bangumi-snapshot.json", import.meta.url)),
	);
	assert.equal(userId, "713599");
	assert.equal(items.length, 191);
	assert.equal(new Set(items.map((item) => item.link)).size, items.length);
	assert.ok(
		items.every(
			(item) =>
				item.title &&
				/^https:\/\/bgm\.tv\/subject\/\d+$/.test(item.link),
		),
	);
});

test("a fully offline build keeps the published data while a manual refresh fails", async (t) => {
	const { file, options } = await prepareBuild(t);
	t.mock.method(globalThis, "fetch", async () => {
		throw new TypeError("fetch failed");
	});
	await updateBangumiData("713599", file, options);
	assert.deepEqual(JSON.parse(await fs.readFile(file)), [cached]);
	await assert.rejects(updateBangumiData("713599", file), /fetch failed/);
	assert.deepEqual(JSON.parse(await fs.readFile(file)), [cached]);
});
