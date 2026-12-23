<script lang="ts">
	import { onMount, tick } from "svelte";

	import {
		type ArticleSource,
		articleUrl,
		type Kind,
		linkTypes,
		projectTypes,
		type RecordItem,
		statuses,
		timelineTypes,
	} from "../../../data/content";
	import { api, ApiError } from "../../../data/editor-api";
	import type { Project } from "../../../data/projects";
	import type { TimelineItem } from "../timeline/types";

	const names = { articles: "文章", projects: "專案", timeline: "時間線" };
	const routes = {
		articles: "/knowledge/",
		projects: "/projects/",
		timeline: "/timeline/",
	};
	const today = new Date(Date.now() + 8 * 3600_000)
		.toISOString()
		.slice(0, 10);
	const split = (s: string) =>
		s
			.split(/[,，、\n]/)
			.map((i) => i.trim())
			.filter(Boolean);
	let kind = $state<Kind>("articles");
	let ready = $state(false),
		owner = $state(false),
		busy = $state(false),
		dirty = $state(false),
		conflict = $state(false);
	let password = $state(""),
		error = $state(""),
		status = $state(""),
		query = $state(""),
		version = $state("");
	let items = $state<RecordItem[]>([]);
	let category = $state("");
	let tags = $state(""),
		tech = $state(""),
		wins = $state("");
	let preview = $state<string | null>(null);
	let dialog: HTMLDialogElement;
	let editor: HTMLFormElement;
	let draft = $state(blank());
	const name = $derived(names[kind]);
	const subjects = $derived([
		...new Set(
			items
				.map((i) => ("published" in i ? i.category : ""))
				.filter(Boolean),
		),
	]);
	const filtered = $derived(
		items.filter((i) =>
			[i.title, "category" in i && i.category]
				.join(" ")
				.toLowerCase()
				.includes(query.toLowerCase()),
		),
	);
	const published = $derived(items.find((i) => i.id === draft.id));

	function blank() {
		return {
			id: "",
			title: "",
			description: "",
			category: kind === "projects" ? "software" : category,
			content: "",
			published: today,
			type: "education" as TimelineItem["type"],
			startDate: today,
			endDate: "",
			organization: "",
			position: "",
			location: "",
			featured: false,
			color: "#457AC4",
			icon: "",
			links: [] as NonNullable<TimelineItem["links"]>,
			status: "in-progress" as Project["status"],
			visitUrl: "",
			sourceCode: "",
			liveDemo: "",
			image: "",
			showImage: true,
		};
	}
	function discard() {
		return !dirty || window.confirm("尚未儲存的內容將會捨棄，確定繼續？");
	}
	function report(e: unknown) {
		if (e instanceof ApiError && e.status === 401) {
			owner = false;
		}
		if (e instanceof ApiError && e.status === 409) {
			conflict = true;
		}
		error = e instanceof Error ? e.message : "無法連線，請稍後再試。";
	}
	function populate(item?: RecordItem | ArticleSource) {
		draft = { ...blank(), ...$state.snapshot(item) };
		tags = (item && "tags" in item ? item.tags || [] : []).join("，");
		tech = (
			item && "techStack" in item
				? item.techStack
				: item && "skills" in item
					? item.skills || []
					: []
		).join("，");
		wins = (
			item && "achievements" in item ? item.achievements || [] : []
		).join("\n");
		preview = null;
		dirty = false;
		conflict = false;
	}
	async function choose(item?: RecordItem, scroll = true) {
		if (!discard()) {
			return;
		}
		busy = true;
		error = "";
		status = "";
		try {
			if (item && kind === "articles") {
				const data = await api(
					"article-source&id=" + encodeURIComponent(item.id),
				);
				if (data.version !== version) {
					throw new ApiError(409, "清單已更新，請先重新載入。");
				}
				populate(data.item);
			} else {
				populate(item);
			}
			const url = new URL(location.href);
			if (item) {
				url.searchParams.set("id", item.id);
			} else {
				url.searchParams.delete("id");
			}
			history.replaceState(history.state, "", url);
			await tick();
			if (scroll && editor) {
				editor.scrollIntoView({ block: "nearest" });
			}
		} catch (e) {
			report(e);
		} finally {
			busy = false;
		}
	}
	async function load(id?: string) {
		busy = true;
		error = "";
		status = "";
		try {
			const data = await api(kind);
			items = data.items.filter(
				(i: RecordItem) => !("locked" in i && i.locked),
			);
			version = data.version;
			const item = items.find((i) => i.id === id);
			await choose(item, false);
			if (id && !item) {
				error = "這筆內容已刪除或不開放線上編輯。";
			}
		} catch (e) {
			report(e);
		} finally {
			busy = false;
		}
	}
	onMount(() => {
		const params = new URLSearchParams(location.search);
		const tab = params.get("kind");
		if (tab === "projects" || tab === "timeline") {
			kind = tab;
		}
		category = params.get("category") || "";
		void (async () => {
			try {
				owner = Boolean((await api("session")).authenticated);
				if (owner) {
					await load(params.get("id") || "");
				}
			} catch (e) {
				report(e);
			} finally {
				ready = true;
			}
		})();
	});
	async function login(e: SubmitEvent) {
		e.preventDefault();
		busy = true;
		error = "";
		try {
			await api("login", { password });
			owner = true;
			if (!version) {
				await load(
					new URLSearchParams(location.search).get("id") || "",
				);
			}
		} catch (e) {
			report(e);
		} finally {
			busy = false;
			password = "";
		}
	}
	async function logout() {
		if (!discard()) {
			return;
		}
		try {
			busy = true;
			await api("logout", {});
			populate();
			items = [];
			version = "";
			owner = false;
			error = "";
			status = "";
		} catch (e) {
			report(e);
		} finally {
			busy = false;
		}
	}
	function payload() {
		const base = { title: draft.title, description: draft.description };
		if (kind === "articles") {
			return {
				...base,
				category: draft.category,
				published: draft.published,
				tags: split(tags),
				content: draft.content,
			};
		}
		const dates = {
			...base,
			startDate: draft.startDate,
			endDate: draft.endDate || undefined,
			featured: draft.featured,
		};
		if (kind === "projects") {
			return {
				...dates,
				category: draft.category,
				status: draft.status,
				techStack: split(tech),
				tags: split(tags),
				visitUrl: draft.visitUrl,
				liveDemo: draft.liveDemo,
				sourceCode: draft.sourceCode,
				image: draft.image,
				showImage: draft.showImage,
			};
		}
		return {
			...dates,
			type: draft.type,
			location: draft.location,
			position: draft.position,
			organization: draft.organization,
			skills: split(tech),
			achievements: wins
				.split("\n")
				.map((i) => i.trim())
				.filter(Boolean),
			links: draft.links,
			icon: draft.icon || undefined,
			color: draft.color,
		};
	}
	async function save(remove = false) {
		if (busy || !version || conflict) {
			return;
		}
		busy = true;
		error = "";
		status = "";
		try {
			const data = await api((remove ? "delete-" : "save-") + kind, {
				version,
				id: draft.id || undefined,
				item: remove ? undefined : payload(),
			});
			dirty = false;
			query = "";
			version = "";
			populate();
			await load(remove ? undefined : data.id);
			status = remove
				? "已刪除" + name + "。"
				: "已儲存，訪客現在可以看到更新。";
		} catch (e) {
			report(e);
		} finally {
			busy = false;
		}
	}
	async function togglePreview() {
		if (preview !== null) {
			preview = null;
			return;
		}
		try {
			busy = true;
			const { renderOnline } =
				await import("../../../utils/online-markdown");
			preview = renderOnline(draft.content).html;
		} catch (e) {
			report(e);
		} finally {
			busy = false;
		}
	}
	function preventLoss(e: BeforeUnloadEvent) {
		if (dirty) {
			e.preventDefault();
			e.returnValue = true;
		}
	}
</script>

<svelte:window onbeforeunload={preventLoss} />
<section class="card-base p-5 sm:p-8 text-90">
	<header class="flex flex-wrap gap-3 items-center justify-between mb-5">
		<h1
			class="text-2xl sm:text-3xl font-bold border-l-4 border-[var(--primary)] pl-3"
		>
			站主編輯室
		</h1>
		<div class="flex gap-2">
			<a data-no-swup href={routes[kind]} class="control"
				>← 返回{kind === "articles" ? "知識庫" : name}</a
			>
			{#if owner}<button disabled={busy} onclick={logout}>登出</button
				>{/if}
		</div>
	</header>
	{#if !ready}<p role="status">正在確認登入狀態…</p>
	{:else if !owner}
		<form class="login" onsubmit={login}>
			<h2>編輯{name}</h2>
			<label
				>站主密碼<input
					required
					type="password"
					autocomplete="current-password"
					bind:value={password}
					placeholder="請輸入站主密碼"
				/></label
			>
			{#if error}<p role="alert">{error}</p>{/if}
			<button class="primary" disabled={busy}
				>{busy ? "驗證中…" : "登入"}</button
			>
		</form>
	{:else}
		<nav class="flex flex-wrap gap-2 mb-5" aria-label="編輯區">
			{#each Object.entries(names) as [key, label]}
				<a
					data-no-swup
					href={"/manage/?kind=" + key}
					class="control"
					class:primary={kind === key}
					aria-current={kind === key ? "page" : undefined}>{label}</a
				>
			{/each}
			<a class="control" data-no-swup href="/diary/edit/">日記與公告</a>
			<a class="control" data-no-swup href="/skills/">技能展示</a>
		</nav>
		<div class="workspace">
			<aside>
				<button
					class="primary"
					disabled={busy || !version}
					onclick={() => choose()}>＋ 新增{name}</button
				>
				<input
					type="search"
					aria-label={"搜尋" + name}
					placeholder={"搜尋" + name + "…"}
					bind:value={query}
				/>
				<div class="items">
					{#each filtered as item (item.id)}
						<button
							disabled={busy}
							class:chosen={item.id === draft.id}
							onclick={() => choose(item)}
						>
							<span>{item.title}</span>
							<small
								>{"published" in item
									? item.category
									: item.startDate}</small
							>
						</button>
					{:else}<small>沒有符合的內容</small>{/each}
				</div>
			</aside>
			<form
				bind:this={editor}
				onsubmit={(e) => {
					e.preventDefault();
					void save();
				}}
				oninput={() => {
					dirty = true;
					status = "";
				}}
			>
				<div class="flex items-center justify-between gap-2">
					<h2>{draft.id ? "編輯" : "新增"}{name}</h2>
					{#if published && "published" in published}<a
							href={articleUrl(published)}
							target="_blank"
							rel="noopener noreferrer"
							class="text-sm text-[var(--primary)]">閱讀原文 ↗</a
						>{/if}
				</div>
				<fieldset disabled={busy || !version}>
					<label
						>標題<input
							required
							maxlength="200"
							bind:value={draft.title}
						/></label
					>
					<div class="pair">
						{#if kind === "articles"}
							<label
								>主題<input
									required
									maxlength="100"
									list="subjects"
									bind:value={draft.category}
									placeholder="選取或輸入新主題"
								/></label
							>
							<datalist id="subjects"
								>{#each subjects as subject}<option
										value={subject}
									></option>{/each}</datalist
							>
							<label
								>發布日期<input
									type="date"
									required
									bind:value={draft.published}
								/></label
							>
						{:else if kind === "projects"}
							<label
								>分類<select bind:value={draft.category}
									>{#each Object.entries(projectTypes) as [key, label]}<option
											value={key}>{label}</option
										>{/each}</select
								></label
							>
							<label
								>狀態<select bind:value={draft.status}
									>{#each Object.entries(statuses) as [key, label]}<option
											value={key}>{label}</option
										>{/each}</select
								></label
							>
						{:else}
							<label
								>類型<select bind:value={draft.type}
									>{#each Object.entries(timelineTypes) as [key, label]}<option
											value={key}>{label}</option
										>{/each}</select
								></label
							>
							<label
								>地點<input
									maxlength="200"
									bind:value={draft.location}
								/></label
							>
							<label
								>機構<input
									maxlength="200"
									bind:value={draft.organization}
								/></label
							>
							<label
								>職位<input
									maxlength="200"
									bind:value={draft.position}
								/></label
							>
						{/if}
					</div>
					{#if kind !== "articles"}
						<div class="pair">
							<label
								>開始日期<input
									required
									type="date"
									bind:value={draft.startDate}
								/></label
							>
							<label
								>結束日期（選填）<input
									min={draft.startDate}
									type="date"
									bind:value={draft.endDate}
								/></label
							>
						</div>
					{/if}
					<label
						>{kind === "articles" ? "摘要" : "介紹"}<textarea
							maxlength="5000"
							rows={kind === "articles" ? 2 : 4}
							bind:value={draft.description}
						></textarea></label
					>
					{#if kind !== "timeline"}<label
							>標籤<input
								placeholder="以逗號分隔"
								bind:value={tags}
							/></label
						>{/if}
					{#if kind === "articles"}
						<div class="flex justify-between items-center">
							<label for="body">正文 · Markdown</label>
							<button type="button" onclick={togglePreview}
								>{preview === null
									? "預覽"
									: "回到編輯"}</button
							>
						</div>
						{#if preview === null}
							<textarea
								id="body"
								required
								class="body"
								rows="16"
								maxlength="400000"
								bind:value={draft.content}
								placeholder="在這裡撰寫文章…"
							></textarea>
						{:else}
							<div
								class="preview custom-md prose dark:prose-invert max-w-none"
							>
								{@html preview}
							</div>
						{/if}
					{:else}
						<label
							>{kind === "projects" ? "技術棧" : "技能"}<input
								placeholder="以逗號分隔"
								bind:value={tech}
							/></label
						>
						{#if kind === "projects"}
							<label
								>封面圖片<input
									bind:value={draft.image}
									placeholder="https://… 或站內路徑"
								/></label
							>
							{#if draft.image}<label class="check"
									><input
										type="checkbox"
										bind:checked={draft.showImage}
									/>顯示封面</label
								>{/if}
							<label
								>網站連結<input
									bind:value={draft.visitUrl}
								/></label
							>
							<label
								>展示連結<input
									bind:value={draft.liveDemo}
								/></label
							>
							<label
								>原始碼連結<input
									bind:value={draft.sourceCode}
								/></label
							>
						{:else}
							<label
								>成果<textarea
									rows="3"
									bind:value={wins}
									placeholder="每行一項"
								></textarea></label
							>
							<div class="pair">
								<label
									>Iconify 圖示<input
										bind:value={draft.icon}
										placeholder="依類型自動選擇"
									/></label
								>
								<label
									>顏色<input
										type="color"
										bind:value={draft.color}
									/></label
								>
							</div>
							{#each draft.links as link, i}
								<div class="links">
									<label
										>名稱<input
											required
											bind:value={link.name}
										/></label
									>
									<label
										>網址<input
											required
											bind:value={link.url}
										/></label
									>
									<label
										>用途<select bind:value={link.type}
											>{#each Object.entries(linkTypes) as [key, label]}<option
													value={key}>{label}</option
												>{/each}</select
										></label
									>
									<button
										type="button"
										onclick={() => {
											draft.links.splice(i, 1);
											dirty = true;
										}}>移除</button
									>
								</div>
							{/each}
							<button
								type="button"
								disabled={draft.links.length >= 12}
								onclick={() => {
									draft.links.push({
										name: "",
										url: "",
										type: "website",
									});
									dirty = true;
								}}>＋ 新增連結</button
							>
						{/if}
						<label class="check"
							><input
								type="checkbox"
								bind:checked={draft.featured}
							/>精選</label
						>
					{/if}
				</fieldset>
				<div class="actions">
					{#if error}<p role="alert">{error}</p>{/if}
					{#if status}<p role="status">{status}</p>{/if}
					<div class="flex flex-wrap items-center gap-2 justify-end">
						{#if draft.id}<button
								class="danger mr-auto"
								type="button"
								disabled={busy || conflict}
								onclick={() => dialog.showModal()}>刪除</button
							>{/if}
						{#if conflict || !version}
							<button
								type="button"
								disabled={busy}
								onclick={() => {
									if (discard()) {
										dirty = false;
										void load(draft.id);
									}
								}}>重新載入</button
							>
						{:else}
							{#if dirty}<small>尚未儲存</small>{/if}
							<button class="primary" disabled={busy}
								>{busy ? "處理中…" : "儲存並發布"}</button
							>
						{/if}
					</div>
				</div>
			</form>
		</div>
	{/if}
</section>
<dialog bind:this={dialog} aria-labelledby="confirm-title">
	<h2 id="confirm-title">刪除{name}</h2>
	<p class="my-4">
		確定刪除「{published?.title}」？訪客將無法再從本站閱讀這筆內容。
	</p>
	<div class="flex gap-2 justify-end">
		<button onclick={() => dialog.close()}>取消</button>
		<button
			class="danger"
			onclick={() => {
				dialog.close();
				void save(true);
			}}>確認刪除</button
		>
	</div>
</dialog>

<style>
	section {
		overflow: visible;
	}
	h2 {
		font-size: 1.2rem;
		font-weight: 700;
	}
	form,
	fieldset,
	aside,
	.pair,
	.links,
	label {
		display: grid;
		min-width: 0;
		gap: 0.9rem;
	}
	.workspace {
		display: grid;
		grid-template-columns: minmax(12rem, 1fr) minmax(0, 2.6fr);
		align-items: start;
		gap: 1.5rem;
	}
	.login {
		max-width: 24rem;
		margin: 2rem auto;
	}
	aside {
		position: sticky;
		top: 6rem;
		gap: 0.65rem;
	}
	.items {
		max-height: 55dvh;
		overflow: auto;
		overscroll-behavior: contain;
	}
	.items button {
		display: grid;
		text-align: left;
		width: 100%;
		gap: 0.2rem;
		overflow-wrap: anywhere;
		justify-content: start;
		background: transparent;
	}
	.items button.chosen {
		background: var(--btn-regular-bg);
		color: var(--primary);
	}
	small {
		font-size: 0.8rem;
		opacity: 0.72;
	}
	.pair {
		grid-template-columns: repeat(2, minmax(0, 1fr));
	}
	.links {
		grid-template-columns: 1fr 2fr 6rem auto;
		align-items: end;
	}
	label {
		font-size: 0.88rem;
		font-weight: 600;
		gap: 0.35rem;
	}
	.check {
		display: flex;
		align-items: center;
		gap: 0.5rem;
	}
	.check input {
		accent-color: var(--primary);
		height: 1rem;
		width: 1rem;
	}
	input:not([type="checkbox"]),
	textarea,
	select,
	.preview {
		border-radius: 0.7rem;
		padding: 0.55rem 0.8rem;
		border: 1px solid var(--line-divider);
		background: var(--btn-regular-bg);
		min-width: 0;
		width: 100%;
		font-weight: 400;
		min-height: 2.6rem;
		font-size: 0.95rem;
	}
	.body {
		font:
			0.95rem/1.7 ui-monospace,
			monospace;
		resize: vertical;
		tab-size: 4;
	}
	.preview {
		background: var(--card-bg);
		min-height: 10rem;
		overflow: auto;
		overflow-wrap: anywhere;
	}
	.control,
	button {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		border-radius: 0.7rem;
		background: var(--btn-regular-bg);
		color: var(--btn-content);
		padding: 0.55rem 0.9rem;
		cursor: pointer;
		font-weight: 600;
		font-size: 0.9rem;
	}
	button:hover,
	.control:hover,
	.items button:hover {
		background: var(--btn-regular-bg-hover);
	}
	button:disabled {
		opacity: 0.55;
		cursor: wait;
	}
	.primary,
	.primary:hover {
		background: var(--primary);
		color: var(--card-bg);
	}
	.danger,
	.danger:hover {
		background: #d2475f1a;
		color: #c83e52;
	}
	[role="alert"] {
		color: #c83e52;
	}
	.actions {
		position: sticky;
		bottom: 0;
		padding: 0.85rem 0;
		background: var(--card-bg);
		border-top: 1px solid var(--line-divider);
	}
	.actions p {
		margin-bottom: 0.5rem;
		font-size: 0.9rem;
	}
	dialog {
		margin: auto;
		width: min(92vw, 26rem);
		background: var(--card-bg);
		color: inherit;
		border-radius: var(--radius-large);
		padding: 1.5rem;
		overflow-wrap: anywhere;
	}
	dialog::backdrop {
		background: #17101b80;
		backdrop-filter: blur(4px);
	}
	:global(.dark) dialog {
		color: white;
	}
	:global(.dark) .danger,
	:global(.dark) [role="alert"] {
		color: #ffa2ad;
	}
	:global(.dark) fieldset {
		color-scheme: dark;
	}
	:focus-visible {
		outline: 2px solid var(--primary);
	}
	@media (max-width: 800px) {
		.workspace {
			grid-template-columns: minmax(0, 1fr);
		}
		aside {
			position: static;
		}
		.items {
			max-height: 10rem;
		}
		.links {
			grid-template-columns: 1fr 1fr;
		}
	}
	@media (max-width: 500px) {
		.pair {
			grid-template-columns: 1fr;
		}
	}
</style>
