import { diaryApi } from "./diary";

export class ApiError extends Error {
	status: number;
	constructor(status: number, message: string) {
		super(message);
		this.status = status;
	}
}

export async function api(action: string, body?: unknown) {
	const upload = body instanceof File;
	const res = await fetch(
		diaryApi + "?action=" + action,
		body === undefined
			? { cache: "no-store" }
			: {
					method: "POST",
					cache: "no-store",
					headers: {
						"Content-Type": upload
							? "application/octet-stream"
							: "application/json",
					},
					body: upload ? body : JSON.stringify(body),
				},
	);
	const data = await res.json().catch(() => ({}));
	if (!res.ok) {
		throw new ApiError(
			res.status,
			data.error || "服務暫時無法使用，請稍後重試。",
		);
	}
	return data;
}
