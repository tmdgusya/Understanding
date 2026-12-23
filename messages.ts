import { understandingMapPlugin } from "./plugin.ts";

export const messages = understandingMapPlugin.messages({
	en: {
		kindTitle: "Understanding",
		view: "Map",
		tickRead: "Learn",
		tickWrite: "Edit the map",
		memoryTitle: "Learning memory",
		memoryView: "What I learned",
		tickMemoryRead: "Read and forget",
		tickMemoryUse: "Remember and recall",
		memoryFull: "The learning memory is full. Forget something first.",
		notRemembered: "That isn't in the learning memory.",
		badSpec: "The map isn't valid.",
		tooLarge: "The map or its notes are too large.",
	},
});
