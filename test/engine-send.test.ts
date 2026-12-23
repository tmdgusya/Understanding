// The page's sends, driven as a person drives them. Deepwork's view takes a send only within a second of the person's
// own click, so each send starts in the click itself, before any save comes back.
import assert from "node:assert/strict";
import { test } from "node:test";
import { JSDOM } from "jsdom";
import type { MapData, MapSpec } from "../contract.ts";

const { window } = new JSDOM("<!doctype html><body></body>", { pretendToBeVisual: true });
const { document } = window;
const box = { left: 0, right: 0, top: 0, bottom: 0, width: 0, height: 0, x: 0, y: 0 };
Object.assign(globalThis, {
	window,
	document,
	Node: window.Node,
	NodeFilter: window.NodeFilter,
	Element: window.Element,
	getSelection: () => window.getSelection(),
	CSS: {},
	CSSStyleSheet: class {
		replaceSync() {}
	},
	FontFace: class {
		load() {
			return Promise.resolve();
		}
	},
	matchMedia: () => ({ matches: true }),
});
Object.defineProperty(globalThis, "navigator", { value: window.navigator });
Object.defineProperty(document, "adoptedStyleSheets", { value: [], writable: true });
Object.defineProperty(document, "fonts", { value: { add() {} } });
Object.assign(window.HTMLCanvasElement.prototype, {
	getContext: () => ({ font: "", measureText: (text: string) => ({ width: text.length * 8 }) }),
});
Object.assign(window.Element.prototype, { scrollIntoView() {} });
Object.assign(window.Range.prototype, { getBoundingClientRect: () => box });

const { mount } = await import("../engine.ts");

const spec: MapSpec = {
	title: "Tokens",
	nodes: [
		{
			id: "a",
			title: "Softmax",
			col: 0,
			row: 0,
			headline: "Scores become chances",
			body: "Softmax turns the scores into chances that add up to one.",
			summary: "Scores to chances",
			practice: [{ title: "Try", task: "Turn 1, 2, 3 into chances.", lookFor: "They add up to one." }],
		},
		{ id: "b", title: "Sampling", col: 1, row: 0, headline: "Pick one", body: "Draw a token.", summary: "Pick" },
	],
	edges: [{ from: "a", to: "b", question: "Why chances?", answer: "To draw one." }],
};
const data: MapData = {
	"v:a": { level: "gap", note: "They think scores are chances.", quote: "scores are chances", question: "And -1?" },
};

type Call = { kind: "change" | "send"; value: Record<string, unknown>; done(): void; fail(error: Error): void };

/** The page on an io whose calls wait until the test settles them, as a slow host would. */
function page(clickToSend?: true) {
	const calls: Call[] = [];
	const wait = (kind: Call["kind"]) => (value: Record<string, unknown>) =>
		new Promise<void>((done, fail) => calls.push({ kind, value, done: () => done(), fail }));
	const host = document.createElement("div");
	document.body.append(host);
	const engine = mount(host, { change: wait("change"), send: wait("send"), ...(clickToSend && { clickToSend }) });
	engine.update(spec, data);
	const sends = () => calls.filter((c) => c.kind === "send");
	return { host, engine, calls, sends };
}

/** Selects the concept's text, presses Comment and writes in the form: the form, its text box and its send button. */
function comment(p: ReturnType<typeof page>, text: string) {
	const body = [...p.host.querySelectorAll(".um-detail .um-text")][0]!;
	const range = document.createRange();
	range.selectNodeContents(body);
	window.getSelection()!.removeAllRanges();
	window.getSelection()!.addRange(range);
	document.dispatchEvent(new window.Event("selectionchange"));
	p.host.querySelector<HTMLButtonElement>(".um-pop")!.click();
	const form = p.host.querySelector<HTMLElement>(".um-form")!;
	const input = form.querySelector("textarea")!;
	input.value = text;
	return { form, input, send: form.querySelector<HTMLButtonElement>("button.um-pri")! };
}
const ctrlEnter = () => new window.KeyboardEvent("keydown", { key: "Enter", ctrlKey: true, bubbles: true });

const settled = () => new Promise((done) => setTimeout(done, 0));

test("a comment's send starts in the click, before its save comes back", async () => {
	const p = page();
	const { form, send: button } = comment(p, "why one?");
	button.click();
	const [send] = p.sends();
	assert.ok(send, "sent in the click");
	assert.equal(send.value.type, "comment");
	assert.equal(send.value.comment, "why one?");
	const save = p.calls.find((c) => c.kind === "change")!;
	assert.deepEqual(Object.keys(save.value), [`c:${send.value.commentId}`]);

	save.done();
	send.done();
	await settled();
	assert.equal(form.hidden, true, "the form closes once both are done");
	p.engine.destroy();
});

test("a comment the host refuses is taken off the map again, after its save is done", async () => {
	const p = page();
	const { form, send: button } = comment(p, "why one?");
	button.click();
	const [send] = p.sends();
	const save = p.calls.find((c) => c.kind === "change")!;
	send!.fail(new Error("no_gesture"));
	await settled();
	save.done();
	await settled();
	const removed = p.calls.filter((c) => c.kind === "change").at(-1)!;
	assert.deepEqual(removed.value, { [`c:${send!.value.commentId}`]: null });
	removed.done();
	await settled();
	assert.equal(form.hidden, false);
	assert.match(form.textContent!, /Could not send\. no_gesture/);
	p.engine.destroy();
});

test("in Deepwork, Ctrl+Enter moves to the send button instead of pressing it", () => {
	const p = page(true);
	const { form, input, send } = comment(p, "why one?");
	input.dispatchEvent(ctrlEnter());
	assert.equal(p.sends().length, 0, "a script's click is not the person's");
	assert.equal(document.activeElement, send);
	assert.match(form.textContent!, /Press Enter to send to Pi\./);
	p.engine.destroy();
});

test("on Pi Roam, Ctrl+Enter sends the comment", () => {
	const p = page();
	comment(p, "why one?").input.dispatchEvent(ctrlEnter());
	assert.equal(p.sends()[0]?.value.type, "comment");
	p.engine.destroy();
});

test("every other send starts in its click, while the saves still wait", () => {
	const p = page();
	for (const area of p.host.querySelectorAll<HTMLTextAreaElement>(".um-detail textarea")) {
		area.value = "I think so";
		area.dispatchEvent(new window.Event("change"));
	}
	const types = [];
	for (const label of ["Send to Pi", "Not what I meant", "Check with Pi", "Dig deeper"]) {
		for (const button of p.host.querySelectorAll<HTMLButtonElement>(".um-detail button")) {
			if (button.textContent !== label) continue;
			const before = p.sends().length;
			button.click();
			assert.equal(p.sends().length, before + 1, label);
			types.push(p.sends().at(-1)!.value.type);
		}
	}
	assert.deepEqual(types.sort(), ["check-understanding", "expand", "not-what-i-meant", "practice", "quest"]);
	p.engine.destroy();
});
