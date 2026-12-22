// Draws a map into one element. No inline <style> or style attributes (the page's CSP refuses them): an adopted
// stylesheet and CSSOM only. Every text goes in as text, never as HTML.
import type { MapData, MapEdge, MapNode, MapSpec } from "./contract.ts";
import { css } from "./style.ts";

export type Io = {
	change(set: Record<string, unknown>): Promise<void>;
	send(value: Record<string, unknown>): Promise<void>;
};
export type Engine = { update(spec: MapSpec, data: MapData): void; destroy(): void };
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
	el("div", {}, ...items.map((b) => {
		const fill = el("i", { css: `width:${b.value * 100}%` });
		return el("div", { class: "um-bar" }, el("span", {}, b.label), el("div", {}, fill), el("span", {}, pct(b.value)));
	}));

let uid = 0;

export function mount(host: HTMLElement, io: Io): Engine {
	const sheet = new CSSStyleSheet();
	sheet.replaceSync(css);
	document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
	const highlight = `um-${++uid}`;
	const marks = new CSSStyleSheet();
	marks.replaceSync(`::highlight(${highlight}){background-color:light-dark(#fbe3a6,#66501a)}`);
	document.adoptedStyleSheets = [...document.adoptedStyleSheets, marks];

	let spec: MapSpec = { title: "", nodes: [], edges: [] };
	let data: MapData = {};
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

	const heading = el("h1");
	const progress = el("div", { class: "um-mute" });
	const mapbox = el("div", { class: "um-map" });
	const detail = el("section", { class: "um-detail" });
	const pop = el("button", { class: "um-pri um-pop" }, "코멘트 달기");
	const quote = el("div", { class: "um-quote" });
	const input = el("textarea", { "aria-label": "코멘트", placeholder: "무엇이 궁금하거나 헷갈리나요?" });
	const status = el("div", { class: "um-mute" });
	const sendComment = el("button", { class: "um-pri" }, "Pi에게 보내기");
	const cancel = el("button", {}, "취소");
	const form = el("div", { class: "um-form", role: "dialog" }, quote, input,
		el("div", { class: "um-row" }, sendComment, cancel), status);
	pop.hidden = true;
	form.hidden = true;
	const root = el("div", { class: "um" },
		el("main", {}, el("header", {}, heading, progress), mapbox, detail), pop, form);
	host.append(root);

	const node = (id: string) => spec.nodes.find((n) => n.id === id);
	const edgeId = (e: MapEdge) => `${e.from}-${e.to}`;
	const edge = (id: string) => spec.edges.find((e) => edgeId(e) === id);
	const name = (id: string) => {
		const e = edge(id);
		return id === "recap" ? "전체 과정" : e ? `${node(e.from)?.title} → ${node(e.to)?.title}` : (node(id)?.title ?? id);
	};
	type Verdict = { level: "gap" | "explained" | "applied"; note: string };
	const verdict = (id: string) => data[`v:${id}`] as Verdict | undefined;
	// Only the agent's verdict on their own words counts as understood; a passed quiz is a first step.
	const done = (id: string) => ["explained", "applied"].includes(verdict(id)?.level ?? "");
	const tried = (id: string) => data[`ok:${id}`] === true;
	const LEVEL = { gap: "빈틈 있음", explained: "설명 확인됨", applied: "적용 확인됨" };
	const save = (set: Record<string, unknown>) => io.change(set).catch((error: Error) => {
		progress.textContent = `저장하지 못했어요. ${error.message}`;
	});
	const reveal = () => detail.scrollIntoView({ block: "start" });

	async function ask(value: Record<string, unknown>, out: HTMLElement, button: HTMLButtonElement) {
		button.disabled = true;
		out.textContent = "보내는 중…";
		try {
			await io.send(value);
			out.textContent = "보냈어요. 대화창에서 Pi의 답을 확인하세요.";
		} catch (error) {
			out.textContent = `보내지 못했어요. ${(error as Error).message}`;
		}
		button.disabled = false;
	}

	function explain(id: string, label: string) {
		const box = el("textarea", { "aria-label": label, placeholder: label, "data-note": id });
		box.value = String(data[`note:${id}`] ?? "");
		box.onchange = () => save({ [`note:${id}`]: box.value });
		const out = el("div", { class: "um-mute" });
		const button = el("button", { onclick: () => {
			if (!box.value.trim()) {
				out.textContent = "먼저 한 문장이라도 적어 주세요.";
				return;
			}
			void ask({ type: "check-understanding", id, about: name(id), myExplanation: box.value.trim() }, out, button);
		} }, "Pi에게 확인받기");
		return el("div", {}, box, el("div", { class: "um-row" }, button), out);
	}

	function practice(n: MapNode) {
		return el("div", {}, el("h3", {}, "실습: 직접 써먹기"), ...(n.practice ?? []).map((p, i) => {
			const key = `${n.id}_p${i}`;
			const box = el("textarea", { "aria-label": p.title, placeholder: "해 본 결과나 생각을 적어 주세요", "data-note": key });
			box.value = String(data[`note:${key}`] ?? "");
			box.onchange = () => save({ [`note:${key}`]: box.value });
			const out = el("div", { class: "um-mute" });
			const button = el("button", { onclick: () => {
				if (!box.value.trim()) {
					out.textContent = "먼저 답을 적어 주세요.";
					return;
				}
				void ask({ type: "practice", id: n.id, about: n.title, task: p.task, myExplanation: box.value.trim() }, out, button);
			} }, "Pi에게 확인받기");
			return el("div", { class: "um-task" }, el("b", {}, p.title), el("p", { class: "um-text" }, p.task), box,
				el("div", { class: "um-row" }, button), out);
		}));
	}

	// ── the map ──
	function drawMap() {
		marksOf.clear();
		const rows = Math.max(0, ...spec.nodes.map((n) => n.row));
		const at = (n: MapNode) => ({ x: 65 + n.col * 125, y: 40 + n.row * 100 });
		const picture = svg("svg", { viewBox: `0 0 380 ${80 + rows * 100}`, role: "group", "aria-label": "개념 지도" });
		const arrow = `um-arrow-${uid}`;
		picture.append(svg("defs", {}, svg("marker", { id: arrow, viewBox: "0 0 8 8", refX: 7, refY: 4, markerWidth: 9,
			markerHeight: 9, markerUnits: "userSpaceOnUse", orient: "auto" }, svg("path", { d: "M0 0L8 4L0 8z" }))));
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
		for (const e of spec.edges) {
			const a = at(node(e.from)!);
			const b = at(node(e.to)!);
			const dx = b.x - a.x;
			const dy = b.y - a.y;
			const k = Math.min(dx ? 40 / Math.abs(dx) : 9, dy ? 23 / Math.abs(dy) : 9);
			const mx = (a.x + b.x) / 2;
			const my = (a.y + b.y) / 2;
			press(svg("g", { class: "um-edge", tabindex: 0, role: "button", "aria-label": `연결: ${name(edgeId(e))}` },
				svg("path", { d: `M${a.x + dx * k} ${a.y + dy * k}L${b.x - dx * k} ${b.y - dy * k}`, "marker-end": `url(#${arrow})` }),
				svg("circle", { cx: mx, cy: my, r: 11 }), svg("text", { x: mx, y: my + 4.5 }, "?")), edgeId(e));
		}
		spec.nodes.forEach((n, i) => {
			const { x, y } = at(n);
			press(svg("g", { class: "um-node", tabindex: 0, role: "button", "aria-label": `개념: ${n.title}` },
				svg("rect", { x: x - 37, y: y - 20, width: 74, height: 40, rx: 8 }),
				svg("text", { x, y: y + 5 }, n.title),
				svg("circle", { class: "um-no", cx: x - 37, cy: y - 22, r: 9 }),
				svg("text", { class: "um-no-text", x: x - 37, y: y - 18 }, String(i + 1))), n.id);
		});
		mapbox.replaceChildren(
			el("button", { class: "um-pri um-wide", onclick: () => { open("recap"); reveal(); } }, "전체 복습"),
			picture,
			el("div", { class: "um-mute" }, "네모는 개념, 동그라미는 연결이에요. 점선은 퀴즈만 통과, 초록은 내 말로 확인받음, 주황은 빈틈이에요."));
	}

	// ── experiments ──
	function lab(of: NonNullable<MapNode["lab"]>) {
		const box = el("div", { class: "um-lab" });
		const stage = el("div");
		const tabs = el("div", { class: "um-row" });
		if (of.intro) box.append(el("p", {}, of.intro));
		const show = (i: number) => {
			stop();
			[...tabs.children].forEach((b, j) => b.setAttribute("aria-pressed", String(i === j)));
			const v = of.variants[i]!;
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
		const play = el("button", { class: "um-pri" }, "재생");
		const next = el("button", {}, "한 단계");
		const show = () => {
			const f = frames[k]!;
			view.replaceChildren(
				el("div", { class: "um-chips" }, ...(f.chips ?? []).map((c) =>
					el("div", { class: `um-chip ${c.tone ? `um-${c.tone}` : ""}` }, el("span", {}, c.text), el("small", {}, c.sub ?? "")))),
				...(f.bars ? [bars(f.bars)] : []),
				el("p", { class: "um-say" }, f.caption),
				el("div", { class: "um-mute" }, `${k + 1} / ${frames.length}`));
			next.disabled = k === frames.length - 1;
			play.textContent = playing ? "멈춤" : next.disabled && k > 0 ? "다시 재생" : "재생";
		};
		const tick = () => later(1500, () => {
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
		stage.replaceChildren(view, el("div", { class: "um-row" }, play, next,
			el("button", { onclick: () => { stop(); playing = false; k = 0; show(); } }, "처음으로")));
		show();
	}

	function softmax(stage: HTMLElement, candidates: { label: string; score: number }[]) {
		const label = el("b");
		const out = el("div");
		const range = el("input", { type: "range", min: 0.2, max: 3, step: 0.01, "aria-label": "온도" });
		const show = (t: number) => {
			const top = Math.max(...candidates.map((c) => c.score));
			const raw = candidates.map((c) => Math.exp((c.score - top) / t));
			const sum = raw.reduce((a, b) => a + b, 0);
			label.textContent = `온도 ${t.toFixed(1)}`;
			range.value = String(t);
			out.replaceChildren(bars(candidates.map((c, i) => ({ label: c.label, value: raw[i]! / sum }))));
		};
		range.oninput = () => { stop(); show(Number(range.value)); };
		const play = el("button", { class: "um-pri", onclick: () => {
			stop();
			const keys = [[0, 1], [800, 1], [3300, 0.2], [5000, 0.2], [9500, 3]] as const;
			const step = (ms: number) => {
				const i = keys.findIndex((k) => k[0] >= ms);
				if (i < 0) return show(3);
				const [x, u] = keys[Math.max(0, i - 1)]!;
				const [y, v] = keys[i]!;
				show(y === x ? v : u + ((v - u) * (ms - x)) / (y - x));
				later(40, () => step(ms + 40));
			};
			step(0);
		} }, "재생");
		stage.replaceChildren(label, range, el("div", { class: "um-row" }, play), out);
		show(1);
	}

	// ── the detail pane ──
	function open(id: string) {
		stop();
		closeForm();
		sel = id;
		cursor = "";
		const n = node(id);
		const e = edge(id);
		const next = () => el("div", { class: "um-next" });
		detail.replaceChildren();
		if (id === "recap") recap();
		else if (n) {
			detail.append(el("div", { class: "um-mute" }, n.title), el("h2", {}, n.headline), el("p", { class: "um-text" }, n.body));
			if (n.example) detail.append(el("p", { class: "um-mute" }, `예: ${n.example}`));
			if (n.lab) detail.append(el("h3", {}, "직접 해보기"), lab(n.lab));
			if (n.quiz) {
				const quiz = n.quiz;
				const feedback = el("div", { class: "um-say" });
				const options = el("div", { class: "um-opts" });
				options.append(...quiz.options.map((o, i) => {
					const b = el("button", { onclick: () => {
						for (const other of options.children) other.className = "";
						b.className = i === quiz.answer ? "um-ok" : "um-bad";
						feedback.textContent = (i === quiz.answer ? "" : "다시 생각해 봐요. ") + o.feedback;
						if (i === quiz.answer) {
							feedback.textContent += " 아래 실습이나 내 말로 설명하기로 확인받으면 초록색이 돼요.";
							void save({ [`ok:${n.id}`]: true });
						}
					} }, o.text);
					return b;
				}));
				detail.append(el("h3", {}, quiz.question), options, feedback);
			}
			if (n.practice) detail.append(practice(n));
			const out = el("div", { class: "um-mute" });
			const deeper = el("button", { onclick: () => void ask({ type: "expand", nodeId: n.id, about: n.title }, out, deeper) }, "더 파고들기");
			detail.append(el("h3", {}, "내 말로 설명하기"), explain(n.id, "친구에게 설명하듯 적어 보세요"),
				el("div", { class: "um-verdict" }), next(), el("div", { class: "um-row" }, deeper), out);
		} else if (e) {
			const out = el("div");
			const show = el("button", { class: "um-pri", onclick: () => {
				show.disabled = true;
				out.replaceChildren(el("div", { class: "um-lab" }, el("p", {}, e.answer)));
				void save({ [`ok:${id}`]: true });
			} }, "설명 보기");
			detail.append(el("div", { class: "um-mute" }, name(id)), el("h2", { class: "um-text" }, e.question),
				explain(id, "답을 보기 전에 짐작해서 적어 보세요"), el("div", { class: "um-row" }, show), out,
				el("div", { class: "um-verdict" }), next());
		} else detail.append(el("p", {}, "아직 빈 지도예요. 대화에서 배우고 싶은 주제를 Pi에게 말해 주세요."));
		detail.append(el("div", { class: "um-comments" }));
		paint();
	}

	function recap() {
		let hidden = false;
		const rows = spec.nodes.map((n, i) => {
			const body = el("div", {}, el("div", {}, n.summary), el("div", { class: "um-mute" }, n.example ? `예: ${n.example}` : ""));
			const row = el("div", { class: "um-rc", role: "button", tabindex: 0 }, el("b", {}, `${i + 1}. ${n.title}: ${n.headline}`), body,
				el("button", { onclick: (event: Event) => { event.stopPropagation(); open(n.id); reveal(); } }, "다시 보기"));
			row.onclick = () => { stop(); body.hidden = false; go(n.id); };
			row.onkeydown = (event) => { if (event.key === "Enter" && event.target === row) row.click(); };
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
		const hide = el("button", { "aria-pressed": "false", onclick: () => {
			hidden = !hidden;
			hide.setAttribute("aria-pressed", String(hidden));
			for (const r of rows) r.body.hidden = hidden;
		} }, "설명 가리고 떠올리기");
		detail.append(el("h2", {}, "전체 복습"), el("div", { class: "um-row" },
			el("button", { class: "um-pri", onclick: () => { stop(); walk(0); } }, "순서대로 따라가기"), hide),
			...rows.map((r) => r.row), el("h3", {}, "마지막: 내 말로 설명하기"), explain("recap", "전체 과정을 처음부터 서너 문장으로"));
	}

	function paint() {
		const all = [...spec.nodes.map((n) => n.id), ...spec.edges.map(edgeId)];
		for (const [id, g] of marksOf) {
			g.classList.toggle("um-done", done(id));
			g.classList.toggle("um-tried", !verdict(id) && tried(id));
			g.classList.toggle("um-gap", verdict(id)?.level === "gap");
			g.classList.toggle("um-sel", id === sel || id === cursor);
			if (edge(id)) g.querySelector("text")!.textContent = done(id) ? "✓" : verdict(id) ? "!" : "?";
		}
		progress.textContent = `확인받은 개념 ${spec.nodes.filter((n) => done(n.id)).length}/${spec.nodes.length}, 연결 ${spec.edges.filter((e) => done(edgeId(e))).length}/${spec.edges.length} `;
		const judged = verdict(sel);
		detail.querySelector(".um-verdict")?.replaceChildren(...(judged
			? [el("div", { class: `um-lab um-text ${judged.level === "gap" ? "um-bad" : "um-ok"}` }, el("b", {}, LEVEL[judged.level]), ` ${judged.note}`)]
			: []));
		const next = detail.querySelector(".um-next");
		if (next) {
			// the walk: each concept, then the links that lead into it
			const order = spec.nodes.flatMap((n) => [n.id, ...spec.edges.filter((e) => e.to === n.id).map(edgeId)]);
			const i = order.indexOf(sel);
			const todo = [...order.slice(i + 1), ...order.slice(0, i)].find((x) => !done(x));
			next.replaceChildren(...((done(sel) || tried(sel)) && todo
				? [el("button", { class: "um-pri", onclick: () => { open(todo); reveal(); } }, `다음: ${name(todo)}`)]
				: done(sel) && all.every(done) ? [el("p", {}, "지도를 모두 채웠어요. 전체 복습에서 내 말로 설명해 보세요.")] : []));
		}
		paintComments();
	}

	// ── comments on a highlighted part of the text ──
	const textNodes = () => {
		const walker = document.createTreeWalker(detail, NodeFilter.SHOW_TEXT, {
			acceptNode: (n) => (n.parentElement!.closest("textarea,.um-comments") ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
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
	const comments = () => Object.entries(data)
		.filter(([k, v]) => k.startsWith("c:") && (v as Comment | undefined)?.on === sel)
		.map(([k, v]) => ({ id: k.slice(2), ...(v as Comment) }))
		.sort((a, b) => a.at - b.at);

	let pending: Omit<Comment, "text" | "at"> | undefined;
	let selected: Range | undefined;

	function paintComments() {
		const list = comments();
		detail.querySelector(".um-comments")?.replaceChildren(...(list.length ? [el("h3", {}, "내 코멘트")] : []), ...list.map((c) => {
			const reply = data[`r:${c.id}`];
			return el("div", { class: "um-comment" }, el("span", { class: "um-quote" }, c.quote), el("p", {}, c.text),
				reply ? el("p", { class: "um-lab um-text" }, `Pi  ${String(reply)}`) : el("p", { class: "um-mute" }, "Pi의 답을 기다리는 중"),
				el("button", { onclick: () => void save({ [`c:${c.id}`]: null, [`r:${c.id}`]: null }) }, "지우기"));
		}));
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
		if (range && !s!.isCollapsed && range.toString().trim() && inside(range.startContainer) && inside(range.endContainer)) {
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
	cancel.onclick = () => { closeForm(); paintComments(); };
	form.onkeydown = (e) => {
		if (e.isComposing) return;
		if (e.key === "Escape") cancel.click();
		if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) sendComment.click();
	};
	sendComment.onclick = async () => {
		const text = input.value.trim();
		const comment = pending;
		if (!comment || sendComment.disabled) return;
		if (!text) {
			status.textContent = "코멘트를 적어 주세요.";
			return;
		}
		const id = crypto.randomUUID().slice(0, 12);
		sendComment.disabled = true;
		status.textContent = "보내는 중…";
		try {
			await io.change({ [`c:${id}`]: { ...comment, text, at: Date.now() } });
			try {
				await io.send({ type: "comment", commentId: id, about: name(comment.on), quote: comment.quote, comment: text });
			} catch (error) {
				await io.change({ [`c:${id}`]: null });
				throw error;
			}
			if (pending === comment) closeForm();
		} catch (error) {
			status.textContent = `보내지 못했어요. ${(error as Error).message}`;
		}
		sendComment.disabled = false;
	};

	return {
		update(nextSpec, nextData) {
			spec = nextSpec;
			data = nextData;
			const shape = JSON.stringify(spec);
			if (shape !== drawn) {
				drawn = shape;
				heading.textContent = spec.title;
				drawMap();
				open(sel === "recap" || node(sel) || edge(sel) ? sel : (spec.nodes[0]?.id ?? ""));
			} else {
				for (const box of detail.querySelectorAll<HTMLTextAreaElement>("textarea[data-note]")) {
					if (document.activeElement !== box && !box.value) box.value = String(data[`note:${box.dataset.note}`] ?? "");
				}
				paint();
			}
		},
		destroy() {
			stop();
			document.removeEventListener("selectionchange", onSelection);
			CSS.highlights?.delete(highlight);
			document.adoptedStyleSheets = document.adoptedStyleSheets.filter((s) => s !== sheet && s !== marks);
			root.remove();
		},
	};
}
