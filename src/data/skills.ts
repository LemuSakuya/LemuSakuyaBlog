import ai from "./ai-skills.json";
import seed from "./skills-seed.json";

export const skillCategories = [
	"ai",
	"frontend",
	"backend",
	"database",
	"tools",
	"other",
] as const;
export const skillLevels = [
	"unstarted",
	"beginner",
	"intermediate",
	"advanced",
	"expert",
] as const;
export type Level = (typeof skillLevels)[number];

interface SkillBase {
	id: string;
	name: string;
	description: string;
	icon: string; // Iconify icon name
	category: (typeof skillCategories)[number];
	level?: Level;
	progress?: number;
	projects?: string[]; // Related project IDs
	certifications?: string[];
	color?: string; // Skill card theme color
}

export type Skill = SkillBase & {
	/**
	 * Skill start month, supports `YYYY-MM` only.
	 * Example: "2022-09"
	 */
	startedAt: string;
	/**
	 * Skill end month (optional), supports `YYYY-MM` only.
	 * If omitted, duration is calculated to current date.
	 */
	endedAt?: string;
};

export const skillsData = [
	...ai.map((item) => ({ ...item, category: "ai", startedAt: "" })),
	...seed,
] as Skill[];

export function experience(skill: Skill, currentMonth: string) {
	const monthNumber = (value: string) => {
		const [year, month] = value.split("-").map(Number);
		return year * 12 + month;
	};
	const months = skill.startedAt
		? monthNumber(skill.endedAt || currentMonth) -
			monthNumber(skill.startedAt)
		: -1;
	const level: Level =
		months < 0
			? "unstarted"
			: months <= 12
				? "beginner"
				: months <= 24
					? "intermediate"
					: months <= 36
						? "advanced"
						: "expert";
	return {
		months: Math.max(0, months),
		level: skill.level ?? level,
		progress:
			skill.progress ?? Math.min(100, Math.max(0, (months / 36) * 100)),
	};
}
