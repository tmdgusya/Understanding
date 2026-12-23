// The memory's graph: whatever is in it, no name lies on another, and the same memory gives the same picture.
import assert from "node:assert/strict";
import { test } from "node:test";
import { place, settled } from "../memory-layout.ts";
import { EMPTY_MEMORY, type Learned, linkKey, type Memory } from "../memory-rules.ts";

function random(seed: number) {
	let s = seed;
	return () => {
		s = (s * 1103515245 + 12345) % 2147483648;
		return s / 2147483648;
	};
}

test("no concept or topic covers another", () => {
	for (let seed = 1; seed <= 60; seed++) {
		const next = random(seed);
		const topics = 1 + Math.floor(next() * 7);
		const items = Array.from({ length: 1 + Math.floor(next() * 60) }, (_, i) => ({
			id: `c${i}`,
			topic: `주제 ${Math.floor(next() * topics)} ${"가".repeat(Math.floor(next() * 14))}`,
			title: "개념".repeat(1 + Math.floor(next() * 5)),
		}));
		const some = () => items[Math.floor(next() * items.length)]!.id;
		const links = Array.from({ length: Math.floor(next() * 80) }, () => ({ from: some(), to: some() }));
		const plan = place(items, links);
		assert.deepEqual(place(items, links), plan);
		const spots = [...plan.spots];
		for (const [i, [a, p]] of spots.entries()) {
			assert.ok(
				p.x - p.w / 2 >= 0 && p.y - p.h / 2 >= 0 && p.x + p.w / 2 <= plan.width && p.y + p.h / 2 <= plan.height,
			);
			for (const [b, q] of spots.slice(i + 1))
				assert.ok(
					Math.abs(p.x - q.x) >= (p.w + q.w) / 2 || Math.abs(p.y - q.y) >= (p.h + q.h) / 2,
					`${a} on ${b}, seed ${seed}`,
				);
		}
		// topics keep to their own ground
		const areas = plan.topics.map((topic) => {
			const own = [`topic:${topic}`, ...items.filter((i) => i.topic === topic).map((i) => i.id)].map(
				(id) => plan.spots.get(id)!,
			);
			return {
				left: Math.min(...own.map((s) => s.x - s.w / 2)),
				right: Math.max(...own.map((s) => s.x + s.w / 2)),
				top: Math.min(...own.map((s) => s.y - s.h / 2)),
				foot: Math.max(...own.map((s) => s.y + s.h / 2)),
			};
		});
		for (const [i, a] of areas.entries())
			for (const b of areas.slice(i + 1))
				assert.ok(a.right < b.left || b.right < a.left || a.foot < b.top || b.foot < a.top, `topics, seed ${seed}`);
	}
});

test("an empty memory has a picture too", () => {
	assert.equal(place([], []).spots.size, 0);
});

const learned = (topic: string, title: string): Learned => ({
	topic,
	title,
	headline: title,
	level: "explained",
	learned: 0,
	at: 0,
	strength: 1,
});

test("what has a place keeps it while the memory grows, and nothing new lands on it", () => {
	for (let seed = 1; seed <= 12; seed++) {
		const next = random(seed);
		let memory: Memory = EMPTY_MEMORY;
		for (let step = 0; step < 45; step++) {
			const ids = Object.keys(memory.concepts);
			const id = `c${step}`;
			const concepts = {
				...memory.concepts,
				[id]: learned(`주제 ${Math.floor(next() * 7)}`, "개념".repeat(1 + (step % 4))),
			};
			const other = ids[Math.floor(next() * ids.length)];
			const link = { from: other ?? "", to: id, rel: "basis" as const, why: "?" };
			const links = other && next() < 0.8 ? { ...memory.links, [linkKey(other, id)]: link } : memory.links;
			const after = settled({ ...memory, concepts, links });
			for (const old of ids) assert.deepEqual(after.spots[old], memory.spots[old]);
			assert.ok(after.spots[id]);
			assert.equal(settled(after), after);
			memory = after;
		}
		const all = Object.entries(memory.spots);
		for (const [i, [a, p]] of all.entries())
			for (const [b, q] of all.slice(i + 1)) {
				const same = memory.concepts[a]!.topic === memory.concepts[b]!.topic;
				const [x, y] = same ? [68, 85] : [178, 158];
				assert.ok(Math.abs(p.x - q.x) >= x || Math.abs(p.y - q.y) >= y, `${a} on ${b}, seed ${seed}`);
			}
	}
});
