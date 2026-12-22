# Understanding

A notebook for learning a topic with Pi. A concept gets highlighted only after you've explained it in your own words.

![A map of how a language model picks the next word. Four concepts are highlighted, and a pink exclamation mark sits on the one Pi has a question about.](docs/notebook.png)

## Install

```sh
pi-roam plugin install https://github.com/tmdgusya/Understanding
```

You need Pi Roam 1.10 or newer. Then ask in a session:

> Make me an understanding map of how a language model picks the next word.

## How it works

Pi breaks the topic into small concepts and draws how they connect. The arrows are questions too. If every word already
has a score, why turn the scores into percentages?

When a sentence loses you, select it and ask. If the answer depends on something the map doesn't cover, Pi adds it.

When you think you understand a concept, explain it or do its exercise, and send that to Pi. Yellow means you got it.
Passing the quiz only gets you a pencil outline.

A pink `!` means Pi thinks you're stuck there. Open it to see what you said, what Pi thinks you meant, and a question that
settles it. If Pi guessed wrong, say so and the mark goes away. If it was right, the notebook keeps what you said before
and after.

If the topic is a process, you can also watch it run from start to finish.

![The same topic as a small factory: words ride a belt past six machines.](docs/factory.png)

Pi does the grading too, so argue with it when you disagree.

## Notes

The interface is in English or Korean, depending on the map. The map in the pictures is in [`examples`](examples), in both
languages. The progress on it is made up.

To change the plugin, install it from a local folder and press Apply on the Plugins page after an edit. How Pi teaches and
grades is written in [`worker.ts`](worker.ts).

MIT license. The handwriting font is [Gaegu](fonts/OFL-Gaegu.txt), under the SIL Open Font License.
