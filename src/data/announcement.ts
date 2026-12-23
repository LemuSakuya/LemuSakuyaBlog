import type seed from "./announcement-seed.json";

export type AnnouncementData = typeof seed;
export type AnnouncementPayload = {
	announcement: AnnouncementData;
	version: string;
};
