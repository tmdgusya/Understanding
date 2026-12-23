// The memory drawn as a map on one canvas: a topic is an island, a concept a village on it, a link a path or, between
// islands, a sea route. What is worth recalling again lies in fog; what has lasted has trees. Closer in, more is said.
import { type Link, linkKey, type Relation } from "./memory-rules.ts";

export type Village = {
	readonly id: string;
	readonly topic: string;
	readonly title: string;
	readonly headline: string;
	readonly strength: number;
	readonly due: boolean;
	readonly x: number;
	readonly y: number;
};
export type Isles = { readonly villages: readonly Village[]; readonly links: readonly Link[] };
export type Chart = {
	/** `chosen`: a concept's id, or empty. */
	draw(isles: Isles, chosen: string, relation: (rel: Relation) => string): void;
	zoom(by: number): void;
	/** Shows everything, or one topic. */
	fit(topic?: string): void;
	destroy(): void;
};
type On = {
	village(id: string): void;
	topic(name: string): void;
	sea(): void;
	moved(id: string, x: number, y: number): void;
};

type Point = { x: number; y: number };
type Spot = { -readonly [K in keyof Village]: Village[K] } & { born: number; hue: readonly [string, string] };
type Isle = { name: string; own: Spot[]; x: number; y: number; top: number; paths: [Spot, Spot][] };

const INK = "#22304f";
const FAINT = "#59637f";
const HUES = [
	["#cfe8b9", "#8fbf72"],
	["#f6e2a6", "#d8b45a"],
	["#f3cfd8", "#d88ea4"],
	["#d5d3f1", "#9a94d6"],
	["#c4e6e0", "#74b9ad"],
	["#f5d3b3", "#d99b62"],
] as const;
/** Smaller than this only the topics have names. */
const FAR = 0.42;
/** Larger than this a concept says what it is. */
const CLOSE = 1.25;
/** With more links than this, sea routes stay faint until one of their ends is chosen. */
const BUSY = 60;
/** Room at the foot for the zoom buttons. */
const BUTTONS = 46;
const FONT = "system-ui, sans-serif";

const chance = (seed: string) => {
	let h = 2166136261;
	for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
	h = Math.imul(h ^ (h >>> 15), 2246822507);
	return ((h ^ (h >>> 13)) >>> 0) / 2 ** 32;
};
/** The point a line bends to. */
const bent = (a: Point, b: Point, by = 0.12): Point => ({
	x: (a.x + b.x) / 2 - (b.y - a.y) * by,
	y: (a.y + b.y) / 2 + (b.x - a.x) * by,
});

export function chart(canvas: HTMLCanvasElement, on: On): Chart {
	const g = canvas.getContext("2d")!;
	const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
	let spots: Spot[] = [];
	let at = new Map<string, Spot>();
	let near = new Map<string, Link[]>();
	let links: readonly Link[] = [];
	let isles: Isle[] = [];
	let names: { name: string; box: readonly [number, number, number, number] }[] = [];
	let relation: (rel: Relation) => string = (rel) => rel;
	let chosen = "";
	let hover = "";
	let started = false;
	/** Whether the person has moved the map: until then it keeps showing everything. */
	let steered = false;
	let [W, H, dpr] = [0, 0, 1];
	let cam = { x: 0, y: 0, k: 1 };
	let goal = cam;
	let frame = 0;
	let last = 0;

	const wake = () => {
		if (!frame)
			frame = requestAnimationFrame((now) => {
				last = now;
				tick(now);
			});
	};
	const go = (to: typeof goal) => {
		goal = to;
		if (calm || !started) cam = to;
		wake();
	};
	const sx = (x: number) => (x - cam.x) * cam.k + W / 2;
	const sy = (y: number) => (y - cam.y) * cam.k + H / 2;

	/** Topics in the order they were given: an island keeps its colour while others come after it. */
	function shape() {
		const by = new Map<string, Spot[]>();
		for (const s of spots) by.set(s.topic, [...(by.get(s.topic) ?? []), s]);
		isles = [...by].map(([name, own], i) => {
			for (const s of own) s.hue = HUES[i % HUES.length]!;
			// land joins each village to the nearest one that is already joined
			const paths: [Spot, Spot][] = [];
			const joined = [own[0]!];
			const left = new Set(own.slice(1));
			while (left.size) {
				let best: [number, Spot, Spot] | undefined;
				for (const a of joined)
					for (const b of left) {
						const d = Math.hypot(a.x - b.x, a.y - b.y);
						if (!best || d < best[0]) best = [d, a, b];
					}
				paths.push([best![1], best![2]]);
				joined.push(best![2]);
				left.delete(best![2]);
			}
			return {
				name,
				own,
				x: own.reduce((sum, s) => sum + s.x, 0) / own.length,
				y: own.reduce((sum, s) => sum + s.y, 0) / own.length,
				top: Math.min(...own.map((s) => s.y)),
				paths,
			};
		});
	}
	function view(of: readonly Point[], pad: number) {
		if (!of.length || !W || !H) return cam;
		const xs = of.map((p) => p.x);
		const ys = of.map((p) => p.y);
		const [left, right, top, foot] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
		const k = Math.min(W / (right - left + pad * 2), (H - BUTTONS) / (foot - top + pad * 2), 1.8);
		return { x: (left + right) / 2, y: (top + foot) / 2 + BUTTONS / 2 / k, k };
	}
	function fit(topic?: string) {
		steered = topic !== undefined;
		go(view(topic === undefined ? spots : spots.filter((s) => s.topic === topic), 100));
	}
	const others = (id: string) => (near.get(id) ?? []).flatMap((l) => at.get(l.from === id ? l.to : l.from) ?? []);

	// ── drawing ──
	const grown = (s: Spot, now: number) => {
		const t = calm ? 1 : Math.min(1, Math.max(0, (now - s.born) / 900));
		return 1 - (1 - t) ** 3;
	};
	const dot = (x: number, y: number, r: number) => {
		g.beginPath();
		g.arc(x, y, Math.max(0, r), 0, Math.PI * 2);
		g.fill();
	};
	const curve = (a: Point, b: Point, by?: number) => {
		const m = bent(a, b, by);
		g.beginPath();
		g.moveTo(a.x, a.y);
		g.quadraticCurveTo(m.x, m.y, b.x, b.y);
		g.stroke();
	};
	function sea() {
		g.fillStyle = "#d3e8ef";
		g.fillRect(0, 0, W, H);
		g.strokeStyle = "#c0dce6";
		g.lineWidth = 1.4;
		const step = 74 * Math.max(0.7, Math.min(1.4, cam.k));
		const [ox, oy] = [W / 2 - cam.x * cam.k, H / 2 - cam.y * cam.k];
		for (let row = Math.floor(-oy / step); row * step + oy < H + step; row++)
			for (let column = Math.floor(-ox / step) - 1; column * step + ox < W + step; column++) {
				const [x, y] = [column * step + ox + (row % 2 ? step / 2 : 0), row * step + oy];
				g.beginPath();
				g.arc(x, y, 6, Math.PI * 1.15, Math.PI * 1.85);
				g.arc(x + 11, y, 6, Math.PI * 1.15, Math.PI * 1.85);
				g.stroke();
			}
	}
	function land(isle: Isle, reach: number, color: string, now: number) {
		g.strokeStyle = color;
		g.fillStyle = color;
		for (const [a, b] of isle.paths) {
			g.lineWidth = Math.max(0.01, reach * 1.45 * Math.min(grown(a, now), grown(b, now)));
			curve(a, b, (chance(a.id + b.id) - 0.5) * 0.35);
		}
		for (const s of isle.own) {
			const e = grown(s, now);
			for (let i = 0; i < 4; i++) {
				const turn = chance(s.id + i) * 7;
				dot(
					s.x + Math.cos(turn) * reach * 0.28,
					s.y + 8 + Math.sin(turn) * reach * 0.2,
					reach * (0.72 + chance(`${s.id}r${i}`) * 0.32) * e,
				);
			}
		}
	}
	function trees(s: Spot) {
		g.fillStyle = s.hue[1];
		for (let i = 0; i < 3; i++) {
			const x = s.x + (i - 1) * 15 + (chance(`${s.id}t${i}`) - 0.5) * 8;
			const y = s.y - 30 - (i % 2) * 7;
			g.beginPath();
			g.moveTo(x, y - 9);
			g.lineTo(x + 6, y + 3);
			g.lineTo(x - 6, y + 3);
			g.fill();
		}
	}
	function fog(s: Spot) {
		for (let i = 0; i < 4; i++) {
			const [x, y] = [s.x + (i - 1.5) * 17, s.y + Math.sin(i * 2.1) * 7];
			const cloud = g.createRadialGradient(x, y, 0, x, y, 27);
			cloud.addColorStop(0, "#ffffffd9");
			cloud.addColorStop(1, "#ffffff00");
			g.fillStyle = cloud;
			dot(x, y, 27);
		}
	}
	const size = (s: Spot) => 9.7 + s.strength * 1.7;

	function paint(now: number) {
		g.setTransform(dpr, 0, 0, dpr, 0, 0);
		g.globalAlpha = 1;
		g.setLineDash([]);
		g.lineCap = "round";
		g.lineJoin = "round";
		sea();
		const focus = at.has(hover) ? hover : at.has(chosen) ? chosen : "";
		const lit = new Set(focus ? [focus, ...others(focus).map((s) => s.id)] : []);
		const shown = (s: Spot) => !focus || lit.has(s.id);
		const far = cam.k < FAR;

		g.save();
		g.translate(W / 2, H / 2);
		g.scale(cam.k, cam.k);
		g.translate(-cam.x, -cam.y);
		for (const isle of isles) land(isle, 72, "#c2e0ea", now);
		for (const isle of isles) land(isle, 62, "#fbf4dc", now);
		for (const isle of isles) land(isle, 55, isle.own[0]!.hue[0], now);
		for (const s of spots) {
			g.globalAlpha = 0.75 * grown(s, now);
			if (s.strength >= 3 && !s.due) trees(s);
		}
		for (const l of links) {
			const [a, b] = [at.get(l.from), at.get(l.to)];
			if (!a || !b) continue;
			const own = focus === l.from || focus === l.to;
			const cross = a.topic !== b.topic;
			const quiet = cross && links.length > BUSY;
			g.globalAlpha =
				(own ? 1 : focus || quiet ? 0.13 : cross ? 0.6 : 0.85) * Math.min(grown(a, now), grown(b, now));
			g.setLineDash(l.rel === "contrast" ? [9, 8] : cross ? [1, 9] : []);
			g.strokeStyle = !own ? "#5b6684" : l.rel === "contrast" ? "#c9261c" : l.rel === "same" ? "#1f63ad" : INK;
			g.lineWidth = own || cross ? 3.4 : 2.4;
			curve(a, b);
			g.setLineDash([]);
			if (!own || calm) continue;
			// something travels the way the link points
			const u = (now / 1500 + chance(linkKey(l.from, l.to))) % 1;
			const m = bent(a, b);
			g.fillStyle = g.strokeStyle;
			dot(
				(1 - u) ** 2 * a.x + 2 * (1 - u) * u * m.x + u * u * b.x,
				(1 - u) ** 2 * a.y + 2 * (1 - u) * u * m.y + u * u * b.y,
				5,
			);
		}
		for (const s of spots) {
			const e = grown(s, now);
			g.globalAlpha = (shown(s) ? 1 : 0.25) * e;
			if (s.due) fog(s);
			const r = size(s) * e * (far ? 1.35 : 1);
			g.fillStyle = s.id === chosen ? "#ffdd33" : s.due ? "#eef1f4" : "#fff";
			g.strokeStyle = s.due ? "#8a92a8" : INK;
			g.lineWidth = 2.8;
			dot(s.x, s.y, r);
			g.stroke();
			g.fillStyle = s.due ? "#a9b0c2" : INK;
			dot(s.x, s.y, r * 0.42);
		}
		g.restore();
		write(now, focus, shown, far);
	}

	/** Names keep one size on the screen. The ones that matter most come first, and none lies on another. */
	function write(now: number, focus: string, shown: (s: Spot) => boolean, far: boolean) {
		const taken: (readonly [number, number, number, number])[] = [];
		const say = (words: string, x: number, y: number, px: number, color: string, weight: number, must = false) => {
			g.font = `${weight} ${px}px ${FONT}`;
			const w = g.measureText(words).width + 8;
			const box = [x - w / 2, y - px, x + w / 2, y + 7] as const;
			if (box[2] < 0 || box[0] > W || box[3] < 0 || box[1] > H) return undefined;
			if (!must && taken.some((q) => box[0] < q[2] && box[2] > q[0] && box[1] < q[3] && box[3] > q[1]))
				return undefined;
			taken.push(box);
			g.lineWidth = 4.5;
			g.strokeStyle = "#ffffffcc";
			g.strokeText(words, x, y);
			g.fillStyle = color;
			g.fillText(words, x, y);
			return box;
		};
		const name = (s: Spot) => {
			const e = grown(s, now);
			if (e < 0.6) return;
			g.globalAlpha = shown(s) ? 1 : 0.3;
			const y = sy(s.y) + (size(s) + 4) * cam.k + 17;
			const box = say(s.title, sx(s.x), y, 15, s.due ? FAINT : INK, 700, s.id === chosen);
			if (box && cam.k > CLOSE) {
				const words = [...s.headline];
				say(words.length > 34 ? `${words.slice(0, 33).join("")}…` : s.headline, sx(s.x), y + 19, 13, FAINT, 400);
			}
			g.globalAlpha = 1;
		};
		g.textAlign = "center";
		names = [];
		const first = new Set<string>();
		for (const s of [at.get(chosen), at.get(hover), ...(focus ? others(focus) : [])]) {
			if (!s || first.has(s.id)) continue;
			first.add(s.id);
			name(s);
		}
		for (const isle of isles.toSorted((a, b) => b.own.length - a.own.length)) {
			const letters = [...isle.name];
			const most = far ? 12 : 30;
			const words = letters.length > most ? `${letters.slice(0, most - 1).join("")}…` : isle.name;
			g.globalAlpha = (isle.own.some(shown) ? 1 : 0.3) * Math.max(...isle.own.map((s) => grown(s, now)));
			const y = far ? sy(isle.y) + 6 : sy(isle.top) - Math.max(34, 58 * cam.k);
			// a name stays on the screen as long as its island does
			g.font = `800 ${far ? 15 : 18}px ${FONT}`;
			const half = g.measureText(words).width / 2 + 8;
			const seen = isle.own.some((s) => sx(s.x) > 0 && sx(s.x) < W);
			const x = seen && half * 2 < W ? Math.min(W - half, Math.max(half, sx(isle.x))) : sx(isle.x);
			for (const shift of [0, 24, -24, 46, -46, 68]) {
				const box = say(words, x, y + shift, far ? 15 : 18, INK, 800);
				if (!box) continue;
				names.push({ name: isle.name, box });
				break;
			}
			g.globalAlpha = 1;
		}
		const mine = at.get(chosen);
		if (mine && !far)
			for (const l of near.get(chosen) ?? []) {
				const [a, b] = [at.get(l.from), at.get(l.to)];
				if (!a || !b) continue;
				const m = bent(a, b);
				const color = l.rel === "contrast" ? "#b3201a" : l.rel === "same" ? "#1f63ad" : FAINT;
				say(relation(l.rel), sx((a.x + b.x) / 4 + m.x / 2), sy((a.y + b.y) / 4 + m.y / 2) + 4, 13, color, 700);
			}
		if (!far) for (const s of spots) if (!first.has(s.id)) name(s);
	}

	function tick(now: number) {
		frame = 0;
		const passed = Math.min(60, now - last);
		last = now;
		const moving = Math.abs(goal.k - cam.k) > 0.0005 || Math.hypot(goal.x - cam.x, goal.y - cam.y) > 0.2;
		if (moving) {
			const by = calm ? 1 : 1 - Math.exp(-Math.max(8, passed) / 130);
			cam = {
				x: cam.x + (goal.x - cam.x) * by,
				y: cam.y + (goal.y - cam.y) * by,
				k: cam.k + (goal.k - cam.k) * by,
			};
		}
		if (W && H) paint(now);
		const alive = !calm && (at.has(chosen) || at.has(hover) || spots.some((s) => now - s.born < 1_000));
		if (moving || alive) frame = requestAnimationFrame(tick);
	}

	// ── moving around ──
	function zoom(by: number, x = W / 2, y = H / 2) {
		steered = true;
		const k = Math.min(3, Math.max(0.05, goal.k * by));
		const [wx, wy] = [goal.x + (x - W / 2) / goal.k, goal.y + (y - H / 2) / goal.k];
		goal = { k, x: wx - (x - W / 2) / k, y: wy - (y - H / 2) / k };
		if (calm) cam = goal;
		wake();
	}
	function hit(x: number, y: number) {
		let best: Spot | undefined;
		let within = Math.max(20, 24 * cam.k);
		for (const s of spots) {
			const d = Math.hypot(sx(s.x) - x, sy(s.y) - y);
			if (d < within) [within, best] = [d, s];
		}
		return best;
	}
	const pointers = new Map<number, Point>();
	let start: { x: number; y: number; cam: typeof cam; spot: Spot | undefined } | undefined;
	let dragged = false;
	let pinch = 0;
	const inside = (e: MouseEvent): Point => {
		const box = canvas.getBoundingClientRect();
		return { x: e.clientX - box.left, y: e.clientY - box.top };
	};
	canvas.onpointerdown = (e) => {
		if (e.button !== 0) return;
		canvas.setPointerCapture(e.pointerId);
		const p = inside(e);
		pointers.set(e.pointerId, p);
		dragged = pointers.size > 1;
		pinch = 0;
		goal = cam;
		start = { ...p, cam, spot: pointers.size > 1 ? undefined : hit(p.x, p.y) };
	};
	canvas.onpointermove = (e) => {
		const p = inside(e);
		if (!pointers.has(e.pointerId)) {
			const over = e.pointerType === "mouse" ? (hit(p.x, p.y)?.id ?? "") : "";
			if (over === hover) return;
			hover = over;
			canvas.style.cursor = over ? "pointer" : "grab";
			wake();
			return;
		}
		pointers.set(e.pointerId, p);
		if (pointers.size > 1) {
			const [a, b] = [...pointers.values()] as [Point, Point];
			const d = Math.hypot(a.x - b.x, a.y - b.y);
			if (pinch) {
				zoom(d / pinch, (a.x + b.x) / 2, (a.y + b.y) / 2);
				cam = goal;
			}
			pinch = d;
			return;
		}
		if (!start) return;
		const [dx, dy] = [p.x - start.x, p.y - start.y];
		if (!dragged && Math.hypot(dx, dy) < 5) return;
		dragged = true;
		if (start.spot) {
			start.spot.x = cam.x + (p.x - W / 2) / cam.k;
			start.spot.y = cam.y + (p.y - H / 2) / cam.k;
			shape();
		} else {
			steered = true;
			cam = { ...start.cam, x: start.cam.x - dx / cam.k, y: start.cam.y - dy / cam.k };
			goal = cam;
		}
		wake();
	};
	const release = (e: PointerEvent, done: boolean) => {
		if (!pointers.delete(e.pointerId)) return;
		if (pointers.size) {
			// one finger of two is left: it goes on from here
			const [p] = [...pointers.values()] as [Point];
			start = { ...p, cam, spot: undefined };
			return;
		}
		const from = start;
		start = undefined;
		if (!from) return;
		if (dragged) {
			if (from.spot) on.moved(from.spot.id, from.spot.x, from.spot.y);
			return;
		}
		if (!done) return;
		hover = "";
		const named = names.find(({ box: q }) => from.x > q[0] && from.x < q[2] && from.y > q[1] && from.y < q[3]);
		if (from.spot && !(named && cam.k < FAR)) on.village(from.spot.id);
		else if (named) on.topic(named.name);
		else on.sea();
	};
	canvas.onpointerup = (e) => release(e, true);
	canvas.onpointercancel = (e) => release(e, false);
	canvas.onpointerleave = () => {
		if (!hover) return;
		hover = "";
		wake();
	};
	const wheel = (e: WheelEvent) => {
		e.preventDefault();
		const p = inside(e);
		zoom(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0016)), p.x, p.y);
	};
	canvas.addEventListener("wheel", wheel, { passive: false });
	const resized = new ResizeObserver(() => {
		const box = canvas.getBoundingClientRect();
		if (!box.width || !box.height) return;
		dpr = Math.min(2, devicePixelRatio || 1);
		[W, H] = [box.width, box.height];
		canvas.width = Math.round(W * dpr);
		canvas.height = Math.round(H * dpr);
		if (!steered) {
			cam = view(spots, 100);
			goal = cam;
		}
		wake();
	});
	resized.observe(canvas);

	return {
		draw(next, id, says) {
			relation = says;
			links = next.links;
			const now = performance.now();
			const held = dragged && start?.spot ? start.spot.id : "";
			let fresh = 0;
			const before = at;
			spots = next.villages.map((v) => {
				const was = before.get(v.id);
				if (was?.id === held && was) return Object.assign(was, { ...v, x: was.x, y: was.y });
				const born = was ? was.born : started ? now + 300 + fresh++ * 250 : -1e6;
				return { ...v, born, hue: HUES[0] };
			});
			at = new Map(spots.map((s) => [s.id, s]));
			near = new Map();
			for (const l of links) for (const end of [l.from, l.to]) near.set(end, [...(near.get(end) ?? []), l]);
			shape();
			const picked = id !== chosen && at.get(id);
			chosen = id;
			if (picked) {
				steered = true;
				go(view([picked, ...others(id)], 130));
			} else if (fresh || !started) {
				if (!steered || fresh) go(view(spots, 100));
			}
			started = started || spots.length > 0;
			wake();
		},
		zoom: (by) => zoom(by),
		fit,
		destroy() {
			cancelAnimationFrame(frame);
			frame = -1;
			resized.disconnect();
			canvas.removeEventListener("wheel", wheel);
		},
	};
}
