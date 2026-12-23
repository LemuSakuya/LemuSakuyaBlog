import { createHmac, randomBytes } from "node:crypto";
import { isIP } from "node:net";

const LIMIT = 100;
const DAY = 86_400_000;
const OFFSET = 8 * 3600_000;
const MAX_BODY = 64 * 1024;

function visitorIP(value) {
	if (!isIP(value) || value.includes("%")) return null;
	if (isIP(value) === 4) return value;
	const ip = new URL("http://[" + value + "]/").hostname.slice(1, -1);
	// Count an IPv4 address and its mapped IPv6 representation together.
	const mapped = /^::ffff:([0-9a-f]+):([0-9a-f]+)$/.exec(ip);
	if (!mapped) return ip;
	return mapped
		.slice(1)
		.flatMap((n) => {
			const word = Number.parseInt(n, 16);
			return [word >> 8, word & 255];
		})
		.join(".");
}

export function likeHandler(
	db,
	{
		postIds,
		initialCounts = {},
		now = Date.now,
		// Production listens only behind the Cloudflare tunnel and loopback nginx.
		address = (req) => req.headers["cf-connecting-ip"],
	} = {},
) {
	const targets =
		postIds && new Set(["global", ...postIds.map((id) => "post-" + id)]);
	const known = (key) =>
		typeof key === "string" &&
		key.length <= 512 &&
		(targets
			? targets.has(key)
			: key === "global" || /^post-.+$/u.test(key));
	db.exec(`
		CREATE TABLE IF NOT EXISTS like_totals (
			target TEXT PRIMARY KEY, total INTEGER NOT NULL
		);
		CREATE TABLE IF NOT EXISTS like_batches (
			day INTEGER NOT NULL, visitor TEXT NOT NULL, request TEXT NOT NULL,
			amount INTEGER NOT NULL, PRIMARY KEY (day, visitor, request)
		) WITHOUT ROWID;
		CREATE TABLE IF NOT EXISTS like_secret (
			id INTEGER PRIMARY KEY CHECK(id=1), secret BLOB NOT NULL
		);
	`);
	db.prepare("INSERT OR IGNORE INTO like_secret VALUES (1, ?)").run(
		randomBytes(32),
	);
	const { secret } = db.prepare("SELECT secret FROM like_secret").get();
	const seed = db.prepare("INSERT OR IGNORE INTO like_totals VALUES (?, ?)");
	for (const [key, value] of Object.entries(initialCounts)) {
		if (known(key) && Number.isSafeInteger(value) && value > 0)
			seed.run(key, value);
	}
	const totals = db.prepare("SELECT target, total FROM like_totals");
	const prune = db.prepare("DELETE FROM like_batches WHERE day < ?");
	const used = db.prepare(
		"SELECT COALESCE(SUM(amount),0) AS n FROM like_batches WHERE day=? AND visitor=?",
	);
	const remember = db.prepare(
		"INSERT OR IGNORE INTO like_batches VALUES (?, ?, ?, ?)",
	);
	const increment = db.prepare(`INSERT INTO like_totals VALUES (?, ?)
		ON CONFLICT(target) DO UPDATE SET total=total+excluded.total`);

	function snapshot(day, visitor) {
		const counts = Object.fromEntries(
			totals
				.all()
				.filter((row) => known(row.target))
				.map((row) => [row.target, row.total]),
		);
		return {
			counts,
			limit: LIMIT,
			remaining: LIMIT - used.get(day, visitor).n,
			resetAt: (day + 1) * DAY - OFFSET,
		};
	}

	function apply(day, visitor, batch) {
		// Serialize quota checks, deduplication and increments, including across processes.
		db.exec("BEGIN IMMEDIATE");
		try {
			prune.run(day);
			const left = LIMIT - used.get(day, visitor).n;
			const accepted = batch.hits.slice(0, left);
			if (
				accepted.length &&
				remember.run(day, visitor, batch.id, accepted.length).changes
			) {
				const amounts = new Map();
				for (const key of accepted)
					amounts.set(key, (amounts.get(key) || 0) + 1);
				for (const [key, amount] of amounts) increment.run(key, amount);
			}
			db.exec("COMMIT");
		} catch (error) {
			db.exec("ROLLBACK");
			throw error;
		}
	}

	return async (req, res) => {
		res.setHeader("Cache-Control", "private, no-store");
		res.setHeader("Content-Type", "application/json; charset=utf-8");
		const reply = (code, body = {}) => {
			res.writeHead(code);
			res.end(JSON.stringify(body));
		};
		try {
			const ip = visitorIP(address(req));
			if (!ip) return reply(503);
			let batch;
			if (req.method === "POST") {
				const origin = req.headers.origin;
				if (
					origin !== "https://" + req.headers.host &&
					origin !== "http://" + req.headers.host
				) {
					return reply(403);
				}
				if (
					req.headers["content-type"]?.split(";")[0] !==
					"application/json"
				)
					return reply(415);
				const chunks = [];
				let length = 0;
				for await (const chunk of req) {
					length += chunk.length;
					if (length > MAX_BODY) return reply(413);
					chunks.push(chunk);
				}
				try {
					batch = JSON.parse(Buffer.concat(chunks).toString());
				} catch {
					return reply(400);
				}
				if (
					typeof batch?.id !== "string" ||
					!/^[0-9a-f-]{36}$/.test(batch.id) ||
					!Array.isArray(batch.hits) ||
					!batch.hits.length ||
					batch.hits.length > LIMIT ||
					!batch.hits.every(known) ||
					!Number.isSafeInteger(batch.resetAt)
				)
					return reply(400);
			} else if (req.method !== "GET") {
				res.setHeader("Allow", "GET, POST");
				return reply(405);
			}

			const day = Math.floor((now() + OFFSET) / DAY);
			const visitor = createHmac("sha256", secret)
				.update(day + ":" + ip)
				.digest("hex");
			if (batch) {
				if (batch.resetAt !== (day + 1) * DAY - OFFSET)
					return reply(409, snapshot(day, visitor));
				apply(day, visitor, batch);
			}
			return reply(200, snapshot(day, visitor));
		} catch {
			console.error("Like storage request failed");
			return reply(503);
		}
	};
}
