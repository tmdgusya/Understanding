// The Deepwork map's methods, called as Deepwork calls them: arguments checked against the method's schema, the reducer
// run on the stored values, the result checked against the values' schema.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { Type } from "typebox";
import { Value } from "typebox/value";
import { EMPTY, map, VISIBILITY } from "../deepwork/src/map.ts";
import type { MapSpec } from "../deepwork/src/schema.ts";
import { questKey } from "../rules.ts";

type Values = { spec: MapSpec; data: Record<string, unknown>; pipeline: unknown };
const stored = Type.Object(map.values, { additionalProperties: false });

function call(values: Values, method: string, args: unknown, now = 1_000): Values {
	const m = map.methods[method]!;
	if (!Value.Check(m.args, args)) throw new Error(`args: ${[...Value.Errors(m.args, args)][0]?.message}`);
	const who: readonly string[] = VISIBILITY[method as keyof typeof VISIBILITY];
	const next = m.reduce(values, args as never, { caller: who.includes("app") ? "person" : "agent", now });
	assert.ok(Value.Check(stored, next), "the reducer's result fits the values' schema");
	return next as Values;
}

const node = (id: string, col: number, row: number) => ({
	id,
	title: id,
	col,
	row,
	headline: `${id} in a sentence`,
	body: `${id} explained`,
	summary: `${id} in a line`,
});
const edge = (from: string, to: string) => ({ from, to, question: `Why ${to}?`, answer: "Because." });
const spec = (nodes = [node("a", 0, 0), node("b", 1, 0)], edges = [edge("a", "b")]): MapSpec => ({
	title: "T",
	nodes,
	edges,
});
const start = (): Values => ({ ...structuredClone(EMPTY), spec: spec() }) as Values;
const example = JSON.parse(readFileSync(new URL("../examples/next-token.json", import.meta.url), "utf8")) as MapSpec;
const factory = JSON.parse(readFileSync(new URL("../examples/next-token.pipeline.json", import.meta.url), "utf8"));

test("replace stores a map and refuses one the layout can't draw", () => {
	const made = call(structuredClone(EMPTY) as Values, "replace", { spec: example });
	assert.deepEqual(made.spec, example);
	assert.throws(
		() => call(made, "replace", { spec: spec([node("a", 0, 0), node("b", 0, 0)], []) }),
		/two nodes at col,row 0,0/,
	);
	assert.throws(() => call(made, "replace", { spec: spec([node("a", 0, 0)], [edge("a", "z")]) }), /edge a -> z/);
	assert.throws(() => call(made, "replace", { spec: { ...example, extra: 1 } }), /args/);
});

test("upsert adds at the end or before a node, replaces by id, and keeps one link per from and to", () => {
	let v = call(start(), "upsert", { nodes: [node("c", 2, 0)] });
	assert.deepEqual(
		v.spec.nodes.map((n) => n.id),
		["a", "b", "c"],
	);
	v = call(v, "upsert", { nodes: [node("d", 0, 1)], before: "b" });
	assert.deepEqual(
		v.spec.nodes.map((n) => n.id),
		["a", "d", "b", "c"],
	);
	v = call(v, "upsert", {
		nodes: [{ ...node("a", 0, 0), headline: "new" }],
		edges: [{ ...edge("a", "b"), answer: "Now." }],
	});
	assert.equal(v.spec.nodes[0]!.headline, "new");
	assert.deepEqual(v.spec.edges, [{ ...edge("a", "b"), answer: "Now." }]);
	assert.throws(() => call(v, "upsert", { nodes: [node("e", 0, 0)] }), /two nodes at col,row 0,0/);
});

test("upsert refuses a map past 36 concepts or 80 links as invalid, before the stored schema would", () => {
	const many = Array.from({ length: 35 }, (_, i) => node(`n${i}`, i % 3, Math.floor(i / 3) % 12));
	assert.throws(() => call(start(), "upsert", { nodes: many }), /more than 36 nodes/);
	const ten = ["c", "d", "e", "f", "g", "h", "i", "j"].map((id, i) => node(id, i % 3, 1 + Math.floor(i / 3)));
	const ids = ["a", "b", ...ten.map((n) => n.id)];
	const links = ids.flatMap((from) => ids.filter((to) => to !== from).map((to) => edge(from, to)));
	const edges = links.filter((e) => !(e.from === "a" && e.to === "b")).slice(0, 80);
	assert.throws(() => call(start(), "upsert", { nodes: ten, edges }), /more than 80 edges/);
});

test("two upserts from the same map, applied in turn as Deepwork queues them, both stay", () => {
	const from = start();
	const one = { nodes: [node("c", 2, 0)], edges: [edge("b", "c")] };
	const two = { nodes: [node("d", 0, 1)], edges: [edge("a", "d")] };
	const after = call(call(from, "upsert", one), "upsert", two);
	assert.deepEqual(
		after.spec.nodes.map((n) => n.id),
		["a", "b", "c", "d"],
	);
	assert.deepEqual(
		after.spec.edges.map((e) => `${e.from}-${e.to}`),
		["a-b", "b-c", "a-d"],
	);
});

test("setPipeline sets the factory, null removes it, and a machine out of order is refused", () => {
	const v = call({ ...start(), spec: example }, "setPipeline", { pipeline: factory });
	assert.deepEqual(v.pipeline, factory);
	assert.equal(call(v, "setPipeline", { pipeline: null }).pipeline, null);
	const station = (machine: string, extra = {}) => ({ machine, title: machine, caption: "c", ...extra });
	assert.throws(
		() =>
			call(v, "setPipeline", {
				pipeline: { title: "p", input: "x", stations: [station("temperature"), station("press")] },
			}),
		/a temperature comes after a score/,
	);
});

test("assess records the verdict at Deepwork's time and keeps a gap that closed", () => {
	let v = call(start(), "assess", { id: "a", level: "gap", note: "seems to think X", quote: "it's X" }, 10);
	assert.deepEqual(v.data["v:a"], { level: "gap", note: "seems to think X", quote: "it's X", at: 10 });
	v = call(v, "assess", { id: "a", level: "explained", note: "got it", quote: "because Y" }, 20);
	assert.deepEqual(v.data["h:a"], [{ before: "it's X", guess: "seems to think X", after: "because Y", at: 20 }]);
	v = call(v, "assess", { id: "a-b", level: "applied", note: "used it", quote: "on Z" }, 30);
	assert.equal((v.data["v:a-b"] as { at: number }).at, 30);
	assert.throws(() => call(v, "assess", { id: "zzz", level: "explained", note: "" }), /no concept or link "zzz"/);
});

test("assess takes the whole process as recap", () => {
	const v = call(start(), "assess", { id: "recap", level: "explained", note: "all of it", quote: "first..." }, 5);
	assert.equal((v.data["v:recap"] as { level: string }).level, "explained");
});

test("a settled question takes its answer along, and leaves every other note", () => {
	const gap = { id: "a", level: "gap", note: "g", question: "And -1?" };
	const key = `note:${questKey("a", "And -1?")}`;
	let v = call(start(), "assess", gap);
	v = call(v, "change", { set: { [key]: "0.1", "note:a": "mine", "note:a_q": "a concept named a_q" } });
	assert.equal(call(v, "assess", { ...gap, note: "again" }).data[key], "0.1", "the same question");
	for (const next of [
		{ ...gap, question: "And 100?" },
		{ id: "a", level: "explained", note: "ok" },
	])
		assert.deepEqual(Object.keys(call(v, "assess", next).data).sort(), ["note:a", "note:a_q", "v:a"]);
});

test("the longest link's notes can be kept", () => {
	const link = `${"a".repeat(40)}-${"b".repeat(40)}`;
	const set = { [`ok:${link}`]: true, [`note:${link}`]: "x", [`note:${questKey(link, "Why?")}`]: "y" };
	assert.deepEqual(call(start(), "change", { set }).data, set);
});

test("assess keeps the last 20 changes of mind", () => {
	let v = start();
	for (let i = 0; i < 25; i++) {
		v = call(v, "assess", { id: "a", level: "gap", note: "g", quote: `before ${i}` }, i);
		v = call(v, "assess", { id: "a", level: "explained", note: "ok", quote: `after ${i}` }, i);
	}
	const kept = v.data["h:a"] as { before: string }[];
	assert.equal(kept.length, 20);
	assert.equal(kept[0]!.before, "before 5");
});

test("reply writes the comment's answer only", () => {
	const v = call(start(), "reply", { commentId: "c1", text: "Here's why." });
	assert.deepEqual(v.data, { "r:c1": "Here's why." });
	assert.throws(() => call(v, "reply", { commentId: "x:y", text: "hi" }), /args/);
});

test("change writes the learner's own keys, only takes back the agent's, and stays under 512 KiB", () => {
	let v = call(start(), "assess", { id: "a", level: "gap", note: "g", quote: "q" });
	v = call(v, "change", { set: { "ok:a": true, "note:a": "mine", "c:k1": { on: "a", text: "?" } } });
	assert.deepEqual(Object.keys(v.data).sort(), ["c:k1", "note:a", "ok:a", "v:a"]);
	assert.throws(() => call(v, "change", { set: { "v:a": { level: "applied" } } }), /key v:a/);
	assert.throws(() => call(v, "change", { set: { "h:a": [] } }), /key h:a/);
	assert.throws(() => call(v, "change", { set: { "x:a": 1 } }), /key x:a/);
	v = call(v, "change", { set: { "v:a": null, "note:a": null } });
	assert.deepEqual(Object.keys(v.data).sort(), ["c:k1", "ok:a"]);
	assert.throws(() => call(v, "change", { set: { "note:big": "x".repeat(512 * 1024) } }), /notes too large/);
});

test("only the person on the view changes the notebook; only the agent writes the map and verdicts", () => {
	assert.deepEqual(Object.keys(map.methods).sort(), Object.keys(VISIBILITY).sort());
	for (const [method, who] of Object.entries(VISIBILITY))
		assert.deepEqual([...who], method === "change" ? ["app"] : ["model"], method);
});
