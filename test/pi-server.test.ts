// The map kind on Pi Roam's server, held as a person's page or an agent's tool holds it.
import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context, until } from "@earendil-works/pi-roam/v1";
import { OneThing } from "@earendil-works/pi-roam/v1/server";
import { ids, type KindServer, kindServer, within } from "@earendil-works/pi-roam/v1/testing";
import { MapKind, MapTab, MemoryKind } from "../contract.ts";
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

test("an open map is listed with who looks at what, until it closes; nobody without the map gets in", async () => {
	const ann = await k.person("Ann");
	const eve = await k.person("Eve");
	const map = await k.thingIn(k.pi);
	await k.role(k.pi, map, { kind: "person", person: eve.person }, "viewer");
	const seen = (on: string) => ({ alone: true, front: true, looking: { on, about: on } });
	const at = (thing: typeof map, tab: string) => ({ workspace: k.pi, map: thing, tab });
	const where = await k.workspace(ids.session("s1"));
	const zed = await k.person("Zed", where);
	await k.holding(zed, where, await k.thingIn(where), async (_ref, ctx) => {
		await assert.rejects(async () => (await ctx.get(MapTab, at(map, "x"))).seen(seen("a"), ctx), /no access/);
	});
	await k.holding(eve, k.pi, map, async (guest, asEve) => {
		assert.equal(guest.open, undefined, "a Viewer doesn't see where others look");
		await (await asEve.get(MapTab, at(map, "same"))).seen(seen("b"), asEve);
		await k.holding(ann, k.pi, map, async (ref, ctx) => {
			const tab = await ctx.get(MapTab, at(map, "same"));
			await tab.seen(seen("a"), ctx);
			const both = await until(ref.open!, (o) => o.length === 2, within("both", ctx));
			assert.deepEqual(both.map((o) => [o.name, o.looking.on]).sort(), [
				["Ann", "a"],
				["Eve", "b"],
			]);
			await tab.closed(ctx);
			const left = await until(ref.open!, (o) => o.length === 1, within("one", ctx));
			assert.equal(left[0]!.name, "Eve", "closing one's own leaves the other's of the same id");
		});
	});
});

test("a guest of one session doesn't read the memory; that session's agents and the owner's people do", async () => {
	const m = await kindServer({ name: understandingMapPlugin.name, root, server }, MemoryKind, context);
	try {
		const session = ids.session("s1");
		const where = await m.workspace(session);
		const thing = await m.host.root(async (ctx) => {
			const one = await ctx.get(OneThing, { kind: MemoryKind.name });
			return until(one.thing, (id) => id !== "", within("the seeded memory", ctx));
		}, context);
		const guest = await m.person("Guest", where);
		assert.deepEqual(await m.granted(guest, where, thing).catch(() => []), []);
		const owner = await m.person("Owner");
		await m.role(m.pi, m.pi, { kind: "person", person: owner.person }, "admin");
		assert.deepEqual(await m.granted(owner, where, thing), ["forget", "memory", "move", "read"]);
		const agents = { kind: "worker", session } as const;
		assert.deepEqual(await m.granted(agents, where, thing), [
			"forget",
			"recall",
			"recalled",
			"relate",
			"remember",
			"use",
		]);
	} finally {
		await m.close();
	}
});
