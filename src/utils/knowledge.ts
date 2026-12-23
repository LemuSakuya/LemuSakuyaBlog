import { getSortedPosts } from "./content-utils";
import { initPostIdMap } from "./permalink-utils";

export async function getLibraries() {
	const posts = await getSortedPosts();
	initPostIdMap(posts);
	const groups = new Map<string, typeof posts>();
	for (const post of posts) {
		const name = post.data.category?.trim() || "未分類";
		if (!groups.has(name)) {
			groups.set(name, []);
		}
		groups.get(name)!.push(post);
	}
	const slugs = new Set<string>(["read"]);
	return Array.from(groups, ([name, entries]) => {
		const base =
			name
				.toLowerCase()
				.replace(/[^\p{L}\p{N}]+/gu, "-")
				.replace(/^-|-$/g, "") || "other";
		let slug = base;
		for (let i = 2; slugs.has(slug); i++) {
			slug = base + "-" + i;
		}
		slugs.add(slug);
		return { name, slug, entries };
	}).sort(
		(a, b) =>
			b.entries.length - a.entries.length || a.name.localeCompare(b.name),
	);
}
