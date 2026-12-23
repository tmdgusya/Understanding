// The map kind on Pi Roam's server, held as a person's page or an agent's tool holds it.
import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context, until } from "@earendil-works/pi-roam/v1";
import { type KindServer, kindServer, within } from "@earendil-works/pi-roam/v1/testing";
import { MapKind } from "../contract.ts";
import { understandingMapPlugin } from "../plugin.ts";
import server from "../server.ts";

const root = fileURLToPath(new URL("../", import.meta.url));
const node = (id: string, col: number, row: number) => ({
	id,
	title: id,
	col,
	row,
	headline: id,
	body: id,
	summary: id,
});

let k: KindServer<typeof MapKind>;
beforeEach(async () => {
	k = await kindServer({ name: understandingMapPlugin.name, root, server }, MapKind, context);
});
afterEach(() => k.close());

test("upserts at the same time all stay", async () => {
	const ann = await k.person("Ann");
	const map = await k.thingIn(k.pi, "Map", { spec: { title: "T", nodes: [node("a", 0, 0)], edges: [] } });
	await k.holding(ann, k.pi, map, async (ref, ctx) => {
		const added = ["b", "c", "d", "e", "f"].map((id, i) => node(id, i % 3, 1 + Math.floor(i / 3)));
		await Promise.all(added.map((n) => ref.upsert!({ nodes: [n] }, ctx)));
		const spec = await until(ref.spec!, (s) => s.nodes.length === 6, within("every concept", ctx));
		assert.deepEqual(spec.nodes.map((n) => n.id).sort(), ["a", "b", "c", "d", "e", "f"]);
		await assert.rejects(ref.upsert!({ nodes: [node("g", 0, 0)] }, ctx), /isn't valid|two nodes/);
	});
});

test("a Viewer learns but doesn't edit the map", async () => {
	const ann = await k.person("Ann");
	const map = await k.thingIn(k.pi);
	await k.role(k.pi, map, { kind: "person", person: ann.person }, "viewer");
	await k.holding(ann, k.pi, map, async (ref) => {
		assert.ok(ref.change);
		assert.equal(ref.upsert, undefined);
	});
});
