// The little Markdown agents write in a map's sentences, as DOM nodes: never HTML, so nothing in a text can add markup.
// Bold, italic, struck and code; list items, headings and fenced code on lines of their own. Anything else stays text.

type Kind = "strong" | "em" | "s" | "code";
type Token = string | { kind: Kind; inside: Token[] };

// Bold may touch a letter on either side ("**점수(score)**는"). A single * may not follow one, so "2*3*4" stays.
const INLINE =
	/\\([\\`*~])|`([^`]+)`|(?:(?<!\d)|(?!\*\*\d))\*\*(?=\S)(.+?)(?<=\S)\*\*(?!\*)|~~(?=\S)(.+?)(?<=\S)~~|(?<![\p{L}\p{N}*])\*(?=[^\s*])([^*]+?)(?<=\S)\*(?![A-Za-z0-9*])/gu;

function parse(text: string): Token[] {
	const out: Token[] = [];
	let from = 0;
	for (const m of text.matchAll(INLINE)) {
		if (m.index > from) out.push(text.slice(from, m.index));
		from = m.index + m[0].length;
		const [, escaped, code, bold, struck, italic] = m;
		if (escaped !== undefined) out.push(escaped);
		else if (code !== undefined) out.push({ kind: "code", inside: [code] });
		else if (bold !== undefined) out.push({ kind: "strong", inside: parse(bold) });
		else if (struck !== undefined) out.push({ kind: "s", inside: parse(struck) });
		else if (italic !== undefined) out.push({ kind: "em", inside: parse(italic) });
	}
	if (from < text.length) out.push(text.slice(from));
	return out;
}

const nodes = (tokens: Token[]): (Node | string)[] =>
	tokens.map((token) => {
		if (typeof token === "string") return token;
		const e = document.createElement(token.kind);
		e.append(...nodes(token.inside));
		return e;
	});
const words = (tokens: Token[]): string => tokens.map((t) => (typeof t === "string" ? t : words(t.inside))).join("");

/** One line's marks: for headings, buttons and labels. */
export const inline = (text: string) => nodes(parse(text));

/** The text without its marks, for where only plain text goes. */
export const plain = (text: string) => words(parse(text));

/** A whole text, lines and all. Its element keeps line breaks (`white-space: pre-wrap`). */
export function markdown(text: string): (Node | string)[] {
	const out: (Node | string)[] = [];
	/** Whether the last line was plain text: a block breaks the line by itself. */
	let open = false;
	const block = (cls: string, ...kids: (Node | string)[]) => {
		const e = document.createElement("span");
		e.className = cls;
		e.append(...kids);
		out.push(e);
		open = false;
	};
	const lines = text.split(/\r?\n/);
	for (let i = 0; i < lines.length; i++) {
		const line = lines[i]!;
		if (/^\s*```/.test(line)) {
			const end = lines.findIndex((l, j) => j > i && /^\s*```\s*$/.test(l));
			if (end > 0) {
				const code = document.createElement("code");
				code.textContent = lines.slice(i + 1, end).join("\n");
				block("um-fence", code);
				i = end;
				continue;
			}
		}
		const head = /^#{1,6}\s+(.+)$/.exec(line);
		const item = /^(\s*)(?:[-*+]|(\d+[.)]))\s+(.+)$/.exec(line);
		if (head) block("um-head", ...inline(head[1]!));
		else if (item) {
			block("um-item", `${item[2] ?? "•"} `, ...inline(item[3]!));
			if (item[1]) (out.at(-1) as HTMLElement).classList.add("um-deep");
		} else {
			if (open) out.push("\n");
			out.push(...inline(line));
			open = true;
		}
	}
	return out;
}
