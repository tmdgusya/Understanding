// What the schema can't say about a map, checked before it is stored: rules.ts, refused as Pi Roam's `invalid`.
import { invalid } from "@earendil-works/pi-roam/v1";
import type { MapSpec, Pipeline } from "./contract.ts";
import { messages } from "./messages.ts";
import * as rules from "./rules.ts";

/** Runs a rule; a broken one is refused with what a person reads about it. */
export function ruled<T>(run: () => T): T {
	try {
		return run();
	} catch (error) {
		if (!(error instanceof rules.MapRuleError)) throw error;
		throw invalid(
			"args",
			error.message,
			error.reason === "args" ? undefined : { message: messages.message(error.reason) },
		);
	}
}

export const checkSpec = (spec: MapSpec): MapSpec => ruled(() => rules.checkSpec(spec));

/** Each machine has what it draws, in an order that works. */
export const checkPipeline = (pipeline: Pipeline): Pipeline => ruled(() => rules.checkPipeline(pipeline));
