// The Deepwork extension as a package: the manifest made from the map's definition, the view that loads nothing from
// outside, and what the view sends.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { Value } from "typebox/value";
import { VIEW_BYTES_MAX, viewHtml } from "../deepwork/build.ts";
import { manifest } from "../deepwork/src/manifest.ts";
import { map, VISIBILITY } from "../deepwork/src/map.ts";
import { MESSAGE_MAX, viewMessage } from "../deepwork/src/message.ts";
import { MapSpec, Pipeline } from "../deepwork/src/schema.ts";
import { checkPipeline, checkSpec } from "../rules.ts";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
const written = JSON.parse(read("../deepwork/deepwork-plugin.json"));

test("deepwork-plugin.json is what npm run build:deepwork makes from the map's definition", () => {
	assert.deepEqual(written, manifest(), "run npm run build:deepwork");
	const [kind] = written.components.objects;
	assert.deepEqual(kind.values, JSON.parse(JSON.stringify(map.values)));
	for (const [name, method] of Object.entries(map.methods)) {
		assert.deepEqual(kind.methods[name].args, JSON.parse(JSON.stringify(method.args)), name);
		assert.deepEqual(kind.methods[name].visibility, VISIBILITY[name as keyof typeof VISIBILITY], name);
	}
	assert.equal(written.version, JSON.parse(read("../package.json")).version);
	assert.deepEqual(written.components.plugin.permissions, { network: [], secrets: [] });
});

test("the instructions fit, and the schemas stay under Deepwork's 64 KiB for a kind", () => {
	const [kind] = written.components.objects;
	assert.ok(kind.instructions.length <= 8_000, `${kind.instructions.length} characters`);
	assert.ok(JSON.stringify({ values: kind.values, methods: kind.methods }).length <= 64 * 1024);
});

test("the example maps fit the schema and the rules, in both languages", () => {
	for (const lang of ["", ".en"]) {
		const spec = JSON.parse(read(`../examples/next-token${lang}.json`));
		const pipeline = JSON.parse(read(`../examples/next-token${lang}.pipeline.json`));
		assert.ok(Value.Check(MapSpec, spec), [...Value.Errors(MapSpec, spec)][0]?.message);
		assert.ok(Value.Check(Pipeline, pipeline), [...Value.Errors(Pipeline, pipeline)][0]?.message);
		checkSpec(spec);
		checkPipeline(pipeline);
	}
});

test("the view is one HTML file that calls nothing outside, under Deepwork's 4 MiB", async () => {
	const html = await viewHtml();
	assert.ok(Buffer.byteLength(html) <= VIEW_BYTES_MAX);
	assert.equal(html.match(/<script/gi)?.length, 1);
	assert.doesNotMatch(html, /<script[^>]*\ssrc\s*=|<link\b|@import|url\(\s*["']?(?!data:|#)/i);
	// The only URL in it names SVG's namespace for createElementNS; nothing is fetched from it.
	assert.deepEqual([...new Set(html.match(/https?:\/\/[^\s"'`)]*/g))], ["http://www.w3.org/2000/svg"]);
	assert.match(html, /\bdeepwork\b/, "it talks to Deepwork's bridge");
});

test("a send is one readable line and the JSON, cut to Deepwork's 4,000 characters", () => {
	const send = { type: "comment", commentId: "k1", about: "Softmax", quote: "turn it up", comment: "why?" };
	const text = viewMessage(send);
	const [line, json] = text.split("\n");
	assert.equal(line, "Softmax · “turn it up” · why?");
	assert.deepEqual(JSON.parse(json!), send);

	const long = { type: "practice", id: "a", about: "A", task: "t".repeat(3_000), myExplanation: "가\n".repeat(5_000) };
	const cut = viewMessage(long);
	assert.ok(cut.length <= MESSAGE_MAX, `${cut.length}`);
	const parsed = JSON.parse(cut.slice(cut.indexOf("\n") + 1));
	assert.equal(parsed.type, "practice");
	assert.equal(parsed.id, "a");
	assert.ok(parsed.myExplanation.endsWith("…"));
});
