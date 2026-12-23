<script lang="ts">
	import { type Article, articleUrl } from "../../../data/content";

	const { items }: { items: Article[] } = $props();
</script>

<div class="space-y-4" id="library-posts">
	{#each items as item (item.id)}
		<article class="card-base px-6 md:px-9 py-6 text-90">
			<h2 class="font-bold text-2xl sm:text-3xl mb-3 break-words">
				<a class="hover:text-[var(--primary)]" href={articleUrl(item)}
					>{item.title}</a
				>
			</h2>
			<div class="flex flex-wrap items-center gap-3 text-sm text-50">
				<time>{item.published}</time>
				<span>{item.category}</span>
				{#if item.locked}密碼保護{/if}
			</div>
			{#if item.description}<p class="text-75 my-3 break-words">
					{item.description}
				</p>{/if}
			<div class="flex flex-wrap gap-2 mt-3">
				{#each item.tags as tag}<a
						href={"/archive/?tag=" + encodeURIComponent(tag)}
						class="btn-regular px-2 py-1 rounded-lg text-xs"
						>{tag}</a
					>{/each}
			</div>
		</article>
	{:else}<p class="card-base p-6 text-75">目前沒有文章。</p>{/each}
</div>
