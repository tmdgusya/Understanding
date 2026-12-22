import { callerKeyOf, defineFacet, invalid, until } from "@earendil-works/pi-roam/v1";
import { Gives, ServerRuntime, thingServer, WorkspaceKindOf } from "@earendil-works/pi-roam/v1/server";
import { DATA_BYTES_MAX, MapData, MapKind, MapSpec } from "./contract.ts";
import { messages } from "./messages.ts";
import { understandingMapPlugin } from "./plugin.ts";
import { sent } from "./sends.ts";
import { checkSpec } from "./spec.ts";

const Spec = understandingMapPlugin.thingValue(MapKind, "spec", {
	version: 1,
	schema: MapSpec,
	empty: { title: "", nodes: [], edges: [] },
});
const Data = understandingMapPlugin.thingValue(MapKind, "data", { version: 1, schema: MapData, empty: {} });

export default defineFacet((host) => {
	thingServer(host, MapKind, {
		values: [Spec, Data],
		implement: ({ thing, workspace, caller, self }) => {
			const spec = Spec.at(self, thing);
			const data = Data.at(self, thing);
			const given = self.get(Gives, { workspace, callerKey: callerKeyOf(caller) }).answers;
			const place = self.get(WorkspaceKindOf, { workspace }).kind;
			const runtime = self.registry(ServerRuntime);
			return {
				spec: () => spec.value,
				data: () => data.value,
				replace: async ({ spec: next }, ctx) => {
					checkSpec(next);
					await spec.update(() => next, ctx);
					return null;
				},
				change: async ({ set }, ctx) => {
					await data.update((before) => {
						const after = { ...before };
						for (const [key, value] of Object.entries(set)) {
							if (!/^(ok|note|c|r):[A-Za-z0-9_-]{1,80}$/.test(key)) throw invalid("args", `understanding-map: key ${key}`);
							if (value === null) delete after[key];
							else after[key] = value;
						}
						if (Buffer.byteLength(JSON.stringify(after)) > DATA_BYTES_MAX) {
							throw invalid("args", "understanding-map: notes too large", { message: messages.message("tooLarge") });
						}
						return after;
					}, ctx);
					return null;
				},
				assess: async ({ id, level, note }, ctx) => {
					const { nodes, edges } = await until(spec.value, () => true, ctx);
					if (!nodes.some((n) => n.id === id) && !edges.some((e) => `${e.from}-${e.to}` === id)) {
						throw invalid("args", `understanding-map: no concept or link "${id}"`);
					}
					await data.update((before) => ({ ...before, [`v:${id}`]: { level, note, at: Date.now() } }), ctx);
					return null;
				},
				send: (args, ctx) => sent({ host: runtime.value.host, workspace, map: thing, given, place }, args, ctx),
			};
		},
		making: async ({ thing, input }, ctx) => {
			if (input.spec !== undefined) await Spec.start(thing, checkSpec(input.spec), ctx);
		},
	});
});
