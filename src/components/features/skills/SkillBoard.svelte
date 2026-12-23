<script lang="ts">
	import Icon, { addIcon, type IconifyIcon } from "@iconify/svelte";
	import { onMount, tick } from "svelte";

	import { api, ApiError } from "../../../data/editor-api";
	import {
		experience,
		type Skill,
		skillCategories,
		skillLevels,
		skillsData,
	} from "../../../data/skills";
	import SkillCard from "./SkillCard.svelte";

	const {
		labels,
		bundled,
	}: {
		labels: Record<string, string>;
		bundled: Record<string, IconifyIcon>;
	} = $props();
	for (const [name, data] of Object.entries(bundled)) {
		addIcon(name, data);
	}
	const icons = {
		all: "apps",
		ai: "neurology",
		frontend: "web",
		backend: "dns",
		database: "storage",
		tools: "build",
		other: "widgets",
	};
	type Category = Skill["category"] | "all";
	type Snapshot = { skills: Skill[]; version: string };
	let items = $state<Skill[]>([]);
	let version = $state("");
	let category = $state<Category>("all");
	let loading = $state(true);
	let editing = $state(false);
	let busy = $state(false);
	let password = $state("");
	let notice = $state("");
	let error = $state("");
	let dialog: HTMLDialogElement;
	let stage = $state<"login" | "edit" | "delete">("login");
	let draft = $state<Skill>(blank());
	let resume = $state(false);
	let conflict = $state(false);
	const currentMonth = new Date(Date.now() + 8 * 3600_000)
		.toISOString()
		.slice(0, 7);
	const auto = $derived(
		experience(
			{ ...draft, level: undefined, progress: undefined },
			currentMonth,
		),
	);
	const filtered = $derived(
		items.filter((s) => category === "all" || s.category === category),
	);
	const counts = $derived.by(() => {
		const sum = {
			all: items.length,
			ai: 0,
			frontend: 0,
			backend: 0,
			database: 0,
			tools: 0,
			other: 0,
		};
		for (const skill of items) {
			sum[skill.category]++;
		}
		return sum;
	});

	function blank(): Skill {
		return {
			id: "",
			name: "",
			description: "",
			category: category === "all" ? "frontend" : category,
			startedAt: "",
			icon: "material-symbols:code",
			color: "#9075BB",
		};
	}

	function apply(data: Snapshot) {
		if (!Array.isArray(data.skills) || !data.version) {
			throw Error("無法載入技能資料。");
		}
		items = data.skills;
		version = data.version;
	}

	let readId = 0;
	async function refresh() {
		const id = ++readId;
		try {
			const data = await api("skills");
			if (id === readId) {
				apply(data);
				notice = "";
			}
		} catch {
			if (id === readId && !version) {
				items = skillsData;
				notice = "暫時無法連線，目前顯示備用資料。";
			}
		} finally {
			loading = false;
		}
	}

	onMount(() => {
		void refresh();
		const visible = () => {
			if (!document.hidden && !editing && !busy && !dialog.open) {
				void refresh();
			}
		};
		document.addEventListener("visibilitychange", visible);
		window.addEventListener("pageshow", visible);
		return () => {
			readId++;
			document.removeEventListener("visibilitychange", visible);
			window.removeEventListener("pageshow", visible);
		};
	});

	async function show(stageName: typeof stage) {
		error = "";
		password = "";
		stage = stageName;
		await tick();
		if (!dialog.open) {
			dialog.showModal();
		}
		dialog
			.querySelector<HTMLInputElement>("input")
			?.focus({ preventScroll: true });
	}

	function close() {
		password = "";
		error = "";
		resume = false;
		conflict = false;
		dialog.close();
	}

	async function begin() {
		busy = true;
		notice = "";
		readId++;
		try {
			if ((await api("session")).authenticated) {
				apply(await api("skills"));
				editing = true;
			} else {
				await show("login");
			}
		} catch {
			notice = "無法連線至站主服務，請稍後再試。";
		} finally {
			busy = false;
		}
	}

	async function login(event: SubmitEvent) {
		event.preventDefault();
		busy = true;
		error = "";
		try {
			await api("login", { password });
			password = "";
			if (resume) {
				resume = false;
				await show("edit");
			} else {
				apply(await api("skills"));
				close();
			}
			editing = true;
		} catch (err) {
			error = err instanceof Error ? err.message : "請重新登入。";
		} finally {
			password = "";
			busy = false;
		}
	}

	async function logout() {
		busy = true;
		try {
			await api("logout", {});
			editing = false;
			notice = "已登出站主帳號。";
		} catch {
			notice = "未能登出，請重試。";
		} finally {
			busy = false;
		}
	}

	function edit(skill?: Skill) {
		draft = skill ? { ...skill } : blank();
		notice = "";
		void show("edit");
	}

	async function save(remove = false) {
		if (busy || conflict) {
			return;
		}
		busy = true;
		error = "";
		try {
			const result = await api(remove ? "delete-skill" : "save-skill", {
				version,
				id: draft.id || undefined,
				skill: remove ? undefined : draft,
			});
			apply(result);
			if (category !== "all" && !remove) {
				category = draft.category;
			}
			if (remove && !filtered.length) {
				category = "all";
			}
			notice = remove ? "已刪除技能。" : "已儲存並更新技能展示。";
			close();
		} catch (err) {
			if (err instanceof ApiError && err.status === 401) {
				editing = false;
				resume = true;
				await show("login");
				error = "登入已過期，重新登入後可繼續編輯。";
			} else {
				conflict = err instanceof ApiError && err.status === 409;
				error =
					err instanceof Error
						? err.message
						: "儲存失敗，請再試一次。";
			}
		} finally {
			busy = false;
		}
	}

	async function reload() {
		if (!window.confirm("捨棄這次修改並載入最新資料？")) {
			return;
		}
		busy = true;
		try {
			apply(await api("skills"));
			close();
		} catch {
			error = "載入失敗，請重試。";
		} finally {
			busy = false;
		}
	}
</script>

<section class="card-base px-5 sm:px-9 py-6 w-full text-90">
	<header class="flex flex-wrap gap-4 items-center justify-between mb-7">
		<div class="pl-4 relative">
			<h1
				class="text-3xl sm:text-4xl font-bold text-90 mb-2 before:w-1 before:h-8 before:rounded-md before:bg-[var(--primary)] before:absolute before:top-1 before:left-0"
			>
				{labels.title}
			</h1>
			<p class="text-black/65 dark:text-white/65">{labels.subtitle}</p>
		</div>
		<div class="flex flex-wrap items-center gap-2">
			{#if editing}
				<button class="primary" onclick={() => edit()} disabled={busy}
					><Icon
						icon="material-symbols:add-rounded"
					/>新增技能</button
				>
				<button
					class="control"
					onclick={() => {
						editing = false;
						notice = "";
					}}
					disabled={busy}>完成編輯</button
				>
				<button class="control" onclick={logout} disabled={busy}
					>登出</button
				>
			{:else}
				<button
					class="control"
					onclick={begin}
					disabled={busy || loading}
					><Icon
						icon="material-symbols:edit-outline"
					/>編輯技能</button
				>
			{/if}
		</div>
	</header>

	{#if notice}<p role="status" class="notice">{notice}</p>{/if}
	{#if loading}
		<p
			class="text-black/65 dark:text-white/65 py-8 text-center"
			role="status"
		>
			載入技能中…
		</p>
	{:else}
		<div
			class="flex flex-wrap gap-2 mb-7"
			aria-label="技能分類"
			role="group"
		>
			{#each ["all" as const, ...skillCategories] as tab}
				<button
					class="control tab"
					aria-pressed={category === tab}
					onclick={() => (category = tab)}
				>
					<Icon icon={"material-symbols:" + icons[tab]} />{labels[
						tab
					]}
					<span class="opacity-75 text-xs">({counts[tab]})</span>
				</button>
			{/each}
		</div>
		<div id="skills-grid">
			{#each filtered as skill (skill.id)}
				<SkillCard
					{skill}
					{labels}
					edit={editing ? () => edit(skill) : undefined}
				/>
			{:else}
				<p class="text-black/65 dark:text-white/65 py-8">
					這個分類還沒有技能。
				</p>
			{/each}
		</div>
	{/if}
</section>

<dialog
	bind:this={dialog}
	aria-labelledby="skill-dialog-title"
	class:small={stage !== "edit"}
	oncancel={(e) => {
		e.preventDefault();
		if (!busy) {
			close();
		}
	}}
>
	{#if stage === "login"}
		<form onsubmit={login}>
			<h2 id="skill-dialog-title">站主身分驗證</h2>
			<label
				>站主密碼<input
					autocomplete="current-password"
					required
					type="password"
					bind:value={password}
					placeholder="請輸入站主密碼"
				/></label
			>
			{#if error}<p class="error" role="alert">{error}</p>{/if}
			<div class="actions">
				<button
					type="button"
					class="control"
					onclick={close}
					disabled={busy}>取消</button
				>
				<button class="primary" disabled={busy}
					>{busy ? "驗證中…" : "登入"}</button
				>
			</div>
		</form>
	{:else if stage === "delete"}
		<h2 id="skill-dialog-title">刪除技能</h2>
		<p>確定刪除「{draft.name}」？刪除後無法復原。</p>
		{#if error}<p class="error" role="alert">{error}</p>{/if}
		<div class="actions">
			<button
				class="control"
				onclick={() => {
					stage = "edit";
					error = "";
				}}
				disabled={busy}>返回</button
			>
			{#if conflict}<button
					class="primary"
					onclick={reload}
					disabled={busy}>載入最新資料</button
				>
			{:else}<button
					class="danger"
					onclick={() => save(true)}
					disabled={busy}>確認刪除</button
				>{/if}
		</div>
	{:else}
		<form
			onsubmit={(e) => {
				e.preventDefault();
				void save();
			}}
		>
			<h2 id="skill-dialog-title">
				{draft.id ? "編輯技能" : "新增技能"}
			</h2>
			<fieldset disabled={busy}>
				<div class="pair">
					<label
						>技能名稱<input
							required
							maxlength="80"
							bind:value={draft.name}
							placeholder="例如 Python"
						/></label
					>
					<label
						>分類<select bind:value={draft.category}
							>{#each skillCategories as cat}<option value={cat}
									>{labels[cat]}</option
								>{/each}</select
						></label
					>
				</div>
				<label
					>介紹<textarea
						rows="3"
						maxlength="1000"
						bind:value={draft.description}
						placeholder="記下你的使用經驗與擅長的內容"
					></textarea></label
				>
				<div class="pair">
					<label
						>開始月份<input
							type="month"
							placeholder="YYYY-MM"
							bind:value={draft.startedAt}
						/></label
					>
					<label
						>結束月份（留空表示至今）<input
							type="month"
							min={draft.startedAt || undefined}
							placeholder="YYYY-MM"
							bind:value={draft.endedAt}
						/></label
					>
				</div>
				<div class="pair">
					<label
						>技能等級<select bind:value={draft.level}>
							<option value={undefined}
								>自動（{labels[auto.level]}）</option
							>
							{#each skillLevels as level}<option value={level}
									>{labels[level]}</option
								>{/each}
						</select></label
					>
					<label
						>熟練度（%）<input
							type="number"
							min="0"
							max="100"
							placeholder={"自動 · " +
								Math.round(auto.progress) +
								"%"}
							bind:value={draft.progress}
						/></label
					>
				</div>
				<div class="icon-row">
					<label
						>Iconify 圖示<input
							required
							maxlength="100"
							pattern="[a-z0-9\-]+:[a-z0-9\-]+"
							bind:value={draft.icon}
							placeholder="logos:python"
						/></label
					>
					<label
						>顏色<input
							type="color"
							bind:value={draft.color}
						/></label
					>
					<span
						class="preview"
						style:color={draft.color}
						style:background-color={draft.color + "20"}
					>
						{#if /^[a-z0-9-]+:[a-z0-9-]+$/.test(draft.icon)}<Icon
								icon={draft.icon}
								width="26"
							/>{/if}
					</span>
				</div>
			</fieldset>
			{#if error}<p class="error" role="alert">{error}</p>{/if}
			<div class="actions">
				{#if draft.id && !conflict}<button
						type="button"
						class="danger mr-auto"
						onclick={() => {
							stage = "delete";
							error = "";
						}}
						disabled={busy}>刪除</button
					>{/if}
				<button
					type="button"
					class="control"
					onclick={close}
					disabled={busy}>取消</button
				>
				{#if conflict}<button
						type="button"
						class="primary"
						onclick={reload}
						disabled={busy}>載入最新資料</button
					>
				{:else}<button type="submit" class="primary" disabled={busy}
						>{busy ? "儲存中…" : "儲存技能"}</button
					>{/if}
			</div>
		</form>
	{/if}
</dialog>

<style>
	#skills-grid {
		display: grid;
		gap: 1.5rem;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 19rem), 1fr));
	}
	button {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: 0.4rem;
		padding: 0.55rem 0.95rem;
		min-height: 2.5rem;
		border-radius: 0.75rem;
		font-size: 0.9rem;
		font-weight: 600;
		cursor: pointer;
		transition: background 0.2s;
	}
	button:disabled {
		opacity: 0.6;
		cursor: wait;
	}
	.control {
		background: var(--btn-regular-bg);
		color: var(--btn-content);
		border: 1px solid var(--line-divider);
	}
	.control:hover {
		background: var(--btn-regular-bg-hover);
	}
	.primary,
	.tab[aria-pressed="true"] {
		background: var(--primary);
		color: var(--card-bg);
	}
	.primary:hover {
		filter: brightness(1.07);
	}
	.tab {
		border-radius: var(--radius-large);
	}
	.danger {
		background: rgb(223 70 85 / 0.12);
		color: #c5354b;
	}
	:global(.dark) .danger {
		color: #ff9da9;
	}
	.notice,
	.error {
		font-size: 0.9rem;
		margin: 0.75rem 0;
	}
	.error {
		color: #c5354b;
	}
	:global(.dark) .error {
		color: #ffa2a2;
	}
	dialog {
		margin: auto;
		padding: 1.6rem;
		width: min(36rem, 94vw);
		max-height: 90dvh;
		border-radius: var(--radius-large);
		background: var(--card-bg);
		color: rgb(0 0 0 / 87%);
		box-shadow: 0 15px 80px #0003;
	}
	:global(.dark) dialog {
		color: rgb(255 255 255 / 90%);
	}
	dialog.small {
		width: min(25rem, 92vw);
	}
	dialog::backdrop {
		background: rgb(19 13 23 / 0.48);
		backdrop-filter: blur(4px);
	}
	dialog h2 {
		font-size: 1.4rem;
		font-weight: 700;
		margin-bottom: 1.1rem;
	}
	fieldset,
	label {
		display: grid;
		min-width: 0;
		gap: 0.8rem;
	}
	label {
		font-size: 0.87rem;
		font-weight: 600;
		gap: 0.3rem;
	}
	.pair,
	.icon-row {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 0.9rem;
	}
	.icon-row {
		grid-template-columns: minmax(0, 1fr) 4rem 2.6rem;
		align-items: end;
	}
	.preview {
		display: grid;
		place-items: center;
		height: 2.6rem;
		border-radius: 0.7rem;
	}
	input,
	select,
	textarea {
		border: 1px solid var(--line-divider);
		background: var(--btn-regular-bg);
		color: inherit;
		font: inherit;
		font-weight: 400;
		min-height: 2.6rem;
		min-width: 0;
		width: 100%;
		border-radius: 0.65rem;
		padding: 0.5rem 0.7rem;
	}
	input[type="color"] {
		padding: 0.25rem;
		cursor: pointer;
	}
	:global(.dark) input,
	:global(.dark) select,
	:global(.dark) textarea {
		color-scheme: dark;
	}
	button:focus-visible,
	input:focus,
	select:focus,
	textarea:focus {
		outline: 2px solid var(--primary);
		outline-offset: 1px;
	}
	.actions {
		display: flex;
		align-items: center;
		justify-content: flex-end;
		gap: 0.6rem;
		margin-top: 1.25rem;
		flex-wrap: wrap;
	}
	@media (max-width: 550px) {
		dialog {
			padding: 1.15rem;
		}
		.pair {
			grid-template-columns: minmax(0, 1fr);
		}
		.tab {
			padding: 0.48rem 0.75rem;
			font-size: 0.85rem;
		}
		.actions {
			position: sticky;
			bottom: -1.15rem;
			background: var(--card-bg);
			padding: 0.9rem 0;
		}
	}
</style>
