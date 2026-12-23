// deepwork-plugin.json, made from the map's definition: the values' and methods' JSON Schema are the TypeBox schemas
// the reducers check with, so the two never drift. build.ts writes it; a test compares the written file with this.
import pkg from "../../package.json" with { type: "json" };
import { INSTRUCTIONS } from "./instructions.ts";
import { map, PACKAGE_ID, VISIBILITY } from "./map.ts";

export const VIEW_ENTRY = "ui/map.html";
export const PLUGIN_ENTRY = `plugin/${PACKAGE_ID}.mjs`;
/** The most a map's values (spec, notebook, factory) take together: Deepwork's limit for one object. */
const MAX_BYTES = 1024 * 1024;

/** Plain JSON: TypeBox keeps its own marks out of JSON already, this drops anything that isn't JSON. */
const json = (schema: unknown) => JSON.parse(JSON.stringify(schema));

export function manifest() {
	return {
		manifestVersion: 1,
		id: PACKAGE_ID,
		version: pkg.version,
		displayName: "Understanding",
		description:
			"A notebook for learning a topic with the agent. A concept gets highlighted only after you've explained it in your own words.",
		profiles: ["dev", "deep-work-host-workspace"],
		components: {
			skills: [],
			hooks: false,
			mcp: false,
			plugin: { entry: PLUGIN_ENTRY, sdkVersion: "1", permissions: { network: [], secrets: [] } },
			objects: [
				{
					kind: map.kind,
					title: "Understanding map",
					schemaVersion: map.schemaVersion,
					values: json(map.values),
					maxBytes: MAX_BYTES,
					methods: Object.fromEntries(
						Object.entries(map.methods).map(([name, method]) => [
							name,
							{ args: json(method.args), visibility: VISIBILITY[name as keyof typeof VISIBILITY] },
						]),
					),
					instructions: INSTRUCTIONS,
				},
			],
			views: [{ id: "map", kind: map.kind, title: "Map", entry: VIEW_ENTRY }],
		},
	};
}
