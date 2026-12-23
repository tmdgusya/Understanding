// The map's view in Deepwork: the same engine as the Pi Roam page (engine.ts), fed by the bridge Deepwork puts in the
// view's sandboxed frame as `window.deepwork`. The map's values come from the app; the learner's writes go back as the
// `change` method; what they send goes to the conversation as text.
import { type Engine, mount } from "../../engine.ts";
import type { Json } from "../../rules.ts";
import { viewMessage } from "./message.ts";
import type { MapSpec, Pipeline } from "./schema.ts";

type Values = { readonly spec: MapSpec; readonly data: Record<string, Json>; readonly pipeline: Pipeline | null };

/** The part of Deepwork's view bridge (`DeepworkViewApi`, @deepwork/sdk/protocol) this view uses. */
type Bridge = {
	readonly object: {
		subscribe(listener: (state: { readonly rev: number; readonly values: Values }) => void): () => void;
		call(method: string, args?: unknown): Promise<void>;
	};
	readonly thread: { send(text: string): Promise<void> };
};

const bridge = (globalThis as { deepwork?: Bridge }).deepwork;
const root = document.createElement("div");
document.body.append(root);

if (!bridge) root.textContent = "Open this map in Deepwork.";
else {
	const engine: Engine = mount(root, {
		change: (set) => bridge.object.call("change", { set }),
		send: (value) => bridge.thread.send(viewMessage(value)),
		agent: "DeepWork",
		clickToSend: true,
	});
	bridge.object.subscribe(({ values }) => engine.update(values.spec, values.data, values.pipeline));
}
