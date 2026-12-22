# Understanding

A Pi Roam plugin for learning something well enough to use it.

A topic becomes a map of atomic concepts and the "why" links between them. You walk it, play with each concept, say it
back in your own words, and do something with it. Pi reads what you wrote, marks what you really understand, finds the
exact gap, and grows the map.

![The notebook page: highlighted concepts are proven, a red circle marks a gap](docs/notebook.png)

*Sample progress on the example map.*

## What you get

- **Concepts and links.** Links are questions of their own, not just lines.
- **Experiments**: step-by-step animations and a temperature slider.
- **Proof of understanding.** A quiz only draws a pencil outline. Highlighter needs your own words or work, judged by Pi; red
  pen marks a gap, with the reason.
- **Practice** tasks on each concept.
- **Comments** on any highlighted sentence, answered in place.
- **Recap** with the text hidden, to recall it.
- **A notebook page** that inks itself as you prove things, can redraw itself, and makes a share card.
- **Watch it run**: a process as a small hand-drawn factory. One thing rides the belt from start to end; each machine
  shows your progress and opens its concept. Play, step, change the speed, turn the temperature, draw again.
- **Dig deeper**, which adds linked concepts.

## Use

Install: `pi-roam plugin install https://github.com/tmdgusya/Understanding` (Pi Roam 1.10 or newer). Then tell your agent in a session:
"Make me an understanding map about how interest rates move house prices." `examples/next-token.en.json`
(English) and `examples/next-token.json` (Korean) are a full example: how a language model picks the next word
(`*.pipeline.json` beside them are their factories).

The page is in Korean for a map written in Korean, and in English for any other.

## Develop

Edit, then **Apply** on the Plugins page. `contract.ts` is the data, `engine.ts` the page, `factory.ts` the factory, `worker.ts` the agent's
tools and how it teaches.

## License

MIT. The handwriting face is Gaegu, under the SIL Open Font License (`fonts/OFL-Gaegu.txt`).
