// Only import this module from Astro frontmatter. Ship the selected glyphs, not the whole catalog.
import { icons } from "@iconify-json/material-symbols";

export function materialIcon(name: string) {
	const icon = icons.icons[icons.aliases?.[name]?.parent || name];
	if (!icon) {
		throw Error("Missing icon: " + name);
	}
	return { width: 24, height: 24, ...icon };
}
export function materialIcons(names: string[]) {
	return Object.fromEntries(
		names.map((name) => ["material-symbols:" + name, materialIcon(name)]),
	);
}
