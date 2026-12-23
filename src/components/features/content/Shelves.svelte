<script lang="ts">
	import type { Snippet } from "svelte";

	import type { Article, Catalog } from "../../../data/content";
	import { liveData } from "../../../data/public-content";
	import ArticleList from "./ArticleList.svelte";

	type Shelf = {
		name: string;
		heading: string;
		slug: string;
		icon: string;
		count: number;
		title: string;
	};
	const {
		initial,
		folder,
		chevron,
		children,
	}: {
		initial: Shelf[];
		folder: string;
		chevron: string;
		children: Snippet;
	} = $props();
	let shelves = $state<Shelf[]>();
	const libraries = $derived(shelves ?? initial);
	const count = $derived(
		libraries.reduce((total, lib) => total + lib.count, 0),
	);
	let category = $state("");
	let selected = $state<Article[]>([]);
	liveData<Catalog>("articles", ({ items }) => {
		category = new URLSearchParams(location.search).get("category") || "";
		selected = items.filter((i) => i.category === category);
		const groups = new Map<string, Shelf>();
		for (const { category: name, title } of items) {
			const current = groups.get(name);
			if (current) {
				current.count++;
			} else {
				const existing = initial.find((lib) => lib.name === name);
				groups.set(name, {
					name,
					heading: existing?.heading || name,
					slug: existing?.slug || "",
					icon: existing?.icon || folder,
					count: 1,
					title,
				});
			}
		}
		shelves = [...groups.values()].sort(
			(a, b) => b.count - a.count || a.name.localeCompare(b.name),
		);
	});
</script>

<section class="card-base px-5 py-6 sm:px-8 sm:py-8 mb-4">
	<header class="flex flex-wrap items-center gap-3" class:mb-6={!category}>
		<h1
			class="text-2xl sm:text-3xl font-bold text-90 border-l-4 border-[var(--primary)] pl-3 break-words"
		>
			{category || "知識庫"}
		</h1>
		<span class="ml-auto text-sm text-black/65 dark:text-white/65"
			>{category
				? selected.length + " 篇文章"
				: libraries.length + " 個主題 · " + count + " 篇文章"}</span
		>
		{@render children()}
	</header>
	{#if !category}
		<div class="shelves">
			{#each libraries as shelf (shelf.name)}
				<a
					href={shelf.slug
						? "/knowledge/" + shelf.slug + "/"
						: "/knowledge/?category=" +
							encodeURIComponent(shelf.name)}
					class="shelf"
					data-library={shelf.slug || shelf.name}
				>
					<div class="flex items-center gap-3 min-w-0">
						<div class="symbol">
							<svg
								viewBox="0 0 24 24"
								width="24"
								height="24"
								aria-hidden="true">{@html shelf.icon}</svg
							>
						</div>
						<div class="min-w-0">
							<h2 class="text-90 text-lg font-bold break-words">
								{shelf.heading}
							</h2>
							{#if shelf.heading !== shelf.name}<p
									class="text-black/65 dark:text-white/65 text-xs mt-0.5"
								>
									{shelf.name}
								</p>{/if}
						</div>
					</div>
					<div
						class="flex items-center gap-2 text-sm text-black/65 dark:text-white/65 mt-4"
					>
						<span
							class="text-[var(--primary)] font-semibold flex-shrink-0"
							>{shelf.count} 篇</span
						>
						<span class="truncate">{shelf.title}</span>
						<svg
							class="shrink-0 ml-auto text-[var(--primary)]"
							viewBox="0 0 24 24"
							width="20"
							height="20"
							aria-hidden="true">{@html chevron}</svg
						>
					</div>
				</a>
			{/each}
		</div>
	{/if}
</section>
{#if category}<ArticleList items={selected} />{/if}

<style>
	.shelves {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 17rem), 1fr));
		gap: 1rem;
	}
	.shelf {
		display: flex;
		flex-direction: column;
		justify-content: space-between;
		min-width: 0;
		border: 1px solid var(--line-divider);
		border-radius: 1rem;
		padding: 1.15rem;
		transition:
			background 0.2s,
			border-color 0.2s;
	}
	.shelf:hover,
	.shelf:focus-visible {
		background: color-mix(in srgb, var(--primary) 5%, transparent);
		border-color: var(--primary);
	}
	.symbol {
		display: grid;
		place-items: center;
		flex: none;
		width: 2.9rem;
		height: 2.9rem;
		border-radius: 0.85rem;
		background: var(--btn-regular-bg);
		color: var(--primary);
	}
</style>
