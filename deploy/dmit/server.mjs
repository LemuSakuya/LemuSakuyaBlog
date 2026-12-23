import { createServer } from "node:http";
import { join } from "node:path";
import { diaryHandler } from "../../server/diary.js";
import initialCounts from "../../server/like-seed.json" with { type: "json" };
import { likeHandler } from "../../server/likes.js";
import { openStore } from "./store.mjs";

if (
	!process.env.STATE_DIRECTORY ||
	!(process.env.DIARY_ADMIN_PASSWORD?.length >= 24)
) {
	throw Error("State directory and editor password required");
}
const store = openStore(
	join(process.env.STATE_DIRECTORY, "blog.sqlite"),
	"seed",
);
const handler = diaryHandler({ read: store.read, write: store.write });
// The production bundle embeds the exact published IDs, including nested paths.
const published = typeof __PUBLISHED_POST_IDS__ !== "undefined";
const likes = likeHandler(store.db, {
	postIds: published ? __PUBLISHED_POST_IDS__ : undefined,
	initialCounts: published ? initialCounts : {},
});
const server = createServer((req, res) => {
	if (req.url.split("?")[0] !== "/api/diary") return res.writeHead(404).end();
	if (
		new URL(req.url, "http://localhost").searchParams.get("action") ===
		"likes"
	)
		return likes(req, res);
	return handler(req, res);
});
server.listen(Number(process.env.BLOG_PORT || 18481), "127.0.0.1");
process.on("SIGTERM", () => server.close(() => store.close()));
