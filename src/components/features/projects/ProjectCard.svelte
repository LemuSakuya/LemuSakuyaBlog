<script lang="ts">
	import Icon from "@iconify/svelte";

	import I18nKey from "../../../i18n/i18nKey";
	import { i18n } from "../../../i18n/translation";
	import type { ProjectCardProps } from "./types";
	const { project, maxTechStack = 4 }: ProjectCardProps = $props();
	const statuses = {
		completed: i18n(I18nKey.projectsCompleted),
		"in-progress": i18n(I18nKey.projectsInProgress),
		planned: i18n(I18nKey.projectsPlanned),
	};
	const links = $derived(
		[
			{
				url: project.visitUrl,
				icon: "material-symbols:open-in-new",
				name: i18n(I18nKey.projectsVisit),
			},
			{
				url: project.liveDemo,
				icon: "material-symbols:language",
				name: i18n(I18nKey.projectsDemo),
			},
			{
				url: project.sourceCode,
				icon: "mdi:github",
				name: i18n(I18nKey.projectsSource),
			},
		].filter((link) => link.url),
	);
</script>

<article
	class="project-card group relative rounded-xl border border-black/10 dark:border-white/10 overflow-hidden transition-all duration-300 hover:shadow-xl hover:-translate-y-1"
	data-category={project.category}
>
	{#if project.showImage !== false && project.image}
		<img
			class="w-full aspect-video object-cover"
			alt={project.title}
			src={project.image}
			loading="lazy"
		/>
	{/if}
	<div class="p-5">
		<div class="flex items-center gap-2 mb-3 text-[var(--primary)]">
			<h3
				class="text-lg font-bold text-90 break-words min-w-0 group-hover:text-[var(--primary)]"
			>
				{project.title}
			</h3>
			{#if project.featured}<Icon
					icon="material-symbols:star-rounded"
					class="shrink-0"
				/>{/if}
			<span class="ml-auto shrink-0 chip">{statuses[project.status]}</span
			>
		</div>
		<p
			class="text-sm text-black/65 dark:text-white/65 mb-4 whitespace-pre-wrap break-words"
		>
			{project.description}
		</p>
		<div class="flex flex-wrap gap-2 mb-4">
			{#each project.techStack.slice(0, maxTechStack) as tech}<span
					class="chip">{tech}</span
				>{/each}
			{#if project.techStack.length > maxTechStack}<span
					class="chip"
					title={project.techStack.slice(maxTechStack).join(", ")}
					>+{project.techStack.length - maxTechStack}</span
				>{/if}
		</div>
		{#if links.length}
			<div class="flex gap-2 flex-wrap">
				{#each links as link}
					<a
						class="btn-regular flex-auto flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-sm"
						href={link.url}
						target="_blank"
						rel="noopener noreferrer"
					>
						<Icon icon={link.icon} width="16" />{link.name}
					</a>
				{/each}
			</div>
		{/if}
	</div>
</article>

<style>
	.chip {
		border-radius: 0.4rem;
		background: var(--btn-regular-bg);
		color: var(--primary);
		padding: 0.25rem 0.55rem;
		font-size: 0.8rem;
		overflow-wrap: anywhere;
	}
</style>
