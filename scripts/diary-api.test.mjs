import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import test from "node:test";

import { diaryHandler } from "../server/diary.js";
import { createLocalBlobStore } from "../server/diary-dev.js";

const TEST_PASSWORD = "test-owner-password-at-least-24-chars";

function createRequest({
	method = "GET",
	url = "/api/diary",
	headers = {},
	body,
} = {}) {
	const chunks =
		body === undefined
			? []
			: [Buffer.isBuffer(body) ? body : Buffer.from(body)];
	const req = Readable.from(chunks);
	req.method = method;
	req.url = url;
	req.headers = {
		host: "localhost:4321",
		...headers,
	};
	return req;
}

function createResponse() {
	const headers = new Map();
	const chunks = [];
	let ended = false;
	const res = {
		statusCode: 200,
		setHeader(name, value) {
			headers.set(name.toLowerCase(), value);
		},
		getHeader(name) {
			return headers.get(name.toLowerCase());
		},
		write(chunk) {
			chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
			return true;
		},
		end(chunk) {
			if (chunk !== undefined) {
				chunks.push(
					Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk),
				);
			}
			ended = true;
			if (this._resolve) {
				this._resolve();
			}
		},
		on() {
			return this;
		},
		once() {
			return this;
		},
		emit() {
			return false;
		},
		destroy() {
			ended = true;
			if (this._resolve) {
				this._resolve();
			}
		},
		waitUntilDone() {
			if (ended) {
				return Promise.resolve();
			}
			return new Promise((resolve) => {
				this._resolve = resolve;
			});
		},
		bodyBuffer() {
			return Buffer.concat(chunks);
		},
		json() {
			return JSON.parse(this.bodyBuffer().toString("utf-8"));
		},
	};
	return res;
}

async function callHandler(handler, options) {
	const req = createRequest(options);
	const res = createResponse();
	await handler(req, res);
	await res.waitUntilDone();
	return res;
}

function setupHandler() {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), "diary-api-test-"));
	const store = createLocalBlobStore(dir);
	const handler = diaryHandler({
		read: store.read,
		write: store.write,
		ownerKey: () => TEST_PASSWORD,
		secureCookie: false,
	});
	return {
		handler,
		cleanup: () => fs.rmSync(dir, { recursive: true, force: true }),
	};
}

test("diary API supports login, create, edit, conflict detection, delete, and image upload", async () => {
	const { handler, cleanup } = setupHandler();
	try {
		// 1. Initial feed falls back to seed
		const initialRes = await callHandler(handler, {
			method: "GET",
			url: "/api/diary",
		});
		assert.equal(initialRes.statusCode, 200);
		const initialFeed = initialRes.json();
		assert.equal(initialFeed.version, "initial");
		assert.ok(initialFeed.entries.length >= 1);

		// 2. Reject cross-origin POST
		const badOriginRes = await callHandler(handler, {
			method: "POST",
			url: "/api/diary?action=login",
			headers: {
				origin: "https://evil.example",
				"content-type": "application/json",
			},
			body: JSON.stringify({ password: TEST_PASSWORD }),
		});
		assert.equal(badOriginRes.statusCode, 403);

		// 3. Reject unauthenticated save
		const unauthRes = await callHandler(handler, {
			method: "POST",
			url: "/api/diary?action=save",
			headers: {
				origin: "http://localhost:4321",
				"content-type": "application/json",
			},
			body: JSON.stringify({
				version: "initial",
				entry: {
					content: "unauthorized",
					date: "2026-11-27T12:00:00Z",
				},
			}),
		});
		assert.equal(unauthRes.statusCode, 401);

		// 4. Login with valid password
		const loginRes = await callHandler(handler, {
			method: "POST",
			url: "/api/diary?action=login",
			headers: {
				origin: "http://localhost:4321",
				"content-type": "application/json",
			},
			body: JSON.stringify({ password: TEST_PASSWORD }),
		});
		assert.equal(loginRes.statusCode, 200);
		const setCookie = loginRes.getHeader("set-cookie");
		assert.ok(
			typeof setCookie === "string" &&
				setCookie.includes("diary-session="),
		);
		const cookieHeader = setCookie.split(";")[0];

		// 5. Session check succeeds with cookie
		const sessionRes = await callHandler(handler, {
			method: "GET",
			url: "/api/diary?action=session",
			headers: { cookie: cookieHeader },
		});
		assert.equal(sessionRes.statusCode, 200);
		assert.equal(sessionRes.json().authenticated, true);

		// 6. Upload a PNG image
		const pngBytes = Buffer.from([
			137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82,
		]);
		const uploadRes = await callHandler(handler, {
			method: "POST",
			url: "/api/diary?action=upload",
			headers: {
				origin: "http://localhost:4321",
				cookie: cookieHeader,
				"content-type": "application/octet-stream",
			},
			body: pngBytes,
		});
		assert.equal(uploadRes.statusCode, 201);
		const uploadedUrl = uploadRes.json().url;
		assert.match(uploadedUrl, /^\/api\/diary\?image=[a-f0-9-]{36}\.png$/);

		// 7. Create a new diary entry
		const createRes = await callHandler(handler, {
			method: "POST",
			url: "/api/diary?action=save",
			headers: {
				origin: "http://localhost:4321",
				cookie: cookieHeader,
				"content-type": "application/json",
			},
			body: JSON.stringify({
				version: "initial",
				entry: {
					title: "Test Diary",
					content: "Hello from unit test",
					date: "2026-11-27T13:00:00Z",
					tags: ["测试"],
					images: [uploadedUrl],
				},
			}),
		});
		assert.equal(createRes.statusCode, 200);
		const created = createRes.json();
		assert.ok(created.id);
		assert.notEqual(created.version, "initial");
		assert.equal(created.entries.length, initialFeed.entries.length + 1);

		// 8. Edit existing diary entry
		const editRes = await callHandler(handler, {
			method: "POST",
			url: "/api/diary?action=save",
			headers: {
				origin: "http://localhost:4321",
				cookie: cookieHeader,
				"content-type": "application/json",
			},
			body: JSON.stringify({
				version: created.version,
				entry: {
					id: created.id,
					title: "Updated Diary",
					content: "Updated content",
					date: "2026-11-27T13:05:00Z",
					tags: ["测试", "更新"],
					images: [uploadedUrl],
				},
			}),
		});
		assert.equal(editRes.statusCode, 200);
		const edited = editRes.json();
		assert.equal(
			edited.entries.find((e) => e.id === created.id).title,
			"Updated Diary",
		);

		// 9. Stale version returns 409 on delete
		const staleDeleteRes = await callHandler(handler, {
			method: "POST",
			url: "/api/diary?action=delete",
			headers: {
				origin: "http://localhost:4321",
				cookie: cookieHeader,
				"content-type": "application/json",
			},
			body: JSON.stringify({
				version: created.version,
				id: created.id,
			}),
		});
		assert.equal(staleDeleteRes.statusCode, 409);

		// 10. Delete with current version succeeds
		const deleteRes = await callHandler(handler, {
			method: "POST",
			url: "/api/diary?action=delete",
			headers: {
				origin: "http://localhost:4321",
				cookie: cookieHeader,
				"content-type": "application/json",
			},
			body: JSON.stringify({
				version: edited.version,
				id: created.id,
			}),
		});
		assert.equal(deleteRes.statusCode, 200);
		const deleted = deleteRes.json();
		assert.equal(deleted.deletedId, created.id);
		assert.equal(deleted.entries.length, initialFeed.entries.length);
		assert.equal(
			deleted.entries.find((e) => e.id === created.id),
			undefined,
		);
	} finally {
		cleanup();
	}
});

async function announcementClient(t) {
	const { handler, cleanup } = setupHandler();
	t.after(cleanup);
	const headers = {
		origin: "http://localhost:4321",
		"content-type": "application/json",
	};
	const login = await callHandler(handler, {
		method: "POST",
		url: "/api/diary?action=login",
		headers,
		body: JSON.stringify({ password: TEST_PASSWORD }),
	});
	assert.equal(login.statusCode, 200);
	const cookie = login.getHeader("set-cookie").split(";")[0];

	return {
		read: () =>
			callHandler(handler, { url: "/api/diary?action=announcement" }),
		feed: () => callHandler(handler, { url: "/api/diary" }),
		save: (version, announcement, overrides) =>
			callHandler(handler, {
				method: "POST",
				url: "/api/diary?action=save-announcement",
				headers: { ...headers, cookie, ...overrides },
				body: JSON.stringify({ version, announcement }),
			}),
	};
}

test("announcements are public, but only the same-site owner can publish", async (t) => {
	const { read, save, feed } = await announcementClient(t);
	const initial = await read();
	assert.equal(initial.statusCode, 200);
	assert.equal(initial.json().version, "initial");
	assert.ok(initial.json().announcement.content.length > 0);
	const before = (await feed()).json();

	const draft = {
		title: "新公告标题",
		content: "这是更新后的侧边栏公告！\n第二行",
		closable: true,
		link: { enable: true, text: "关于我", url: "/about/", external: false },
	};
	assert.equal(
		(await save("initial", draft, { cookie: "" })).statusCode,
		401,
	);
	assert.equal(
		(await save("initial", draft, { origin: "https://other.example" }))
			.statusCode,
		403,
	);
	const saved = await save("initial", draft);
	assert.equal(saved.statusCode, 200);
	assert.notEqual(saved.json().version, "initial");
	assert.deepEqual(saved.json().announcement, draft);
	assert.equal(
		(await save("initial", { content: "旧版本提交" })).statusCode,
		409,
	);
	assert.deepEqual((await read()).json(), saved.json());

	const updated = await save(saved.json().version, {
		content: "  只显示正文  ",
		closable: false,
		link: { enable: false, text: "未发布", url: "/draft" },
	});
	assert.equal(updated.statusCode, 200);
	assert.notEqual(updated.json().version, saved.json().version);
	assert.deepEqual((await read()).json().announcement, {
		title: "",
		content: "只显示正文",
		closable: false,
		link: { enable: false, text: "", url: "", external: false },
	});
	assert.deepEqual((await feed()).json(), before);
});

test("announcements validate fields and link targets before saving", async (t) => {
	const { read, save } = await announcementClient(t);
	const link = {
		enable: true,
		text: "详情",
		url: "https://example.org/blog",
		external: true,
	};
	for (const invalid of [
		{ content: "  " },
		{ content: "字".repeat(5001) },
		{ title: "a".repeat(201) },
		{ closable: "false" },
		{ link: { ...link, text: "" } },
		{ link: { ...link, enable: "false" } },
		...[
			"javascript:alert(1)",
			"data:text/html,hi",
			"//example.com",
			"/\\example.com",
			"/\n/example.com",
			"https://",
			"about/",
		].map((url) => ({ link: { ...link, url } })),
	]) {
		const rejected = await save("initial", { content: "测试", ...invalid });
		assert.equal(rejected.statusCode, 400);
	}
	assert.equal((await read()).json().version, "initial");
	const result = await save("initial", { content: "测试", link });
	assert.equal(result.statusCode, 200);
	assert.deepEqual((await read()).json().announcement.link, link);
});

test("only one concurrent announcement write wins per version", async (t) => {
	const { read, save } = await announcementClient(t);
	for (let round = 0; round < 2; round++) {
		const { version } = (await read()).json();
		const writes = await Promise.all([
			save(version, { content: "A" + round }),
			save(version, { content: "B" + round }),
		]);
		assert.deepEqual(
			writes.map((res) => res.statusCode).sort(),
			[200, 409],
		);
		assert.deepEqual(
			(await read()).json(),
			writes.find((res) => res.statusCode === 200).json(),
		);
	}
});

test("skills reuse owner sessions, reject anonymous writes and protect concurrent edits", async (t) => {
	const { handler, cleanup } = setupHandler();
	t.after(cleanup);
	const read = async () =>
		(
			await callHandler(handler, { url: "/api/diary?action=skills" })
		).json();
	const post = (
		action,
		data,
		cookie = "",
		origin = "http://localhost:4321",
	) =>
		callHandler(handler, {
			method: "POST",
			url: "/api/diary?action=" + action,
			headers: { origin, cookie, "content-type": "application/json" },
			body: JSON.stringify(data),
		});
	const initial = await read();
	assert.equal(initial.skills.length, 55);
	const skill = {
		...initial.skills[0],
		name: "新技能",
		level: "expert",
		progress: 93,
	};
	const draft = { version: initial.version, skill };
	assert.equal((await post("save-skill", draft)).statusCode, 401);
	assert.equal(
		(await post("delete-skill", { id: skill.id, version: initial.version }))
			.statusCode,
		401,
	);
	const login = await post("login", { password: TEST_PASSWORD });
	const cookie = login.getHeader("set-cookie").split(";")[0];
	assert.equal(
		(await post("save-skill", draft, cookie, "https://other.example"))
			.statusCode,
		403,
	);
	for (const invalid of [
		{ color: "url(#x)" },
		{ name: "  " },
		{ level: "unknown" },
		{ progress: 101 },
		{ progress: -1 },
		{ startedAt: "2025-13" },
		{ endedAt: "2021-04", startedAt: "2024-09" },
		{ icon: "https://example.com" },
		{ category: "invalid" },
	]) {
		const result = await post(
			"save-skill",
			{ ...draft, skill: { ...skill, ...invalid } },
			cookie,
		);
		assert.equal(result.statusCode, 400);
	}
	assert.deepEqual(await read(), initial);
	const added = await post("save-skill", draft, cookie);
	assert.equal(added.statusCode, 200);
	const created = await read();
	assert.deepEqual(created, added.json());
	assert.equal(created.skills.length, initial.skills.length + 1);
	assert.notEqual(created.skills[0].id, skill.id);
	assert.equal(created.skills[0].progress, 93);
	assert.equal((await post("save-skill", draft, cookie)).statusCode, 409);
	const edited = await post(
		"save-skill",
		{
			id: skill.id,
			version: created.version,
			skill: {
				...skill,
				name: "修改技能",
				category: "other",
				projects: [],
			},
		},
		cookie,
	);
	assert.equal(edited.statusCode, 200);
	const updated = (await read()).skills[1];
	assert.equal(updated.name, "修改技能");
	assert.equal(updated.category, "other");
	assert.deepEqual(updated.projects, initial.skills[0].projects);
	assert.equal(
		(
			await post(
				"delete-skill",
				{
					id: created.skills[0].id,
					version: created.version,
				},
				cookie,
			)
		).statusCode,
		409,
	);
	const removed = await post(
		"delete-skill",
		{
			id: created.skills[0].id,
			version: edited.json().version,
		},
		cookie,
	);
	assert.equal(removed.statusCode, 200);
	assert.equal((await read()).skills.length, initial.skills.length);
	assert.equal((await read()).skills[0].id, skill.id);
});
