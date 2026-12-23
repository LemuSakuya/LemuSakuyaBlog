// Astro dev enforces trailingSlash before the local API plugin runs.
export const diaryApi = import.meta.env.DEV ? "/api/diary/" : "/api/diary";

export interface DiaryItem {
	id: number | string;
	title?: string;
	content: string;
	date: string;
	images?: string[];
	location?: string;
	mood?: string;
	tags?: string[];
	link?: string;
}
