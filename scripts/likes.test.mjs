import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:http";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { likeHandler } from "../server/likes.js";

const post = "post-study-notes/算法/排序";
const ip = "192.0.2.12";
const midnight = Date.parse("2026-12-24T00:00:00+08:00");

async function fixture(t) {
	const db = new DatabaseSync(":memory:");
	let now = midnight - 1;
	const options = {
		postIds: [post.slice(5)],
		initialCounts: { global: 473 },
		now: () => now,
	};
	let handler = likeHandler(db, options);
	const server = createServer((req, res) => handler(req, res));
	server.listen(0, "127.0.0.1");
	await once(server, "listening");
	t.after(() => {
		server.close();
		db.close();
	});
	const origin = "http://127.0.0.1:" + server.address().port;
	const url = origin + "/api/diary?action=likes";
	async function request(visitor, batch, headers = {}) {
		const r = await fetch(url, {
			method: batch ? "POST" : "GET",
			headers: {
				origin,
				"content-type": "application/json",
				...(visitor ? { "cf-connecting-ip": visitor } : {}),
				...headers,
			},
			body: batch ? JSON.stringify(batch) : undefined,
		});
		assert.equal(r.headers.get("cache-control"), "private, no-store");
		return { status: r.status, ...(await r.json()) };
	}
	function batch(hits) {
		return { hits, resetAt: midnight, id: randomUUID() };
	}
	return {
		db,
		batch,
		request,
		tick: () => now++,
		restart: () => {
			handler = likeHandler(db, options);
		},
	};
}

test("likes sync across clients and targets, with a single daily budget and no replay", async (t) => {
	const { db, batch, request, restart } = await fixture(t);
	const first = batch(["global", post, post]);
	assert.equal((await request(ip, first)).remaining, 97);
	restart();
	const replay = await request(ip, first);
	assert.equal(replay.remaining, 97);
	assert.equal(replay.limit, 100);
	assert.deepEqual(replay.counts, { global: 474, [post]: 2 });
	const second = await request("::ffff:192.0.2.12");
	assert.deepEqual(second, replay);
	const other = await request("192.0.2.13");
	assert.deepEqual(other.counts, replay.counts);
	assert.equal(other.remaining, 100);
	assert.ok(
		!JSON.stringify(
			db.prepare("SELECT * FROM like_batches").all(),
		).includes(ip),
	);
});

test("concurrent tabs can never add more than 100 per IP, even with mixed targets", async (t) => {
	const { request, batch } = await fixture(t);
	await Promise.all(
		Array.from({ length: 12 }, (_, n) =>
			request(ip, batch(Array(13).fill(n % 2 ? post : "global"))),
		),
	);
	const full = await request(ip);
	assert.equal(full.remaining, 0);
	assert.equal(full.counts.global + full.counts[post], 573);
	assert.deepEqual(await request(ip, batch([post, "global"])), full);
	const next = await request("2001:db8:0:0::3", batch([post]));
	assert.equal(next.remaining, 99);
	assert.deepEqual(await request("2001:db8::3"), next);
});

test("Beijing midnight renews quota without changing totals or replaying yesterday's writes", async (t) => {
	const { request, batch, db, tick } = await fixture(t);
	const before = batch(Array(100).fill(post));
	assert.equal((await request(ip, before)).remaining, 0);
	tick();
	const after = await request(ip, before);
	assert.equal(after.status, 409);
	assert.equal(after.resetAt, midnight + 86_400_000);
	assert.equal(after.remaining, 100);
	assert.equal(after.counts[post], 100);
	const today = await request(ip, {
		...batch([post]),
		resetAt: after.resetAt,
	});
	assert.equal(today.remaining, 99);
	assert.equal(today.counts[post], 101);
	assert.equal(
		db.prepare("SELECT count(*) AS rows FROM like_batches").get().rows,
		1,
	);
});

test("only valid same-site votes with a trusted address and published key are accepted", async (t) => {
	const { request, batch } = await fixture(t);
	const vote = batch([post]);
	assert.equal(
		(await request(null, vote, { "x-forwarded-for": ip })).status,
		503,
	);
	assert.equal((await request("invalid", vote)).status, 503);
	assert.equal(
		(await request(ip, vote, { origin: "https://other.example" })).status,
		403,
	);
	assert.equal(
		(await request(ip, vote, { "content-type": "text/plain" })).status,
		415,
	);
	for (const hits of [
		[post, "post-not-real"],
		["__proto__"],
		[null],
		[],
		Array(101).fill(post),
	]) {
		assert.equal((await request(ip, batch(hits))).status, 400);
	}
	assert.equal((await request(ip)).remaining, 100);
});
