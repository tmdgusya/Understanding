// What the schema can't say about a map, checked before it is stored.
import { invalid } from "@earendil-works/pi-roam/v1";
import { type MapSpec, type Pipeline, SPEC_BYTES_MAX } from "./contract.ts";
import { messages } from "./messages.ts";

export function checkSpec(spec: MapSpec): MapSpec {
	const fail = (why: string): never => {
		throw invalid("args", `understanding-map: ${why}`, { message: messages.message("badSpec") });
	};
	if (Buffer.byteLength(JSON.stringify(spec)) > SPEC_BYTES_MAX) fail("the map is larger than 512 KiB");
	const ids = new Set<string>();
	const cells = new Set<string>();
	for (const node of spec.nodes) {
		if (ids.has(node.id) || node.id === "recap") fail(`node id "${node.id}" is taken`);
		ids.add(node.id);
		const cell = `${node.col},${node.row}`;
		if (cells.has(cell)) fail(`two nodes at col,row ${cell}`);
		cells.add(cell);
		if (node.quiz && node.quiz.answer >= node.quiz.options.length) fail(`node "${node.id}": answer out of range`);
		for (const variant of node.lab?.variants ?? []) {
			if (node.lab?.type === "steps" ? !variant.frames : !variant.candidates) {
				fail(
					`node "${node.id}": a ${node.lab?.type} variant needs ${node.lab?.type === "steps" ? "frames" : "candidates"}`,
				);
			}
		}
	}
	for (const edge of spec.edges) {
		if (!ids.has(edge.from) || !ids.has(edge.to) || edge.from === edge.to) fail(`edge ${edge.from} -> ${edge.to}`);
	}
	return spec;
}

/** Each machine has what it draws, in an order that works. */
export function checkPipeline(pipeline: Pipeline): Pipeline {
	const fail = (why: string): never => {
		throw invalid("args", `understanding-map: pipeline: ${why}`, { message: messages.message("badSpec") });
	};
	let scored = false;
	for (const s of pipeline.stations) {
		if (s.machine === "cut" && !s.pieces) fail("a cut needs pieces");
		if ((s.machine === "lookup" || s.machine === "mix") && !s.cards) fail(`a ${s.machine} needs cards`);
		if (s.machine === "score") {
			if (!s.candidates || scored) fail("one score, with candidates");
			scored = true;
		} else if (s.candidates) fail("candidates belong to score");
		if ((s.machine === "temperature" || s.machine === "wheel") && !scored) fail(`a ${s.machine} comes after a score`);
	}
	if (pipeline.stations.filter((s) => s.machine === "wheel").length > 1) fail("one wheel");
	return pipeline;
}
