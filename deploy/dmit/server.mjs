import { createServer } from "node:http";
import { join } from "node:path";
import { diaryHandler } from "../../server/diary.js";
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
const server = createServer((req, res) => {
	if (req.url.split("?")[0] !== "/api/diary") return res.writeHead(404).end();
	return handler(req, res);
});
server.listen(Number(process.env.BLOG_PORT || 18481), "127.0.0.1");
process.on("SIGTERM", () => server.close(() => store.close()));
