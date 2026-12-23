import { readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { isDeepStrictEqual } from "node:util";
import { snapshotSchema } from "../server/content-schema.js";

const kinds = ["articles", "projects", "timeline"];
const endpoint = "https://lemusakuya.com/api/diary?action=content-export";

export async function syncSnapshot(destination, request = fetch) {
	const res = await request(endpoint, {
		redirect: "error",
		cache: "no-store",
		signal: AbortSignal.timeout(45000),
	});
	if (
		!res.ok ||
		res.headers.get("x-blog-origin") !== "dmit" ||
		!res.headers.get("content-type")?.startsWith("application/json")
	)
		throw Error("Unexpected production response");
	const snapshot = snapshotSchema.parse(await res.json());
	const changed = [];
	for (const kind of kinds) {
		const path = join(destination, kind + ".json");
		const previous = JSON.parse(await readFile(path, "utf8"));
		if (isDeepStrictEqual(previous, snapshot[kind])) continue;
		changed.push({ kind, path });
	}
	for (const { kind, path } of changed) {
		await writeFile(
			path,
			JSON.stringify(snapshot[kind], null, "\t") + "\n",
		);
	}
	return changed.map((i) => i.kind);
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
	const changed = await syncSnapshot(resolve("src/data/online"));
	console.log(
		changed.length ? "Updated " + changed.join(", ") : "No changes",
	);
}
