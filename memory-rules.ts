// What a learner keeps from one map to the next, as pure functions: which verdicts are worth remembering, how long each
// is likely to hold, and when to ask for it again. Recalling something after a while, without looking, is what makes it
// last, so only a recall that came after a wait moves it further out.
import { type Notebook, RECAP } from "./rules.ts";

export const DAY = 24 * 60 * 60 * 1000;
/** Days until a concept should come up again, by its strength. */
export const WAITS = [1, 3, 7, 21, 60, 180] as const;
/** The most a memory holds, as JSON. */
export const MEMORY_BYTES_MAX = 1024 * 1024;

/** A misunderstanding that was settled: what they said then, and what it seemed they believed. */
export type Stuck = { said: string; guess: string };
/** Something the learner once explained in their own words. */
export type Learned = {
	/** The map's title. */
	topic: string;
	title: string;
	headline: string;
	/** The whole of its topic, explained in the recap: no concept of its own. */
	whole?: boolean;
	level: "explained" | "applied";
	words?: string;
	stuck?: Stuck;
	/** When it was first proven, and when it was last asked for. */
	learned: number;
	at: number;
	strength: number;
};
/**
 * How one concept stands to another, read "from REL to": its basis, the same mechanism elsewhere, a contrast, a part of
 * it, a kind of it. Few on purpose: each one is a sentence a learner can check.
 */
export const RELATIONS = ["basis", "same", "contrast", "part", "kind"] as const;
export type Relation = (typeof RELATIONS)[number];
/** A relation between two remembered concepts. `why`: the question that links them; `words`: the learner's own answer. */
export type Link = { from: string; to: string; rel: Relation; why: string; words?: string };
export type Memory = {
	concepts: Record<string, Learned>;
	/** By `linkKey`. Both ends are always in `concepts`. */
	links: Record<string, Link>;
	/** Where each concept stands on the map (memory-layout.ts). */
	spots: Record<string, { x: number; y: number }>;
	/** What they had removed, and when: a map that still holds the verdict doesn't bring it back. */
	forgotten: Record<string, number>;
};
export const EMPTY_MEMORY: Memory = { concepts: {}, links: {}, spots: {}, forgotten: {} };

/** One link per pair and direction. */
export const linkKey = (from: string, to: string) => `${from}>${to}`;

/** A verdict on a map, as the memory takes it. */
export type Proof = {
	id: string;
	topic: string;
	title: string;
	headline: string;
	whole?: boolean;
	level: "gap" | "explained" | "applied";
	words?: string;
	stuck?: Stuck;
	at: number;
};

type SpecShape = {
	readonly title: string;
	readonly nodes: readonly {
		readonly id: string;
		readonly title: string;
		readonly headline: string;
		readonly memory?: { readonly id: string };
	}[];
	readonly edges: readonly {
		readonly from: string;
		readonly to: string;
		readonly question: string;
		readonly rel?: Relation;
	}[];
};

type Verdict = { level?: Proof["level"]; quote?: string; at?: number };
const idOn = (map: string, node: SpecShape["nodes"][number]) => node.memory?.id ?? `${map}/${node.id}`;

/** Every link of a map, between the ids its concepts have in the memory. */
export function linksOf(map: string, spec: SpecShape, data: Notebook): Link[] {
	const ids = new Map(spec.nodes.map((n) => [n.id, idOn(map, n)]));
	return spec.edges.flatMap((e) => {
		const [from, to] = [ids.get(e.from), ids.get(e.to)];
		if (!from || !to || from === to) return [];
		const v = data[`v:${e.from}-${e.to}`] as Verdict | undefined;
		const words = v?.level && v.level !== "gap" ? v.quote : undefined;
		return [{ from, to, rel: e.rel ?? "basis", why: e.question.slice(0, 300), ...(words ? { words } : {}) }];
	});
}

/** Every verdict on a map's concepts and its recap. A concept brought back from an earlier map keeps the id it has in the memory. */
export function proofsOf(map: string, spec: SpecShape, data: Notebook): Proof[] {
	const all = [
		...spec.nodes.map((n) => ({ on: n.id, id: idOn(map, n), title: n.title, headline: n.headline })),
		{
			on: RECAP,
			id: `${map}/${RECAP}`,
			title: spec.title,
			headline: spec.nodes.map((n) => n.title).join(" → "),
			whole: true,
		},
	];
	return all.flatMap(
		({
			on,
			id,
			title,
			headline,
			whole,
		}: {
			on: string;
			id: string;
			title: string;
			headline: string;
			whole?: boolean;
		}) => {
			const v = data[`v:${on}`] as Verdict | undefined;
			if (!v?.level || typeof v.at !== "number") return [];
			const changes = data[`h:${on}`] as { before: string; guess: string }[] | undefined;
			const last = Array.isArray(changes) ? changes.at(-1) : undefined;
			return [
				{
					id,
					topic: spec.title,
					title: title.slice(0, 200),
					headline: headline.slice(0, 300),
					...(whole ? { whole } : {}),
					level: v.level,
					...(v.quote ? { words: v.quote } : {}),
					...(last ? { stuck: { said: last.before, guess: last.guess } } : {}),
					at: v.at,
				},
			];
		},
	);
}

/** A recall soon after the last one shows little: it counts once at least half of the wait is over. */
const grown = (was: Learned, at: number) =>
	at - was.at >= (WAITS[was.strength]! * DAY) / 2 ? Math.min(was.strength + 1, WAITS.length - 1) : was.strength;

/** Takes a map's verdicts in. The same ones again change nothing (`before` itself comes back). */
export function remember(before: Memory, proofs: readonly Proof[], links: readonly Link[], now: number): Memory {
	const concepts = { ...before.concepts };
	let changed = false;
	for (const { id, level, at: said, ...proof } of proofs) {
		const at = Math.min(said, now);
		const was = concepts[id];
		if (at <= (was?.at ?? before.forgotten[id] ?? 0)) continue;
		if (level === "gap") {
			// A gap in something never proven is still being learned: the map holds it.
			if (!was) continue;
			concepts[id] = { ...was, at, strength: 0 };
		} else {
			const least = level === "applied" ? 2 : was ? 0 : 1;
			concepts[id] = {
				// it keeps the name it was learned under
				...(was ?? {
					topic: proof.topic,
					title: proof.title,
					headline: proof.headline,
					...(proof.whole ? { whole: true } : {}),
					learned: at,
				}),
				level: was?.level === "applied" ? "applied" : level,
				...(proof.words ? { words: proof.words } : {}),
				...(proof.stuck ? { stuck: proof.stuck } : {}),
				at,
				strength: Math.max(was ? grown(was, at) : 0, least),
			};
		}
		changed = true;
	}
	const kept = { ...before.links };
	for (const link of links) {
		if (!Object.hasOwn(concepts, link.from) || !Object.hasOwn(concepts, link.to)) continue;
		const key = linkKey(link.from, link.to);
		const was = kept[key];
		if (was && was.rel === link.rel && was.why === link.why && (!link.words || was.words === link.words)) continue;
		kept[key] = { ...(was?.words ? { words: was.words } : {}), ...link };
		changed = true;
	}
	return changed ? { ...before, concepts, links: kept } : before;
}

/** Links two remembered concepts, or with `rel` null takes their link away. `undefined`: one isn't remembered. */
export function relate(
	before: Memory,
	{ from, to, rel, why }: { from: string; to: string; rel: Relation | null; why: string },
): Memory | undefined {
	if (from === to || !Object.hasOwn(before.concepts, from) || !Object.hasOwn(before.concepts, to)) return undefined;
	const links = { ...before.links };
	const key = linkKey(from, to);
	if (rel === null) delete links[key];
	else links[key] = { ...links[key], from, to, rel, why };
	return { ...before, links };
}

/** How a recall in conversation went. */
export type Recalled = { id: string; result: "remembered" | "partly" | "forgot"; words?: string };

/** `undefined`: nothing of that id is remembered. */
export function recalled(before: Memory, { id, result, words }: Recalled, now: number): Memory | undefined {
	const was = Object.hasOwn(before.concepts, id) ? before.concepts[id] : undefined;
	if (!was) return undefined;
	const strength = result === "forgot" ? 0 : result === "partly" ? was.strength : grown(was, now);
	const next = { ...was, at: now, strength, ...(result === "remembered" && words ? { words } : {}) };
	return { ...before, concepts: { ...before.concepts, [id]: next } };
}

export function forget(before: Memory, ids: readonly string[], now: number): Memory {
	const concepts = { ...before.concepts };
	const spots = { ...before.spots };
	const forgotten = { ...before.forgotten };
	for (const id of ids) {
		if (!Object.hasOwn(concepts, id)) continue;
		delete concepts[id];
		delete spots[id];
		forgotten[id] = now;
	}
	const links = Object.fromEntries(
		Object.entries(before.links).filter(([, l]) => Object.hasOwn(concepts, l.from) && Object.hasOwn(concepts, l.to)),
	);
	return { concepts, links, spots, forgotten };
}

/** Puts a concept where the learner dragged it. */
export function moved(before: Memory, { id, x, y }: { id: string; x: number; y: number }): Memory {
	if (!Object.hasOwn(before.concepts, id)) return before;
	return { ...before, spots: { ...before.spots, [id]: { x: Math.round(x), y: Math.round(y) } } };
}

export const dueAt = (c: Learned) => c.at + WAITS[c.strength]! * DAY;
export const daysAgo = (at: number, now: number) => Math.max(0, Math.floor((now - at) / DAY));

/** The memory as an agent reads it: what is due first, then the latest. */
export function remembered(memory: Memory, now: number) {
	const concepts = Object.entries(memory.concepts)
		.map(([id, c]) => ({
			id,
			topic: c.topic,
			title: c.title,
			headline: c.headline,
			...(c.whole ? { whole: true } : {}),
			level: c.level,
			...(c.words ? { words: c.words } : {}),
			...(c.stuck ? { stuck: c.stuck } : {}),
			at: c.at,
			learnedDaysAgo: daysAgo(c.learned, now),
			lastDaysAgo: daysAgo(c.at, now),
			due: dueAt(c) <= now,
		}))
		.sort((a, b) => Number(b.due) - Number(a.due) || b.at - a.at);
	return { concepts, links: Object.values(memory.links) };
}
