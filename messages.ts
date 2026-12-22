import { understandingMapPlugin } from "./plugin.ts";

export const messages = understandingMapPlugin.messages({
	en: {
		kindTitle: "Understanding map",
		view: "Map",
		tickRead: "Learn",
		tickWrite: "Edit the map",
		badSpec: "The map isn't valid.",
		tooLarge: "The map or its notes are too large.",
	},
});
