<script lang="ts">
	import Icon, { addIcon, type IconifyIcon } from "@iconify/svelte";

	import type { Project } from "../../../data/projects";
	import { liveData } from "../../../data/public-content";
	import ProjectCard from "../projects/ProjectCard.svelte";
	import TimelineCard from "../timeline/TimelineCard.svelte";
	import type { TimelineItem } from "../timeline/types";

	type Item = Project | TimelineItem;
	const {
		kind,
		initial,
		tabs,
		icons,
	}: {
		kind: "projects" | "timeline";
		initial: Item[];
		tabs: { value: string; label: string; icon: string }[];
		icons: Record<string, IconifyIcon>;
	} = $props();
	for (const [name, data] of Object.entries(icons)) {
		addIcon(name, data);
	}
	let live = $state<Item[]>();
	let active = $state("all");
	const items = $derived(live ?? initial);
	const matches = (i: Item, key: string) =>
		key === "all" || ("type" in i ? i.type : i.category) === key;
	const filtered = $derived(items.filter((i) => matches(i, active)));
	liveData<{ items: Item[] }>(kind, (data) => {
		live = data.items;
		if (!live.some((i) => matches(i, active))) {
			active = "all";
		}
	});
</script>

<div class="flex flex-wrap gap-2 mb-8" role="group" aria-label="分類">
	{#each tabs as tab}
		{@const count = items.filter((i) => matches(i, tab.value)).length}
		{#if count || kind === "timeline" || tab.value === "all"}
			<button
				data-filter-value={tab.value}
				aria-pressed={active === tab.value}
				onclick={() => (active = tab.value)}
			>
				<Icon icon={tab.icon} width="16" />{tab.label}<small
					>({count})</small
				>
			</button>
		{/if}
	{/each}
</div>
{#if !filtered.length}<p class="text-center text-50 py-8">
		目前沒有符合的內容。
	</p>
{:else if kind === "projects"}
	<div
		id="projects-grid"
		class="grid grid-cols-1 md:grid-cols-2 gap-6 items-start"
	>
		{#each filtered as project (project.id)}
			{#if "techStack" in project}<ProjectCard {project} />{/if}
		{/each}
	</div>
{:else}
	<div id="timeline-list" class="timeline-list">
		{#each filtered as item (item.id)}
			{#if "type" in item}<TimelineCard {item} />{/if}
		{/each}
	</div>
{/if}

<style>
	button {
		display: inline-flex;
		align-items: center;
		gap: 0.38rem;
		padding: 0.5rem 0.85rem;
		background: var(--btn-regular-bg);
		color: var(--btn-content);
		border: 1px solid var(--line-divider);
		border-radius: var(--radius-large);
		font-size: 0.88rem;
		font-weight: 500;
		cursor: pointer;
	}
	button:hover {
		background: var(--btn-regular-bg-hover);
	}
	button[aria-pressed="true"] {
		background: var(--primary);
		color: var(--card-bg);
	}
	small {
		opacity: 0.8;
	}
	.timeline-list {
		position: relative;
	}
	.timeline-list::before {
		content: "";
		position: absolute;
		left: 9px;
		top: 0;
		bottom: 0;
		width: 2px;
		background: var(--line-divider);
	}
</style>
