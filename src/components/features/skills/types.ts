import type { Skill } from "../../../data/skills";

export interface SkillCardProps {
	skill: Skill;
	labels: Record<string, string>;
	edit?: () => void;
}
