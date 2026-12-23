// The map's shape for Deepwork, in TypeBox: the one source of both the reducers' checks (map.ts) and the JSON Schema in
// deepwork-plugin.json (manifest.ts). Same limits as contract.ts, the Pi Roam plugin's.
import { type Static, type TSchema, Type } from "@deepwork/sdk";
import type { Json } from "../../rules.ts";

const strict = { additionalProperties: false } as const;
const Str = (min: number, max: number) => Type.String({ ...(min > 0 ? { minLength: min } : {}), maxLength: max });
const Short = Str(0, 300);
const Long = Str(0, 4_000);
const Id = Type.String({ minLength: 1, maxLength: 40, pattern: "^[a-z0-9_]+$" });
const Int = (minimum: number, maximum: number) => Type.Integer({ minimum, maximum });
const Num = (minimum: number, maximum: number) => Type.Number({ minimum, maximum });
const OneOf = <const T extends readonly string[]>(...values: T) => Type.Union(values.map((v) => Type.Literal(v)));
const List = <T extends TSchema>(item: T, minItems: number, maxItems: number) =>
	Type.Array(item, { ...(minItems > 0 ? { minItems } : {}), maxItems });

const Frame = Type.Object(
	{
		caption: Long,
		chips: Type.Optional(
			List(
				Type.Object({ text: Short, sub: Type.Optional(Short), tone: Type.Optional(OneOf("on", "off")) }, strict),
				0,
				40,
			),
		),
		bars: Type.Optional(List(Type.Object({ label: Short, value: Num(0, 1) }, strict), 0, 20)),
	},
	strict,
);

const Lab = Type.Object(
	{
		type: OneOf("steps", "softmax"),
		intro: Type.Optional(Long),
		variants: List(
			Type.Object(
				{
					label: Short,
					frames: Type.Optional(List(Frame, 1, 60)),
					candidates: Type.Optional(List(Type.Object({ label: Short, score: Num(-20, 20) }, strict), 2, 8)),
				},
				strict,
			),
			1,
			6,
		),
	},
	strict,
);

export const MapNode = Type.Object(
	{
		id: Id,
		title: Str(1, 20),
		col: Int(0, 2),
		row: Int(0, 11),
		headline: Short,
		body: Long,
		summary: Short,
		example: Type.Optional(Short),
		lab: Type.Optional(Lab),
		practice: Type.Optional(List(Type.Object({ title: Short, task: Long, lookFor: Long }, strict), 1, 4)),
		quiz: Type.Optional(
			Type.Object(
				{
					question: Long,
					options: List(Type.Object({ text: Short, feedback: Long }, strict), 2, 5),
					answer: Int(0, 4),
				},
				strict,
			),
		),
	},
	strict,
);

export const MapEdge = Type.Object({ from: Id, to: Id, question: Long, answer: Long }, strict);

/** The most concepts and links a map holds. */
export const MAP_MAX = { nodes: 36, edges: 80 } as const;

export const MapSpec = Type.Object(
	{ title: Str(0, 200), nodes: List(MapNode, 0, MAP_MAX.nodes), edges: List(MapEdge, 0, MAP_MAX.edges) },
	strict,
);
export type MapSpec = Static<typeof MapSpec>;

const Station = Type.Object(
	{
		machine: OneOf("cut", "lookup", "mix", "score", "temperature", "wheel", "press"),
		title: Str(1, 24),
		caption: Short,
		node: Type.Optional(Id),
		pieces: Type.Optional(List(Type.Object({ text: Str(1, 20), tag: Type.Optional(Str(0, 6)) }, strict), 1, 4)),
		cards: Type.Optional(List(Str(1, 10), 1, 4)),
		after: Type.Optional(Str(0, 10)),
		candidates: Type.Optional(List(Type.Object({ label: Str(1, 12), score: Num(-20, 20) }, strict), 2, 5)),
		output: Type.Optional(Str(1, 20)),
	},
	strict,
);

export const Pipeline = Type.Object(
	{
		title: Str(1, 60),
		input: Str(1, 20),
		intro: Type.Optional(Short),
		stations: List(Station, 2, 8),
		loop: Type.Optional(Short),
		outro: Type.Optional(Short),
	},
	strict,
);
export type Pipeline = Static<typeof Pipeline>;

/** Any JSON. `Type.Unknown()` would type it as `unknown`; the wire carries JSON only. */
const AnyJson = Type.Unsafe<Json>({});

/** The learner's notebook: `ok:`, `note:`, `c:`, `r:` (theirs and the replies), `v:`, `h:` (the agent's verdicts and kept changes). */
export const MapData = Type.Record(Type.String(), AnyJson);

export const MapValues = {
	spec: MapSpec,
	data: MapData,
	pipeline: Type.Union([Pipeline, Type.Null()]),
};

export const VerdictArgs = Type.Object(
	{
		id: Str(1, 81),
		level: OneOf("gap", "explained", "applied"),
		note: Str(0, 1_000),
		quote: Type.Optional(Str(0, 1_000)),
		explain: Type.Optional(Str(0, 2_000)),
		question: Type.Optional(Str(0, 600)),
	},
	strict,
);
