// Nothing readable on a map covers anything else, whatever the titles and links. Random maps, fixed seed.
import assert from "node:assert/strict";
import { test } from "node:test";
import { BADGE, type Box, layout, WIDTH } from "../layout.ts";

const measure = (text: string, size: number) =>
	[...text].reduce(
		(w, c) => w + (c.charCodeAt(0) > 0x2e80 ? 0.95 : c === " " ? 0.45 : /[mwMW]/.test(c) ? 0.85 : 0.62),
		0,
	) * size;
const over = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

export function problems(spec: Parameters<typeof layout>[0]) {
	const l = layout(spec, measure);
	const out: string[] = [];
	const nodes = [...l.nodes];
	const badges = [...l.edges].map(([id, r]) => ({
		id,
		box: { x: r.mid.x - BADGE, y: r.mid.y - BADGE, w: 2 * BADGE, h: 2 * BADGE },
	}));
	for (const [id, n] of nodes) {
		if (n.label.x < 0 || n.label.x + n.label.w > WIDTH || n.label.y + n.label.h > l.height)
			out.push(`${id} leaves the page`);
		if (
			n.lines
				.map((x) => x.text)
				.join("")
				.replace(/\s/g, "") !== spec.nodes.find((x) => x.id === id)!.title.replace(/\s/g, "")
		)
			out.push(`${id} lost letters`);
		for (const [other, m] of nodes)
			if (id < other && n.taken.some((a) => m.taken.some((b) => over(a, b)))) out.push(`${id} covers ${other}`);
	}
	for (const [i, b] of badges.entries()) {
		if (nodes.some(([, n]) => n.taken.some((t) => over(t, b.box)))) out.push(`? of ${b.id} on a concept`);
		if (badges.slice(i + 1).some((c) => Math.hypot(b.box.x - c.box.x, b.box.y - c.box.y) < 2 * BADGE))
			out.push(`? of ${b.id} on another`);
	}
	for (const [id, r] of l.edges)
		if (
			r.points
				.slice(2, -2)
				.some((p) => nodes.some(([, n]) => n.taken.some((t) => over(t, { ...p, w: 0.1, h: 0.1 }))))
		)
			out.push(`link ${id} through a concept`);
	for (const [id, r] of l.edges)
		for (const b of badges)
			if (b.id !== id && r.points.some((p) => Math.hypot(p.x - b.box.x - BADGE, p.y - b.box.y - BADGE) < BADGE))
				out.push(`link ${id} through the ? of ${b.id}`);
	for (const [id, r] of l.edges) {
		const tip = r.points.at(-1)!;
		if (Math.hypot(tip.x - r.mid.x, tip.y - r.mid.y) < BADGE + 6) out.push(`the ? of ${id} hides its arrow`);
	}
	const lines = [...l.edges];
	for (const [i, [id, r]] of lines.entries())
		for (const [other, o] of lines.slice(i + 1)) {
			const shared = r.points
				.slice(3, -3)
				.filter((p) => o.points.slice(3, -3).some((q) => Math.hypot(p.x - q.x, p.y - q.y) < 2)).length;
			if (shared > 6) out.push(`links ${id} and ${other} run on top of each other`);
		}
	return out;
}

test("the map that overlapped", () => {
	const titles = [
		"고정은 신호다",
		"왼쪽은 어디인가를 정함",
		"에이전트가 스스로 알게",
		"얘기 부탁보다 검사",
		"확인할 길을 없앨 때",
		"남은 나쁜 예 치우기",
		"옮기지 않을 때",
		"쌓이면 맡길 수 있다",
	];
	const cells = [
		[0, 0],
		[1, 0],
		[2, 0],
		[2, 1],
		[1, 1],
		[0, 1],
		[0, 2],
		[1, 2],
	];
	const nodes = titles.map((title, i) => ({ id: `n${i + 1}`, title, col: cells[i]![0]!, row: cells[i]![1]! }));
	const edges = [...nodes.slice(1).map((n, i) => ({ from: `n${i + 1}`, to: n.id })), { from: "n1", to: "n8" }];
	assert.deepEqual(problems({ nodes, edges }), []);
});

/** A repeatable stream of numbers in 0..1. */
function numbers(seed: number) {
	let s = seed;
	return () => {
		s = (s + 0x6d2b79f5) | 0;
		let x = Math.imul(s ^ (s >>> 15), 1 | s);
		x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
		return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
	};
}
const words = [
	"온도",
	"에이전트가",
	"스스로",
	"확인할",
	"길을",
	"신호다",
	"a",
	"of",
	"Temperature",
	"WWWWWWWW",
	"internationalizing",
	"가나다라마바사아자차카타파하",
	"score",
	"왼쪽은",
];

/** `snake`: concepts in the order the map tells agents to lay them, with a few links back; else anything at all. */
function maps(count: number, seed: number, snake: boolean) {
	const random = numbers(seed);
	const pick = <T>(list: readonly T[]) => list[Math.floor(random() * list.length)]!;
	return Array.from({ length: count }, () => {
		const size = 3 + Math.floor(random() * (snake ? 10 : 14));
		const rows = Math.ceil(size / 3) + (snake ? 0 : Math.floor(random() * 2));
		const grid = Array.from({ length: rows * 3 }, (_, i) => {
			const row = Math.floor(i / 3);
			return { col: snake && row % 2 ? 2 - (i % 3) : i % 3, row, by: random() };
		});
		if (!snake) grid.sort((a, b) => a.by - b.by);
		const nodes = grid.slice(0, size).map(({ col, row }, i) => {
			let title: string = pick(words);
			while (random() < 0.65 && title.length < 16) title += ` ${pick(words)}`;
			return { id: `n${i}`, title: title.slice(0, 20).trim(), col, row };
		});
		const edges = nodes.slice(1).map((n, i) => ({ from: `n${i}`, to: n.id }));
		for (let i = Math.floor(random() * (snake ? 4 : size / 3)); i > 0; i--) {
			const e = { from: pick(nodes).id, to: pick(nodes).id };
			const known = edges.some((o) => (o.from === e.from && o.to === e.to) || (o.from === e.to && o.to === e.from));
			if (e.from !== e.to && !known) edges.push(e);
		}
		return { nodes, edges };
	});
}

test("a map laid out as asked is clean, whatever its titles", () => {
	const bad = maps(400, 11, true).flatMap((m, i) =>
		problems(m).map((p) => `map ${i} (${m.nodes.length}, ${m.edges.length}): ${p}`),
	);
	assert.equal(bad.length, 0, `${bad.length} problems\n${bad.slice(0, 14).join("\n")}`);
});

test("any map at all stays readable", () => {
	// lines may still meet in a tangle: the page draws every "?" over them
	const bad = maps(150, 7, false).flatMap((m, i) =>
		problems(m)
			.filter((p) => !/on top of|through the \?/.test(p))
			.map((p) => `map ${i} (${m.nodes.length}, ${m.edges.length}): ${p}`),
	);
	assert.equal(bad.length, 0, `${bad.length} problems\n${bad.slice(0, 14).join("\n")}`);
});
