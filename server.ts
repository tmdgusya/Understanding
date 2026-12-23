import { callerKeyOf, defineFacet, invalid, nul, union, until } from "@earendil-works/pi-roam/v1";
import { Gives, ServerRuntime, thingServer, WorkspaceKindOf } from "@earendil-works/pi-roam/v1/server";
import { MapData, MapKind, MapSpec, MemoryKind, MemoryValue, Pipeline } from "./contract.ts";
import { settled } from "./memory-layout.ts";
import {
	EMPTY_MEMORY,
	forget,
	MEMORY_BYTES_MAX,
	type Memory,
	moved,
	recalled,
	relate,
	remember,
	remembered,
} from "./memory-rules.ts";
import { messages } from "./messages.ts";
import { understandingMapPlugin } from "./plugin.ts";
import { assessData, changeData, upsertSpec } from "./rules.ts";
import { sent } from "./sends.ts";
import { checkPipeline, checkSpec, ruled } from "./spec.ts";
import { OpenMaps, serveTabs } from "./tabs.ts";

const Spec = understandingMapPlugin.thingValue(MapKind, "spec", {
	// 2: a concept may come from the memory. Every map of version 1 is one of version 2.
	version: 2,
	schema: MapSpec,
	empty: { title: "", nodes: [], edges: [] },
	migrate: (old) => old as MapSpec,
});
const Data = understandingMapPlugin.thingValue(MapKind, "data", { version: 1, schema: MapData, empty: {} });
// Its own value beside the map, so a map stored before pipelines stays as it is.
const Process = understandingMapPlugin.thingValue(MapKind, "pipeline", {
	version: 1,
	schema: union([Pipeline, nul()]),
	empty: null,
});

const Remembered = understandingMapPlugin.thingValue(MemoryKind, "learned", {
	version: 1,
	schema: MemoryValue,
	empty: EMPTY_MEMORY,
});

/** A memory that grew past its limit is refused: nothing in it is dropped by itself. */
function fitting(before: Memory, after: Memory): Memory {
	const size = (memory: Memory) => new TextEncoder().encode(JSON.stringify(memory)).length;
	if (after !== before && size(after) > MEMORY_BYTES_MAX && size(after) > size(before))
		throw invalid("args", "understanding-map: the learning memory is full: forget something first", {
			message: messages.message("memoryFull"),
		});
	return after;
}

export default defineFacet((host) => {
	serveTabs(host);
	thingServer(host, MemoryKind, {
		values: [Remembered],
		implement: ({ thing, self }) => {
			const memory = Remembered.at(self, thing);
			return {
				memory: () => memory.value,
				recall: async () => remembered(memory.value.value, Date.now()),
				remember: async ({ proofs, links }, ctx) => {
					// most reads of a map bring nothing new: those write nothing
					const now = memory.value.value;
					if (remember(now, proofs, links, Date.now()) === now) return null;
					await memory.update(
						(before) => fitting(before, settled(remember(before, proofs, links, Date.now()))),
						ctx,
					);
					return null;
				},
				relate: async (link, ctx) => {
					await memory.update((before) => {
						const after = relate(before, link);
						if (!after)
							throw invalid("args", "understanding-map: link two different concepts that are both remembered", {
								message: messages.message("notRemembered"),
							});
						return fitting(before, after);
					}, ctx);
					return null;
				},
				recalled: async (how, ctx) => {
					await memory.update((before) => {
						const after = recalled(before, how, Date.now());
						if (!after)
							throw invalid("args", `understanding-map: nothing remembered as "${how.id}"`, {
								message: messages.message("notRemembered"),
							});
						return fitting(before, after);
					}, ctx);
					return null;
				},
				move: async (to, ctx) => {
					await memory.update((before) => moved(before, to), ctx);
					return null;
				},
				forget: async ({ ids }, ctx) => {
					await memory.update((before) => forget(before, ids, Date.now()), ctx);
					return null;
				},
			};
		},
	});
	thingServer(host, MapKind, {
		values: [Spec, Data, Process],
		implement: ({ thing, workspace, caller, self }) => {
			const spec = Spec.at(self, thing);
			const data = Data.at(self, thing);
			const process = Process.at(self, thing);
			const given = self.get(Gives, { workspace, callerKey: callerKeyOf(caller) }).answers;
			const place = self.get(WorkspaceKindOf, { workspace }).kind;
			const opened = self.get(OpenMaps, {});
			const runtime = self.registry(ServerRuntime);
			return {
				spec: () => spec.value,
				data: () => data.value,
				pipeline: () => process.value,
				open: () => self.derive([opened.byMap], ([by]) => (Object.hasOwn(by, thing) ? by[thing]! : [])),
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
