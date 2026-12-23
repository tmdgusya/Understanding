// What the map's view sends to the conversation: one line a person reads, then the send as JSON for the agent. Deepwork
// takes at most 4,000 characters, so the longest texts are cut until it fits.

export const MESSAGE_MAX = 4_000;
const LINE_MAX = 300;

const cut = (text: string, max: number) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);

function render(send: Readonly<Record<string, unknown>>): string {
	const said = (key: string) =>
		typeof send[key] === "string" && send[key] !== "" ? (send[key] as string) : undefined;
	const quote = said("quote");
	const line = [said("about"), quote && `“${quote}”`, said("comment") ?? said("myExplanation")]
		.filter(Boolean)
		.join(" · ")
		.replace(/\s+/g, " ");
	return `${cut(line, LINE_MAX)}\n${JSON.stringify(send)}`;
}

export function viewMessage(send: Readonly<Record<string, unknown>>): string {
	const fields: Record<string, unknown> = { ...send };
	for (;;) {
		const text = render(fields);
		if (text.length <= MESSAGE_MAX) return text;
		const longest = Object.entries(fields)
			.filter((entry): entry is [string, string] => typeof entry[1] === "string")
			.sort((a, b) => b[1].length - a[1].length)[0];
		if (!longest || longest[1].length <= 1) return text.slice(0, MESSAGE_MAX);
		fields[longest[0]] = cut(longest[1], Math.max(1, longest[1].length - (text.length - MESSAGE_MAX)));
	}
}
