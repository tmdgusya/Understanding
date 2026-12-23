import { callerKeyOf, defineFacet, nul, union, until } from "@earendil-works/pi-roam/v1";
import { Gives, ServerRuntime, thingServer, WorkspaceKindOf } from "@earendil-works/pi-roam/v1/server";
import { MapData, MapKind, MapSpec, Pipeline } from "./contract.ts";
import { understandingMapPlugin } from "./plugin.ts";
import { assessData, changeData, upsertSpec } from "./rules.ts";
import { sent } from "./sends.ts";
import { checkPipeline, checkSpec, ruled } from "./spec.ts";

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
				upsert: async (change, ctx) => {
					await spec.update((before) => checkSpec(upsertSpec(before, change)), ctx);
					return null;
				},
				change: async ({ set }, ctx) => {
					await data.update((before) => ruled(() => changeData(before, set)), ctx);
					return null;
				},
				assess: async (verdict, ctx) => {
					const map = await until(spec.value, () => true, ctx);
					await data.update((before) => ruled(() => assessData(before, map, verdict, Date.now())), ctx);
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
