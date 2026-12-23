import { z } from "astro/zod";

// Keep online edits as data. Never interpolate fields into source files or paths.
const text = (max) => z.string().trim().max(max);
const required = (max) => text(max).min(1);
const date = z.iso.date();
const link = text(2048).refine(
	(s) =>
		!s ||
		(!/[\\\s\x00-\x1f]/.test(s) &&
			(/^\/(?!\/)/.test(s) ||
				(/^https?:\/\//i.test(s) && URL.canParse(s)))),
);
const labels = z.array(required(80)).max(40).default([]);
const heading = required(200).regex(/^[^<>]+$/);
const common = {
	title: heading,
	description: text(5000).default(""),
};
const dated = {
	...common,
	startDate: date,
	endDate: z.union([date, z.literal("")]).optional(),
	featured: z.boolean().default(false),
};
const project = z.object({
	...dated,
	category: z.enum(["web", "mobile", "desktop", "software", "other"]),
	status: z.enum(["completed", "in-progress", "planned"]),
	techStack: labels,
	tags: labels,
	image: link.default(""),
	showImage: z.boolean().optional(),
	visitUrl: link.optional(),
	liveDemo: link.optional(),
	sourceCode: link.optional(),
});
const event = z.object({
	...dated,
	type: z.enum(["education", "work", "project", "achievement"]),
	organization: text(200).optional(),
	position: text(200).optional(),
	location: text(200).optional(),
	skills: labels,
	achievements: z.array(required(1000)).max(40).optional(),
	links: z
		.array(
			z.object({
				name: required(100),
				url: link.refine(Boolean),
				type: z.enum(["website", "certificate", "project", "other"]),
			}),
		)
		.max(12)
		.optional(),
	icon: text(100)
		.regex(/^[a-z0-9-]+:[a-z0-9-]+$/)
		.optional(),
	color: text(7)
		.regex(/^#[a-f0-9]{6}$/i)
		.optional(),
});
const article = z.object({
	...common,
	description: text(5000)
		.regex(/^[^<>]*$/)
		.default(""),
	published: date,
	category: required(100).regex(/^[^<>]+$/),
	tags: labels.refine((values) => values.every((v) => !/[<>]/.test(v))),
	content: z
		.string()
		.max(400000)
		.refine((s) => Boolean(s.trim())),
});
const ordered = ({ startDate, endDate }) => !endDate || startDate <= endDate;
export const fields = {
	articles: article,
	projects: project.refine(ordered),
	timeline: event.refine(ordered),
};
const id = required(512)
	.regex(/^[\p{L}\p{M}\p{N}_.-]+(?:\/[\p{L}\p{M}\p{N}_.-]+)*$/u)
	.refine((s) => !s.split("/").some((p) => p === "." || p === ".."));
const unique = (schema) =>
	z
		.array(schema)
		.max(10000)
		.refine(
			(values) => new Set(values.map((v) => v.id)).size === values.length,
		);
export const snapshotSchema = z
	.object({
		articles: unique(
			z.union([
				z.object({ id, deleted: z.literal(true) }).strict(),
				article
					.extend({ id, revision: z.uuid(), updated: date })
					.strict(),
			]),
		),
		projects: unique(project.extend({ id }).strict().refine(ordered)),
		timeline: unique(event.extend({ id }).strict().refine(ordered)),
	})
	.strict();
