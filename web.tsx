// The map on the page: a plain DOM engine (engine.ts) in one element, fed the live map and the learner's data.
import { defineFacet, type JsonValue, Translations } from "@earendil-works/pi-roam/v1";
import {
	CodeIcon,
	NeurologyIcon,
	PageConnection,
	type ThingViewProps,
	thingPage,
	useAction,
	useHeld,
	useLinks,
	useRegistry,
} from "@earendil-works/pi-roam/v1/web";
import { thingMention } from "@earendil-works/pi-roam/v1/web/mentions";
import { type EntryRendererProps, entryRenderer } from "@earendil-works/pi-roam/v1/web/transcript";
import { useCallback, useEffect, useRef, useState } from "react";
import {
	type MapId,
	MapKind,
	MapSend,
	type MapSendData,
	MapTab,
	MapView,
	MemoryKind,
	MemoryView,
	type Seen,
} from "./contract.ts";
import { type Engine, type Looking, mount } from "./engine.ts";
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

function MapScreen({ workspace, thing, held }: ThingViewProps<typeof MapKind, typeof READ>) {
	const { spec, data, pipeline } = held.data;
	const read = held.can.read;
	const action = useAction(held);
	const root = useRef<HTMLDivElement>(null);
	const engine = useRef<Engine>(undefined);
	const links = useLinks();
	// `?view=` names the map alone, with no app around it: it is in a browser tab of its own already
	const [alone] = useState(() => new URLSearchParams(location.search).get("view") === MapView);
	const looking = useOpenMap(workspace, thing, alone, root);
	const tabHref = alone ? undefined : links.href({ kind: "thing", workspace, thing }, { kind: "view", view: MapView });
	const calls = useRef({ read, action, tabHref, looking });
	calls.current = { read, action, tabHref, looking };

	useEffect(() => {
		const call = async (run: (ctx: Parameters<Parameters<typeof action.overlap>[0]>[0]) => unknown) => {
			const result = await calls.current.action.overlap(run);
			if (result.kind === "failed") throw new Error(result.error);
		};
		engine.current = mount(root.current!, {
			tabHref: calls.current.tabHref,
			looking: calls.current.looking,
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

const TAB_READ = [] as const;
/** How often a page tells what is looked at, at most: a slider or an animation moves many times a second. */
const TELL_MS = 300;

/** Tells the server that this map is open here and what is looked at, for the agent's `open` tool (tabs.ts). */
function useOpenMap(
	workspace: ThingViewProps<typeof MapKind>["workspace"],
	map: MapId,
	alone: boolean,
	root: { readonly current: HTMLElement | null },
) {
	const [tab] = useState(() => crypto.randomUUID());
	const hold = useHeld(MapTab, { workspace, map, tab }, TAB_READ);
	const plain = hold.kind === "ready" ? hold.held.plain : undefined;
	const action = useAction(plain);
	const run = useRef(action.overlap);
	run.current = action.overlap;
	const connection = useRegistry(PageConnection);
	const now = useRef<Looking>(undefined);
	const tell = useRef<() => void>(undefined);
	// biome-ignore lint/correctness/useExhaustiveDependencies: `root` is the caller's ref
	useEffect(() => {
		if (!plain || connection !== "connected") return;
		let told = "";
		let timer: ReturnType<typeof setTimeout> | undefined;
		const say = () => {
			clearTimeout(timer);
			timer = undefined;
			if (!now.current) return;
			const front = document.visibilityState === "visible" && root.current?.checkVisibility() === true;
			const seen: Seen = { alone, front, looking: now.current };
			const text = JSON.stringify(seen);
			if (text === told) return;
			told = text;
			void run
				.current((ctx) => plain.seen(seen, ctx))
				.then((done) => {
					if (done.kind === "failed" && told === text) told = "";
				});
		};
		const soon = () => {
			timer ??= setTimeout(say, TELL_MS);
		};
		tell.current = soon;
		// a pane hidden behind another one changes its size to nothing
		const sized = new ResizeObserver(soon);
		if (root.current) sized.observe(root.current);
		// at once: a browser slows the timers of a tab that goes behind
		document.addEventListener("visibilitychange", say);
		soon();
		return () => {
			clearTimeout(timer);
			tell.current = undefined;
			sized.disconnect();
			document.removeEventListener("visibilitychange", say);
			void run.current((ctx) => plain.closed(ctx));
		};
	}, [plain, connection, alone]);
	return useCallback((looking: Looking) => {
		now.current = looking;
		tell.current?.();
	}, []);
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
