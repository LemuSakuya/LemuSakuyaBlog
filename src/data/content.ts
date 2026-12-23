import type { TimelineItem } from "../components/features/timeline/types";
import type { Project } from "./projects";

export type Kind = "articles" | "projects" | "timeline";
export type Article = {
	id: string;
	title: string;
	category: string;
	tags: string[];
	description: string;
	published: string;
	updated?: string;
	revision?: string;
	locked?: boolean;
	url?: string;
	pinned?: boolean;
};
export type ArticleSource = Article & { content: string };
export type ArticleChange = ArticleSource | { id: string; deleted: true };
export type RecordItem = Article | Project | TimelineItem;
export type Catalog = { items: Article[]; version: string; deleted: string[] };
export const projectTypes = {
	web: "網站",
	mobile: "行動應用",
	desktop: "桌面應用",
	software: "軟體",
	other: "其他",
};
export const statuses = {
	completed: "已完成",
	"in-progress": "進行中",
	planned: "規劃中",
};
export const timelineTypes = {
	education: "教育",
	work: "工作",
	project: "專案",
	achievement: "成就",
};
export const linkTypes = {
	website: "網站",
	certificate: "證書",
	project: "專案",
	other: "其他",
};
export function articleUrl(item: Article) {
	return item.url || "/knowledge/read/?id=" + encodeURIComponent(item.id);
}
