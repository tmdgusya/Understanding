// The memory between two sessions' agents, on a real server with a faux model: learned in one, recalled in the other.
import assert from "node:assert/strict";
import { cpSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, afterEach, beforeEach, test } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import {
	TEST_MODEL_PROVIDER,
	type TestHarness,
	type TestServer,
	testHarness,
	testServer,
} from "@earendil-works/pi-roam/v1/testing";
import { fauxAssistantMessage, fauxText, fauxToolCall } from "@earendil-works/pi-roam/v1/worker";

// The plugin's own files alone: the server refuses a plugin folder with other plugins in it (node_modules has Pi Roam's).
const HERE = fileURLToPath(new URL("../", import.meta.url));
const ROOT = mkdtempSync(join(tmpdir(), "understanding-"));
for (const file of readdirSync(HERE))
	if (/\.tsx?$|^(plugin|package)\.json$/.test(file)) cpSync(join(HERE, file), join(ROOT, file));
after(() => rmSync(ROOT, { recursive: true, force: true }));

let t: TestServer;
const open: TestHarness[] = [];
beforeEach(async () => {
	t = await testServer({ plugins: [ROOT, TEST_MODEL_PROVIDER] }, context);
});
afterEach(async () => {
	try {
		for (const h of open.splice(0)) await h.close(context);
	} finally {
		await t?.close(context);
	}
});
const session = async () => {
	const h = await testHarness(t, { plugins: [ROOT] }, context);
	open.push(h);
	return h;
};
async function run(h: TestHarness, code: string) {
	h.respond([
		fauxAssistantMessage([fauxToolCall("codemode", { code })], { stopReason: "toolUse" }),
		fauxAssistantMessage([fauxText("Done.")]),
	]);
	assert.equal((await h.ask("Go.", context)).status, "done");
	const { text } = h.results().at(-1)!;
	const at = text.search(/[[{]/);
	assert.ok(at >= 0, text);
	return JSON.parse(text.slice(at));
}
const node = (id: string, col: number, more = "") =>
	`{ id: "${id}", title: "${id}", col: ${col}, row: 0, headline: "${id} head", body: "b", summary: "s"${more} }`;

test("what one session's learner explained, another session's agent recalls, on its map too", async () => {
	const first = await session();
	const learned = await run(
		first,
		`const m = tools; const { map } = await m.roach__understanding_map__map__make({ name: "LLM", spec: { title: "LLM", nodes: [${node("softmax", 0)}], edges: [] } });
		return await m.roach__understanding_map__map__assess({ map, id: "softmax", level: "explained", note: "Yes.", quote: "scores become chances" });`,
	);
	assert.deepEqual(learned, { ok: true, memory: "kept" });

	const second = await session();
	const { concepts: rows } = await run(second, "return await tools.roach__understanding_map__memory__recall({});");
	assert.equal(rows.length, 1);
	assert.deepEqual([rows[0].topic, rows[0].title, rows[0].words], ["LLM", "softmax", "scores become chances"]);

	const { concepts: now, links } = await run(
		second,
		`const { concepts: [{ id, topic, at, words }] } = await tools.roach__understanding_map__memory__recall({});
		const { map } = await tools.roach__understanding_map__map__make({ name: "RL", spec: { title: "RL", nodes: [${node("old", 0, ', memory: { id, topic, at, words, ask: "How?" }')}, ${node("policy", 1)}], edges: [{ from: "old", to: "policy", question: "And actions?", answer: "a", rel: "same" }] } });
		await tools.roach__understanding_map__map__assess({ map, id: "old", level: "applied", note: "Yes.", quote: "so a policy is one too" });
		await tools.roach__understanding_map__map__assess({ map, id: "policy", level: "explained", note: "Yes.", quote: "chances of actions" });
		await tools.roach__understanding_map__map__read({ map });
		return await tools.roach__understanding_map__memory__recall({});`,
	);
	assert.equal(now.length, 2, "the concept brought back is the same memory");
	const old = now.find((c: { title: string }) => c.title === "softmax");
	const policy = now.find((c: { title: string }) => c.title === "policy");
	assert.deepEqual(links, [{ from: old.id, to: policy.id, rel: "same", why: "And actions?" }]);
	assert.deepEqual([old.topic, old.level, old.words], ["LLM", "applied", "so a policy is one too"]);

	const left = await run(
		first,
		`const { concepts: [a, b] } = await tools.roach__understanding_map__memory__recall({});
		await tools.roach__understanding_map__memory__relate({ from: b.id, to: a.id, rel: "contrast", why: "Other way?" });
		await tools.roach__understanding_map__memory__forget({ ids: [a.id] });
		return await tools.roach__understanding_map__memory__recall({});`,
	);
	assert.equal(left.concepts.length, 1);
	assert.deepEqual(left.links, [], "a link goes with its concept");
});
