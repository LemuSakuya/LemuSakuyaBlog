import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { BlobPreconditionFailedError } from "@vercel/blob";

export function openStore(filename, seedDir) {
	const db = new DatabaseSync(filename);
	db.exec(`CREATE TABLE IF NOT EXISTS blobs (
		path TEXT PRIMARY KEY, data BLOB NOT NULL, contentType TEXT NOT NULL, etag TEXT NOT NULL
	)`);
	const get = db.prepare(
		"SELECT data, contentType, etag FROM blobs WHERE path=?",
	);
	const insert = db.prepare(
		"INSERT INTO blobs VALUES (?, ?, ?, ?) ON CONFLICT(path) DO NOTHING",
	);
	const update = db.prepare(
		"UPDATE blobs SET data=?, contentType=?, etag=? WHERE path=? AND etag=?",
	);

	function read(path) {
		const row = get.get(path);
		if (!row) return null;
		const { data, etag, contentType } = row;
		return {
			blob: { etag, contentType },
			stream: new Blob([data]).stream(),
		};
	}

	function write(path, body, { ifMatch, contentType }) {
		const etag = randomUUID();
		const data = Buffer.from(body);
		const result = ifMatch
			? update.run(data, contentType, etag, path, ifMatch)
			: insert.run(path, data, contentType, etag);
		if (result.changes !== 1) throw new BlobPreconditionFailedError();
		return { etag, contentType };
	}

	// Only import a complete, public snapshot on the first start.
	if (db.prepare("PRAGMA user_version").get().user_version === 0) {
		db.exec("BEGIN IMMEDIATE");
		try {
			const load = (file) =>
				JSON.parse(readFileSync(join(seedDir, file), "utf8"));
			const { entries } = load("diary.json");
			const { announcement } = load("announcement.json");
			if (!Array.isArray(entries) || !announcement)
				throw Error("Invalid seed");
			const json = { contentType: "application/json" };
			write("diary/published.json", JSON.stringify(entries), json);
			write(
				"diary/announcement.json",
				JSON.stringify(announcement),
				json,
			);
			for (const url of new Set(
				entries.flatMap((entry) => entry.images || []),
			)) {
				if (!url.startsWith("/api/diary?image=")) continue;
				const match =
					/^\/api\/diary\?image=([a-f0-9-]{36}\.(jpg|png|webp|gif))$/.exec(
						url,
					);
				if (!match) throw Error("Invalid image in seed");
				const [, name, ext] = match;
				write(
					"diary/images/" + name,
					readFileSync(join(seedDir, "images", name)),
					{
						contentType: "image/" + (ext === "jpg" ? "jpeg" : ext),
					},
				);
			}
			db.exec("PRAGMA user_version=1; COMMIT");
		} catch (error) {
			db.exec("ROLLBACK");
			db.close();
			throw error;
		}
	}
	return { db, read, write, close: () => db.close() };
}
