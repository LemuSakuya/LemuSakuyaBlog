import { mkdirSync, writeFileSync } from "node:fs";

import { glob, type Loader } from "astro/loaders";
import readingTime from "reading-time";

import type { ArticleChange } from "../data/content";
import edits from "../data/online/articles.json";
import { renderOnline } from "./online-markdown";

const files = glob({ pattern: "**/*.{md,mdx}", base: "./src/content/posts" });
export const onlinePosts: Loader = {
	name: "posts-with-online-edits",
	async load(context) {
		await files.load(context);
		const { store, parseData } = context;
		// Keep original IDs and public Markdown for authenticated editing. This
		// server-only file is bundled alongside the DMIT handler, outside dist.
		const source = store
			.values()
			.filter(({ data }) => !data.draft)
			.map(({ id, data, body }) => {
				const locked = Boolean(data.encrypted || data.password);
				return {
					id,
					locked,
					title: data.title,
					category: data.category || "未分類",
					published: new Date(data.published as Date)
						.toISOString()
						.slice(0, 10),
					description: data.description,
					tags: data.tags,
					pinned: data.pinned,
					url: data.permalink
						? "/" + data.permalink + "/"
						: "/posts/" + (data.alias || id) + "/",
					content: locked ? undefined : body,
				};
			});
		mkdirSync("cache", { recursive: true });
		writeFileSync("cache/article-source.json", JSON.stringify(source));
		for (const item of edits as ArticleChange[]) {
			const original = store.get(item.id);
			if (
				original &&
				(original.data.draft ||
					original.data.encrypted ||
					original.data.password)
			) {
				continue;
			}
			if ("deleted" in item) {
				store.delete(item.id);
				continue;
			}
			const { id, content, published, updated, ...meta } = item;
			const data = await parseData({
				id,
				data: {
					...original?.data,
					...meta,
					published: new Date(published),
					updated: new Date(updated!),
				},
			});
			const { html, metadata } = renderOnline(content);
			const stats = readingTime(content);
			const frontmatter = {
				words: stats.words,
				minutes: Math.max(1, Math.round(stats.minutes)),
				excerpt: content.slice(0, 150),
			};
			store.set({
				id,
				data,
				filePath: original?.filePath,
				body: content,
				rendered: { html, metadata: { ...metadata, frontmatter } },
			});
		}
	},
};
