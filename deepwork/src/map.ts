// The map kind for Deepwork: its values and its methods as pure reducers. Deepwork queues the calls of one map and runs
// read, reduce and commit as one step, so two writes never lose each other. The rules are rules.ts, shared with Pi Roam.
import { defineObject, Type } from "@deepwork/sdk";
import { assessData, changeData, checkPipeline, checkSpec, MapRuleError, upsertSpec } from "../../rules.ts";
import { MAP_MAX, MapEdge, MapNode, MapSpec, MapValues, VerdictArgs } from "./schema.ts";

/** The extension's id: its tools are named `<id>_map_<method>`. */
export const PACKAGE_ID = "understanding";

/** Who may call each method: the agent (`model`) or the person on the map's view (`app`). */
export const VISIBILITY = {
	replace: ["model"],
	upsert: ["model"],
	setPipeline: ["model"],
	assess: ["model"],
	reply: ["model"],
	change: ["app"],
} as const;

const Args = {
	replace: Type.Object({ spec: MapSpec }, { additionalProperties: false, description: "Replaces the map whole." }),
	upsert: Type.Object(
		{
			nodes: Type.Optional(Type.Array(MapNode, { maxItems: MAP_MAX.nodes })),
			edges: Type.Optional(Type.Array(MapEdge, { maxItems: MAP_MAX.edges })),
			before: Type.Optional(Type.String({ maxLength: 40 })),
		},
		{
			additionalProperties: false,
			description:
				"Adds or replaces concepts (by id) and links (by from and to). A new node goes at the end of the learning order, or before the node `before`.",
		},
	),
	setPipeline: Type.Object(
		{ pipeline: MapValues.pipeline },
		{ additionalProperties: false, description: "Sets the process shown as an animated factory; null removes it." },
	),
	assess: Type.Object(VerdictArgs.properties, {
		additionalProperties: false,
		description:
			"Records how far the learner understands a concept (node id) or link (`from-to`), from their own words or work. `quote`: their exact words. With level gap it is a quest on the map: `note` your guess at what they believe, `explain` the missing step, `question` a new case that tells whether the guess is right.",
	}),
	reply: Type.Object(
		{
			commentId: Type.String({ minLength: 1, maxLength: 80, pattern: "^[A-Za-z0-9_-]+$" }),
			text: Type.String({ minLength: 1, maxLength: 4_000 }),
		},
		{ additionalProperties: false, description: "Answers a learner's comment, shown under it." },
	),
	change: Type.Object(
		{ set: MapValues.data },
		{
			additionalProperties: false,
			description: "Sets keys of the learner's notebook from the map's view; null removes a key.",
		},
	),
};

/** A merged map within the schema's counts. The host checks a reducer's result too, but fails it as an internal error. */
function counted<S extends { readonly nodes: readonly unknown[]; readonly edges: readonly unknown[] }>(spec: S): S {
	for (const key of ["nodes", "edges"] as const) {
		const max = MAP_MAX[key];
		if (spec[key].length > max) throw new MapRuleError("badSpec", `understanding-map: more than ${max} ${key}`);
	}
	return spec;
}

export const map = defineObject({
	kind: "map",
	schemaVersion: 1,
	values: MapValues,
	methods: {
		replace: { args: Args.replace, reduce: (values, { spec }) => ({ ...values, spec: checkSpec(spec) }) },
		upsert: {
			args: Args.upsert,
			reduce: (values, change) => ({ ...values, spec: checkSpec(counted(upsertSpec(values.spec, change))) }),
		},
		setPipeline: {
			args: Args.setPipeline,
			reduce: (values, { pipeline }) => ({ ...values, pipeline: pipeline && checkPipeline(pipeline) }),
		},
		assess: {
			args: Args.assess,
			reduce: (values, verdict, { now }) => ({
				...values,
				data: assessData(values.data, values.spec, verdict, now),
			}),
		},
		reply: {
			args: Args.reply,
			reduce: (values, { commentId, text }) => ({
				...values,
				data: changeData(values.data, { [`r:${commentId}`]: text }),
			}),
		},
		change: { args: Args.change, reduce: (values, { set }) => ({ ...values, data: changeData(values.data, set) }) },
	},
});

/** The values of a map with nothing in it yet. */
export const EMPTY = { spec: { title: "", nodes: [], edges: [] }, data: {}, pipeline: null };
