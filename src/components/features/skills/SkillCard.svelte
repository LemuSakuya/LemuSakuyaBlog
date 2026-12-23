<script lang="ts">
	import Icon from "@iconify/svelte";

	import { experience } from "../../../data/skills";
	import type { SkillCardProps } from "./types";

	const { skill, labels, edit }: SkillCardProps = $props();
	const month = new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 7);
	const stats = $derived(experience(skill, month));
	const unrated = $derived(
		skill.category === "ai" &&
			!skill.startedAt &&
			!skill.level &&
			skill.progress === undefined,
	);
	const duration = $derived(
		[
			stats.months >= 12
				? Math.floor(stats.months / 12) + " " + labels.years
				: "",
			stats.months % 12 ? (stats.months % 12) + " " + labels.months : "",
		]
			.filter(Boolean)
			.join(" "),
	);
	const color = $derived(skill.color || "#3B82F6");
</script>

<article
	class="skill-card group rounded-xl border border-black/10 dark:border-white/10 p-5 transition-colors hover:border-[var(--primary)] min-w-0"
	data-category={skill.category}
>
	<div class="flex items-start gap-3 mb-3">
		<div
			class="badge"
			style:background-color={color + "20"}
			style:color
			aria-hidden="true"
		>
			<Icon icon={skill.icon} width="24" />
			<span>{skill.name.slice(0, 1)}</span>
		</div>
		<div class="flex-1 min-w-0">
			<div class="flex items-start justify-between gap-2">
				<h3
					class="text-lg font-bold text-90 group-hover:text-[var(--primary)] transition-colors break-words min-w-0"
				>
					{skill.name}
				</h3>
				{#if !unrated}<span
						class="shrink-0 px-2 py-0.5 text-xs rounded-md bg-[var(--btn-regular-bg)] text-[var(--primary)] font-medium"
						>{labels[stats.level]}</span
					>{/if}
			</div>
			{#if duration}<p class="text-xs text-50 mt-1">{duration}</p>{/if}
		</div>
	</div>
	<p
		class="text-sm text-black/65 dark:text-white/65 line-clamp-2 min-h-[2.5rem] break-words"
		title={skill.description}
	>
		{skill.description}
	</p>
	{#if !unrated}<div
			class="mt-3 w-full bg-[var(--btn-regular-bg)] rounded-full h-1.5"
			role="meter"
			aria-label={skill.name + " 熟練度"}
			aria-valuenow={Math.round(stats.progress)}
			aria-valuemin="0"
			aria-valuemax="100"
		>
			<div
				class="h-1.5 rounded-full transition-all duration-300"
				style:width={stats.progress + "%"}
				style:background-color={color}
			></div>
		</div>
	{/if}
	{#if edit}
		<button
			type="button"
			onclick={edit}
			class="btn-regular w-full rounded-lg py-2 mt-4 text-sm gap-1.5"
			aria-label={"編輯 " + skill.name}
		>
			<Icon icon="material-symbols:edit-outline" />編輯
		</button>
	{/if}
</article>

<style>
	.badge {
		display: grid;
		place-items: center;
		width: 3rem;
		height: 3rem;
		border-radius: 0.65rem;
		flex: none;
		font-weight: bold;
	}
	.badge span:not(:first-child) {
		display: none;
	}
</style>
