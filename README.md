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

Press ↗ at the top right to open the map in a browser tab of its own. Pi can see which concept or experiment you have
open, there or beside the conversation, so you can just ask "why does this happen?". It doesn't see what you are still
writing.

A pink `!` means Pi thinks you're stuck there. Open it to see what you said, what Pi thinks you meant, and a question that
settles it. If Pi guessed wrong, say so and the mark goes away. If it was right, the notebook keeps what you said before
and after.

If the topic is a process, you can also watch it run from start to finish.

![The same topic as a small factory: words ride a belt past six machines.](docs/factory.png)

Pi does the grading too, so argue with it when you disagree.

## What you learned comes back

What you explained in your own words stays in your learning memory, past the session it was learned in. Say you learned
how a language model picks the next word, and a week later ask about reinforcement learning. Pi puts softmax on the new
map with a `↺`, asks what you remember of it before showing anything, and explains a policy from there.

Trying to remember is what makes something last, so the question comes before the explanation. Each time you manage it
after a while, the next one waits longer: 1, 3, 7, 21, 60, then 180 days. Forget it, and it comes back soon.

Open "Learning memory" in Global to see it as a map. A topic is an island and a concept a village on it. Fog lies on what
is fading, and trees grow where a memory has lasted. Links say how one concept stands to another: basis, same mechanism,
contrast, part or kind; between islands they are sea routes. They come from your maps, and Pi adds one when two topics
belong together. Press a village for what you said and what it is linked to, or to remove it, and drag it to move it.
An island never moves by itself: a new one looks for a free spot near what it is linked to.

A map from before this version is taken in
the next time Pi reads it: ask Pi about it in its session.

There is one memory per Pi. A guest you invite to a session can't open it, but Pi can use it when it answers them there.
Disable it in a session where you don't want that.

## Use it in Deepwork

The same notebook also runs as a Deepwork extension. The map lives in the conversation, the agent writes it with
tools, and the notebook opens inside the chat.

![The map inside a Deepwork conversation: three concepts checked, a pink ! on the one the agent has a question about.](docs/deepwork-map.png)

![The factory view of the same map inside Deepwork.](docs/deepwork-factory.png)

### What Deepwork needs

- A Deepwork build that shows extension views (objects and views, with the `__open` tool).
- Settings, all admin-only: `deepwork.packages` `codePlugins: true`, `chatInstall: true` (install from an address in a
  conversation) and `updates: true` (quiet updates); `deepwork.objects` `enabled: true`. Deepwork's development manifest
  turns on the last three. No shipped manifest turns on `codePlugins`, so add it to the manifest you run.
- Linux with bubblewrap (`bwrap`), or Windows 11 24H2 or later (MXC). The extension's reducers run in Deepwork's
  isolated plugin process, and Deepwork starts it only inside that OS sandbox. macOS isn't supported: Deepwork refuses
  to run code plugins there.

### Install

Ask in a conversation:

> Install the extension from https://raw.githubusercontent.com/tmdgusya/Understanding/main/deepwork/dist/understanding.zip

Deepwork shows a review card. Press Install, then ask for a map as above. The extension asks for no network, secrets
or workspace access.

### Quiet updates

Deepwork remembers the address it installed from and checks it at start and every 6 hours. It doesn't follow redirects,
so the address has to answer with the zip itself. This one does: `curl -sI` on it answers `HTTP/2 200` with no
`Location`. GitHub caches raw files for up to 5 minutes.

A new version applies without asking when its permissions stay the same. A version that asks for network, secrets,
workspace access, hooks or MCP servers waits for you on the Extensions page. Deepwork refuses a version whose map
`schemaVersion` is lower than a map already saved, so it only goes up, with a `migrate` for older maps.

### Build and release

```sh
npm ci
npm run build:deepwork   # deepwork-plugin.json, ui/map.html, deepwork-dev validate and pack
npm test
PI_ROAM_BROWSER_TESTS=1 CHROMIUM_BIN=$(which chromium) npm test   # the page in a real browser too
npm run check            # types, lint, Pi Roam's check, and that the committed zip is what the sources make
```

To release: raise `version` in `package.json`, run `npm run build:deepwork`, and commit `deepwork/deepwork-plugin.json`,
`deepwork/dist/understanding.zip` and `deepwork/dist/understanding.digest`. Once it is on `main`, installed copies
update on their next check. The build replaces the zip only when its content digest changes, the digest Deepwork
compares. `npm run check` packs the sources again (`node deepwork/build.ts --check`, which writes nothing committed)
and fails when `deepwork-plugin.json`, a file in the zip or the digest differs, so a forgotten build shows. The plugin
bundles `package.json`, so a change to it needs a build too.

`@deepwork/sdk` and `deepwork-dev` aren't on npm. `deepwork/vendor/` holds both tarballs from Deepwork's extension kit
(`node packages/cli/scripts/kit.ts`, Deepwork commit `1107c6ea1`), and `package.json` installs them from there. To
move to a newer SDK, build the kit again and replace the two files.

### How it's made

- [`rules.ts`](rules.ts): what a map must keep (layout checks, the notebook's keys, verdict history), shared by both
  plugins.
- [`deepwork/src/schema.ts`](deepwork/src/schema.ts): the map's shape in TypeBox, the one source of the reducers' checks
  and of the JSON Schema in `deepwork-plugin.json`.
- [`deepwork/src/map.ts`](deepwork/src/map.ts): the methods as pure reducers. Deepwork runs one call at a time per map,
  so two edits never lose each other. The agent may `replace`, `upsert`, `setPipeline`, `assess` and `reply`; the
  notebook's view may only `change` the learner's own keys.
- [`deepwork/src/instructions.ts`](deepwork/src/instructions.ts): how the agent writes a map and teaches from it.
- [`deepwork/src/view.ts`](deepwork/src/view.ts): the same drawing engine as the Pi page, fed by Deepwork's view bridge,
  built into one HTML file with the font inline.

Maps made in Pi Roam and in Deepwork are stored apart. The learning memory is only in Pi Roam: a Deepwork map lives in one
conversation.

## Notes

The interface is in English or Korean, depending on the map. The map in the pictures is in [`examples`](examples), in both
languages. The progress on it is made up.

To change the plugin, install it from a local folder and press Apply on the Plugins page after an edit. How Pi teaches and
grades is written in [`worker.ts`](worker.ts).

MIT license. The handwriting font is [Gaegu](fonts/OFL-Gaegu.txt), under the SIL Open Font License.
