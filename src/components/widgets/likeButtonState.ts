// One server snapshot and one write queue for every heart and article card on the page.
type Snapshot = {
	counts: Record<string, number>;
	remaining: number;
	limit: number;
	resetAt: number;
};
type Listener = (snapshot: Snapshot | null) => void;
const endpoint = "/api/diary?action=likes";
const listeners = new Set<Listener>();
const queue: string[] = [];
let server: Snapshot | null = null;
let reading: AbortController | undefined;
let writing = false;
let poll: ReturnType<typeof setInterval> | undefined;
let flushTimer: ReturnType<typeof setTimeout> | undefined;
let channel: BroadcastChannel | undefined;
let toastTimer: ReturnType<typeof setTimeout> | undefined;

function notify(message: string) {
	let toast = document.getElementById("like-notice");
	if (!toast) {
		toast = document.createElement("div");
		toast.id = "like-notice";
		toast.setAttribute("role", "status");
		document.body.append(toast);
	}
	toast.textContent = message;
	clearTimeout(toastTimer);
	toastTimer = setTimeout(() => toast.remove(), 3000);
}

function publish() {
	let view = server;
	if (server && queue.length) {
		const counts = { ...server.counts };
		for (const key of queue) {
			counts[key] = (counts[key] ?? 0) + 1;
		}
		view = {
			...server,
			counts,
			remaining: server.remaining - queue.length,
		};
	}
	for (const fn of listeners) {
		fn(view);
	}
}

function accept(data: Snapshot) {
	if (
		!data?.counts ||
		!Number.isInteger(data.remaining) ||
		!Number.isInteger(data.resetAt)
	) {
		throw new Error("Invalid likes response");
	}
	server = data;
}

async function refresh() {
	if (reading || writing || queue.length || document.hidden) {
		return;
	}
	const request = new AbortController();
	reading = request;
	const timer = setTimeout(() => request.abort(), 8000);
	try {
		const response = await fetch(endpoint, {
			cache: "no-store",
			signal: request.signal,
		});
		if (!response.ok) {
			return;
		}
		const snapshot = await response.json();
		if (request.signal.aborted) {
			return;
		}
		accept(snapshot);
		publish();
	} catch {
		// Keep the last confirmed values while offline. Poll again when visible.
	} finally {
		clearTimeout(timer);
		if (request === reading) {
			reading = undefined;
		}
	}
}

function schedule() {
	if (writing || flushTimer) {
		return;
	}
	// Coalesce rapid taps to stay within the shared nginx POST rate limit.
	flushTimer = setTimeout(flush, 550);
}

async function flush() {
	clearTimeout(flushTimer);
	flushTimer = undefined;
	if (!server || writing || !queue.length) {
		return;
	}
	writing = true;
	const hits = queue.slice();
	const body = JSON.stringify({
		id: crypto.randomUUID(),
		hits,
		resetAt: server.resetAt,
	});
	let confirmed = false;
	try {
		for (let attempt = 0; attempt < 3; attempt++) {
			if (attempt) {
				await new Promise((resolve) =>
					setTimeout(resolve, attempt * 900),
				);
			}
			try {
				const response = await fetch(endpoint, {
					method: "POST",
					body,
					keepalive: true,
					cache: "no-store",
					headers: { "Content-Type": "application/json" },
					signal: AbortSignal.timeout(8000),
				});
				if (response.status === 429 || response.status >= 500) {
					continue;
				}
				if (!response.ok && response.status !== 409) {
					break;
				}
				accept(await response.json());
				confirmed = true;
				if (response.status === 409) {
					queue.length = 0;
					notify("已到北京时间零点，请重新点赞");
				}
				break;
			} catch {
				// Every retry uses the same batch ID, even if the first response was lost.
			}
		}
	} finally {
		writing = false;
		queue.splice(0, hits.length);
		if (confirmed) {
			queue.splice(server.remaining);
			channel?.postMessage("refresh");
			if (server.remaining === 0) {
				notify(limitMessage(server.limit));
			}
		} else {
			queue.length = 0;
			notify("点赞未能确认，正在重新同步");
			void refresh();
		}
		publish();
		if (queue.length) {
			schedule();
		}
	}
}

function onVisibility() {
	if (document.hidden) {
		void flush();
	} else {
		void refresh();
	}
}

export function watchLikes(listener: Listener) {
	listeners.add(listener);
	if (listeners.size === 1) {
		if (typeof BroadcastChannel !== "undefined") {
			channel = new BroadcastChannel("blog-likes");
			channel.onmessage = refresh;
		}
		document.addEventListener("visibilitychange", onVisibility);
		window.addEventListener("pagehide", flush);
		window.addEventListener("pageshow", refresh);
		window.addEventListener("focus", refresh);
		window.addEventListener("online", refresh);
		poll = setInterval(refresh, 5000);
		void refresh();
	}
	publish();
	return () => {
		listeners.delete(listener);
		if (listeners.size) {
			return;
		}
		clearInterval(poll);
		channel?.close();
		channel = undefined;
		document.removeEventListener("visibilitychange", onVisibility);
		window.removeEventListener("pagehide", flush);
		window.removeEventListener("pageshow", refresh);
		window.removeEventListener("focus", refresh);
		window.removeEventListener("online", refresh);
	};
}

export function limitMessage(limit: number) {
	return `该 IP 今日已赞 ${limit} 次，北京时间零点恢复`;
}

export function like(key: string) {
	if (!server) {
		notify("正在获取点赞数，请稍后再试");
		void refresh();
		return false;
	}
	if (server.remaining <= queue.length) {
		notify(limitMessage(server.limit));
		void refresh();
		return false;
	}
	reading?.abort();
	queue.push(key);
	publish();
	schedule();
	return true;
}
