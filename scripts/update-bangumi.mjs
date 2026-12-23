import fs from "fs/promises";
import path from "path";
import { fileURLToPath } from "url";

const API_BASE = "https://api.bgm.tv";
const USER_AGENT =
	"LemuSakuya/LemuSakuyaBlog (https://github.com/LemuSakuya/LemuSakuyaBlog)";
const CONFIG_PATH = path.join(
	path.dirname(fileURLToPath(import.meta.url)),
	"../src/config.ts",
);
const OUTPUT_FILE = path.join(
	path.dirname(fileURLToPath(import.meta.url)),
	"../src/data/bangumi-data.json",
);

async function getUserIdFromConfig() {
	try {
		const configContent = await fs.readFile(CONFIG_PATH, "utf-8");
		const match = configContent.match(
			/bangumi:\s*\{[\s\S]*?userId:\s*["']([^"']+)["']/,
		);

		if (match && match[1]) {
			const userId = match[1].trim();
			if (
				userId === "your-bangumi-id" ||
				userId === "your-user-id" ||
				!userId
			) {
				throw new Error("Set a valid bangumi.userId in src/config.ts.");
			}
			return userId;
		}
		throw new Error("Could not find bangumi.userId in config.ts");
	} catch (error) {
		console.error("✘ Failed to read Bangumi ID from config.ts");
		throw error;
	}
}

async function getAnimeModeFromConfig() {
	try {
		const configContent = await fs.readFile(CONFIG_PATH, "utf-8");
		const match = configContent.match(
			/anime:\s*\{[\s\S]*?mode:\s*["']([^"']+)["']/,
		);

		if (match && match[1]) {
			return match[1];
		}
		return "bangumi";
	} catch (error) {
		return "bangumi";
	}
}

// 模拟延迟防止 API 限制
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

class BangumiUnavailable extends Error {}

async function fetchBangumiJson(endpoint, deadline, attempts = 2) {
	for (let attempt = 1; attempt <= attempts; attempt++) {
		try {
			const response = await fetch(`${API_BASE}${endpoint}`, {
				headers: {
					Accept: "application/json",
					"User-Agent": USER_AGENT,
				},
				signal: AbortSignal.any([deadline, AbortSignal.timeout(4_000)]),
			});
			if (!response.ok) {
				const error = new Error(
					`Bangumi API ${response.status}: ${endpoint}`,
				);
				error.status = response.status;
				throw error;
			}
			return await response.json();
		} catch (error) {
			const retryable =
				["TimeoutError", "AbortError"].includes(error.name) ||
				error instanceof TypeError ||
				[408, 429].includes(error.status) ||
				error.status >= 500;
			if (!retryable) throw error;
			if (deadline.aborted || attempt === attempts) {
				throw new BangumiUnavailable(error.message, { cause: error });
			}
			console.warn("Bangumi request failed, retrying once...");
			await delay(400);
		}
	}
}

function getStudioFromInfobox(infobox) {
	if (!Array.isArray(infobox)) return "Unknown";

	const targetKeys = ["动画制作", "制作", "製作", "开发"];

	for (const key of targetKeys) {
		const item = infobox.find((i) => i.key === key);
		if (item) {
			if (typeof item.value === "string") {
				return item.value;
			}
			if (Array.isArray(item.value)) {
				const validItem = item.value.find((v) => v.v);
				if (validItem) return validItem.v;
			}
		}
	}
	return "Unknown";
}

async function fetchCollection(userId, type, deadline) {
	const allData = [];
	let offset = 0;
	let expected;
	const limit = 50;

	console.log(`Fetching type: ${type}...`);

	while (true) {
		const data = await fetchBangumiJson(
			`/v0/users/${encodeURIComponent(userId)}/collections?subject_type=2&type=${type}&limit=${limit}&offset=${offset}`,
			deadline,
		);
		if (
			!Array.isArray(data?.data) ||
			!Number.isInteger(data.total) ||
			data.total < 0 ||
			(expected !== undefined && expected !== data.total) ||
			offset + data.data.length > data.total
		) {
			throw new Error(
				`Invalid Bangumi collection response (type ${type}).`,
			);
		}
		expected = data.total;
		allData.push(...data.data);
		process.stdout.write(`   Fetched ${allData.length} records...\r`);
		if (allData.length >= data.total) break;
		if (data.data.length === 0) {
			throw new Error(`Incomplete Bangumi collection (type ${type}).`);
		}
		offset += data.data.length;
		await delay(300);
	}
	console.log("");
	return allData;
}

async function processData(items, status, details, deadline) {
	const results = [];
	for (const item of items) {
		const link = `https://bgm.tv/subject/${item.subject_id}`;
		const cached = details.get(link);
		let subjectDetail;
		if (!cached && !deadline.aborted) {
			try {
				subjectDetail = await fetchBangumiJson(
					`/v0/subjects/${item.subject_id}`,
					deadline,
					1,
				);
			} catch {
				// Subject details are optional. Collection metadata is sufficient.
			}
			await delay(150);
		}

		const year = item.subject?.date
			? item.subject.date.slice(0, 4)
			: "Unknown";

		const rating = item.rate
			? Number.parseFloat(item.rate.toFixed(1))
			: item.subject?.score
				? Number.parseFloat(item.subject.score.toFixed(1))
				: 0;

		const progress = item.ep_status || 0;
		const totalEpisodes = item.subject?.eps || progress;

		const studio = subjectDetail
			? getStudioFromInfobox(subjectDetail.infobox)
			: cached?.studio || "Unknown";

		const description = (
			subjectDetail?.summary ||
			cached?.description ||
			item.subject?.short_summary ||
			item.subject?.name_cn ||
			""
		).trimStart();

		results.push({
			title:
				item.subject?.name_cn || item.subject?.name || "Unknown Title",
			status: status,
			rating: rating,
			cover: item.subject?.images?.medium || "/assets/anime/default.webp",
			description: description,
			episodes: `${totalEpisodes} episodes`,
			year: year,
			genre: item.subject?.tags
				? item.subject.tags.slice(0, 3).map((tag) => tag.name)
				: ["Unknown"],
			studio: studio,
			link,
			progress: progress,
			totalEpisodes: totalEpisodes,
			startDate: item.subject?.date || "",
			endDate: item.subject?.date || "",
		});
	}
	console.log(`\n✓ Completed ${status} list processing`);
	return results;
}

async function main() {
	console.log("Initializing Bangumi data update script...");

	const animeMode = await getAnimeModeFromConfig();
	if (animeMode !== "bangumi") {
		console.log(
			`Detected current anime mode is "${animeMode}", skipping Bangumi data update.`,
		);
		return;
	}

	const USER_ID = await getUserIdFromConfig();
	console.log(`Read User ID: ${USER_ID}`);
	await updateBangumiData(USER_ID, OUTPUT_FILE, {
		allowCached: process.argv.includes("--allow-cached"),
	});
}

async function readSnapshot(file, userId) {
	try {
		const snapshot = JSON.parse(await fs.readFile(file, "utf8"));
		if (snapshot?.userId !== userId || !Array.isArray(snapshot.items))
			return;
		const items = snapshot.items;
		const valid = items.every(
			(item) =>
				item?.title &&
				/^https:\/\/bgm\.tv\/subject\/\d+$/.test(item.link) &&
				[
					"watching",
					"planned",
					"completed",
					"onhold",
					"dropped",
				].includes(item.status),
		);
		if (
			valid &&
			new Set(items.map((item) => item.link)).size === items.length
		) {
			return items;
		}
	} catch (error) {
		if (error.code !== "ENOENT" && !(error instanceof SyntaxError))
			throw error;
	}
}

// The independent progress endpoint has no ratings or other collection groups.
// Only merge progress if its entire set of anime matches the last full snapshot.
async function refreshProgress(userId, items, deadline) {
	const watching = items.filter((item) => item.status === "watching");
	if (!watching.length || deadline.aborted) return items;
	try {
		const rows = await fetchBangumiJson(
			`/user/${encodeURIComponent(userId)}/collection?cat=watching`,
			deadline,
			1,
		);
		if (!Array.isArray(rows)) return items;
		const progress = new Map();
		for (const row of rows) {
			if (row.subject?.type !== 2) continue;
			if (!Number.isInteger(row.ep_status) || row.ep_status < 0)
				return items;
			progress.set(
				`https://bgm.tv/subject/${row.subject_id}`,
				row.ep_status,
			);
		}
		if (
			progress.size !== watching.length ||
			!watching.every((i) => progress.has(i.link))
		) {
			console.warn(
				"Watching list changed, preserving the full snapshot.",
			);
			return items;
		}
		console.log(
			`Refreshed progress for ${watching.length} watching series.`,
		);
		return items.map((item) =>
			progress.has(item.link)
				? { ...item, progress: progress.get(item.link) }
				: item,
		);
	} catch (error) {
		console.warn("Progress unavailable, keeping snapshot:", error.message);
		return items;
	}
}

async function fetchAll(userId, details, deadline) {
	const collections = [
		{ type: 3, status: "watching" },
		{ type: 1, status: "planned" },
		{ type: 2, status: "completed" },
		{ type: 4, status: "onhold" },
		{ type: 5, status: "dropped" },
	];

	// Fetch every page before spending the remaining budget on optional details.
	const seen = new Set();
	const groups = [];
	for (const { type, status } of collections) {
		const items = await fetchCollection(userId, type, deadline);
		for (const item of items) {
			const id = item?.subject_id;
			if (
				!Number.isInteger(id) ||
				id !== item.subject?.id ||
				seen.has(id)
			) {
				throw Error("Invalid Bangumi collection entry");
			}
			seen.add(id);
		}
		if (items.length) groups.push({ items, status });
	}
	const result = [];
	for (const { items, status } of groups) {
		result.push(...(await processData(items, status, details, deadline)));
	}
	return result;
}

async function saveJson(outputFile, data) {
	await fs.mkdir(path.dirname(outputFile), { recursive: true });
	const temporaryFile = `${outputFile}.${process.pid}.tmp`;
	try {
		await fs.writeFile(temporaryFile, JSON.stringify(data, null, 2));
		await fs.rename(temporaryFile, outputFile);
	} finally {
		await fs.rm(temporaryFile, { force: true });
	}
}

export async function updateBangumiData(
	userId,
	outputFile = OUTPUT_FILE,
	{
		allowCached = false,
		snapshotFile = new URL("./bangumi-snapshot.json", import.meta.url),
	} = {},
) {
	const cacheFile = path.join(
		path.dirname(outputFile),
		"cache",
		"bangumi.json",
	);
	const snapshot = allowCached
		? ((await readSnapshot(cacheFile, userId)) ??
			(await readSnapshot(snapshotFile, userId)))
		: undefined;
	const details = new Map(snapshot?.map((item) => [item.link, item]));
	const deadline = AbortSignal.timeout(35_000);
	let items;
	try {
		items = await fetchAll(userId, details, deadline);
	} catch (error) {
		if (!(error instanceof BangumiUnavailable) || !snapshot) throw error;
		console.warn(
			`Bangumi unavailable (${error.message}). Using ${snapshot.length} cached entries.`,
		);
		items = await refreshProgress(userId, snapshot, deadline);
	}
	await saveJson(cacheFile, { userId, items });
	await saveJson(outputFile, items);
	console.log(`Total collected: ${items.length} anime series`);
}

if (
	process.argv[1] &&
	path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
	main().catch((err) => {
		console.error("\n✘ Script execution error (existing data preserved):");
		console.error(err);
		process.exitCode = 1;
	});
}
