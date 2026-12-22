# Understanding

A Pi Roam plugin for learning something well enough to use it.

A topic becomes a map of atomic concepts and the "why" links between them. You walk it, play with each concept, say it
back in your own words, and do something with it. Pi reads what you wrote, marks what you really understand, finds the
exact gap, and grows the map.

## What you get

- **Concepts and links.** Links are questions of their own, not just lines.
- **Experiments**: step-by-step animations and a temperature slider.
- **Proof of understanding.** A quiz only draws a dashed outline. Green needs your own words or work, judged by Pi;
  orange marks a gap, with the reason.
- **Practice** tasks on each concept.
- **Comments** on any highlighted sentence, answered in place.
- **Recap** with the text hidden, to recall it.
- **Dig deeper**, which adds linked concepts.

## Use

Install: `pi-roam plugin install https://github.com/tmdgusya/Understanding` (Pi Roam 1.10 or newer). Then tell your agent in a session:
"Make me an understanding map about how interest rates move house prices." `examples/next-token.json` is a full
example (in Korean): how a language model picks the next word.

The interface is Korean for now.

## Develop

Edit, then **Apply** on the Plugins page. `contract.ts` is the data, `engine.ts` the page, `worker.ts` the agent's
tools and how it teaches.

## License

MIT
