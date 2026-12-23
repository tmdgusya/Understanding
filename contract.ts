// The understanding map kind: a topic as atomic concepts (nodes) and the links between them (edges), with a learner's
// progress, notes and comments beside it. Data only: every facet imports it.
import {
	arr,
	editor,
	type IdOf,
	int,
	type JsonValue,
	map,
	method,
	nul,
	num,
	obj,
	oneOf,
	opt,
	participant,
	type Schema,
	type Static,
	str,
	union,
	unknown,
	viewer,
} from "@earendil-works/pi-roam/v1";
import { messages } from "./messages.ts";
import { understandingMapPlugin } from "./plugin.ts";
import { MAP_MAX } from "./rules.ts";

const Short = str({ max: 300 });
const Long = str({ max: 4_000 });
const Id = str({ min: 1, max: 40, pattern: "^[a-z0-9_]+$" });

/** One moment of a `steps` experiment. */
const Frame = obj({
	caption: Long,
	chips: opt(arr(obj({ text: Short, sub: opt(Short), tone: opt(oneOf("on", "off")) }), { max: 40 })),
	bars: opt(arr(obj({ label: Short, value: num({ min: 0, max: 1 }) }), { max: 20 })),
});

/**
 * A concept's hands-on part. `steps`: frames a learner plays or steps through, one variant per case to compare.
 * `softmax`: scored candidates under a temperature slider.
 */
const Lab = obj({
	type: oneOf("steps", "softmax"),
	intro: opt(Long),
	variants: arr(
		obj({
			label: Short,
			frames: opt(arr(Frame, { min: 1, max: 60 })),
			candidates: opt(arr(obj({ label: Short, score: num({ min: -20, max: 20 }) }), { min: 2, max: 8 })),
		}),
		{ min: 1, max: 6 },
	),
});

export const MapNode = obj({
	id: Id,
	title: str({ min: 1, max: 20 }),
	col: int({ min: 0, max: 2 }),
	row: int({ min: 0, max: 11 }),
	headline: Short,
	body: Long,
	/** One line for the recap. */
	summary: Short,
	example: opt(Short),
	lab: opt(Lab),
	/** Hands-on tasks: the learner does something and answers in their own words; the agent judges. */
	practice: opt(arr(obj({ title: Short, task: Long, lookFor: Long }), { min: 1, max: 4 })),
	quiz: opt(
		obj({
			question: Long,
			options: arr(obj({ text: Short, feedback: Long }), { min: 2, max: 5 }),
			answer: int({ min: 0, max: 4 }),
		}),
	),
});
export type MapNode = Static<typeof MapNode>;

export const MapEdge = obj({ from: Id, to: Id, question: Long, answer: Long });
export type MapEdge = Static<typeof MapEdge>;

/** A whole map. Nodes are listed in the order a learner walks them. */
export const MapSpec = obj({
	title: str({ max: 200 }),
	nodes: arr(MapNode, { max: MAP_MAX.nodes }),
	edges: arr(MapEdge, { max: MAP_MAX.edges }),
});
export type MapSpec = Static<typeof MapSpec>;

/**
 * One machine of a process shown as a factory. `cut` makes `pieces`, `lookup` fetches a card per piece, `mix` turns the
 * last card into `after`, `score` holds the `candidates` that `temperature` and `wheel` use, `press` makes `output` of
 * whatever comes in: the one for any process.
 */
export const Station = obj({
	machine: oneOf("cut", "lookup", "mix", "score", "temperature", "wheel", "press"),
	title: str({ min: 1, max: 24 }),
	caption: Short,
	/** The concept it shows: its machine carries the learner's progress and opens it. */
	node: opt(Id),
	pieces: opt(arr(obj({ text: str({ min: 1, max: 20 }), tag: opt(str({ max: 6 })) }), { min: 1, max: 4 })),
	cards: opt(arr(str({ min: 1, max: 10 }), { min: 1, max: 4 })),
	after: opt(str({ max: 10 })),
	candidates: opt(
		arr(obj({ label: str({ min: 1, max: 12 }), score: num({ min: -20, max: 20 }) }), { min: 2, max: 5 }),
	),
	output: opt(str({ min: 1, max: 20 })),
});

/** A process from start to end, in order. `loop`: what goes back to the start, in words; else `outro` closes it. */
export const Pipeline = obj({
	title: str({ min: 1, max: 60 }),
	input: str({ min: 1, max: 20 }),
	intro: opt(Short),
	stations: arr(Station, { min: 2, max: 8 }),
	loop: opt(Short),
	outro: opt(Short),
});
export type Pipeline = Static<typeof Pipeline>;

export { DATA_BYTES_MAX, SPEC_BYTES_MAX } from "./rules.ts";

/** How far the agent saw a learner understand a concept or link, from their own words. */
export const Level = oneOf("gap", "explained", "applied");

/**
 * The agent's judgement of a concept (node id), a link (`from-to`) or the whole process (`recap`). `quote`: the learner's own words it rests on. A gap is
 * a guess shown as a quest on the map: `note` is what they seem to believe, `explain` the missing step, `question` what
 * tells whether the guess is right.
 */
export const VERDICT_FIELDS = {
	id: str({ min: 1, max: 81 }),
	level: Level,
	note: str({ max: 1_000 }),
	quote: opt(str({ max: 1_000 })),
	explain: opt(str({ max: 2_000 })),
	question: opt(str({ max: 600 })),
};

/** The learner's data: `ok:<id>` (quiz passed), `v:<id>` (the agent's verdict), `h:<id>` (guesses that were settled: before and after), `note:<id>`, `c:`/`r:<comment>`. */
// Cast: what reaches it is JSON only (the wire carries nothing else), which `unknown()` doesn't say.
export const MapData = map(unknown() as Schema<JsonValue>);
export type MapData = Static<typeof MapData>;

export const SendArgs = obj({ json: str({ min: 1, max: 16 * 1024 }), requestId: str({ min: 1, max: 200 }) });

export const MapView = understandingMapPlugin.view("map");

export const MapKind = understandingMapPlugin.thing("map", {
	version: 4,
	make: { atLeast: editor },
	state: { spec: MapSpec, data: MapData, pipeline: union([Pipeline, nul()]) },
	methods: {
		/** Replaces the map. */
		replace: method(obj({ spec: MapSpec })),
		/** Adds or replaces concepts and links in the map as it is stored now, so two calls at once both stay. */
		upsert: method(
			obj({
				nodes: opt(arr(MapNode, { max: MAP_MAX.nodes })),
				edges: opt(arr(MapEdge, { max: MAP_MAX.edges })),
				before: opt(str({ max: 40 })),
			}),
		),
		/** Sets the process shown as a factory; `null` removes it. */
		setPipeline: method(obj({ pipeline: union([Pipeline, nul()]) })),
		/** Sets keys of the learner's data; a `null` value removes its key. */
		change: method(obj({ set: map(unknown() as Schema<JsonValue>) })),
		/** Records the agent's judgement of a concept (node id), a link (`from-to`) or the whole process (`recap`). */
		assess: method(obj(VERDICT_FIELDS)),
		/** Sends a learner's question or explanation to the agent of the session the map lives in. */
		send: method(SendArgs, nul()),
	},
	ticks: {
		read: {
			label: messages.message("tickRead"),
			gives: ["spec", "data", "pipeline", "change", "send"],
			atLeast: viewer,
		},
		write: {
			label: messages.message("tickWrite"),
			gives: ["read", "replace", "upsert", "setPipeline", "assess"],
			atLeast: participant,
		},
	},
	input: obj({ spec: opt(MapSpec), pipeline: opt(Pipeline) }),
});
export type MapId = IdOf<typeof MapKind>;
export const MapId = str<MapId>();

export type MapSendData = { readonly map: MapId; readonly name: string; readonly json: string };
export const MapSend = understandingMapPlugin.entry<MapSendData>("send");
