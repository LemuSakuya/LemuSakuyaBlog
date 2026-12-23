import { onMount } from "svelte";

import type { Catalog } from "./content";
import { api } from "./editor-api";

// Swup can restore a cached page and the browser can revive one from bfcache.
// Re-read on return and ignore slow responses from an earlier visit.
export function liveData<T>(
	action: string | (() => string),
	apply: (value: T) => void,
	fail?: (error: unknown) => void,
) {
	onMount(() => {
		let generation = 0;
		async function refresh() {
			if (document.hidden) {
				return;
			}
			const request = ++generation;
			try {
				const value = await api(
					typeof action === "string" ? action : action(),
				);
				if (request === generation) {
					apply(value);
					if (action === "articles") updateCounters(value);
				}
			} catch (error) {
				if (request === generation) {
					fail?.(error);
				}
			}
		}
		void refresh();
		const restored = (e: PageTransitionEvent) => {
			if (e.persisted) {
				void refresh();
			}
		};
		document.addEventListener("visibilitychange", refresh);
		window.addEventListener("pageshow", restored);
		return () => {
			generation++;
			document.removeEventListener("visibilitychange", refresh);
			window.removeEventListener("pageshow", restored);
		};
	});
}

function updateCounters({ items }: Catalog) {
	const counts = {
		"post-count": items.length,
		"category-count": new Set(items.map((i) => i.category)).size,
		"tag-count": new Set(items.flatMap((i) => i.tags)).size,
	};
	for (const [key, value] of Object.entries(counts)) {
		for (const el of document.querySelectorAll(
			'[data-stat-id="' + key + '"]',
		)) {
			el.textContent = String(value);
		}
	}
	const categories = new Map<string, number>();
	for (const item of items) {
		categories.set(item.category, (categories.get(item.category) || 0) + 1);
	}
	for (const el of document.querySelectorAll<HTMLElement>(
		"#category-bar a[data-category-name]",
	)) {
		const key = el.dataset.categoryName;
		const value = el.querySelector("span");
		if (!key || !value) {
			continue;
		}
		const total =
			key === "__archive__" ? items.length : categories.get(key) || 0;
		value.textContent = String(total);
		el.style.display = total ? "" : "none";
	}
}
