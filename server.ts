import { callerKeyOf, defineFacet, invalid, nul, union, until } from "@earendil-works/pi-roam/v1";
import { Gives, ServerRuntime, thingServer, WorkspaceKindOf } from "@earendil-works/pi-roam/v1/server";
import { DATA_BYTES_MAX, MapData, MapKind, MapSpec, Pipeline } from "./contract.ts";
import { messages } from "./messages.ts";
import { understandingMapPlugin } from "./plugin.ts";
import { sent } from "./sends.ts";
import { checkPipeline, checkSpec } from "./spec.ts";

const Spec = understandingMapPlugin.thingValue(MapKind, "spec", {
	version: 1,
	schema: MapSpec,
	empty: { title: "", nodes: [], edges: [] },
});
const Data = understandingMapPlugin.thingValue(MapKind, "data", { version: 1, schema: MapData, empty: {} });
// Its own value beside the map, so a map stored before pipelines stays as it is.
const Process = understandingMapPlugin.thingValue(MapKind, "pipeline", {
	version: 1,
	schema: union([Pipeline, nul()]),
	empty: null,
});

export default defineFacet((host) => {
	thingServer(host, MapKind, {
		values: [Spec, Data, Process],
		implement: ({ thing, workspace, caller, self }) => {
			const spec = Spec.at(self, thing);
			const data = Data.at(self, thing);
			const process = Process.at(self, thing);
			const given = self.get(Gives, { workspace, callerKey: callerKeyOf(caller) }).answers;
			const place = self.get(WorkspaceKindOf, { workspace }).kind;
			const runtime = self.registry(ServerRuntime);
			return {
				spec: () => spec.value,
				data: () => data.value,
				pipeline: () => process.value,
				setPipeline: async ({ pipeline }, ctx) => {
					if (pipeline) checkPipeline(pipeline);
					await process.update(() => pipeline, ctx);
					return null;
				},
				replace: async ({ spec: next }, ctx) => {
					checkSpec(next);
					await spec.update(() => next, ctx);
					return null;
				},
				change: async ({ set }, ctx) => {
					await data.update((before) => {
						const after = { ...before };
						for (const [key, value] of Object.entries(set)) {
							// A learner may take back a guess about them and a kept change, never write one.
							const own = /^(ok|note|c|r):[A-Za-z0-9_-]{1,80}$/.test(key);
							const back = value === null && /^(v|h):[A-Za-z0-9_-]{1,81}$/.test(key);
							if (!own && !back) throw invalid("args", `understanding-map: key ${key}`);
							if (value === null) delete after[key];
							else after[key] = value;
						}
						if (Buffer.byteLength(JSON.stringify(after)) > DATA_BYTES_MAX) {
							throw invalid("args", "understanding-map: notes too large", {
								message: messages.message("tooLarge"),
							});
						}
						return after;
					}, ctx);
					return null;
				},
				assess: async ({ id, ...verdict }, ctx) => {
					const { nodes, edges } = await until(spec.value, () => true, ctx);
					if (!nodes.some((n) => n.id === id) && !edges.some((e) => `${e.from}-${e.to}` === id)) {
						throw invalid("args", `understanding-map: no concept or link "${id}"`);
					}
					await data.update((before) => {
						const at = Date.now();
						const after = { ...before, [`v:${id}`]: { ...verdict, at } };
						const was = before[`v:${id}`] as { level?: string; note?: string; quote?: string } | undefined;
						// A gap that closed stays in the notebook: what they said then and now, in their own words.
						if (was?.level === "gap" && was.quote && verdict.level !== "gap" && verdict.quote) {
							const kept = before[`h:${id}`];
							after[`h:${id}`] = [
								...(Array.isArray(kept) ? kept : []),
								{ before: was.quote, guess: was.note ?? "", after: verdict.quote, at },
							].slice(-20);
						}
						return after;
					}, ctx);
					return null;
				},
				send: (args, ctx) => sent({ host: runtime.value.host, workspace, map: thing, given, place }, args, ctx),
			};
		},
		making: async ({ thing, input }, ctx) => {
			if (input.spec !== undefined) await Spec.start(thing, checkSpec(input.spec), ctx);
			if (input.pipeline !== undefined) await Process.start(thing, checkPipeline(input.pipeline), ctx);
		},
	});
});
