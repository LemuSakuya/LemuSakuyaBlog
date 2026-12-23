import katex from "katex";
import MarkdownIt from "markdown-it";

// The preview, live reader and monthly static build all use the same renderer.
// Online content is Markdown data. Never evaluate MDX, raw HTML or trusted TeX.
const md = new MarkdownIt({ html: false });
md.inline.ruler.before("escape", "math", (state, silent) => {
	const { src, pos } = state;
	if (src[pos] !== "$") {
		return false;
	}
	const delimiter = src[pos + 1] === "$" ? "$$" : "$";
	const start = pos + delimiter.length;
	const end = src.indexOf(delimiter, start);
	if (end <= start || end >= state.posMax) {
		return false;
	}
	const tex = src.slice(start, end);
	if (
		delimiter === "$" &&
		(/^\s|\s$|\n/.test(tex) || /\d/.test(src[end + 1] || ""))
	) {
		return false;
	}
	if (!silent) {
		const token = state.push("math", "math", 0);
		token.content = tex;
		token.markup = delimiter;
	}
	state.pos = end + delimiter.length;
	return true;
});
md.renderer.rules.math = (tokens, i) =>
	katex.renderToString(tokens[i].content, {
		displayMode: tokens[i].markup === "$$",
		trust: false,
		throwOnError: false,
		maxSize: 20,
		maxExpand: 500,
		strict: "ignore",
	});

export function renderOnline(content: string) {
	const headings: { depth: number; slug: string; text: string }[] = [];
	const tokens = md.parse(content, {});
	for (const [i, token] of tokens.entries()) {
		if (token.type === "heading_open") {
			const slug = "section-" + (headings.length + 1);
			token.attrSet("id", slug);
			headings.push({
				depth: Number(token.tag[1]),
				slug,
				text: tokens[i + 1].content,
			});
		}
	}
	return {
		html: md.renderer.render(tokens, md.options, {}),
		metadata: { headings },
	};
}
