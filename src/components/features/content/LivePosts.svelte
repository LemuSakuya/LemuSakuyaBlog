<script lang="ts">
	import type { Article, Catalog } from "../../../data/content";
	import { liveData } from "../../../data/public-content";
	import ArticleList from "./ArticleList.svelte";

	const {
		category,
		page: initialPage = 1,
		size = 0,
		built,
		children,
	}: {
		category?: string;
		page?: number;
		size?: number;
		built: string[];
		children: import("svelte").Snippet;
	} = $props();
	let items = $state<Article[] | null>(null);
	let count = $state(0);
	let page = $state(1);
	liveData<Catalog>("articles", (data) => {
		page = initialPage;
		if (size) {
			const requested = Number(
				new URLSearchParams(location.search).get("page"),
			);
			if (Number.isSafeInteger(requested) && requested > 0) {
				page = requested;
			}
		}
		const all = category
			? data.items.filter((i) => i.category === category)
			: data.items;
		if (size) {
			page = Math.min(page, Math.max(1, Math.ceil(all.length / size)));
		}
		const selected = size ? all.slice((page - 1) * size, page * size) : all;
		const byId = new Set(built);
		const changed =
			selected.length !== built.length ||
			selected.some((i) => !byId.has(i.id + ":" + (i.revision || "")));
		// Keep the rich static cards when the server agrees with the build.
		items = changed ? selected : null;
		count = all.length;
	});
</script>

{#if items}
	{#if category}
		<div class="card-base px-6 py-5 mb-4">
			<a href="/knowledge/" class="text-sm text-[var(--primary)]"
				>← 全部知識庫</a
			>
			<h1 class="text-2xl font-bold text-90 mt-2">
				{category}
				<small class="text-sm font-normal">{count} 篇文章</small>
			</h1>
		</div>
	{/if}
	<ArticleList {items} />
	{#if size && count > size}
		<nav
			aria-label="文章分頁"
			class="flex gap-2 flex-wrap justify-center mt-5"
		>
			{#each Array(Math.ceil(count / size)) as _, i}
				<a
					aria-current={page === i + 1 ? "page" : undefined}
					class="btn-regular px-3 py-2 rounded-xl"
					href={i === 0 ? "/posts/" : "/posts/?page=" + (i + 1)}
					data-no-swup>{i + 1}</a
				>
			{/each}
		</nav>
	{/if}
{:else}
	{@render children()}
{/if}
