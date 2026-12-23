// Draws a map into one element. No inline <style> or style attributes (the page's CSP refuses them): an adopted
// stylesheet and CSSOM only. Every text goes in as text, never as HTML.
import type { MapData, MapEdge, MapNode, MapSpec, Pipeline } from "./contract.ts";
import { factory } from "./factory.ts";
import { hand } from "./font.ts";
import { layout } from "./layout.ts";
import { inline, markdown, plain } from "./markdown.ts";
import { questKey, RECAP } from "./rules.ts";
import { css } from "./style.ts";
import { en } from "./words.ts";

let lettered: Promise<unknown> | undefined;
/** Adds the handwriting face once per page. Without it the headings keep the page's face. */
function letter() {
	if (lettered) return lettered;
	const face = new FontFace(
		"Um Hand",
		Uint8Array.from(atob(hand), (c) => c.charCodeAt(0)),
		{ weight: "700" },
	);
	document.fonts.add(face);
	lettered = face.load().catch(() => {
		lettered = undefined;
	});
	return lettered;
}

export type Io = {
	change(set: Record<string, unknown>): Promise<void>;
	send(value: Record<string, unknown>): Promise<void>;
	/** Who answers in the conversation, as the page names it. Pi when unset. */
	agent?: string;
	/** The host takes a send only right after the person's own click (Deepwork's view): every send starts in a click
	 * handler before any await, and Ctrl+Enter moves to the send button instead of pressing it. */
	clickToSend?: boolean;
	/** The address that opens this map in a browser tab of its own. Unset: no ↗. */
	tabHref?: string;
	/** What the learner looks at now, each time it changes. Never what they are writing. */
	looking?(at: Looking): void;
};
/** `on`: a concept, a link (`from-to`) or `recap`; `about` names it. `lab`, `factory`: what runs there now. */
export type Looking = {
	on: string;
	about: string;
	lab?: { variant: string; step?: number; steps?: number; temperature?: number };
	factory?: { station: string; temperature?: number };
};
export type Engine = { update(spec: MapSpec, data: MapData, pipeline?: Pipeline | null): void; destroy(): void };
type Comment = { on: string; quote: string; before: string; text: string; at: number };

type Attrs = Record<string, unknown>;
function el<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Attrs = {}, ...kids: (Node | string)[]) {
	const e = document.createElement(tag);
	for (const [k, v] of Object.entries(attrs)) {
		if (k.startsWith("on")) (e as unknown as Attrs)[k] = v;
		else if (k === "css") e.style.cssText = String(v);
		else e.setAttribute(k, String(v));
	}
	e.append(...kids);
	return e;
}
function svg(tag: string, attrs: Attrs = {}, ...kids: (Node | string)[]) {
	const e = document.createElementNS("http://www.w3.org/2000/svg", tag);
	for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
	e.append(...kids);
	return e;
}
const pct = (x: number) => `${(x * 100).toFixed(x < 0.0995 ? 1 : 0)}%`;
const bars = (items: { label: string; value: number }[]) =>
	el(
		"div",
		{},
		...items.map((b) => {
			const fill = el("i", { css: `width:${b.value * 100}%` });
			return el(
				"div",
				{ class: "um-bar" },
				el("span", {}, b.label),
				el("div", {}, fill),
				el("span", {}, pct(b.value)),
			);
		}),
	);

let uid = 0;

export function mount(host: HTMLElement, io: Io): Engine {
	let alive = true;
	// titles are laid out by their width: again once the handwriting is here
	void letter().then(() => {
		if (!alive || drawn === "") return;
		drawMap();
		paint();
	});
	const sheet = new CSSStyleSheet();
	sheet.replaceSync(css);
	document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
	const highlight = `um-${++uid}`;
	const marks = new CSSStyleSheet();
	marks.replaceSync(`::highlight(${highlight}){background-color:light-dark(#fbe3a6,#66501a)}`);
	document.adoptedStyleSheets = [...document.adoptedStyleSheets, marks];

	// The page speaks the map's language: Korean for a map with Hangul in it, English for any other.
	let korean = navigator.language.startsWith("ko");
	const t = (words: string, ...values: (string | number)[]) => {
		let i = 0;
		return (korean ? words : (en[words] ?? words))
			.replace(/\bPi\b/g, io.agent ?? "Pi")
			.replace(/\{\}/g, () => String(values[i++]));
	};
	let spec: MapSpec = { title: "", nodes: [], edges: [] };
	let data: MapData = {};
	let pipeline: Pipeline | null = null;
	let closeFactory: (() => void) | undefined;
	let drawn = "";
	let sel = "";
	let cursor = "";
	const timers = new Set<ReturnType<typeof setTimeout>>();
	const stop = () => {
		for (const t of timers) clearTimeout(t);
		timers.clear();
	};
	const later = (ms: number, run: () => void) => {
		const t = setTimeout(() => {
			timers.delete(t);
			run();
		}, ms);
		timers.add(t);
	};
	const marksOf = new Map<string, SVGElement>();
	/** A link's line, drawn apart from its "?". */
	const linesOf = new Map<string, SVGElement>();

	let trying: Looking["lab"];
	let running: Looking["factory"];
	const look = () => {
		if (sel) io.looking?.({ on: sel, about: name(sel), lab: trying, factory: running });
	};

	const heading = el("h1");
	const out = el("a", { class: "um-out", target: "_blank", rel: "noopener" });
	out.append(svg("svg", { viewBox: "0 0 20 20", "aria-hidden": "true" }, svg("path", { d: "M4 16L16 4M7 4H16V13" })));
	if (io.tabHref) out.href = io.tabHref;
	else out.hidden = true;
	const progress = el("div", { class: "um-mute" });
	const mapbox = el("div", { class: "um-map" });
	const detail = el("section", { class: "um-detail" });
	const pop = el("button", { class: "um-pri um-pop" }, t("코멘트 달기"));
	const quote = el("div", { class: "um-quote" });
	const input = el("textarea", { "aria-label": t("코멘트"), placeholder: t("무엇이 궁금하거나 헷갈리나요?") });
	const status = el("div", { class: "um-mute" });
	const sendComment = el("button", { class: "um-pri" }, t("Pi에게 보내기"));
	const cancel = el("button", {}, t("취소"));
	const form = el(
		"div",
		{ class: "um-form", role: "dialog" },
		quote,
		input,
		el("div", { class: "um-row" }, sendComment, cancel),
		status,
	);
	const relabel = () => {
		pop.textContent = t("코멘트 달기");
		input.placeholder = t("무엇이 궁금하거나 헷갈리나요?");
		input.setAttribute("aria-label", t("코멘트"));
		sendComment.textContent = t("Pi에게 보내기");
		cancel.textContent = t("취소");
		out.title = t("새 탭에서 열기");
		out.setAttribute("aria-label", out.title);
	};
	pop.hidden = true;
	form.hidden = true;
	const root = el(
		"div",
		{ class: "um" },
		el("main", {}, el("header", {}, heading, progress, out), mapbox, detail),
		pop,
		form,
	);
	host.append(root);

	const node = (id: string) => spec.nodes.find((n) => n.id === id);
	const edgeId = (e: MapEdge) => `${e.from}-${e.to}`;
	const edge = (id: string) => spec.edges.find((e) => edgeId(e) === id);
	const name = (id: string) => {
		const e = edge(id);
		return id === RECAP
			? t("전체 과정")
			: e
				? `${node(e.from)?.title} → ${node(e.to)?.title}`
				: (node(id)?.title ?? id);
	};
	type Verdict = {
		level: "gap" | "explained" | "applied";
		note: string;
		quote?: string;
		explain?: string;
		question?: string;
	};
	const verdict = (id: string) => data[`v:${id}`] as Verdict | undefined;
	// Only the agent's verdict on their own words counts as understood; a passed quiz is a first step.
	const done = (id: string) => ["explained", "applied"].includes(verdict(id)?.level ?? "");
	const tried = (id: string) => data[`ok:${id}`] === true;
	const LEVEL = { gap: "빈틈 있음", explained: "설명 확인됨", applied: "적용 확인됨" };
	const save = (set: Record<string, unknown>) =>
		io.change(set).catch((error: Error) => {
			progress.textContent = t("저장하지 못했어요. {}", error.message);
		});
	/** What each note's box held when it was drawn or saved: anything else in it is still unsaved. */
	const stored = new WeakMap<HTMLTextAreaElement, string>();
	/** A box for the learner's own words, kept as `note:<key>`. */
	function noteBox(key: string, label: string, placeholder = label) {
		const box = el("textarea", { "aria-label": label, placeholder, "data-note": key });
		box.value = String(data[`note:${key}`] ?? "");
		stored.set(box, box.value);
		box.onchange = () => {
			stored.set(box, box.value);
			void save({ [`note:${key}`]: box.value });
		};
		return box;
	}
	/** Runs `redraw`, and puts back what someone was typing in a box it drew again, with their cursor. */
	function keepDrafts(redraw: () => void) {
		const boxes = () => [...detail.querySelectorAll<HTMLTextAreaElement>("textarea[data-note]")];
		const before = boxes().map((box) => ({
			box,
			text: box.value,
			unsaved: box.value !== stored.get(box),
			focused: document.activeElement === box,
			from: box.selectionStart,
			to: box.selectionEnd,
		}));
		redraw();
		const after = boxes();
		for (const { box: old, text, unsaved, focused, from, to } of before) {
			const box = after.find((b) => b.dataset.note === old.dataset.note);
			if (!box || box === old) continue;
			if (unsaved) {
				// the browser tells of a change only for what was typed in this very box
				box.value = text;
				box.onchange?.(new Event("change"));
			}
			if (focused) {
				box.focus({ preventScroll: true });
				box.setSelectionRange(from, to);
			}
		}
	}
	const reveal = () => detail.scrollIntoView({ block: "start" });

	async function ask(value: Record<string, unknown>, out: HTMLElement, button: HTMLButtonElement) {
		button.disabled = true;
		out.textContent = t("보내는 중…");
		delete out.dataset.sent;
		try {
			await io.send(value);
			out.dataset.sent = "yes";
			out.textContent = t("보냈어요. 대화창에서 Pi의 답을 확인하세요.");
		} catch (error) {
			out.textContent = t("보내지 못했어요. {}", (error as Error).message);
		}
		button.disabled = false;
	}

	function explain(id: string, label: string) {
		const box = noteBox(id, label);
		const out = el("div", { class: "um-mute" });
		const button = el(
			"button",
			{
				onclick: () => {
					if (!box.value.trim()) {
						out.textContent = t("먼저 한 문장이라도 적어 주세요.");
						return;
					}
					void ask(
						{ type: "check-understanding", id, about: name(id), myExplanation: box.value.trim() },
						out,
						button,
					);
				},
			},
			t("Pi에게 확인받기"),
		);
		return el("div", {}, box, el("div", { class: "um-row" }, button), out);
	}

	/** Where Pi thinks they are stuck: their words, the guess, a question to settle it, and the explanation. */
	function quest(id: string, v: Verdict) {
		const out = el("div", { class: "um-mute" });
		const missing = el("div");
		const row = el("div", { class: "um-row" });
		const card = el(
			"div",
			{ class: "um-task um-quest" },
			el("b", {}, t("여기서 막힌 것 같아요")),
			...(v.quote ? [el("p", { class: "um-mute" }, t("내가 한 말")), el("p", { class: "um-said" }, v.quote)] : []),
			el("p", { class: "um-mute" }, t("Pi의 짐작")),
			el("p", { class: "um-text" }, ...markdown(v.note)),
		);
		if (v.question) {
			const box = noteBox(questKey(id, v.question), plain(v.question), t("편하게 답해 보세요. 틀려도 괜찮아요"));
			const answer = el("button", { class: "um-pri" }, t("Pi에게 보내기"));
			answer.onclick = () => {
				const said = box.value.trim();
				if (!said) {
					out.textContent = t("먼저 답을 적어 주세요.");
					return;
				}
				void ask(
					{ type: "quest", id, about: name(id), guess: v.note, question: v.question, myExplanation: said },
					out,
					answer,
				);
			};
			card.append(el("p", { class: "um-asks um-text" }, ...markdown(v.question)), box);
			row.append(answer);
		}
		if (v.explain) {
			const show = el("button", {}, t("설명 보기"));
			show.onclick = () => {
				show.remove();
				missing.replaceChildren(el("div", { class: "um-lab um-text" }, ...markdown(v.explain!)));
			};
			row.append(show);
		}
		const no = el("button", {}, t("그런 뜻 아니었어요"));
		no.onclick = async () => {
			await ask({ type: "not-what-i-meant", id, about: name(id), guess: v.note, quote: v.quote ?? "" }, out, no);
			if (!out.dataset.sent) return;
			void save({ [`v:${id}`]: null, ...(v.question && { [`note:${questKey(id, v.question)}`]: null }) });
		};
		row.append(no);
		card.append(missing, row, out);
		return card;
	}

	/** Concepts of earlier maps they asked to see: until then, or a verdict, only the question shows. */
	const seen = new Set<string>();
	const hides = (id: string) => !!node(id)?.memory && !verdict(id) && !seen.has(id);
	/** A concept they learned before: they recall it first, then see it and what they said then. */
	function recall(n: MapNode, from: NonNullable<MapNode["memory"]>) {
		const box = noteBox(`${n.id}-M`, plain(from.ask), t("기억나는 만큼만 적어 보세요. 틀려도 괜찮아요"));
		const out = el("div", { class: "um-mute" });
		const then = el(
			"div",
			{ class: "um-then" },
			...(from.words
				? [el("p", { class: "um-mute" }, t("그때 내가 한 말")), el("p", { class: "um-said" }, from.words)]
				: []),
		);
		const send = el("button", { class: "um-pri" }, t("Pi에게 보내기"));
		send.onclick = () => {
			const said = box.value.trim();
			if (!said) {
				out.textContent = t("먼저 답을 적어 주세요.");
				return;
			}
			void ask({ type: "recall", id: n.id, about: n.title, question: from.ask, myExplanation: said }, out, send);
		};
		const show = el("button", { class: "um-peek" }, t("설명 보기"));
		show.onclick = () => {
			seen.add(n.id);
			cover();
		};
		const days = Math.max(0, Math.floor((Date.now() - from.at) / 86_400_000));
		return el(
			"div",
			{ class: "um-task um-recall" },
			el("b", {}, t("전에 배운 거예요. 기억나나요?")),
			el(
				"p",
				{ class: "um-mute" },
				days ? t("{}일 전, ‘{}’에서", days, from.topic) : t("오늘, ‘{}’에서", from.topic),
			),
			el("p", { class: "um-asks um-text" }, ...markdown(from.ask)),
			box,
			el("div", { class: "um-row" }, send, show),
			out,
			then,
		);
	}
	/** Hides or shows what would give a recall away. */
	function cover() {
		const card = detail.querySelector(".um-recall");
		if (!card) return;
		const hidden = hides(sel);
		for (const e of [...detail.children] as HTMLElement[])
			if (e !== card && !e.matches(".um-now,.um-now + .um-mute,.um-comments")) e.hidden = hidden;
		card.querySelector<HTMLElement>(".um-peek")!.hidden = !hidden;
		card.querySelector<HTMLElement>(".um-then")!.hidden = hidden;
	}

	type Change = { before: string; guess: string; after: string; at: number };
	const changes = (id: string) => (Array.isArray(data[`h:${id}`]) ? (data[`h:${id}`] as Change[]) : []);
	const change = (c: Change, about?: string) =>
		el(
			"div",
			{ class: "um-change" },
			el("p", {}, el("s", {}, c.before)),
			el("p", {}, el("mark", {}, c.after)),
			...(about ? [el("small", {}, about)] : []),
		);

	function practice(n: MapNode) {
		return el(
			"div",
			{},
			el("h3", {}, t("실습: 직접 써먹기")),
			...(n.practice ?? []).map((p, i) => {
				const key = `${n.id}_p${i}`;
				const box = noteBox(key, plain(p.title), t("해 본 결과나 생각을 적어 주세요"));
				const out = el("div", { class: "um-mute" });
				const button = el(
					"button",
					{
						onclick: () => {
							if (!box.value.trim()) {
								out.textContent = t("먼저 답을 적어 주세요.");
								return;
							}
							void ask(
								{ type: "practice", id: n.id, about: n.title, task: p.task, myExplanation: box.value.trim() },
								out,
								button,
							);
						},
					},
					t("Pi에게 확인받기"),
				);
				return el(
					"div",
					{ class: "um-task" },
					el("b", {}, ...inline(p.title)),
					el("p", { class: "um-text" }, ...markdown(p.task)),
					box,
					el("div", { class: "um-row" }, button),
					out,
				);
			}),
		);
	}

	// ── the map: a notebook page ──
	type Parts = { ring?: SVGElement; hl?: SVGElement; tick?: SVGElement; line?: SVGElement };
	const parts = new Map<string, Parts>();
	let picture = svg("svg");

	const pen = document.createElement("canvas").getContext("2d")!;
	const measure = (text: string, size: number) => {
		pen.font = `700 ${size}px "Um Hand", system-ui, sans-serif`;
		return pen.measureText(text).width * 1.02;
	};

	/** The quest mark: a highlighted "!" that waits where Pi thinks they are stuck. */
	const bang = (x: number, y: number) =>
		svg(
			"g",
			{ class: "um-bang", "aria-hidden": "true" },
			svg("circle", { class: "um-glow", cx: x, cy: y, r: 17 }),
			svg("path", { d: `M${x - 11} ${y - 12}L${x + 12} ${y - 14}L${x + 11} ${y + 12}L${x - 12} ${y + 11}Z` }),
			svg("text", { x, y: y + 6 }, "!"),
		);

	function drawMap() {
		marksOf.clear();
		linesOf.clear();
		parts.clear();
		const plan = layout(spec, measure);
		picture = svg("svg", {
			viewBox: `0 0 ${plan.width} ${plan.height}`,
			role: "group",
			"aria-label": t("개념 지도"),
		});
		const arrow = `um-arrow-${uid}`;
		picture.append(
			svg(
				"defs",
				{},
				svg(
					"marker",
					{
						id: arrow,
						viewBox: "0 0 8 8",
						refX: 6,
						refY: 4,
						markerWidth: 9,
						markerHeight: 9,
						markerUnits: "userSpaceOnUse",
						orient: "auto",
					},
					svg("path", { d: "M1 0.5L7 4L1 7.5" }),
				),
			),
		);
		const press = (g: SVGElement, id: string) => {
			g.addEventListener("click", () => open(id));
			g.addEventListener("keydown", (e) => {
				const key = (e as KeyboardEvent).key;
				if (key === "Enter" || key === " ") {
					e.preventDefault();
					open(id);
				}
			});
			marksOf.set(id, g);
			picture.append(g);
		};
		// every line first, so none runs over a "?"
		for (const e of spec.edges) {
			const id = edgeId(e);
			const line = svg("path", { class: "um-line", d: plan.edges.get(id)!.d, "marker-end": `url(#${arrow})` });
			const g = svg("g", { class: "um-edge" }, line);
			g.addEventListener("click", () => open(id));
			linesOf.set(id, g);
			picture.append(g);
			parts.set(id, { line });
		}
		for (const e of spec.edges) {
			const { mid } = plan.edges.get(edgeId(e))!;
			press(
				svg(
					"g",
					{ class: "um-edge", tabindex: 0, role: "button", "aria-label": t("연결: {}", name(edgeId(e))) },
					svg("circle", { cx: mid.x, cy: mid.y, r: 10 }),
					svg("text", { x: mid.x, y: mid.y + 4.5 }, "?"),
					bang(mid.x, mid.y),
				),
				edgeId(e),
			);
		}
		spec.nodes.forEach((n, i) => {
			const { x, y, size, lines, label } = plan.nodes.get(n.id)!;
			const hl = svg("path", {
				class: "um-hl",
				d: lines
					.map((l) => {
						const w = Math.max(l.w, 40) / 2 + 5;
						const top = l.y - size * 0.72;
						const foot = l.y + size * 0.24;
						return `M${x - w} ${top + 2}Q${x} ${top - 3} ${x + w + 1} ${top}L${x + w - 1} ${foot}Q${x} ${foot - 2} ${x - w + 1} ${foot + 3}Z`;
					})
					.join(""),
			});
			const ring = svg("path", {
				class: "um-ring",
				d: `M${x - 19} ${y - 3}C${x - 19} ${y - 24} ${x + 23} ${y - 23} ${x + 20} ${y + 1}C${x + 18} ${y + 21} ${x - 20} ${y + 21} ${x - 21} ${y + 1}C${x - 21} ${y - 9} ${x - 12} ${y - 18} ${x - 2} ${y - 19}`,
			});
			const tick = svg("path", { class: "um-tick", d: `M${x - 8} ${y}l6 7l12 -15` });
			press(
				svg(
					"g",
					{
						class: "um-node",
						tabindex: 0,
						role: "button",
						"aria-label": t(n.memory ? "전에 배운 개념: {}" : "개념: {}", n.title),
					},
					svg("rect", {
						class: "um-hit",
						x: Math.min(x - 40, label.x),
						y: y - 26,
						width: Math.max(84, label.w),
						height: label.y + label.h - y + 26,
					}),
					hl,
					ring,
					tick,
					n.memory
						? svg("path", {
								class: "um-back",
								d: `M${x - 34} ${y - 21}a6 6 0 1 1 -1 6M${x - 34.5} ${y - 26}v5.5h5.5`,
							})
						: svg("text", { class: "um-no", x: x - 29, y: y - 13 }, String(i + 1)),
					...lines.map((l) => {
						const line = svg("text", { class: "um-name", x, y: l.y }, l.text);
						line.style.fontSize = `${size}px`;
						return line;
					}),
					bang(x + 27, y - 21),
				),
				n.id,
			);
			parts.set(n.id, { ring, hl, tick });
		});
		mapbox.replaceChildren(
			el(
				"div",
				{ class: "um-row um-tools" },
				el(
					"button",
					{
						class: "um-pri",
						onclick: () => {
							open("recap");
							reveal();
						},
					},
					t("전체 복습"),
				),
				el("button", { onclick: replay }, t("노트 다시 그리기")),
				el("button", { onclick: share }, t("공유 카드")),
				...(pipeline ? [el("button", { class: "um-watch", onclick: () => watch() }, t("공장 보기"))] : []),
			),
			picture,
			el(
				"div",
				{ class: "um-mute" },
				t("노란 형광펜은 내 말로 확인받은 것, 연필 점선은 퀴즈만 통과, 분홍 !는 막힌 것 같은 곳이에요."),
			),
		);
	}

	// ── ink: proof drawn by hand, the concept first and then the links that reach it ──
	const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
	const move = (e: Element | undefined, frames: Keyframe[], duration: number, delay: number) => {
		if (e && !calm) e.animate(frames, { duration, delay, easing: "cubic-bezier(.23,1,.32,1)", fill: "backwards" });
	};
	const stroke = (e: Element | undefined, duration: number, delay: number) => {
		if (!e) return;
		const length = (e as SVGPathElement).getTotalLength();
		move(
			e,
			[
				{ strokeDasharray: `${length}`, strokeDashoffset: length, opacity: 0 },
				{ opacity: 1, offset: 0.01 },
				{ strokeDasharray: `${length}`, strokeDashoffset: 0, opacity: 1 },
			],
			duration,
			delay,
		);
	};
	function ink(id: string, delay: number) {
		const p = parts.get(id);
		if (!p) return;
		if (p.line) return stroke(p.line, 550, delay);
		stroke(p.ring, 420, delay);
		stroke(p.tick, 220, delay + 330);
		move(p.hl, [{ transform: "scaleX(0)" }, { transform: "scaleX(1)" }], 320, delay + 450);
	}
	/** A concept or link that was just added draws itself in. */
	function appear(id: string, delay: number) {
		const p = parts.get(id);
		if (!p) return;
		stroke(p.ring ?? p.line, 480, delay);
		const words = marksOf.get(id)?.querySelectorAll("text,circle") ?? [];
		for (const w of words) move(w, [{ opacity: 0 }, { opacity: 1 }], 240, delay + 300);
	}
	function replay() {
		for (const running of picture.getAnimations({ subtree: true })) running.cancel();
		let delay = 150;
		const order = spec.nodes.flatMap((n) => [...spec.edges.filter((e) => e.to === n.id).map(edgeId), n.id]);
		// a link from a later concept is drawn after both ends
		for (const id of order) {
			if (!done(id)) continue;
			ink(id, delay);
			delay += edge(id) ? 380 : 620;
		}
		if (delay === 150) progress.textContent = t("아직 다시 그릴 것이 없어요. 내 말로 설명해서 확인받아 보세요.");
	}
	function share() {
		const page = picture.cloneNode(true) as SVGElement;
		const card = el(
			"div",
			{ class: "um-card" },
			el("h2", {}, spec.title),
			page,
			el("b", {}, t("증명한 개념 {} / {}", spec.nodes.filter((n) => done(n.id)).length, spec.nodes.length)),
			el("div", { class: "um-mute" }, t("퀴즈가 아니라 내 설명으로 확인받았어요")),
		);
		const veil = el("div", { class: "um-veil", onclick: () => veil.remove() }, card);
		root.append(veil);
	}

	// ── the whole process as a factory ──
	function watch() {
		if (!pipeline || closeFactory) return;
		let time = 0;
		let playing = false;
		let follow = true;
		let until = 0;
		let speed = 1;
		let last = 0;
		let frame = 0;
		const mark = (id?: string) => (id && done(id) ? "done" : id && verdict(id)?.level === "gap" ? "gap" : "open");
		const show = factory(
			pipeline,
			mark,
			(id) => {
				close();
				open(id);
				reveal();
			},
			t,
		);
		const title = el("b");
		const text = el("span");
		const scrub = el("input", { type: "range", min: 0, max: show.end, step: 0.01, "aria-label": t("진행 위치") });
		const play = el("button", { class: "um-pri" });
		let told = "";
		let heat = 1;
		const draw = () => {
			const said = show.seek(time, follow);
			if (title.textContent !== said.title) title.textContent = said.title;
			running = { station: said.title, ...(show.heats && { temperature: heat }) };
			look();
			if (told !== said.text) text.replaceChildren(...inline(said.text));
			told = said.text;
			scrub.value = String(time);
			play.textContent = t(playing ? "멈춤" : time >= show.end ? "다시 재생" : "재생");
		};
		const tick = (now: number) => {
			if (!playing) return;
			time = Math.min(until, time + (Math.max(0, Math.min(50, now - last)) / 1000) * speed);
			last = now;
			if (time >= until) playing = false;
			draw();
			if (playing) frame = requestAnimationFrame(tick);
		};
		const run = (to: number) => {
			cancelAnimationFrame(frame);
			until = to;
			playing = true;
			last = performance.now();
			frame = requestAnimationFrame(tick);
			draw();
		};
		const halt = () => {
			playing = false;
			draw();
		};
		play.onclick = () => {
			if (playing) return halt();
			if (time >= show.end) {
				time = 0;
				show.draw();
			}
			run(show.end);
		};
		scrub.oninput = () => {
			time = Number(scrub.value);
			halt();
		};
		const next = () => {
			let i = show.part(time);
			if (time >= show.stop(i) - 0.05 && i < show.parts - 1) time = show.stop(i++) / 0.97;
			if (show.part(time) < i) time = show.stop(i - 1) + 0.2;
			run(i === show.parts - 1 ? show.end : show.stop(i));
		};
		const previous = () => {
			time = show.stop(Math.max(0, show.part(time) - 1));
			halt();
		};
		const camera = el(
			"button",
			{
				"aria-pressed": "true",
				onclick: () => {
					follow = !follow;
					camera.setAttribute("aria-pressed", String(follow));
					draw();
				},
			},
			t("따라가기"),
		);
		const fast = el(
			"button",
			{
				onclick: () => {
					speed = speed === 1 ? 3 : speed === 3 ? 6 : 1;
					fast.textContent = t("{}배속", speed);
				},
			},
			t("{}배속", 1),
		);
		const bar = el(
			"div",
			{ class: "um-row" },
			play,
			el("button", { onclick: previous }, t("이전")),
			el("button", { onclick: next }, t("다음")),
			camera,
			fast,
		);
		if (show.heats) {
			const out = el("output", {}, "1.0");
			const range = el("input", { type: "range", min: 0.2, max: 3, step: 0.1, value: 1, "aria-label": t("온도") });
			range.oninput = () => {
				out.textContent = Number(range.value).toFixed(1);
				heat = Number(range.value);
				show.heat(heat);
				draw();
			};
			bar.append(el("label", { class: "um-heat" }, t("온도"), range, out));
		}
		if (show.draws)
			bar.append(
				el(
					"button",
					{
						onclick: () => {
							show.draw();
							const at = pipeline!.stations.findIndex((s) => s.machine === "wheel") + 1;
							time = show.stop(at - 1) + 0.3;
							run(show.stop(at));
						},
					},
					t("다시 뽑기"),
				),
			);
		const sheet = el(
			"div",
			{ class: "um-sheet", role: "dialog", "aria-modal": "true", "aria-label": pipeline.title },
			el(
				"div",
				{ class: "um-sheet-top" },
				el("h2", {}, pipeline.title),
				el("button", { onclick: () => close() }, t("닫기")),
			),
			show.svg,
			el("div", { class: "um-tell", "aria-live": "polite" }, title, text),
			scrub,
			bar,
		);
		const veil = el(
			"div",
			{
				class: "um-veil",
				onclick: (event: Event) => {
					if (event.target === veil) close();
				},
			},
			sheet,
		);
		veil.onkeydown = (event) => {
			if (event.key === "Escape") close();
		};
		const opener = document.activeElement as HTMLElement | null;
		function close() {
			playing = false;
			cancelAnimationFrame(frame);
			veil.remove();
			closeFactory = undefined;
			running = undefined;
			look();
			opener?.focus?.({ preventScroll: true });
		}
		closeFactory = close;
		root.append(veil);
		show.draw();
		draw();
		play.focus({ preventScroll: true });
		if (!calm) run(show.end);
	}

	// ── experiments ──
	function lab(of: NonNullable<MapNode["lab"]>) {
		const box = el("div", { class: "um-lab" });
		const stage = el("div");
		const tabs = el("div", { class: "um-row" });
		if (of.intro) box.append(el("p", { class: "um-text" }, ...markdown(of.intro)));
		const show = (i: number) => {
			stop();
			for (const [j, b] of [...tabs.children].entries()) b.setAttribute("aria-pressed", String(i === j));
			const v = of.variants[i]!;
			trying = { variant: v.label };
			if (of.type === "softmax") softmax(stage, v.candidates!);
			else steps(stage, v.frames!);
		};
		tabs.append(...of.variants.map((v, i) => el("button", { onclick: () => show(i) }, v.label)));
		if (of.variants.length > 1) box.append(tabs);
		box.append(stage);
		show(0);
		return box;
	}

	function steps(stage: HTMLElement, frames: NonNullable<NonNullable<MapNode["lab"]>["variants"][number]["frames"]>) {
		let k = 0;
		let playing = false;
		const view = el("div", { "aria-live": "polite" });
		const play = el("button", { class: "um-pri" }, t("재생"));
		const next = el("button", {}, t("한 단계"));
		const show = () => {
			const f = frames[k]!;
			view.replaceChildren(
				el(
					"div",
					{ class: "um-chips" },
					...(f.chips ?? []).map((c) =>
						el(
							"div",
							{ class: `um-chip ${c.tone ? `um-${c.tone}` : ""}` },
							el("span", {}, c.text),
							el("small", {}, c.sub ?? ""),
						),
					),
				),
				...(f.bars ? [bars(f.bars)] : []),
				el("p", { class: "um-say" }, ...markdown(f.caption)),
				el("div", { class: "um-mute" }, `${k + 1} / ${frames.length}`),
			);
			next.disabled = k === frames.length - 1;
			play.textContent = playing ? t("멈춤") : next.disabled && k > 0 ? t("다시 재생") : t("재생");
			if (trying) trying = { variant: trying.variant, step: k + 1, steps: frames.length };
			look();
		};
		const tick = () =>
			later(1500, () => {
				k = Math.min(k + 1, frames.length - 1);
				playing = k < frames.length - 1;
				show();
				if (playing) tick();
			});
		play.onclick = () => {
			const was = playing;
			stop();
			playing = !was && frames.length > 1;
			if (playing) {
				if (k === frames.length - 1) k = 0;
				tick();
			}
			show();
		};
		next.onclick = () => {
			stop();
			playing = false;
			k++;
			show();
		};
		stage.replaceChildren(
			view,
			el(
				"div",
				{ class: "um-row" },
				play,
				next,
				el(
					"button",
					{
						onclick: () => {
							stop();
							playing = false;
							k = 0;
							show();
						},
					},
					t("처음으로"),
				),
			),
		);
		show();
	}

	function softmax(stage: HTMLElement, candidates: { label: string; score: number }[]) {
		const label = el("b");
		const out = el("div");
		const range = el("input", { type: "range", min: 0.2, max: 3, step: 0.01, "aria-label": t("온도") });
		const show = (heat: number) => {
			const top = Math.max(...candidates.map((c) => c.score));
			const raw = candidates.map((c) => Math.exp((c.score - top) / heat));
			const sum = raw.reduce((a, b) => a + b, 0);
			label.textContent = t("온도 {}", heat.toFixed(1));
			range.value = String(heat);
			out.replaceChildren(bars(candidates.map((c, i) => ({ label: c.label, value: raw[i]! / sum }))));
			if (trying) trying = { variant: trying.variant, temperature: Math.round(heat * 100) / 100 };
			look();
		};
		range.oninput = () => {
			stop();
			show(Number(range.value));
		};
		const play = el(
			"button",
			{
				class: "um-pri",
				onclick: () => {
					stop();
					const keys = [
						[0, 1],
						[800, 1],
						[3300, 0.2],
						[5000, 0.2],
						[9500, 3],
					] as const;
					const step = (ms: number) => {
						const i = keys.findIndex((k) => k[0] >= ms);
						if (i < 0) return show(3);
						const [x, u] = keys[Math.max(0, i - 1)]!;
						const [y, v] = keys[i]!;
						show(y === x ? v : u + ((v - u) * (ms - x)) / (y - x));
						later(40, () => step(ms + 40));
					};
					step(0);
				},
			},
			t("재생"),
		);
		stage.replaceChildren(label, range, el("div", { class: "um-row" }, play), out);
		show(1);
	}

	// ── the detail pane ──
	/** What the quest slot shows now, so a card someone types in is not drawn again. */
	let asked = "";

	/** What the pane shows of the map, to draw it again only when that changed. */
	let shown = "";
	const subject = () => {
		const e = edge(sel);
		return JSON.stringify([korean, node(sel) ?? (e ? [e, name(sel)] : spec.nodes)]);
	};

	/** `again`: the same concept or link with a new text. A comment being written on it stays. */
	function open(id: string, again = false) {
		stop();
		if (again) pop.hidden = true;
		else closeForm();
		sel = id;
		trying = undefined;
		shown = subject();
		cursor = "";
		const n = node(id);
		const e = edge(id);
		const next = () => el("div", { class: "um-next" });
		detail.replaceChildren(el("div", { class: "um-now" }));
		asked = "";
		if (id === RECAP) recap();
		else if (n) {
			detail.append(
				el("div", { class: "um-mute" }, n.title),
				...(n.memory ? [recall(n, n.memory)] : []),
				el("h2", {}, ...inline(n.headline)),
				el("p", { class: "um-text" }, ...markdown(n.body)),
			);
			if (n.example) detail.append(el("p", { class: "um-mute" }, ...inline(t("예: {}", n.example))));
			if (n.lab) detail.append(el("h3", {}, t("직접 해보기")), lab(n.lab));
			if (n.quiz) {
				const quiz = n.quiz;
				const feedback = el("div", { class: "um-say" });
				const options = el("div", { class: "um-opts" });
				options.append(
					...quiz.options.map((o, i) => {
						const b = el(
							"button",
							{
								onclick: () => {
									for (const other of options.children) other.className = "";
									b.className = i === quiz.answer ? "um-ok" : "um-bad";
									feedback.replaceChildren(
										i === quiz.answer ? "" : t("다시 생각해 봐요. "),
										...markdown(o.feedback),
									);
									if (i === quiz.answer) {
										feedback.append(t(" 아래 실습이나 내 말로 설명하기로 확인받으면 형광펜이 칠해져요."));
										void save({ [`ok:${n.id}`]: true });
									}
								},
							},
							el("span", {}, ...inline(o.text)),
						);
						return b;
					}),
				);
				detail.append(el("h3", { class: "um-text" }, ...markdown(quiz.question)), options, feedback);
			}
			if (n.practice) detail.append(practice(n));
			const out = el("div", { class: "um-mute" });
			const deeper = el(
				"button",
				{ onclick: () => void ask({ type: "expand", nodeId: n.id, about: n.title }, out, deeper) },
				t("더 파고들기"),
			);
			detail.append(
				el("h3", {}, t("내 말로 설명하기")),
				explain(n.id, t("친구에게 설명하듯 적어 보세요")),
				el("div", { class: "um-verdict" }),
				next(),
				el("div", { class: "um-row" }, deeper),
				out,
			);
		} else if (e) {
			const out = el("div");
			const show = el(
				"button",
				{
					class: "um-pri",
					onclick: () => {
						show.disabled = true;
						out.replaceChildren(el("div", { class: "um-lab um-text" }, ...markdown(e.answer)));
						void save({ [`ok:${id}`]: true });
					},
				},
				t("설명 보기"),
			);
			detail.append(
				el("div", { class: "um-mute" }, name(id)),
				el("h2", { class: "um-text" }, ...markdown(e.question)),
				explain(id, t("답을 보기 전에 짐작해서 적어 보세요")),
				el("div", { class: "um-row" }, show),
				out,
				el("div", { class: "um-verdict" }),
				next(),
			);
		} else detail.append(el("p", {}, t("아직 빈 지도예요. 대화에서 배우고 싶은 주제를 Pi에게 말해 주세요.")));
		detail.append(el("div", { class: "um-comments" }));
		paint();
		look();
	}

	function recap() {
		const changed = [...marksOf.keys()].flatMap((id) => changes(id).map((c) => [id, c] as const));
		let hidden = false;
		const rows = spec.nodes.map((n, i) => {
			const body = el(
				"div",
				{},
				el("div", {}, ...inline(n.summary)),
				el("div", { class: "um-mute" }, ...(n.example ? inline(t("예: {}", n.example)) : [])),
			);
			const row = el(
				"div",
				{ class: "um-rc", role: "button", tabindex: 0 },
				el("b", {}, `${i + 1}. ${n.title}: `, ...inline(n.headline)),
				body,
				el(
					"button",
					{
						onclick: (event: Event) => {
							event.stopPropagation();
							open(n.id);
							reveal();
						},
					},
					t("다시 보기"),
				),
			);
			row.onclick = () => {
				stop();
				body.hidden = false;
				go(n.id);
			};
			row.onkeydown = (event) => {
				if (event.key === "Enter" && event.target === row) row.click();
			};
			return { id: n.id, row, body };
		});
		const go = (id: string) => {
			cursor = id;
			for (const r of rows) r.row.classList.toggle("um-current", r.id === id);
			paint();
		};
		const walk = (i: number) => {
			if (i >= rows.length) return;
			go(rows[i]!.id);
			later(2600, () => walk(i + 1));
		};
		const hide = el(
			"button",
			{
				"aria-pressed": "false",
				onclick: () => {
					hidden = !hidden;
					hide.setAttribute("aria-pressed", String(hidden));
					for (const r of rows) r.body.hidden = hidden;
				},
			},
			t("설명 가리고 떠올리기"),
		);
		detail.append(
			el("h2", {}, t("전체 복습")),
			el(
				"div",
				{ class: "um-row" },
				el(
					"button",
					{
						class: "um-pri",
						onclick: () => {
							stop();
							walk(0);
						},
					},
					t("순서대로 따라가기"),
				),
				hide,
			),
			...rows.map((r) => r.row),
			...(changed.length
				? [el("h3", {}, t("내 생각이 바뀐 순간들")), ...changed.map(([id, c]) => change(c, name(id)))]
				: []),
			el("h3", {}, t("마지막: 내 말로 설명하기")),
			explain(RECAP, t("전체 과정을 처음부터 서너 문장으로")),
			el("div", { class: "um-verdict" }),
		);
	}

	function paint() {
		const all = [...spec.nodes.map((n) => n.id), ...spec.edges.map(edgeId)];
		for (const [id, mark] of marksOf) {
			for (const g of [mark, linesOf.get(id)]) {
				g?.classList.toggle("um-done", done(id));
				g?.classList.toggle("um-tried", !verdict(id) && tried(id));
				g?.classList.toggle("um-gap", verdict(id)?.level === "gap");
				g?.classList.toggle("um-sel", id === sel || id === cursor);
			}
			if (edge(id))
				mark.querySelector("text")!.textContent = done(id) ? "✓" : verdict(id)?.level === "gap" ? "" : "?";
		}
		progress.textContent = t(
			"확인받은 개념 {}/{}, 연결 {}/{}",
			spec.nodes.filter((n) => done(n.id)).length,
			spec.nodes.length,
			spec.edges.filter((e) => done(edgeId(e))).length,
			spec.edges.length,
		);
		const open_ = [...marksOf.keys(), RECAP].filter((id) => verdict(id)?.level === "gap");
		if (open_.length) {
			progress.append(
				" ",
				el(
					"button",
					{
						class: "um-go",
						onclick: () => {
							open(open_[0]!);
							reveal();
						},
					},
					t("! 확인할 곳 {}", open_.length),
				),
			);
		}
		const judged = verdict(sel);
		const showing = JSON.stringify([judged?.level === "gap" ? judged : null, changes(sel)]);
		if (showing !== asked) {
			asked = showing;
			const kept = changes(sel);
			keepDrafts(() =>
				detail
					.querySelector(".um-now")
					?.replaceChildren(
						...(judged?.level === "gap" ? [quest(sel, judged)] : []),
						...(kept.length ? [el("h3", {}, t("생각이 바뀐 순간")), ...kept.map((c) => change(c))] : []),
					),
			);
		}
		detail
			.querySelector(".um-verdict")
			?.replaceChildren(
				...(judged && judged.level !== "gap"
					? [
							el(
								"div",
								{ class: "um-lab um-text um-ok" },
								el("b", {}, t(LEVEL[judged.level])),
								" ",
								...markdown(judged.note),
							),
						]
					: []),
			);
		const next = detail.querySelector(".um-next");
		if (next) {
			// the walk: each concept, then the links that lead into it
			const order = spec.nodes.flatMap((n) => [n.id, ...spec.edges.filter((e) => e.to === n.id).map(edgeId)]);
			const i = order.indexOf(sel);
			const todo = [...order.slice(i + 1), ...order.slice(0, i)].find((x) => !done(x));
			next.replaceChildren(
				...((done(sel) || tried(sel)) && todo
					? [
							el(
								"button",
								{
									class: "um-pri",
									onclick: () => {
										open(todo);
										reveal();
									},
								},
								t("다음: {}", name(todo)),
							),
						]
					: done(sel) && all.every(done)
						? [el("p", {}, t("지도를 모두 채웠어요. 전체 복습에서 내 말로 설명해 보세요."))]
						: []),
			);
		}
		cover();
		paintComments();
	}

	// ── comments on a highlighted part of the text ──
	const textNodes = () => {
		const walker = document.createTreeWalker(detail, NodeFilter.SHOW_TEXT, {
			acceptNode: (n) =>
				n.parentElement!.closest("textarea,.um-comments") ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT,
		});
		const list: [Text, number][] = [];
		let text = "";
		while (walker.nextNode()) {
			const n = walker.currentNode as Text;
			list.push([n, text.length]);
			text += n.data;
		}
		return { list, text };
	};
	function locate(c: Pick<Comment, "quote" | "before">) {
		const { list, text } = textNodes();
		const exact = text.indexOf(c.before + c.quote);
		const start = exact < 0 ? text.indexOf(c.quote) : exact + c.before.length;
		if (start < 0) return undefined;
		const point = (p: number, end: boolean) => {
			const [n, o] = list.find(([n, o]) => (end ? p <= o + n.length : p < o + n.length))!;
			return [n, p - o] as const;
		};
		const range = document.createRange();
		range.setStart(...point(start, false));
		range.setEnd(...point(start + c.quote.length, true));
		return range;
	}
	const comments = () =>
		Object.entries(data)
			.filter(([k, v]) => k.startsWith("c:") && (v as Comment | undefined)?.on === sel)
			.map(([k, v]) => ({ id: k.slice(2), ...(v as Comment) }))
			.sort((a, b) => a.at - b.at);

	let pending: Omit<Comment, "text" | "at"> | undefined;
	let selected: Range | undefined;

	function paintComments() {
		const list = comments();
		detail.querySelector(".um-comments")?.replaceChildren(
			...(list.length ? [el("h3", {}, t("내 코멘트"))] : []),
			...list.map((c) => {
				const reply = data[`r:${c.id}`];
				return el(
					"div",
					{ class: "um-comment" },
					el("span", { class: "um-quote" }, c.quote),
					el("p", {}, c.text),
					reply
						? el("p", { class: "um-lab um-text" }, `${io.agent ?? "Pi"}  `, ...markdown(String(reply)))
						: el("p", { class: "um-mute" }, t("Pi의 답을 기다리는 중")),
					el("button", { onclick: () => void save({ [`c:${c.id}`]: null, [`r:${c.id}`]: null }) }, t("지우기")),
				);
			}),
		);
		if (CSS.highlights) {
			const ranges = [...list, ...(pending ? [pending] : [])].map(locate).filter((r) => r !== undefined);
			CSS.highlights.set(highlight, new Highlight(...ranges));
		}
	}
	const place = (e: HTMLElement, range: Range) => {
		e.hidden = false;
		const box = range.getBoundingClientRect();
		const base = root.getBoundingClientRect();
		e.style.left = `${Math.max(8, Math.min(box.right - base.left - 60, base.width - e.offsetWidth - 8))}px`;
		e.style.top = `${box.bottom - base.top + 8}px`;
	};
	function closeForm() {
		pending = undefined;
		form.hidden = true;
		pop.hidden = true;
		input.value = "";
		status.textContent = "";
	}
	const onSelection = () => {
		if (!form.hidden) return;
		const s = getSelection();
		const range = s?.rangeCount ? s.getRangeAt(0) : undefined;
		const inside = (n: Node) => {
			const e = n instanceof Element ? n : n.parentElement;
			return !!e && detail.contains(e) && !e.closest("textarea,.um-comments");
		};
		if (
			range &&
			!s!.isCollapsed &&
			range.toString().trim() &&
			inside(range.startContainer) &&
			inside(range.endContainer)
		) {
			selected = range.cloneRange();
			place(pop, selected);
		} else pop.hidden = true;
	};
	document.addEventListener("selectionchange", onSelection);
	pop.onpointerdown = (e) => e.preventDefault();
	pop.onclick = () => {
		const before = document.createRange();
		before.selectNodeContents(detail);
		before.setEnd(selected!.startContainer, selected!.startOffset);
		pending = { on: sel, quote: selected!.toString().slice(0, 1000), before: before.toString().slice(-20) };
		pop.hidden = true;
		quote.textContent = pending.quote;
		place(form, selected!);
		getSelection()?.removeAllRanges();
		paintComments();
		input.focus();
	};
	cancel.onclick = () => {
		closeForm();
		paintComments();
	};
	form.onkeydown = (e) => {
		if (e.isComposing) return;
		if (e.key === "Escape") cancel.click();
		if (e.key !== "Enter" || !(e.metaKey || e.ctrlKey)) return;
		if (!io.clickToSend) sendComment.click();
		else {
			sendComment.focus();
			status.textContent = t("Enter를 누르면 Pi에게 보내요.");
		}
	};
	sendComment.onclick = async () => {
		const text = input.value.trim();
		const comment = pending;
		if (!comment || sendComment.disabled) return;
		if (!text) {
			status.textContent = t("코멘트를 적어 주세요.");
			return;
		}
		const id = crypto.randomUUID().slice(0, 12);
		sendComment.disabled = true;
		status.textContent = t("보내는 중…");
		const key = `c:${id}`;
		const [sent, saved] = await Promise.allSettled([
			io.send({ type: "comment", commentId: id, about: name(comment.on), quote: comment.quote, comment: text }),
			io.change({ [key]: { ...comment, text, at: Date.now() } }),
		]);
		if (sent.status === "rejected") {
			if (saved.status === "fulfilled") await save({ [key]: null });
			status.textContent = t("보내지 못했어요. {}", (sent.reason as Error).message);
		} else if (saved.status === "rejected") {
			status.textContent = t("저장하지 못했어요. {}", (saved.reason as Error).message);
		} else if (pending === comment) closeForm();
		sendComment.disabled = false;
	};

	return {
		update(nextSpec, nextData, nextPipeline = null) {
			const before = data;
			const known = drawn !== "";
			const had = new Set(marksOf.keys());
			spec = nextSpec;
			data = nextData;
			pipeline = nextPipeline;
			const shape = JSON.stringify([spec, pipeline]);
			if (shape !== drawn) {
				drawn = shape;
				if (spec.nodes.length) korean = /[가-힣]/.test(spec.title + spec.nodes.map((n) => n.title).join(""));
				relabel();
				heading.textContent = spec.title;
				drawMap();
				if (sel !== RECAP && !node(sel) && !edge(sel)) open(spec.nodes[0]?.id ?? "");
				else if (subject() !== shown) keepDrafts(() => open(sel, true));
				else paint();
			} else {
				for (const box of detail.querySelectorAll<HTMLTextAreaElement>("textarea[data-note]")) {
					if (document.activeElement === box || box.value) continue;
					box.value = String(data[`note:${box.dataset.note}`] ?? "");
					stored.set(box, box.value);
				}
				paint();
			}
			// draw what was just judged
			if (!known) return;
			let delay = 100;
			for (const id of marksOf.keys()) {
				if (had.has(id) || had.size === 0) continue;
				if (!done(id)) appear(id, node(id) ? 100 : 520);
			}
			for (const id of [...spec.nodes.map((n) => n.id), ...spec.edges.map(edgeId)]) {
				const was = (before[`v:${id}`] as Verdict | undefined)?.level;
				if (verdict(id)?.level === was) continue;
				if (done(id)) {
					ink(id, delay);
					delay += 620;
				} else if (verdict(id)?.level === "gap") {
					move(
						marksOf.get(id),
						[
							{ transform: "translateX(-6px)" },
							{ transform: "translateX(6px)" },
							{ transform: "translateX(-3px)" },
							{ transform: "none" },
						],
						320,
						delay,
					);
				}
			}
		},
		destroy() {
			alive = false;
			stop();
			closeFactory?.();
			document.removeEventListener("selectionchange", onSelection);
			CSS.highlights?.delete(highlight);
			document.adoptedStyleSheets = document.adoptedStyleSheets.filter((s) => s !== sheet && s !== marks);
			root.remove();
		},
	};
}
