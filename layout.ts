// Where everything on the map goes. Nothing readable may cover anything else: titles wrap inside their column, rows grow
// with them, links go around concepts, and each "?" waits where nothing else is. No DOM: `measure` gives a text's width.

export type Box = { x: number; y: number; w: number; h: number };
type Point = { x: number; y: number };
export type Placed = Point & {
	size: number;
	lines: { text: string; w: number; y: number }[];
	label: Box;
	/** What nothing else may cover: ring, number, title, and the "!" that may come. */
	taken: Box[];
};
export type Route = { d: string; mid: Point; points: Point[] };
export type Layout = { width: number; height: number; nodes: Map<string, Placed>; edges: Map<string, Route> };
type Spec = {
	nodes: readonly { id: string; title: string; col: number; row: number }[];
	edges: readonly { from: string; to: string }[];
};

export const WIDTH = 390;
const COLUMN = [70, 195, 320] as const;
const GUTTER = [7, 132.5, 257.5, 383] as const;
const LABEL = 102;
/** Half the room a "?" or "!" on a link needs. */
export const BADGE = 12;

/** `title` in lines that fit its column: smaller before broken, words before letters. */
export function wrap(title: string, measure: (text: string, size: number) => number) {
	const words = title.trim().split(/\s+/);
	const fill = (parts: string[], glue: string, size: number) => {
		const lines: string[] = [];
		for (const part of parts) {
			const last = lines.at(-1);
			const longer = last === undefined ? part : last + glue + part;
			if (last !== undefined && measure(longer, size) <= LABEL) lines[lines.length - 1] = longer;
			else lines.push(part);
		}
		return lines;
	};
	for (const [size, most] of [
		[19, 2],
		[17, 2],
		[16, 3],
		[14, 3],
	] as const) {
		const lines = fill(words, " ", size);
		if (lines.length <= most && lines.every((l) => measure(l, size) <= LABEL)) return { size, lines };
	}
	const size = 14;
	const lines = words.flatMap((w) => (measure(w, size) <= LABEL ? [w] : fill([...w], "", size)));
	return { size, lines: fill(lines, " ", size) };
}

const hits = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const inside = (p: Point, b: Box, room: number) =>
	p.x > b.x - room && p.x < b.x + b.w + room && p.y > b.y - room && p.y < b.y + b.h + room;

/**
 * The closest rows in which everything has room. Links are placed one by one, so one placed late may find its ways
 * taken: then it goes first and the others go around it.
 */
export function layout(spec: Spec, measure: (text: string, size: number) => number): Layout {
	let best: { plan: Layout; crowded: string[]; worst: number } | undefined;
	// a tangle no order solves ends here; the page still draws every "?" over the lines
	let work = 600;
	for (const gap of [78, 92, 106, 120]) {
		let first: string[] = [];
		for (let round = 0; round < 7; round++) {
			if (best && work < (best.worst < 1000 ? 0 : -1200)) return best.plan;
			work -= spec.edges.length * 2;
			const next = attempt(spec, measure, gap, first);
			if (!best || next.worst < best.worst) best = next;
			if (next.crowded.length === 0) return next.plan;
			first = [...next.crowded, ...first.filter((id) => !next.crowded.includes(id))];
		}
	}
	return best!.plan;
}

function attempt(spec: Spec, measure: (text: string, size: number) => number, gap: number, first: string[]) {
	const nodes = new Map<string, Placed>();
	const cell = new Map(spec.nodes.map((n) => [n.id, n]));
	const labels = new Map(spec.nodes.map((n) => [n.id, wrap(n.title, measure)]));
	const rows = [...new Set(spec.nodes.map((n) => n.row))].sort((a, b) => a - b);
	/** A free lane under each row, for links that go around. */
	const lanes: number[] = [];
	let y = 42;
	for (const row of rows) {
		let bottom = y;
		for (const n of spec.nodes) {
			if (n.row !== row) continue;
			const { size, lines } = labels.get(n.id)!;
			// a little off the grid, the same way every time, as a hand would draw it
			const seed = [...n.id].reduce((sum, c) => sum * 31 + c.charCodeAt(0), 7) % 997;
			const x = COLUMN[Math.min(2, n.col)]! + (seed % 5) - 2;
			const cy = y + (seed % 7) - 3;
			const step = size + 3;
			const w = Math.max(...lines.map((l) => measure(l, size)));
			const label = { x: x - w / 2 - 3, y: cy + 25, w: w + 6, h: lines.length * step + 5 };
			nodes.set(n.id, {
				x,
				y: cy,
				size,
				label,
				lines: lines.map((text, i) => ({ text, w: measure(text, size), y: cy + 25 + size * 0.82 + i * step })),
				taken: [
					{ x: x - 26, y: cy - 25, w: 52, h: 48 },
					{ x: x - 41, y: cy - 25, w: 18, h: 16 },
					{ x: x + 13, y: cy - 38, w: 30, h: 30 },
					label,
				],
			});
			bottom = Math.max(bottom, label.y + label.h);
		}
		lanes.push(bottom + 12);
		y = bottom + gap;
	}
	const height = (lanes.at(-1) ?? 60) + 14;
	const taken = [...nodes.values()].flatMap((n) => n.taken);

	const edges = new Map<string, Route>();
	const badges: Point[] = [];
	const drawn: Point[][] = [];
	const crowded: string[] = [];
	/** Links whose "?" found no free spot at all: worse than any crossing. */
	let blocked = 0;
	const rowOf = new Map(rows.map((row, i) => [row, i]));
	/** Whether some link goes further than next door, and needs the free lanes. */
	const travels = spec.edges.some((e) => {
		const a = cell.get(e.from)!;
		const b = cell.get(e.to)!;
		return Math.abs(a.col - b.col) + Math.abs(rowOf.get(a.row)! - rowOf.get(b.row)!) > 1;
	});
	/** How many links pass a spot already. */
	const busy = new Map<string, number>();
	const spot = (p: Point) => `${Math.round(p.x / 7)},${Math.round(p.y / 7)}`;

	const place = (e: Spec["edges"][number]) => {
		const a = nodes.get(e.from)!;
		const b = nodes.get(e.to)!;
		const ports = (n: Placed) => [
			{ x: n.x + 30, y: n.y, nx: 1, ny: 0 },
			{ x: n.x - 30, y: n.y, nx: -1, ny: 0 },
			{ x: n.x, y: n.y - 29, nx: 0, ny: -1 },
			{ x: n.x, y: n.label.y + n.label.h + 3, nx: 0, ny: 1 },
		];
		const found: { cost: number; d: string; points: Point[] }[] = [];
		const judge = (d: string, points: Point[], extra: number) => {
			let cost = extra;
			for (const [i, p] of points.entries()) {
				if (i > 0) cost += Math.hypot(p.x - points[i - 1]!.x, p.y - points[i - 1]!.y) * 0.25;
				if (p.x < 2 || p.x > WIDTH - 2 || p.y < 2 || p.y > height - 2) cost += 60;
				const end = i < 2 || i > points.length - 3;
				if (taken.some((t) => inside(p, t, end ? 0 : 2))) cost += 5000;
				if (badges.some((o) => Math.hypot(o.x - p.x, o.y - p.y) < BADGE + 2)) cost += 5000;
				if (i > 0) cost += (busy.get(spot(p)) ?? 0) * (i < 3 || i > points.length - 4 ? 4 : 16);
			}
			found.push({ cost, d, points });
		};
		for (const p of ports(a)) {
			for (const q of ports(b)) {
				const dx = q.x - p.x;
				const dy = q.y - p.y;
				const length = Math.hypot(dx, dy) || 1;
				for (const bend of [0.1, -0.1, 0.24, -0.24, 0.4, -0.4]) {
					const c = { x: (p.x + q.x) / 2 + dy * bend, y: (p.y + q.y) / 2 - dx * bend };
					const out = ((c.x - p.x) * p.nx + (c.y - p.y) * p.ny) / (Math.hypot(c.x - p.x, c.y - p.y) || 1);
					const into = ((c.x - q.x) * q.nx + (c.y - q.y) * q.ny) / (Math.hypot(c.x - q.x, c.y - q.y) || 1);
					const turn = (out < 0.25 ? 80 : 0) + (into < 0.25 ? 80 : 0) + (1 - out + 1 - into) * 12;
					const n = Math.max(8, Math.ceil(length / 7));
					const points = Array.from({ length: n + 1 }, (_, i) => {
						const t = i / n;
						const u = 1 - t;
						return {
							x: u * u * p.x + 2 * u * t * c.x + t * t * q.x,
							y: u * u * p.y + 2 * u * t * c.y + t * t * q.y,
						};
					});
					judge(`M${p.x} ${p.y}Q${c.x} ${c.y} ${q.x} ${q.y}`, points, turn + Math.abs(bend) * 20);
				}
			}
		}
		// around: along the gutters between columns and the lanes between rows, which hold nothing else
		const around = (corners: Point[]) => {
			const { d, points } = rounded(corners);
			judge(d, points, 26 + corners.length * 4);
		};
		const ca = Math.min(2, cell.get(e.from)!.col);
		const cb = Math.min(2, cell.get(e.to)!.col);
		for (const shift of [0, 3, -3]) {
			for (const ga of [ca, ca + 1]) {
				const x1 = GUTTER[ga]! + (ga === 0 ? Math.abs(shift) : ga === 3 ? -Math.abs(shift) : shift);
				const from = { x: a.x + (ga === ca ? -30 : 30), y: a.y };
				for (const gb of [cb, cb + 1]) {
					const x2 = GUTTER[gb]! + (gb === 0 ? Math.abs(shift) : gb === 3 ? -Math.abs(shift) : shift);
					const to = { x: b.x + (gb === cb ? -30 : 30), y: b.y };
					if (ga === gb) around([from, { x: x1, y: a.y }, { x: x1, y: b.y }, to]);
					else {
						for (const lane of lanes) {
							const at = lane + shift * 0.8;
							around([from, { x: x1, y: a.y }, { x: x1, y: at }, { x: x2, y: at }, { x: x2, y: b.y }, to]);
						}
					}
				}
			}
		}
		// by the foot of one and the head of the other
		const ra = rowOf.get(cell.get(e.from)!.row)!;
		const rb = rowOf.get(cell.get(e.to)!.row)!;
		const above = rb > 0 ? lanes[rb - 1]! : undefined;
		for (const shift of [0, 3, -3]) {
			const under = lanes[ra]! + shift;
			const over = above === undefined ? undefined : above + shift;
			const foot = [
				{ x: a.x, y: a.label.y + a.label.h + 2 },
				{ x: a.x, y: under },
			];
			const head =
				over === undefined
					? undefined
					: [
							{ x: b.x, y: over },
							{ x: b.x, y: b.y - 29 },
						];
			const beside = (n: Placed, c: number, g: number) => ({
				x: GUTTER[g]! + (g === 0 ? Math.abs(shift) : g === 3 ? -Math.abs(shift) : shift),
				port: { x: n.x + (g === c ? -30 : 30), y: n.y },
			});
			for (const g of [cb, cb + 1]) {
				const { x, port } = beside(b, cb, g);
				around([...foot, { x, y: under }, { x, y: b.y }, port]);
			}
			if (!head || over === undefined) continue;
			for (const g of [ca, ca + 1]) {
				const { x, port } = beside(a, ca, g);
				around([port, { x, y: a.y }, { x, y: over }, ...head]);
			}
			if (ra === rb - 1) around([...foot, ...head]);
			else
				for (const g of [0, 1, 2, 3]) {
					const { x } = beside(a, ca, g);
					around([...foot, { x, y: under }, { x, y: over }, ...head]);
				}
		}
		found.sort((m, n) => m.cost - n.cost);
		/** `strict`: also clear of other lines and of its own arrow. Off concepts and other "?" always. */
		const badge = (points: Point[], strict: boolean, r = BADGE) => {
			let best: { p: Point; cost: number } | undefined;
			for (const [i, p] of points.entries()) {
				if (i < 2) continue;
				// the arrow's head stays in sight
				const tip = points.at(-1)!;
				if (strict && Math.hypot(tip.x - p.x, tip.y - p.y) < BADGE + 9) continue;
				const box = { x: p.x - r, y: p.y - r, w: 2 * r, h: 2 * r };
				if (p.x < r || p.x > WIDTH - r || p.y < r || p.y > height - r) continue;
				if (taken.some((t) => hits(t, box)) || badges.some((o) => Math.hypot(o.x - p.x, o.y - p.y) < 2 * r + 1))
					continue;
				if (strict && drawn.some((line) => line.some((o) => Math.hypot(o.x - p.x, o.y - p.y) < BADGE + 2)))
					continue;
				// leave the lanes open for links that travel
				const lane =
					travels &&
					(GUTTER.some((x) => Math.abs(x - p.x) < BADGE + 3) || lanes.some((l) => Math.abs(l - p.y) < BADGE + 3));
				const cost = Math.abs(i / (points.length - 1) - 0.5) * 30 + (lane ? 25 : 0);
				if (!best || cost < best.cost) best = { p, cost };
			}
			return best?.p;
		};
		let chosen = found[0]!;
		let mid: Point | undefined;
		let clean = true;
		for (const [strict, room] of [
			[true, BADGE],
			[false, BADGE],
			[false, BADGE - 2],
		] as const) {
			for (const f of found.slice(0, strict ? 240 : found.length)) {
				mid = badge(f.points, strict, room);
				if (!mid) continue;
				chosen = f;
				clean = strict && f.cost < 5000;
				break;
			}
			if (mid) break;
		}
		const id = `${e.from}-${e.to}`;
		const along = chosen.points
			.slice(3, -3)
			.filter((p) => drawn.some((o) => o.slice(3, -3).some((q) => Math.hypot(p.x - q.x, p.y - q.y) < 2)));
		if (!mid) blocked++;
		if (!mid || !clean || along.length > 6) crowded.push(id);
		mid ??= chosen.points[Math.floor(chosen.points.length / 2)]!;
		badges.push(mid);
		drawn.push(chosen.points);
		for (const s of new Set(chosen.points.map(spot))) busy.set(s, (busy.get(s) ?? 0) + 1);
		edges.set(id, { d: chosen.d, mid, points: chosen.points });
	};
	// near ones first: they have the least choice
	const far = (e: Spec["edges"][number]) => {
		const a = nodes.get(e.from)!;
		const b = nodes.get(e.to)!;
		return Math.hypot(a.x - b.x, a.y - b.y);
	};
	const turn = (e: Spec["edges"][number]) => {
		const i = first.indexOf(`${e.from}-${e.to}`);
		return i < 0 ? first.length : i;
	};
	for (const e of [...spec.edges].sort((m, n) => turn(m) - turn(n) || far(m) - far(n))) place(e);
	return { plan: { width: WIDTH, height, nodes, edges }, crowded, worst: blocked * 1000 + crowded.length };
}

/** A path through `corners` with soft turns, and points along it. */
function rounded(corners: Point[]) {
	const path = corners.filter((p, i) => i === 0 || Math.hypot(p.x - corners[i - 1]!.x, p.y - corners[i - 1]!.y) > 1);
	let d = `M${path[0]!.x} ${path[0]!.y}`;
	const points: Point[] = [path[0]!];
	const run = (to: Point) => {
		const from = points.at(-1)!;
		const n = Math.max(1, Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / 7));
		for (let i = 1; i <= n; i++)
			points.push({ x: from.x + ((to.x - from.x) * i) / n, y: from.y + ((to.y - from.y) * i) / n });
	};
	for (let i = 1; i < path.length - 1; i++) {
		const [p, c, q] = [path[i - 1]!, path[i]!, path[i + 1]!];
		const l1 = Math.hypot(c.x - p.x, c.y - p.y);
		const l2 = Math.hypot(q.x - c.x, q.y - c.y);
		const r = Math.min(13, l1 / 2, l2 / 2);
		const s = { x: c.x + ((p.x - c.x) * r) / l1, y: c.y + ((p.y - c.y) * r) / l1 };
		const t = { x: c.x + ((q.x - c.x) * r) / l2, y: c.y + ((q.y - c.y) * r) / l2 };
		run(s);
		points.push({ x: (s.x + 2 * c.x + t.x) / 4, y: (s.y + 2 * c.y + t.y) / 4 }, t);
		d += `L${s.x} ${s.y}Q${c.x} ${c.y} ${t.x} ${t.y}`;
	}
	const end = path.at(-1)!;
	run(end);
	return { d: `${d}L${end.x} ${end.y}`, points };
}
