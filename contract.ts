// The understanding map kind: a topic as atomic concepts (nodes) and the links between them (edges), with a learner's
// progress, notes and comments beside it. Data only: every facet imports it.
import {
	arr, editor, type IdOf, int, map, method, nul, num, obj, oneOf, opt, participant, str, unknown, viewer,
	type Static,
} from "@earendil-works/pi-roam/v1";
import { messages } from "./messages.ts";
import { understandingMapPlugin } from "./plugin.ts";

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
	practice: opt(
		arr(obj({ title: Short, task: Long, lookFor: Long }), { min: 1, max: 4 }),
	),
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
	nodes: arr(MapNode, { max: 36 }),
	edges: arr(MapEdge, { max: 80 }),
});
export type MapSpec = Static<typeof MapSpec>;

export const SPEC_BYTES_MAX = 512 * 1024;
export const DATA_BYTES_MAX = 512 * 1024;

/** How far the agent saw a learner understand a concept or link, from their own words. */
export const Level = oneOf("gap", "explained", "applied");

/** The learner's data: `ok:<id>` (quiz passed), `v:<id>` (the agent's verdict), `note:<id>`, `c:`/`r:<comment>`. */
export const MapData = map(unknown());
export type MapData = Static<typeof MapData>;

export const SendArgs = obj({ json: str({ min: 1, max: 16 * 1024 }), requestId: str({ min: 1, max: 200 }) });

export const MapView = understandingMapPlugin.view("map");

export const MapKind = understandingMapPlugin.thing("map", {
	version: 1,
	make: { atLeast: editor },
	state: { spec: MapSpec, data: MapData },
	methods: {
		/** Replaces the map. */
		replace: method(obj({ spec: MapSpec })),
		/** Sets keys of the learner's data; a `null` value removes its key. */
		change: method(obj({ set: map(unknown()) })),
		/** Records the agent's judgement of a concept (node id) or link (`from-to`). */
		assess: method(obj({ id: str({ min: 1, max: 81 }), level: Level, note: str({ max: 1_000 }) })),
		/** Sends a learner's question or explanation to the agent of the session the map lives in. */
		send: method(SendArgs, nul()),
	},
	ticks: {
		read: { label: messages.message("tickRead"), gives: ["spec", "data", "change", "send"], atLeast: viewer },
		write: { label: messages.message("tickWrite"), gives: ["read", "replace", "assess"], atLeast: participant },
	},
	input: obj({ spec: opt(MapSpec) }),
});
export type MapId = IdOf<typeof MapKind>;
export const MapId = str<MapId>();

export type MapSendData = { readonly map: MapId; readonly name: string; readonly json: string };
export const MapSend = understandingMapPlugin.entry<MapSendData>("send");
