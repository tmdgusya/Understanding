// The map on the page: a plain DOM engine (engine.ts) in one element, fed the live map and the learner's data.
import { defineFacet, type JsonValue, Translations } from "@earendil-works/pi-roam/v1";
import { CodeIcon, NeurologyIcon, type ThingViewProps, thingPage, useAction } from "@earendil-works/pi-roam/v1/web";
import { thingMention } from "@earendil-works/pi-roam/v1/web/mentions";
import { type EntryRendererProps, entryRenderer } from "@earendil-works/pi-roam/v1/web/transcript";
import { useEffect, useRef } from "react";
import { MapKind, MapSend, type MapSendData, MapView, MemoryKind, MemoryView } from "./contract.ts";
import { type Engine, mount } from "./engine.ts";
import { MEMORY_READ, MemoryScreen } from "./memory-view.tsx";
import { messages } from "./messages.ts";

const READ = ["spec", "data", "pipeline"] as const;

export default defineFacet((_host, self) => {
	thingPage(self, MapKind, {
		title: messages.message("kindTitle"),
		icon: CodeIcon,
		views: [
			{
				id: MapView,
				title: messages.message("view"),
				area: "main",
				component: MapScreen,
				read: READ,
				keepMounted: true,
			},
		],
	});
	thingPage(self, MemoryKind, {
		title: messages.message("memoryTitle"),
		icon: NeurologyIcon,
		views: [
			{
				id: MemoryView,
				title: messages.message("memoryView"),
				area: "main",
				component: MemoryScreen,
				read: MEMORY_READ,
			},
		],
	});
	thingMention(self, MapKind, { title: messages.message("kindTitle"), icon: CodeIcon });
	entryRenderer(self, MapSend, SendBody);
	self.contribute(Translations, messages.translations);
});

function MapScreen({ held }: ThingViewProps<typeof MapKind, typeof READ>) {
	const { spec, data, pipeline } = held.data;
	const read = held.can.read;
	const action = useAction(held);
	const root = useRef<HTMLDivElement>(null);
	const engine = useRef<Engine>(undefined);
	const calls = useRef({ read, action });
	calls.current = { read, action };

	useEffect(() => {
		const call = async (run: (ctx: Parameters<Parameters<typeof action.overlap>[0]>[0]) => unknown) => {
			const result = await calls.current.action.overlap(run);
			if (result.kind === "failed") throw new Error(result.error);
		};
		engine.current = mount(root.current!, {
			change: (set) => call((ctx) => calls.current.read!.change({ set: set as Record<string, JsonValue> }, ctx)),
			send: (value) =>
				call((ctx) =>
					calls.current.read!.send({ json: JSON.stringify(value), requestId: crypto.randomUUID() }, ctx),
				),
		});
		return () => engine.current?.destroy();
	}, []);
	useEffect(() => engine.current?.update(spec, data, pipeline), [spec, data, pipeline]);

	return <div ref={root} />;
}

function SendBody({ entry }: EntryRendererProps<MapSendData>) {
	let shown = entry.data.json;
	try {
		const v = JSON.parse(shown) as Record<string, string>;
		shown = [v.about, v.quote && `“${v.quote}”`, v.question, v.comment ?? v.myExplanation ?? v.topic]
			.filter(Boolean)
			.join("\n");
	} catch {}
	return (
		<div>
			<strong>{entry.data.name}</strong>
			<div style={{ whiteSpace: "pre-wrap" }}>{shown}</div>
		</div>
	);
}
