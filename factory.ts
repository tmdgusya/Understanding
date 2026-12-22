// A process as a small hand-drawn factory: things ride a belt from machine to machine, a pencil walks along and
// explains. Everything is drawn from one number, the time, so it can be played, stepped, scrubbed and filmed.
import type { Pipeline } from "./contract.ts";

type Attrs = Record<string, unknown>;
type Item = { g: SVGElement; label: SVGElement; box: SVGElement; tag?: SVGElement | undefined; w: number };
/** Draws a machine at `k`, 0..1 through its own part, `phase` telling before (-1), now (0) and after (1). */
type Draw = (k: number, phase: number, t: number) => void;
export type Mark = "done" | "gap" | "open";
export type Factory = {
	svg: SVGElement;
	readonly end: number;
	readonly draws: boolean;
	readonly heats: boolean;
	seek(t: number, follow: boolean): { title: string; text: string };
	/** The time at which part `i` ends, and the part playing at `t`. */
	stop(i: number): number;
	part(t: number): number;
	readonly parts: number;
	heat(value: number): void;
	draw(pick?: number): void;
};

const INK = "#22304f";
const COLORS = ["#ffdd33", "#ffad8a", "#a9d3ff", "#c4e3a8", "#e3c4f0", "#f3d2a2"];
const LAST = { cut: 4.5, lookup: 4.5, mix: 5, score: 4.5, temperature: 4.5, wheel: 6, press: 4.5 } as const;
const clamp = (x: number) => Math.max(0, Math.min(1, x));
const ease = (x: number) => {
	const k = clamp(x);
	return k < 0.5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2;
};
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const span = (p: number, a: number, b: number) => clamp((p - a) / (b - a));
const wide = (text: string, size: number) =>
	[...text].reduce((w, c) => w + (c.charCodeAt(0) > 0x2e80 ? 0.92 : c === " " ? 0.45 : 0.6), 0) * size;

export function factory(
	of: Pipeline,
	mark: (node: string | undefined) => Mark,
	press: (node: string) => void,
	t: (words: string, ...values: (string | number)[]) => string,
): Factory {
	const E = (tag: string, attrs: Attrs = {}, parent?: Element) => {
		const e = document.createElementNS("http://www.w3.org/2000/svg", tag);
		for (const [k, v] of Object.entries(attrs)) {
			if (k === "css") e.style.cssText = String(v);
			else e.setAttribute(k, String(v));
		}
		parent?.append(e);
		return e;
	};
	const G = (p: Element, a: Attrs = {}) => E("g", a, p);
	const path = (p: Element, d: string, cls = "uf-ink", css = "") =>
		E("path", { d, class: cls, css }, p) as SVGPathElement;
	const rect = (p: Element, x: number, y: number, width: number, height: number, rx = 8, css = "") =>
		E("rect", { x, y, width, height, rx, class: "uf-ink", css }, p);
	const circ = (p: Element, cx: number, cy: number, r: number, css = "") =>
		E("circle", { cx, cy, r, class: "uf-ink", css }, p);
	const txt = (p: Element, x: number, y: number, text: string, size = 20, max = 999) => {
		const fit = Math.min(size, (size * max) / Math.max(1, wide(text, size)));
		const e = E("text", { x, y, "font-size": fit }, p);
		e.textContent = text;
		return e;
	};
	const move = (e: Element, x: number, y: number, r = 0, s = 1) =>
		e.setAttribute("transform", `translate(${x} ${y}) rotate(${r}) scale(${s})`);
	const op = (e: Element, v: number) => e.setAttribute("opacity", String(v));

	const stations = of.stations;
	const cols = Math.max(2, Math.ceil(stations.length / 2));
	const W = cols * 280 + 80;
	const at = stations.map((_, i) =>
		i < cols ? { x: 190 + i * 280, y: 180 } : { x: 190 + (cols - 1 - (i - cols)) * 280, y: 470 },
	);
	const svg = E("svg", { class: "uf", role: "img", "aria-label": of.title, viewBox: `0 30 ${W} 590` });

	// ── the belt ──
	const R = W - 60;
	const BELT = `M130 250H${R - 70}Q${R} 250 ${R} 320V470Q${R} 540 ${R - 70} 540H130Q60 540 60 470V320Q60 250 130 250Z`;
	path(svg, BELT, "uf-line", "stroke-width:30");
	path(svg, BELT, "uf-line", "stroke:#fbfaf6;stroke-width:24");
	const tread = path(svg, BELT, "uf-line", "stroke:#c3cbdd;stroke-width:22;stroke-dasharray:3 17");
	const total = tread.getTotalLength();
	const track = Array.from({ length: 601 }, (_, i) => tread.getPointAtLength((total * i) / 600));
	const along = (s: number) => {
		const k = (((s % total) + total) % total) / total;
		return track[Math.min(600, Math.round(k * 600))]!;
	};
	const near = ({ x, y }: { x: number; y: number }) => {
		let best = 0;
		track.forEach((p, i) => {
			if (Math.hypot(p.x - x, p.y - y - 70) < Math.hypot(track[best]!.x - x, track[best]!.y - y - 70)) best = i;
		});
		return (best * total) / 600;
	};
	const stop = at.map(near);

	// ── what rides on it ──
	const layer = G(svg);
	const make = (text: string, tag?: string, fill = "#fbfaf6", most = 230): Item => {
		const g = G(layer);
		const w = Math.min(most, wide(text, 22) + 26);
		const box = rect(g, -w / 2, -19, w, 38, 7, `fill:${fill}`);
		const label = txt(g, 0, 1, text, 22, w - 14);
		if (!tag) return { g, label, box, w };
		const low = G(g);
		const tw = Math.min(w, Math.max(32, wide(tag, 16) + 12));
		path(low, "M0 19v7", "uf-line");
		rect(low, -tw / 2, 26, tw, 22, 4, "fill:#fff3a6");
		txt(low, 0, 38, tag, 16, tw - 8);
		return { g, label, box, tag: low, w };
	};
	let heat = 1;
	let pick = 0;
	const scored = stations.find((s) => s.candidates)?.candidates ?? [];
	const shares = () => {
		const top = Math.max(...scored.map((c) => c.score));
		const e = scored.map((c) => Math.exp((c.score - top) / heat));
		const sum = e.reduce((a, b) => a + b, 0);
		return e.map((x) => x / sum);
	};
	const refresh: (() => void)[] = [];

	// ── the machines ──
	const cutter = (g: Element): Draw => {
		path(g, "M-72 52V-70Q-72 -96 -46 -96H46Q72 -96 72 -70V52H52V-56H-52V52Z");
		circ(g, -34, -76, 7);
		circ(g, 34, -76, 7);
		path(g, "M-12 -76H12", "uf-line");
		const blade = G(g);
		path(blade, "M-4 -56V-26", "uf-line");
		path(blade, "M-30 -26H26L-4 8Z", "uf-ink", "fill:#dfe4ee");
		return (k, phase) => move(blade, 0, phase === 0 ? Math.sin(Math.PI * span(k, 0.3, 0.6)) * 58 : 0);
	};
	const cabinet = (g: Element, s: Pipeline["stations"][number], tags: string[]): Draw => {
		rect(g, -70, -104, 140, 126, 10);
		path(g, "M-52 22l-8 26M52 22l8 26", "uf-line");
		const spots = [
			[-62, -94],
			[4, -54],
			[-62, -14],
			[4, -94],
			[-62, -54],
			[4, -14],
		] as const;
		const drawers = spots.map(([x, y], i) => {
			const d = G(g);
			rect(d, x, y, 58, 32, 5);
			circ(d, x + 29, y + 23, 3);
			if (tags[i]) txt(d, x + 29, y + 10, tags[i]!, 15, 50);
			return d;
		});
		const cards = (s.cards ?? []).map((c) => {
			const e = G(g);
			const w = Math.min(240 / s.cards!.length - 4, Math.max(56, wide(c, 17) + 14));
			rect(e, -w / 2, -15, w, 30, 5, "fill:#fff3a6");
			txt(e, 0, 0, c, 17, w - 8);
			return { e, w };
		});
		const n = cards.length;
		return (k, phase) => {
			drawers.forEach((d, j) => {
				move(d, 0, phase === 0 && j < n ? 14 * ease(span(k, 0, 0.3)) * (1 - ease(span(k, 0.8, 1))) : 0);
			});
			cards.forEach(({ e }, j) => {
				const q = ease(span(k, 0.25 + j * 0.1, 0.75 + j * 0.1));
				const [x, y] = spots[j] ?? [0, -54];
				op(e, phase === 0 && k > 0.2 ? 1 : 0);
				move(
					e,
					lerp(x + 29, (j - (n - 1) / 2) * Math.min(78, 240 / n), q),
					lerp(y + 16, 16, q),
					(j % 2 ? 5 : -5) * q,
					0.4 + 0.6 * q,
				);
			});
		};
	};
	const loom = (g: Element, s: Pipeline["stations"][number]): Draw => {
		path(g, "M-88 40V-96H88V40", "uf-line", "stroke-width:5");
		circ(g, -52, -96, 11);
		circ(g, 52, -96, 11);
		const cards = s.cards ?? [];
		const reach = cards.length > 2 ? 66 : 48;
		const x = (i: number) => (cards.length < 2 ? 0 : -reach + (2 * reach * i) / (cards.length - 1));
		const thread = path(
			g,
			`M${x(0)} 8C-40 -110 40 -110 ${x(cards.length - 1)} 8`,
			"uf-line",
			"stroke:#e4572e;stroke-width:3.5",
		);
		const length = thread.getTotalLength();
		const bead = circ(g, 0, 0, 8, "fill:#e4572e");
		const drawn = cards.map((c) => {
			const e = G(g);
			const w = Math.min(
				cards.length > 2 ? (2 * reach) / (cards.length - 1) - 3 : 90,
				Math.max(40, wide(c, 17) + 12),
			);
			rect(e, -w / 2, -15, w, 30, 5, "fill:#fff3a6");
			return { e, label: txt(e, 0, 0, c, 17, w - 8) };
		});
		return (k, phase) => {
			const pull = phase < 0 ? 0 : phase > 0 ? 1 : span(k, 0.15, 0.8);
			const p = thread.getPointAtLength(length * ease(pull));
			thread.style.strokeDasharray = String(length);
			thread.style.strokeDashoffset = String(phase === 0 ? length * (1 - ease(span(k, 0, 0.3))) : 0);
			op(thread, phase === 0 ? 1 : phase > 0 ? 0.35 : 0);
			op(bead, phase === 0 && pull > 0 && pull < 1 ? 1 : 0);
			bead.setAttribute("cx", String(p.x));
			bead.setAttribute("cy", String(p.y));
			drawn.forEach(({ e, label }, i) => {
				const last = i === drawn.length - 1;
				op(e, phase < 0 ? 0 : 1);
				move(e, x(i), 20, 0, last && phase === 0 ? 1 + 0.25 * Math.sin(Math.PI * span(pull, 0.8, 1)) : 1);
				if (last) label.textContent = pull > 0.92 ? (s.after ?? cards[i]!) : cards[i]!;
			});
		};
	};
	const judge = (g: Element): Draw => {
		rect(g, -104, 8, 208, 30, 6);
		const step = 204 / scored.length;
		const paddles = scored.map((c, i) => {
			const x = -102 + step * (i + 0.5);
			const p = G(g);
			const w = Math.min(54, step - 8);
			path(p, `M${x} 8V-30`, "uf-line");
			rect(p, x - w / 2, -74, w, 44, 20, `fill:${COLORS[i % 6]}`);
			txt(p, x, -52, `${c.score > 0 ? "+" : ""}${c.score}`, 23, w - 10);
			txt(g, x, 23, c.label, 17, step - 6);
			return p;
		});
		return (k, phase) =>
			paddles.forEach((e, j) => {
				const q =
					phase > 0
						? 1
						: phase < 0
							? 0
							: ease(span(k, 0.1 + (j * 0.6) / paddles.length, 0.4 + (j * 0.6) / paddles.length));
				move(e, 0, lerp(46, 0, q));
				op(e, q > 0.02 ? 1 : 0);
			});
	};
	const thermometer = (g: Element): Draw => {
		path(g, "M-86 -96a11 11 0 0 1 22 0V-22a21 21 0 1 1 -22 0Z");
		const fill = rect(g, -80, -60, 10, 50, 4, "fill:#e4572e;stroke:none");
		circ(g, -75, -4, 13, "fill:#e4572e;stroke:none");
		path(g, "M-40 20H92", "uf-line");
		txt(g, 26, 38, t("점수 간격"), 16);
		const balls = scored.map((_, i) => circ(g, 0, 8 - i * 3, 11, `fill:${COLORS[i % 6]}`));
		const label = txt(g, 26, -72, "", 22);
		return (k, phase) => {
			const h = (heat - 0.2) / 2.8;
			fill.setAttribute("y", String(-12 - h * 78));
			fill.setAttribute("height", String(h * 78 + 4));
			label.textContent = t("온도 {}", heat.toFixed(1));
			const low = Math.min(...scored.map((c) => c.score));
			const range = Math.max(...scored.map((c) => c.score)) - low || 1;
			const q = phase > 0 ? 1 : phase < 0 ? 0 : ease(span(k, 0.1, 0.7));
			balls.forEach((e, j) => {
				const place = (scored[j]!.score - low) / range;
				e.setAttribute("cx", String(-36 + lerp(place * 30 + 26, (place / heat / 5) * 128, q)));
			});
		};
	};
	const wheel = (g: Element): Draw => {
		path(g, "M-34 60L-8 -10M34 60L8 -10", "uf-line");
		const disc = G(g);
		circ(g, 0, -28, 9, `fill:${INK}`);
		path(g, "M-12 -112L12 -112L0 -88Z", "uf-ink", "fill:#e4572e");
		const slice = () => {
			disc.replaceChildren();
			let a = 0;
			const r = 72;
			const pt = (v: number, q = r) => [q * Math.sin(v * 2 * Math.PI), -q * Math.cos(v * 2 * Math.PI)] as const;
			shares().forEach((v, i) => {
				const css = `fill:${COLORS[i % 6]}`;
				if (v > 0.999) circ(disc, 0, 0, r, css);
				else {
					const [x1, y1] = pt(a);
					const [x2, y2] = pt(a + v);
					path(disc, `M0 0L${x1} ${y1}A${r} ${r} 0 ${v > 0.5 ? 1 : 0} 1 ${x2} ${y2}Z`, "uf-ink", css);
				}
				if (v > 0.11) {
					const [x, y] = pt(a + v / 2, 44);
					txt(disc, x, y - 8, scored[i]!.label, 17, 56);
					txt(disc, x, y + 9, `${Math.round(v * 100)}%`, 15);
				}
				a += v;
			});
		};
		refresh.push(slice);
		slice();
		return (k, phase) => {
			const s = shares();
			const mid = s.slice(0, pick).reduce((a, b) => a + b, 0) + s[pick]! * 0.55;
			const q = phase > 0 ? 1 : phase < 0 ? 0 : 1 - (1 - span(k, 0, 0.85)) ** 3;
			move(disc, 0, -28, q * (1440 - mid * 360));
		};
	};
	const pressing = (g: Element): Draw => {
		const puffs = [0, 1, 2].map((i) => circ(g, 48 + i * 6, -100 - i * 12, 7 + i * 3));
		rect(g, 38, -96, 20, 34, 3);
		path(g, "M-78 52V-44Q-78 -64 -58 -64H58Q78 -64 78 -44V52H50V26H-50V52Z");
		path(g, "M-60 -64L-68 -96H-16L-24 -64Z");
		circ(g, -20, -20, 25);
		const gear = G(g);
		path(gear, "M0 -17V17M-17 0H17M-12 -12L12 12M12 -12L-12 12", "uf-line");
		circ(gear, 0, 0, 7, "fill:#ffdd33");
		const lamp = circ(g, 38, -34, 8);
		path(g, "M20 -12H58M20 0H48", "uf-line");
		return (k, phase, time) => {
			const on = phase === 0 && k > 0.05 && k < 0.95;
			move(gear, -20, -20, on ? time * 200 : 0);
			lamp.style.fill = on ? "#e4572e" : "#fbfaf6";
			puffs.forEach((p, i) => {
				const q = (time * 0.9 + i / 3) % 1;
				op(p, on ? 1 - q : 0);
				move(p, q * 10, -q * 26);
			});
		};
	};

	// ── the parts of the show: in, each machine, out ──
	type Part = {
		last: number;
		title: string;
		text: string;
		from: number;
		loc: number;
		set: Item[];
		next?: Item[];
		away?: number;
	};
	const start = stop[0]! - 110;
	let set = [make(of.input)];
	let tags: string[] = [];
	let loc = stop[0]! - 90;
	const parts: Part[] = [{ last: 2.5, title: of.title, text: of.intro ?? "", from: start, loc, set }];
	const draws: Draw[] = [];
	const machines: SVGElement[] = [];
	stations.forEach((s, i) => {
		const g = G(svg, { class: "uf-station", transform: `translate(${at[i]!.x} ${at[i]!.y})` });
		svg.insertBefore(g, layer);
		machines.push(g);
		const head = txt(g, 0, i < cols ? -128 : 104, `${i + 1}. ${s.title}`, 24, 250);
		const hw = Math.min(250, wide(head.textContent, 24)) + 16;
		const hy = i < cols ? -124 : 108;
		g.prepend(
			path(g, `M${-hw / 2} ${hy}L${hw / 2} ${hy - 4}L${hw / 2 - 3} ${hy + 12}L${-hw / 2 + 3} ${hy + 15}Z`, "uf-hl"),
		);
		const note = G(g, { class: "uf-note" });
		rect(note, 62, -118, 34, 32, 3, "fill:#ff9ad0");
		txt(note, 79, -101, "!", 26);
		if (s.node) {
			const id = s.node;
			g.classList.add("uf-open");
			g.setAttribute("tabindex", "0");
			g.setAttribute("role", "button");
			g.setAttribute("aria-label", s.title);
			g.addEventListener("click", () => press(id));
			g.addEventListener("keydown", (e) => {
				if ((e as KeyboardEvent).key === "Enter") press(id);
			});
		}
		draws.push(
			s.machine === "cut"
				? cutter(g)
				: s.machine === "lookup"
					? cabinet(g, s, tags)
					: s.machine === "mix"
						? loom(g, s)
						: s.machine === "score"
							? judge(g)
							: s.machine === "temperature"
								? thermometer(g)
								: s.machine === "wheel"
									? wheel(g)
									: pressing(g),
		);
		const carries = ["cut", "lookup", "mix", "press"].includes(s.machine);
		const part: Part = {
			last: LAST[s.machine],
			title: `${i + 1}. ${s.title}`,
			text: s.caption,
			from: loc,
			loc: carries ? stop[i]! : loc,
			set,
		};
		if (part.loc < part.from) part.loc += total;
		if (s.machine === "cut" && s.pieces) {
			tags = s.pieces.map((p) => p.tag ?? "");
			part.next = s.pieces.map((p) => make(p.text, p.tag, undefined, 250 / s.pieces!.length - 8));
		} else if (s.machine === "press" && s.output) part.next = [make(s.output)];
		else if (s.machine === "wheel") {
			part.next = [make(scored[0]!.label, undefined, COLORS[0])];
			part.away = stop[i]!;
		}
		loc = part.away ?? part.loc;
		if (part.next) set = part.next;
		parts.push(part);
	});
	const home = of.loop !== undefined;
	const old = home
		? stations.some((s) => s.machine === "wheel")
			? parts.findLast((p) => p.away !== undefined)!.set
			: []
		: [];
	const back = home ? stop[0]! + total + (old.length ? old.reduce((w, i) => w + i.w + 6, set[0]!.w) / 2 : 0) : loc;
	parts.push({
		last: home ? 5 : 3,
		title: home ? t("처음으로 돌아가요") : t("완성"),
		text: of.loop ?? of.outro ?? "",
		from: loc,
		loc: back,
		set,
	});
	const items = [...new Set(parts.flatMap((p) => [...p.set, ...(p.next ?? [])]))];

	// ── the pencil ──
	const pen = G(svg);
	const legs = [path(pen, "M-7 22l-4 16", "uf-line"), path(pen, "M7 22l4 16", "uf-line")];
	rect(pen, -15, -34, 30, 56, 4, "fill:#ffdd33");
	path(pen, "M-15 -34L0 -62L15 -34Z", "uf-ink", "fill:#f3d2a2");
	path(pen, "M-5 -52L0 -62L5 -52Z", "uf-ink", `fill:${INK}`);
	rect(pen, -15, 12, 30, 13, 4, "fill:#ffad8a");
	const eyes = [circ(pen, -6, -20, 2.6, `fill:${INK}`), circ(pen, 6, -20, 2.6, `fill:${INK}`)];
	path(pen, "M-6 -10q6 7 12 0", "uf-line");
	const arm = path(pen, "M15 -6q14 -2 18 -16", "uf-line");
	const stand = (i: number): { x: number; y: number } => {
		if (i < 1) return { x: 60, y: 172 };
		if (i > stations.length) return home ? { x: 318, y: 182 } : stand(stations.length);
		const wider = ["mix", "score"].includes(stations[i - 1]!.machine) ? -126 : -104;
		const ride = Math.max(
			...[parts[i]!.set, parts[i]!.next ?? []].map((row) => row.reduce((w, item) => w + item.w + 8, 0)),
		);
		return {
			x: at[i - 1]!.x + Math.min(wider, stations[i - 1]!.machine === "score" ? 0 : -ride / 2 - 18),
			y: at[i - 1]!.y + 22,
		};
	};

	const begins = parts.map((_, i) => parts.slice(0, i).reduce((a, p) => a + p.last, 0));
	const end = parts.reduce((a, p) => a + p.last, 0);
	const part = (time: number) => {
		let i = 0;
		while (i < parts.length - 1 && time >= begins[i + 1]!) i++;
		return i;
	};
	const lay = (row: Item[], s: number, spread: number, scale = 1) => {
		const gap = lerp(-4, 8, spread);
		const width = row.reduce((w, i) => w + i.w, 0) + gap * (row.length - 1);
		const p = along(s);
		let x = -width / 2;
		for (const item of row) {
			op(item.g, 1);
			move(item.g, p.x + x + item.w / 2, p.y - 18, 0, scale);
			x += item.w + gap;
		}
	};

	return {
		svg,
		end,
		draws: stations.some((s) => s.machine === "wheel"),
		heats: stations.some((s) => s.machine === "temperature"),
		parts: parts.length,
		part,
		stop: (i) => begins[i]! + parts[i]!.last * 0.97,
		heat(value) {
			heat = value;
			for (const f of refresh) f();
		},
		draw(to) {
			if (!scored.length) return;
			const s = shares();
			let r = Math.random();
			const found = s.findIndex((v) => {
				r -= v;
				return r < 0;
			});
			pick = to ?? (found < 0 ? s.length - 1 : found);
			for (const p of parts) {
				if (p.away === undefined) continue;
				const [won] = p.next!;
				won!.label.textContent = scored[pick]!.label;
				won!.box.style.fill = COLORS[pick % 6]!;
			}
		},
		seek(time, follow) {
			const i = part(time);
			const now = parts[i]!;
			const p = clamp((time - begins[i]!) / now.last);
			const walk = ease(p / 0.3);
			const k = span(p, 0.3, 0.92);
			tread.style.strokeDashoffset = String(-time * 36);
			stations.forEach((s, j) => {
				const g = machines[j]!;
				const state = mark(s.node);
				g.classList.toggle("uf-done", state === "done");
				g.classList.toggle("uf-gap", state === "gap");
				g.classList.toggle("uf-sketch", state !== "done" && i !== j + 1);
				draws[j]!(k, Math.sign(i - 1 - j), time);
			});
			for (const item of items) op(item.g, 0);
			if (i === 0) lay(now.set, lerp(now.from, now.loc, ease(p)), 1);
			else if (i === parts.length - 1) {
				if (home) {
					const go = ease(span(p, 0.05, 0.8));
					lay(now.set, lerp(now.from, now.loc, go), 1);
					const again = ease(span(p, 0.5, 0.8));
					if (old.length && again > 0) {
						lay(old, stop[0]! - set[0]!.w / 2, 1);
						for (const item of old) op(item.g, again);
					}
				} else lay(now.set, now.loc, 1, 1 + 0.12 * Math.abs(Math.sin(p * Math.PI * 4)) * (1 - p));
			} else {
				const s = lerp(now.from, now.loc, walk);
				if (now.away !== undefined) {
					lay(now.set, s, 1);
					if (k > 0.85) lay(now.next!, now.away, 1, 0.4 + 0.6 * ease(span(k, 0.85, 1)));
				} else if (now.next && k >= 0.45) {
					const q = ease(span(k, 0.45, 0.8));
					lay(now.next, s, q);
					for (const item of now.next) if (item.tag) op(item.tag, ease(span(k, 0.7, 1)));
				} else lay(now.set, s, 1);
			}
			// the pencil hops along
			const a = stand(i - 1);
			const b = stand(i);
			const steps = i > 0 && walk < 1 ? Math.sin(time * 18) * 22 : 0;
			move(
				pen,
				lerp(a.x, b.x, walk),
				lerp(a.y, b.y, walk) - Math.sin(Math.PI * walk) * 46 + (p > 0.3 ? Math.sin(time * 4) * 2 : 0),
				Math.sin(Math.PI * walk) * 10,
			);
			legs[0]!.setAttribute("transform", `rotate(${steps} -7 22)`);
			legs[1]!.setAttribute("transform", `rotate(${-steps} 7 22)`);
			arm.setAttribute("transform", `rotate(${p > 0.3 ? Math.sin(time * 6) * 12 : 0} 15 -6)`);
			for (const e of eyes) e.setAttribute("r", time % 3 < 0.12 ? "0.7" : "2.6");
			// the camera
			const view = (j: number) =>
				j < 1 || j > stations.length ? [0, 30, W, 590] : [at[j - 1]!.x - 210, at[j - 1]!.y - 160, 400, 330];
			const from = view(i - 1);
			const to = view(i);
			svg.setAttribute(
				"viewBox",
				(follow ? from.map((v, j) => lerp(v, to[j]!, ease(p / 0.35))) : view(0)).join(" "),
			);
			const won = now.away !== undefined && k > 0.85;
			return {
				title: now.title,
				text: won ? t("이번엔 ‘{}’. 다시 뽑으면 달라질 수 있어요.", scored[pick]!.label) : now.text,
			};
		},
	};
}
