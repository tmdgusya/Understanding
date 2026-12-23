// The map in a real browser: ↗ opens it in a tab of its own, and the server knows what each tab looks at. Runs only
// with PI_ROAM_BROWSER_TESTS=1 and CHROMIUM_BIN set.
import assert from "node:assert/strict";
import { cpSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import {
	BROWSER_SKIP,
	DESKTOP,
	openPage,
	owner,
	TEST_MODEL_PROVIDER,
	testHarness,
} from "@earendil-works/pi-roam/v1/testing";
import { fauxAssistantMessage, fauxText, fauxToolCall } from "@earendil-works/pi-roam/v1/worker";

const HERE = fileURLToPath(new URL("../", import.meta.url));
const SHOTS = process.env.UM_SHOTS;

test("a map in a tab of its own, and what the agent sees of it", { skip: BROWSER_SKIP }, async () => {
	const root = mkdtempSync(join(tmpdir(), "understanding-"));
	for (const file of readdirSync(HERE))
		if (/\.tsx?$|^(plugin|package)\.json$/.test(file)) cpSync(join(HERE, file), join(root, file));
	const page = await openPage({ plugins: [root, TEST_MODEL_PROVIDER], as: owner, viewport: DESKTOP }, context);
	const h = await testHarness(page.server, { plugins: [root] }, context);
	const { browser } = page;
	const run = async (code: string) => {
		h.respond([
			fauxAssistantMessage([fauxToolCall("codemode", { code })], { stopReason: "toolUse" }),
			fauxAssistantMessage([fauxText("Done.")]),
		]);
		assert.equal((await h.ask("Go.", context)).status, "done");
		const { text } = h.results().at(-1)!;
		assert.ok(/[[{]/.test(text), text);
		return JSON.parse(text.slice(text.search(/[[{]/)));
	};
	const spec = readFileSync(join(HERE, "examples/next-token.en.json"), "utf8");
	const process = readFileSync(join(HERE, "examples/next-token.en.pipeline.json"), "utf8");
	try {
		const { map } = await run(
			`return await tools.roach__understanding_map__map__make({ name: "LLM", spec: ${spec}, pipeline: ${process} });`,
		);
		// biome-ignore lint/suspicious/noExplicitAny: the tool's JSON
		const opened = async (until: (open: any[]) => boolean, what: string) => {
			let open: unknown[] = [];
			for (let i = 0; i < 25; i++) {
				({ open } = await run(`return await tools.roach__understanding_map__map__open({ map: "${map}" });`));
				// biome-ignore lint/suspicious/noExplicitAny: the tool's JSON
				if (until(open as any[])) return open as any[];
				await new Promise((r) => setTimeout(r, 200));
			}
			throw new Error(`${what}: ${JSON.stringify(open)}`);
		};
		const shot = async (name: string) => SHOTS && (await browser.screenshot(join(SHOTS, `${name}.png`)));
		assert.deepEqual(await opened((o) => o.length === 0, "none open"), []);

		// beside the conversation
		await page.open(`/at/w/${h.session}/t/${map}?from=pi.coding.app`);
		await browser.wait(`!!document.querySelector(".um-out")?.href`);
		await shot("beside");
		const [beside] = await opened((o) => o.length === 1, "beside");
		assert.equal(beside.alone, false);
		assert.equal(beside.front, true);

		// a real press on ↗, in a tab of its own
		await browser.click(".um-out");
		type Targets = { targetInfos: { targetId: string; type: string; url: string; browserContextId: string }[] };
		const target = async () =>
			((await browser.call("Target.getTargets")) as Targets).targetInfos.find(
				(t) => t.type === "page" && t.browserContextId === browser.context && t.url.includes("view=roach"),
			);
		const both = await opened((o) => o.length === 2 && o.some((one) => one.alone), "two open");
		assert.equal(both.filter((one) => one.alone).length, 1);
		const tab = await target();
		assert.ok(tab, "a new browser tab");
		await browser.call("Target.closeTarget", { targetId: tab.targetId });
		await opened((o) => o.length === 1 && !o[0].alone, "a closed tab is gone");

		// the same address, driven
		await browser.open(tab.url);
		await browser.wait(`!!document.querySelector(".um-node")`);
		assert.equal(await browser.evaluate(`document.querySelector(".um-out").hidden`), true);
		await opened((o) => o.length === 1 && o[0].alone, "alone");
		await shot("alone");
		const softmax = JSON.parse(spec).nodes.find((n: { lab?: { type: string } }) => n.lab?.type === "softmax");
		await browser.evaluate(
			`[...document.querySelectorAll(".um-node")].find((n) => n.textContent.includes(${JSON.stringify(softmax.title.split(" ")[0])})).dispatchEvent(new MouseEvent("click", { bubbles: true }))`,
		);
		await browser.wait(`!!document.querySelector(".um-lab input[type=range]")`);
		await browser.evaluate(
			`(() => { const r = document.querySelector(".um-lab input[type=range]"); r.value = "2.5"; r.dispatchEvent(new Event("input")); const b = document.querySelector("textarea[data-note]"); b.value = "SECRET DRAFT"; })()`,
		);
		const [now] = await opened((o) => o[0]?.looking.lab?.temperature === 2.5, "the slider");
		assert.equal(now.looking.on, softmax.id);
		assert.equal(now.looking.about, softmax.title);
		assert.ok(!JSON.stringify(now).includes("SECRET"), "a draft stays with its writer");
		await shot("slider");

		await browser.evaluate(`document.querySelector(".um-watch").click()`);
		await opened((o) => !!o[0]?.looking.factory?.station, "the factory");
		await browser.evaluate(`document.querySelector(".um-sheet-top button").click()`);
		await opened((o) => o[0] && !o[0].looking.factory, "the factory closed");
		console.log(JSON.stringify(now));
		assert.deepEqual(browser.errors, []);
	} finally {
		await h.close(context);
		await page.close(context);
		rmSync(root, { recursive: true, force: true });
	}
});
