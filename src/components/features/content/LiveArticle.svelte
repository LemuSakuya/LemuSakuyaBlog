<script lang="ts">
	import type { ArticleSource } from "../../../data/content";
	import { ApiError } from "../../../data/editor-api";
	import { liveData } from "../../../data/public-content";

	const { id = "", revision = "" }: { id?: string; revision?: string } =
		$props();
	let post = $state<ArticleSource>();
	let notice = $state("");
	let renderer = $state<typeof import("../../../utils/online-markdown")>();
	function showStatic(visible: boolean) {
		const block = document.getElementById("original-article");
		if (block) {
			block.hidden = !visible;
		}
	}
	liveData<{ item?: ArticleSource; unchanged?: boolean }>(
		() =>
			"article&id=" +
			encodeURIComponent(
				id || new URLSearchParams(location.search).get("id") || "",
			) +
			"&revision=" +
			encodeURIComponent(revision),
		(data) => {
			notice = "";
			post = data.item;
			if (post) {
				document.title = post.title;
				void import("../../../utils/online-markdown")
					.then((module) => {
						renderer = module;
					})
					.catch(() => {
						notice = "無法載入文章，請重新整理。";
					});
			}
			showStatic(!!data.unchanged);
		},
		(error) => {
			if (error instanceof ApiError && error.status === 404) {
				post = undefined;
				showStatic(false);
				document.title = "找不到文章";
				notice = "這篇文章已刪除或不存在。";
			} else if (!id && !post) {
				notice = "暫時無法載入文章，請稍後重試。";
			}
		},
	);
</script>

{#if notice || post || !id}
	<article class="card-base px-6 md:px-9 py-7 text-90 mb-4">
		<div
			class="flex gap-3 justify-between items-center mb-5 text-[var(--primary)] text-sm"
		>
			<a href="/knowledge/">← 知識庫</a>
			{#if post}<a
					data-no-swup
					href={"/manage/?kind=articles&id=" +
						encodeURIComponent(post.id)}>編輯文章</a
				>{/if}
		</div>
		{#if notice}<p role="status">{notice}</p>
		{:else if post && renderer}
			<h1 class="font-bold text-3xl mb-3 break-words">{post.title}</h1>
			<div
				class="flex flex-wrap gap-3 text-sm text-50 border-b border-[var(--line-divider)] pb-5 mb-5"
			>
				<time>{post.published}</time><span>{post.category}</span>
				{#each post.tags as tag}<a
						href={"/archive/?tag=" + encodeURIComponent(tag)}
						>#{tag}</a
					>{/each}
			</div>
			<div
				class="custom-md markdown-content prose dark:prose-invert max-w-none break-words"
			>
				{@html renderer.renderOnline(post.content).html}
			</div>
		{:else}<p role="status">正在載入文章…</p>{/if}
	</article>
{/if}
