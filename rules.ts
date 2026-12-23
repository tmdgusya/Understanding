// What a map and its notebook must keep, as pure functions with no runtime of their own: the Pi Roam plugin (spec.ts,
// server.ts, worker.ts) and the Deepwork extension (deepwork/src/map.ts) apply the same rules. Shapes are structural, so
// either side's types fit.

export const SPEC_BYTES_MAX = 512 * 1024;
export const DATA_BYTES_MAX = 512 * 1024;
/** The most concepts and links a map holds. */
export const MAP_MAX = { nodes: 36, edges: 80 } as const;
/** The whole process, explained in the recap: judged like a concept, so no concept takes its id. */
export const RECAP = "recap";

export type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
export type Notebook = Readonly<Record<string, Json>>;

/** Why a rule refused: the spec (`badSpec`), the size (`tooLarge`) or anything else about the arguments (`args`). */
export type RuleReason = "badSpec" | "tooLarge" | "args";

export class MapRuleError extends Error {
	readonly reason: RuleReason;
	constructor(reason: RuleReason, message: string) {
		super(message);
		this.name = "MapRuleError";
		this.reason = reason;
	}
}

type NodeShape = {
	readonly id: string;
	readonly col: number;
	readonly row: number;
	readonly quiz?: { readonly answer: number; readonly options: readonly unknown[] };
	readonly lab?: {
		readonly type: "steps" | "softmax";
		readonly variants: readonly { readonly frames?: unknown; readonly candidates?: unknown }[];
	};
};
type EdgeShape = { readonly from: string; readonly to: string };
type SpecShape<N = NodeShape, E = EdgeShape> = {
	readonly title: string;
	readonly nodes: readonly N[];
	readonly edges: readonly E[];
};
type StationShape = {
	readonly machine: string;
	readonly title: string;
	readonly pieces?: readonly { readonly text: string }[];
	readonly cards?: readonly string[];
	readonly after?: string;
	readonly candidates?: readonly { readonly label: string }[];
};

const bytes = (value: unknown) => new TextEncoder().encode(JSON.stringify(value)).length;

export function checkSpec<S extends SpecShape<NodeShape, EdgeShape>>(spec: S): S {
	const fail = (why: string): never => {
		throw new MapRuleError("badSpec", `understanding-map: ${why}`);
	};
	if (bytes(spec) > SPEC_BYTES_MAX) fail("the map is larger than 512 KiB");
	for (const key of ["nodes", "edges"] as const)
		if (spec[key].length > MAP_MAX[key]) fail(`more than ${MAP_MAX[key]} ${key}`);
	const ids = new Set<string>();
	const cells = new Set<string>();
	for (const node of spec.nodes) {
		if (ids.has(node.id) || node.id === RECAP) fail(`node id "${node.id}" is taken`);
		ids.add(node.id);
		const cell = `${node.col},${node.row}`;
		if (cells.has(cell)) fail(`two nodes at col,row ${cell}`);
		cells.add(cell);
		if (node.quiz && node.quiz.answer >= node.quiz.options.length) fail(`node "${node.id}": answer out of range`);
		for (const variant of node.lab?.variants ?? []) {
			if (node.lab?.type === "steps" ? !variant.frames : !variant.candidates) {
				fail(
					`node "${node.id}": a ${node.lab?.type} variant needs ${node.lab?.type === "steps" ? "frames" : "candidates"}`,
				);
			}
		}
	}
	for (const edge of spec.edges) {
		if (!ids.has(edge.from) || !ids.has(edge.to) || edge.from === edge.to) fail(`edge ${edge.from} -> ${edge.to}`);
	}
	return spec;
}

/** Each machine has what it draws, in an order that works. */
export function checkPipeline<P extends { readonly stations: readonly StationShape[] }>(pipeline: P): P {
	const fail = (why: string): never => {
		throw new MapRuleError("badSpec", `understanding-map: pipeline: ${why}`);
	};
	let scored = false;
	// What rides or stands side by side shares one machine's width: too long would be drawn too small to read.
	const units = (text: string) => [...text].reduce((n, c) => n + (c.charCodeAt(0) > 0x2e80 ? 2 : 1), 0);
	const short = (what: string, texts: string[], room: number, most: number) => {
		const limit = Math.min(most, Math.floor(room / texts.length));
		if (texts.length === 0) return;
		for (const text of texts)
			if (units(text) > limit)
				fail(
					`${what} "${text}" is too long beside ${texts.length - 1} others: at most ${limit} letters (${Math.floor(limit / 2)} Korean)`,
				);
	};
	for (const s of pipeline.stations) {
		short("title", [s.title], 24, 24);
		short("piece", s.pieces?.map((p) => p.text) ?? [], 28, 20);
		short("card", [...(s.cards ?? [])], 26, 10);
		if (s.after) short("after", [s.after], 10, 10);
		short("candidate", s.candidates?.map((c) => c.label) ?? [], 32, 10);
		if (s.machine === "cut" && !s.pieces) fail("a cut needs pieces");
		if ((s.machine === "lookup" || s.machine === "mix") && !s.cards) fail(`a ${s.machine} needs cards`);
		if (s.machine === "score") {
			if (!s.candidates || scored) fail("one score, with candidates");
			scored = true;
		} else if (s.candidates) fail("candidates belong to score");
		if ((s.machine === "temperature" || s.machine === "wheel") && !scored) fail(`a ${s.machine} comes after a score`);
	}
	if (pipeline.stations.filter((s) => s.machine === "wheel").length > 1) fail("one wheel");
	return pipeline;
}

/**
 * Adds or replaces concepts (by id) and links (by from and to). A new node goes at the end of the learning order, or
 * before the node `before`.
 */
export function upsertSpec<N extends { readonly id: string }, E extends EdgeShape>(
	spec: SpecShape<N, E>,
	change: { readonly nodes?: readonly N[]; readonly edges?: readonly E[]; readonly before?: string },
): { title: string; nodes: N[]; edges: E[] } {
	const nodes = [...spec.nodes];
	for (const node of change.nodes ?? []) {
		const at = nodes.findIndex((n) => n.id === node.id);
		if (at >= 0) nodes[at] = node;
		else {
			const spot = nodes.findIndex((n) => n.id === change.before);
			nodes.splice(spot < 0 ? nodes.length : spot, 0, node);
		}
	}
	const added = change.edges ?? [];
	const same = (a: EdgeShape, b: EdgeShape) => a.from === b.from && a.to === b.to;
	const edges = [...spec.edges.filter((e) => !added.some((n) => same(e, n))), ...added];
	return { title: spec.title, nodes, edges };
}

/**
 * The note (`note:<key>`) that holds the answer to a gap's question. Each question has its own, so a new one starts
 * empty. The capital letter keeps it apart from every concept's and link's own note.
 */
export function questKey(id: string, question: string): string {
	let hash = 0x811c9dc5;
	for (let i = 0; i < question.length; i++) hash = Math.imul(hash ^ question.charCodeAt(i), 0x01000193);
	return `${id}-Q${(hash >>> 0).toString(36)}`;
}

/** Sets keys of the learner's data; `null` removes a key. A learner may take back a guess about them and a kept change, never write one. */
export function changeData(before: Notebook, set: Readonly<Record<string, Json>>): Record<string, Json> {
	const after: Record<string, Json> = { ...before };
	for (const [key, value] of Object.entries(set)) {
		const own = /^(ok|note|c|r):[A-Za-z0-9_-]{1,100}$/.test(key);
		const back = value === null && /^(v|h):[A-Za-z0-9_-]{1,81}$/.test(key);
		if (!own && !back) throw new MapRuleError("args", `understanding-map: key ${key}`);
		if (value === null) delete after[key];
		else after[key] = value;
	}
	if (bytes(after) > DATA_BYTES_MAX) throw new MapRuleError("tooLarge", "understanding-map: notes too large");
	return after;
}

export type Verdict = {
	readonly id: string;
	readonly level: "gap" | "explained" | "applied";
	readonly note: string;
	readonly quote?: string;
	readonly explain?: string;
	readonly question?: string;
};

/**
 * Records the agent's judgement of a concept (node id), a link (`from-to`) or the whole process (`recap`) as
 * `v:<id>`. A gap that closed stays in the
 * notebook as `h:<id>`: what they said then and now, in their own words, the last 20.
 */
export function assessData(
	before: Notebook,
	spec: SpecShape<{ readonly id: string }, EdgeShape>,
	{ id, ...verdict }: Verdict,
	at: number,
): Record<string, Json> {
	const known = id === RECAP || spec.nodes.some((n) => n.id === id);
	if (!known && !spec.edges.some((e) => `${e.from}-${e.to}` === id)) {
		throw new MapRuleError("args", `understanding-map: no concept or link "${id}"`);
	}
	const after: Record<string, Json> = { ...before, [`v:${id}`]: { ...verdict, at } };
	const was = before[`v:${id}`] as { level?: string; note?: string; quote?: string; question?: string } | undefined;
	if (was?.question && (verdict.level !== "gap" || verdict.question !== was.question))
		delete after[`note:${questKey(id, was.question)}`];
	if (was?.level === "gap" && was.quote && verdict.level !== "gap" && verdict.quote) {
		const kept = before[`h:${id}`];
		after[`h:${id}`] = [
			...(Array.isArray(kept) ? kept : []),
			{ before: was.quote, guess: was.note ?? "", after: verdict.quote, at },
		].slice(-20);
	}
	return after;
}
