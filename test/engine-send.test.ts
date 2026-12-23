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
Object.assign(window.Element.prototype, { scrollIntoView() {}, getTotalLength: () => 10 });
Object.assign(window.Range.prototype, { getBoundingClientRect: () => box });

const { mount } = await import("../engine.ts");
const { markdown, plain } = await import("../markdown.ts");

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

const words = (p: ReturnType<typeof page>, key: string) =>
	p.host.querySelector<HTMLTextAreaElement>(`textarea[data-note="${key}"]`)!;
const grown: MapSpec = { ...spec, nodes: [...spec.nodes, { ...spec.nodes[1]!, id: "c", title: "New", row: 1 }] };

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

test("a concept added elsewhere leaves what someone is writing alone", () => {
	const p = page();
	const { form, input } = comment(p, "half a comment");
	const box = words(p, "a");
	box.value = "half an explanation";
	p.engine.update(grown, data);
	assert.equal(p.host.querySelectorAll(".um-node").length, 3, "the map grew");
	assert.equal(form.hidden, false);
	assert.equal(input.value, "half a comment");
	assert.equal(words(p, "a"), box, "the pane isn't drawn again");
	assert.equal(box.value, "half an explanation");
	p.engine.destroy();
});

test("a rewritten concept shows its new text and keeps the drafts, saved, with the cursor", () => {
	const p = page();
	const { form, input } = comment(p, "half a comment");
	const old = words(p, "a");
	old.value = "half an explanation";
	old.focus();
	old.setSelectionRange(4, 4);
	p.engine.update({ ...spec, nodes: [{ ...spec.nodes[0]!, body: "Clearer." }, spec.nodes[1]!] }, data);
	assert.match(p.host.querySelector(".um-detail")!.textContent!, /Clearer\./);
	const box = words(p, "a");
	assert.notEqual(box, old);
	assert.equal(box.value, "half an explanation");
	assert.equal(document.activeElement, box);
	assert.equal(box.selectionStart, 4);
	assert.deepEqual(p.calls.at(-1)!.value, { "note:a": "half an explanation" });
	assert.equal(form.hidden, false);
	assert.equal(input.value, "half a comment");
	p.engine.destroy();
});

test("a new question starts empty; the same one keeps its answer", () => {
	const p = page();
	const box = p.host.querySelector<HTMLTextAreaElement>(".um-quest textarea")!;
	box.value = "it is 0.1";
	box.dispatchEvent(new window.Event("change"));
	const notes = p.calls.at(-1)!.value as MapData;
	const gap = data["v:a"] as Record<string, string>;
	const answer = () => p.host.querySelector<HTMLTextAreaElement>(".um-quest textarea")!.value;
	p.engine.update(spec, { ...notes, "v:a": { ...gap, note: "Another guess." } });
	assert.equal(answer(), "it is 0.1");
	p.engine.update(spec, { ...notes, "v:a": { ...gap, question: "And 100?" } });
	assert.equal(answer(), "");
	p.engine.destroy();
});

test("the recap shows the verdict and the ! on the whole process", () => {
	const p = page();
	p.host.querySelector<HTMLButtonElement>(".um-tools .um-pri")!.click();
	p.engine.update(spec, { "v:recap": { level: "explained", note: "All of it." } });
	assert.match(p.host.querySelector(".um-verdict")!.textContent!, /All of it\./);
	p.engine.update(spec, { "v:recap": { level: "gap", note: "Skips sampling.", question: "Then?" } });
	assert.ok(p.host.querySelector(".um-quest"));
	assert.match(p.host.querySelector(".um-go")!.textContent!, /1 to check/);
	p.engine.destroy();
});

test("Markdown in a text is drawn, and a quote of it is found again", () => {
	const p = page();
	const body = "**점수(score)**는 *크기*, `a*b*c`.\n- one **two**\n- <b>x</b>\n2*3*4";
	p.engine.update({ ...spec, nodes: [{ ...spec.nodes[0]!, body }, spec.nodes[1]!] }, {});
	const text = p.host.querySelector(".um-detail > .um-text")!;
	assert.equal(
		text.innerHTML,
		"<strong>점수(score)</strong>는 <em>크기</em>, <code>a*b*c</code>." +
			'<span class="um-item">• one <strong>two</strong></span>' +
			'<span class="um-item">• &lt;b&gt;x&lt;/b&gt;</span>2*3*4',
	);
	const { send } = comment(p, "why?");
	send.click();
	assert.equal(p.sends()[0]!.value.quote, text.textContent);
	p.engine.destroy();
});

test("Markdown leaves arithmetic, names and half-written marks as they are", () => {
	for (const text of ["2 * 3 * 4", "2**3 + 4**5", "snake_case_name", "**half", "a * b"])
		assert.equal(plain(text), text);
	assert.equal(plain("**a *b* c** ~~d~~ \\*e\\*"), "a b c d *e*");
	const box = document.createElement("div");
	box.append(...markdown("## Head\n```js\n**x**\n```\nafter\nlines"));
	assert.equal(
		box.innerHTML,
		'<span class="um-head">Head</span><span class="um-fence"><code>**x**</code></span>after\nlines',
	);
});

test("a concept learned before asks first, and shows itself when asked to or once judged", () => {
	const p = page();
	const known: MapSpec = {
		...spec,
		nodes: [
			{ ...spec.nodes[0]!, memory: { id: "m/a", topic: "LLM", at: 0, words: "to chances", ask: "What did it do?" } },
			spec.nodes[1]!,
		],
	};
	p.engine.update(known, {});
	const headline = () => p.host.querySelector<HTMLElement>(".um-detail > h2")!;
	const then = () => p.host.querySelector<HTMLElement>(".um-then")!;
	assert.equal(headline().hidden, true);
	assert.equal(then().hidden, true);

	const card = p.host.querySelector(".um-recall")!;
	card.querySelector("textarea")!.value = "makes chances";
	card.querySelector<HTMLButtonElement>(".um-pri")!.click();
	assert.deepEqual(p.sends()[0]!.value, {
		type: "recall",
		id: "a",
		about: "Softmax",
		question: "What did it do?",
		myExplanation: "makes chances",
	});
	assert.equal(headline().hidden, true, "still hidden until judged");
	p.engine.update(known, { "v:a": { level: "explained", note: "Yes.", quote: "makes chances" } });
	assert.equal(headline().hidden, false);
	assert.equal(then().hidden, false);

	const q = page();
	q.engine.update(known, {});
	q.host.querySelector<HTMLButtonElement>(".um-peek")!.click();
	assert.equal(q.host.querySelector<HTMLElement>(".um-detail > h2")!.hidden, false);
	p.engine.destroy();
	q.engine.destroy();
});
