// Where the memory's concepts stand on its map: linked ones near each other, each topic an island of its own. What has a
// place keeps it, so a learner finds it where it was: only what is new looks for a free spot.
import type { Memory } from "./memory-rules.ts";

export type Spot = { x: number; y: number; w: number; h: number };
export type Item = { id: string; topic: string; title: string };
type Body = Spot & { id: string; topic: string; dx: number; dy: number; name: boolean };

/** Handwriting's width, near enough: Hangul about its size, other letters about half. */
export const wide = (text: string, size: number) =>
	[...text].reduce((w, c) => w + (c.charCodeAt(0) > 0x2e80 ? size * 0.95 : size * 0.56), 0);
export const topicKey = (topic: string) => `topic:${topic}`;
/** Room between two boxes of a topic, and between two topics' outlines (their stroke is 52 wide). */
const GAP = 26;
const TOPIC_GAP = 110;

type Box = { x: number; y: number; w: number; h: number };
/** Moves boxes apart, each time the shorter way out of an overlap; `shift` moves one. */
function apart<B extends Box>(boxes: readonly B[], room: number, shift: (box: B, x: number, y: number) => void) {
	for (let k = 0; k < 2_000; k++) {
		let clean = true;
		for (const [i, a] of boxes.entries())
			for (const b of boxes.slice(i + 1)) {
				const x = (a.w + b.w) / 2 + room - Math.abs(a.x - b.x);
				const y = (a.h + b.h) / 2 + room * 0.6 - Math.abs(a.y - b.y);
				if (x <= 0 || y <= 0) continue;
				clean = false;
				const [dx, dy] =
					x < y ? [((a.x < b.x ? -1 : 1) * (x + 0.5)) / 2, 0] : [0, ((a.y < b.y ? -1 : 1) * (y + 0.5)) / 2];
				shift(a, dx, dy);
				shift(b, -dx, -dy);
			}
		if (clean) return;
	}
}

export function place(items: readonly Item[], links: readonly { from: string; to: string }[]) {
	if (!items.length) return { spots: new Map<string, Spot>(), topics: [], width: 1, height: 1 };
	const topics = [...new Set(items.map((i) => i.topic))];
	const bodies: Body[] = [];
	topics.forEach((topic, t) => {
		const own = items.filter((i) => i.topic === topic);
		const far = topics.length > 1 ? 170 * Math.sqrt(topics.length) : 0;
		const angle = (t / topics.length) * Math.PI * 2 - 2.4;
		const [cx, cy] = [Math.cos(angle) * far * 1.4, Math.sin(angle) * far];
		own.forEach((item, i) => {
			const r = 52 * Math.sqrt(i + 0.4);
			const w = Math.max(48, wide(item.title, 18) + 8);
			bodies.push({
				id: item.id,
				topic,
				x: cx + Math.cos(i * 2.4) * r * 1.3,
				y: cy + Math.sin(i * 2.4) * r,
				w,
				h: 66,
				dx: 0,
				dy: 0,
				name: false,
			});
		});
		const w = wide(topic, 21) + 20;
		bodies.push({ id: topicKey(topic), topic, x: cx, y: cy - 90, w, h: 34, dx: 0, dy: 0, name: true });
	});
	const at = new Map(bodies.map((b) => [b.id, b]));
	const pulls = links.flatMap((l) => {
		const [a, b] = [at.get(l.from), at.get(l.to)];
		return a && b ? [[a, b] as const] : [];
	});
	const rounds = bodies.length > 250 ? 80 : 260;
	for (let k = 0; k < rounds; k++) {
		const heat = 1 - k / rounds;
		for (let i = 0; i < bodies.length; i++)
			for (let j = i + 1; j < bodies.length; j++) {
				const [a, b] = [bodies[i]!, bodies[j]!];
				const [x, y] = [a.x - b.x, a.y - b.y];
				const d2 = Math.max(400, x * x + y * y);
				const push = (a.topic === b.topic ? 5_000 : 9_000) / d2;
				const d = Math.sqrt(d2);
				a.dx += (x / d) * push;
				a.dy += (y / d) * push;
				b.dx -= (x / d) * push;
				b.dy -= (y / d) * push;
			}
		for (const [a, b] of pulls) {
			const d = Math.hypot(b.x - a.x, b.y - a.y) || 1;
			const pull = (d - 150) * (a.topic === b.topic ? 0.03 : 0.012);
			a.dx += ((b.x - a.x) / d) * pull;
			a.dy += ((b.y - a.y) / d) * pull;
			b.dx -= ((b.x - a.x) / d) * pull;
			b.dy -= ((b.y - a.y) / d) * pull;
		}
		for (const topic of topics) {
			const own = bodies.filter((b) => b.topic === topic && !b.name);
			const cx = own.reduce((s, b) => s + b.x, 0) / own.length;
			const cy = own.reduce((s, b) => s + b.y, 0) / own.length;
			for (const b of own) {
				b.dx += (cx - b.x) * 0.035 - cx * 0.006;
				b.dy += (cy - b.y) * 0.045 - cy * 0.01;
			}
			const name = at.get(topicKey(topic))!;
			name.dx = (cx - name.x) * 0.3;
			name.dy = (Math.min(...own.map((b) => b.y)) - 62 - name.y) * 0.3;
		}
		for (const b of bodies) {
			const speed = Math.hypot(b.dx, b.dy) || 1;
			const step = Math.min(speed, 24 * heat + 1) / speed;
			b.x += b.dx * step;
			b.y += b.dy * step;
			b.dx = 0;
			b.dy = 0;
		}
	}
	// then apart: first within each topic, then whole topics from each other
	const areas = topics.map((topic) => {
		const own = bodies.filter((b) => b.topic === topic);
		apart(own, GAP, (b, x, y) => {
			b.x += x;
			b.y += y;
		});
		const left = Math.min(...own.map((b) => b.x - b.w / 2));
		const right = Math.max(...own.map((b) => b.x + b.w / 2));
		const top = Math.min(...own.map((b) => b.y - b.h / 2));
		const foot = Math.max(...own.map((b) => b.y + b.h / 2));
		return { own, x: (left + right) / 2, y: (top + foot) / 2, w: right - left, h: foot - top };
	});
	apart(areas, TOPIC_GAP, (area, x, y) => {
		area.x += x;
		area.y += y;
		for (const b of area.own) {
			b.x += x;
			b.y += y;
		}
	});
	const pad = 46;
	const left = Math.min(...bodies.map((b) => b.x - b.w / 2)) - pad;
	const top = Math.min(...bodies.map((b) => b.y - b.h / 2)) - pad;
	const right = Math.max(...bodies.map((b) => b.x + b.w / 2)) + pad;
	const foot = Math.max(...bodies.map((b) => b.y + b.h / 2)) + pad;
	return {
		spots: new Map<string, Spot>(bodies.map((b) => [b.id, { x: b.x - left, y: b.y - top, w: b.w, h: b.h }] as const)),
		topics,
		width: right - left,
		height: foot - top,
	};
}

type At = { x: number; y: number };
/** Names are drawn at one size whatever the zoom: a little more room than the layout asks. */
const LOOSE = 1.12;
const TURNS = 24;

/** The spots around `from`, nearest first. */
function* around(from: At, first: number, step: number, turn: number): Generator<At[]> {
	for (let r = first; r < 20_000; r += step)
		yield Array.from({ length: r === 0 ? 1 : TURNS }, (_, i) => {
			const angle = turn + (i / TURNS) * Math.PI * 2;
			return { x: from.x + Math.cos(angle) * r * 1.15, y: from.y + Math.sin(angle) * r };
		});
}
const middle = (all: readonly At[]): At => ({
	x: all.reduce((s, a) => s + a.x, 0) / (all.length || 1),
	y: all.reduce((s, a) => s + a.y, 0) / (all.length || 1),
});
const clear = (a: At, b: At, x: number, y: number) => Math.abs(a.x - b.x) >= x || Math.abs(a.y - b.y) >= y;

/** The memory with a place for every concept. The ones that had one stay there; `memory` itself when all did. */
export function settled(memory: Memory): Memory {
	const items = Object.entries(memory.concepts)
		.filter(([, c]) => !c.whole)
		.map(([id, c]) => ({ id, topic: c.topic, title: c.title }));
	const waiting = items.filter((i) => !Object.hasOwn(memory.spots, i.id));
	if (!waiting.length) return memory;
	const links = Object.values(memory.links);
	const spots: Record<string, At> = { ...memory.spots };
	const put = (id: string, at: At) => {
		spots[id] = { x: Math.round(at.x), y: Math.round(at.y) };
	};
	if (waiting.length === items.length) {
		const plan = place(items, links);
		for (const { id } of items) {
			const { x, y } = plan.spots.get(id)!;
			put(id, { x: x * LOOSE, y: y * LOOSE });
		}
		return { ...memory, spots };
	}
	const placed = () => items.filter((i) => Object.hasOwn(spots, i.id));
	const linked = (id: string) => links.flatMap((l) => (l.from === id ? [l.to] : l.to === id ? [l.from] : []));

	for (const topic of new Set(waiting.map((i) => i.topic))) {
		const fresh = waiting.filter((i) => i.topic === topic);
		const others = placed().filter((i) => i.topic !== topic);
		const own = placed().filter((i) => i.topic === topic);
		if (!own.length) {
			// a new island, laid out by itself, near what it is linked to
			const plan = place(fresh, links);
			const shape = fresh.map(({ id }) => {
				const { x, y } = plan.spots.get(id)!;
				return { id, x: x * LOOSE, y: y * LOOSE };
			});
			const centre = middle(shape);
			const near = fresh.flatMap(({ id }) => linked(id)).filter((id) => others.some((o) => o.id === id));
			const goal = middle((near.length ? near : others.map((o) => o.id)).map((id) => spots[id]!));
			search: for (const ring of around(goal, 0, 30, 0.4))
				for (const at of ring) {
					const moved = shape.map((s) => ({ id: s.id, x: s.x - centre.x + at.x, y: s.y - centre.y + at.y }));
					// above it there is room for the next island's name
					if (!moved.every((m) => others.every((o) => clear(m, spots[o.id]!, 180, 195)))) continue;
					for (const m of moved) put(m.id, m);
					break search;
				}
			continue;
		}
		const left = [...fresh];
		while (left.length) {
			// the one linked to the island first, so a chain grows link by link
			const next = left.findIndex((i) => linked(i.id).some((id) => own.some((o) => o.id === id)));
			const [item] = left.splice(Math.max(0, next), 1) as [Item];
			const near = linked(item.id).filter((id) => own.some((o) => o.id === id));
			const centre = middle(own.map((o) => spots[o.id]!));
			const from = near.length ? middle(near.map((id) => spots[id]!)) : centre;
			const w = Math.max(48, wide(item.title, 18));
			for (const ring of around(from, 85, 18, own.length)) {
				const free = ring.filter(
					(at) =>
						own.every((o) => clear(at, spots[o.id]!, (w + Math.max(48, wide(o.title, 18))) / 2 + 20, 88)) &&
						others.every((o) => clear(at, spots[o.id]!, 180, 160)),
				);
				if (!free.length) continue;
				const far = (at: At) => Math.hypot(at.x - centre.x, at.y - centre.y);
				put(
					item.id,
					free.reduce((a, b) => (far(b) < far(a) ? b : a)),
				);
				own.push(item);
				break;
			}
		}
	}
	return { ...memory, spots };
}
