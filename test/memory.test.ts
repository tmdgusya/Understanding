// What stays from one map to the next, and when it is asked for again.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
	DAY,
	dueAt,
	EMPTY_MEMORY,
	forget,
	linksOf,
	type Memory,
	type Proof,
	proofsOf,
	recalled,
	remember,
	remembered,
} from "../memory-rules.ts";

const T = 1_000 * DAY;
const proof = (level: Proof["level"], at: number, more: Partial<Proof> = {}): Proof => ({
	id: "m/softmax",
	topic: "LLM",
	title: "Softmax",
	headline: "Scores become chances",
	level,
	words: `said at ${at}`,
	at,
	...more,
});
const days = (memory: Memory) => (dueAt(memory.concepts["m/softmax"]!) - memory.concepts["m/softmax"]!.at) / DAY;

test("a map gives its verdicts on concepts and the whole, and its links", () => {
	const spec = {
		title: "RL",
		nodes: [
			{ id: "a", title: "Softmax", headline: "A", memory: { id: "m/softmax" } },
			{ id: "b", title: "Policy", headline: "B" },
		],
		edges: [{ from: "a", to: "b", question: "Why?" }],
	};
	const v = (at: number) => ({ level: "explained", note: "", quote: "q", at });
	const data = {
		"v:a": v(1),
		"v:a-b": v(2),
		"v:recap": v(3),
		"h:a": [{ before: "old", guess: "g", after: "q", at: 1 }],
		"ok:b": true,
	};
	const proofs = proofsOf("map2", spec, data);
	const links = linksOf("map2", spec, data);
	assert.deepEqual(links, [{ from: "m/softmax", to: "map2/b", rel: "basis", why: "Why?", words: "q" }]);
	const partly = remember(EMPTY_MEMORY, proofs, links, 9);
	assert.deepEqual(partly.links, {}, "a link waits until both ends are remembered");
	const both = remember(partly, [{ ...proofs[0]!, id: "map2/b", at: 9 }], links, 9);
	assert.equal(Object.values(both.links).length, 1);
	assert.equal(remember(both, proofs, links, 9), both);
	assert.deepEqual(
		proofs.map((p) => [p.id, p.title, p.headline]),
		[
			["m/softmax", "Softmax", "A"],
			["map2/recap", "RL", "Softmax → Policy"],
		],
	);
	assert.deepEqual(proofs[0]!.stuck, { said: "old", guess: "g" });
});

test("the same verdicts again change nothing", () => {
	const once = remember(EMPTY_MEMORY, [proof("explained", T)], [], T);
	assert.equal(remember(once, [proof("explained", T)], [], T + 9 * DAY), once);
});

test("what was learned a week ago is due; recalling it moves it out, at once again doesn't", () => {
	const learned = remember(EMPTY_MEMORY, [proof("explained", T)], [], T);
	const [row] = remembered(learned, T + 7 * DAY).concepts;
	assert.equal(row!.due, true);
	assert.equal(row!.lastDaysAgo, 7);
	const how = { id: "m/softmax", result: "remembered", words: "now" } as const;
	const after = recalled(learned, how, T + 7 * DAY)!;
	assert.equal(days(after), 7);
	assert.equal(after.concepts["m/softmax"]!.words, "now");
	assert.equal(days(recalled(after, how, T + 7 * DAY + 1000)!), 7);
	assert.equal(days(recalled(after, { ...how, result: "forgot" }, T + 14 * DAY)!), 1);
	assert.equal(recalled(after, { ...how, id: "constructor" }, T), undefined);
});

test("a concept brought back on another map keeps its first name and time", () => {
	const learned = remember(EMPTY_MEMORY, [proof("explained", T)], [], T);
	const again = remember(learned, [proof("applied", T + 7 * DAY, { topic: "RL" })], [], T + 7 * DAY);
	const c = again.concepts["m/softmax"]!;
	assert.deepEqual([c.topic, c.learned, c.level, days(again)], ["LLM", T, "applied", 7]);
});

test("a gap makes something known due soon, and is no memory of its own", () => {
	assert.equal(remember(EMPTY_MEMORY, [proof("gap", T)], [], T), EMPTY_MEMORY);
	const learned = remember(EMPTY_MEMORY, [proof("applied", T)], [], T);
	assert.equal(days(remember(learned, [proof("gap", T + DAY)], [], T + DAY)), 1);
});

test("what was removed stays away until it is proven anew", () => {
	const gone = forget(remember(EMPTY_MEMORY, [proof("explained", T)], [], T), ["m/softmax"], T + DAY);
	assert.deepEqual(gone.concepts, {});
	assert.equal(remember(gone, [proof("explained", T)], [], T + 2 * DAY), gone);
	assert.ok(remember(gone, [proof("explained", T + 3 * DAY)], [], T + 3 * DAY).concepts["m/softmax"]);
});
