# Loose Ends

Loose Ends checks a branching story for scenes no reader can reach, choices that trap a reader, and lines that use a
fact some readers never learned. The story is a Relate graph. Every check follows only the choices a reader can
really take, holding only the facts their route has set.

**Try it in your browser:** https://midknight56.github.io/loose-ends/ (no install, no account, no key). Press
**Open your story** to check your own Twine story there; the file stays in your browser.

![The story map with its loose ends marked, and one route into a fault lit in red](docs/pictures/02-route-lit.png)

## Judging criteria at a glance

**Creativity.** The story is unfolded inside Relate into reader states: one `(:State)` node for each scene plus the
facts a reader holds there, joined by a `[:STEP]` for every choice that reader can take. A trap, a gate that shuts
every way out, and a line that names someone the reader never met are then plain graph questions about those
states, and the proof of each is a `shortestPath` a reader can follow. The notes folder is the story and the
database at once: add a choice to a note by hand and the next check sees it (a test does that).

**Relate and connected context.** The same graph ships three ways: a folder of markdown notes (`store/harbour/`),
one `.rl` file (`store/harbour.rl`) and a seed script for Relate's WebAssembly build in the browser. A test loads all
three and compares every node, every property, every relationship and every finding with its route. A fourth file,
`store/harbour-play.rl`, holds the story plus its 803 reader states, so every check runs read only through the
`relate` CLI and through `relate serve --mcp`. The checks are Cypher files in [`queries/`](queries/). They use
variable length walks, `MERGE`, `shortestPath`, transactions with rollback for "what if", constraints and a full
text index.

**Functionality and completeness.** On the demo story (73 scenes, 113 choices, 3 endings, 8 facts) the checks find
exactly the 12 loose ends listed in `tests/planted.json`, and the repaired copy has 0. Both are asserted by tests.
The CLI imports Twine stories (Twee 3), checks them, prints the shortest playable route into each fault and to each
ending, and answers "what if I cut this scene" and "what if no scene set this fact". The page does the same on the
demo or on a story you open, and replays each route in a reader.

**Usefulness.** A writer cannot read every route by hand. Choice of Games, a publisher of interactive novels, says
"A player might read around 20% of those words on one playthrough"
([We're Looking for Writers](https://choiceofgames.com/looking-for-writers/)). A scene no reader reaches is still
written and edited. In the demo, 92 of 1,810 words sit in scenes no reader can reach. `python -m loose_ends check`
exits 1 when it finds a loose end, so it can stop a writer's own build script.

**Documentation and reproducibility.** The two blocks under "Setup and run" are complete: one for Bash, one for
PowerShell. A test (`tests/test_readme.py`) clones this repo and runs both, line for line, and compares what they
print with the output pasted below. It needs no key and no account.

## Use case

A writer of a branching story (Twine and the like) or of a game's dialogue wants to know, before a reader finds
out: which scenes can no reader reach, where does a reader get stuck, which choices point at a scene that was never
written, and which lines use a fact that some reader never learned. A second user is a writing agent asked to add a
branch: over MCP it can ask what a reader holds when they arrive at a scene.

| Loose end | What it means |
| --- | --- |
| Unreachable scene | No chain of choices from the start leads to it |
| Locked out | Choices lead to it, but every way in needs a fact no reader can hold by then |
| Trap | A reader can get there, but on every visit no choice they can take leads on to an ending |
| Dead stop | A reader can get there, it has no choice, and it is not an ending |
| Broken link | A choice points at a scene that was never written |
| Fact never set | A choice needs a fact, or a scene prints it, and no scene sets it |
| Fact skipped | A scene prints a fact, and a reader can arrive there without it |
| Gate lock | A reader can arrive holding none of the facts the scene's choices need, so every way out is shut on that visit |

## How it uses Relate

**Mode:** directory (a folder of markdown notes, the `markdown` codec) and single file (`store/harbour.rl`,
`store/harbour-play.rl`). The page runs Relate's WebAssembly build in memory, loaded from `web/public/seed.cypher`.

**Why this mode:** a writer can read and edit the notes folder by hand, and it reads well on GitHub. Each scene is a
note; its frontmatter holds its choices. The `.rl` files are single files for the `relate` CLI and the MCP server.
The browser build cannot open a file, so the page loads the same graph from a seed script. One command
(`python -m loose_ends build`) makes both `.rl` files and the seed from the notes folder.

**What the graph models:**

| Thing | Form |
| --- | --- |
| A scene | `(:Scene {name, title, body, words, start, ending})` |
| A choice | `(:Scene)-[:LEADS_TO {choice, needs}]->(:Scene)` (`needs` is a list of fact names) |
| A fact | `(:Fact {name})` |
| A scene sets a fact | `(:Scene)-[:SETS]->(:Fact)` |
| A scene's text uses a fact | `(:Scene)-[:ASSUMES]->(:Fact)` |
| A reader state | `(:State {key, scene, facts, depth})-[:AT]->(:Scene)` |
| A choice that reader can take | `(:State)-[:STEP]->(:State)` |

**The play walk.** [`60-play-start`](queries/60-play-start.cypher) puts a reader at the first scene with the facts
it sets. [`61-play-step`](queries/61-play-step.cypher) takes every choice whose `needs` the reader holds and
`MERGE`s the next state. It repeats until no new state appears (24 steps on the demo). The marks for "can still get
to an ending" spread back one step at a time ([`63`](queries/63-play-mark-can-end.cypher),
[`64`](queries/64-play-spread-can-end.cypher)). The checks and routes then read the states. The CLI writes the
states in a transaction that is rolled back; the page writes them into a copy that it drops.

A note in the store looks like this (`store/harbour/Scene/ferry-office.md`):

```text
---
type: Scene
name: ferry-office
title: Ferry office
words: 21
LEADS_TO:
  - choice: Board the ferry
    needs:
      - has_permit
    target: "[[Scene/ferry]]"
  - choice: Go back to the square
    target: "[[Scene/square]]"
---

The ferry is tied up at the end of the quay, its engine running. The ferryman taps a sign: PERMITS ONLY.

<<if $has_permit>>[[Board the ferry->ferry]]<</if>>
[[Go back to the square->square]]
```

Relate features this entry uses: the markdown codec store, the single file store, variable length patterns,
`MERGE`, `shortestPath`, transactions with rollback, a full text index with `SEARCH`, uniqueness constraints, the
WebAssembly build in a module worker, the MCP server of `relate serve` (read only), the `relate` CLI, and the Python
client.

## Setup and run

Tested on Windows 11 with these versions. Linux and macOS were not tested.

| Tool | Version tested | Needed for |
| --- | --- | --- |
| Python | 3.12.10 | everything below |
| `relate-db` (Relate's Python client) | 1.5.0, pinned in `requirements.txt` | the CLI |
| `relate` binary ([install](https://relatedb.ai/docs/get-started/install.md)) | 1.5.0 | the `relate query` lines, MCP, the tests |
| Git Bash | 5.3 (Git 2.55) | the Bash block on Windows |
| Windows PowerShell | 5.1 | the PowerShell block |
| Node.js | 24.19.0 | the page on your machine, the tests |
| Playwright and its Chromium | 1.64.1, pinned in `web/package.json` | the browser tests |

**Bash** (Linux, macOS, or Git Bash on Windows; use `python3` if `python` is not found):

```bash
git clone https://github.com/Midknight56/loose-ends
cd loose-ends
python -m venv .venv
source .venv/bin/activate 2>/dev/null || source .venv/Scripts/activate
pip install -q -r requirements.txt

python -m loose_ends check; echo "exit code $?"
python -m loose_ends check store/harbour-fixed; echo "exit code $?"
python -m loose_ends route
python -m loose_ends route gallery
python -m loose_ends whatif without-fact boat_count; echo "exit code $?"
python -m loose_ends import tests/fixtures/two-exits.twee --to store/my-story
python -m loose_ends check store/my-story; echo "exit code $?"

relate --version
relate query -d store/harbour.rl --read-only --mode table < queries/20-unreachable.cypher
relate query -d store/harbour-play.rl --read-only --mode table < queries/26-gates.cypher
```

It prints this (exit code 1 means "loose ends found", 0 means "none"):

```text
12 loose ends in 73 scenes
finding                                        scene or fact   why                                                                                                             proof route
---------------------------------------------  --------------  --------------------------------------------------------------------------------------------------------------  -----------------------------------------------------------------------------------------------------------
Unreachable scene                              old-letter      No chain of choices from the start leads here.
Unreachable scene                              smugglers-cove  No chain of choices from the start leads here.
Locked out: no reader can enter                ferry           Every way in needs $has_permit, and no reader can hold it by then.
Locked out: no reader can enter                ferry-deck      Every way in comes through scenes no reader can enter.
Trap: no way to any ending                     fog-1           A reader can get here, but on every visit no way on leads to any ending.                                        dock > cliff-foot > cliff-path > fog-1
Trap: no way to any ending                     fog-2           A reader can get here, but on every visit no way on leads to any ending.                                        dock > cliff-foot > cliff-path > fog-1 > fog-2
Trap: no way to any ending                     fog-3           A reader can get here, but on every visit no way on leads to any ending.                                        dock > cliff-foot > cliff-path > fog-1 > fog-2 > fog-3
Dead stop: no choice, not an ending            old-pier        No choice here, and it is not an ending: the reader is stuck.                                                   dock > cliff-foot > old-pier
Broken link: scene never written               fishmonger      Chosen from market, but this scene was never written.                                                           dock > market > fishmonger
Fact needed but never set                      $has_permit     Used at ferry-office, but no scene sets it.
Fact used, but a reader can arrive without it  gallery         The text uses $keeper_name, but a reader can arrive here without passing cottage, the only scene that sets it.  dock > cliff-foot > cliff-path > cliff-top > lighthouse-door > lighthouse-hall > stairs > landing > gallery
Gate locks the reader in                       boathouse       A reader can arrive here without $has_oar, and then every choice is shut.                                       dock > slipway > boathouse
exit code 1
0 loose ends in 73 scenes
exit code 0
ending          scenes  words  shortest playable route
--------------  ------  -----  ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------
ending-beacon   8       228    dock > cliff-foot > cliff-path > cliff-top > beacon-hill > gather-wood > build-fire > ending-beacon
ending-relit    14      356    dock > cliff-foot > cliff-path > cliff-top > lighthouse-door > lighthouse-hall > oil-store > stairs > landing > gallery > lamp-room > fill-lamp > light-wick > ending-relit
ending-shelter  6       180    dock > market > square > town-hall > storm-cellar > ending-shelter
dock > cliff-foot > cliff-path > cliff-top > lighthouse-door > lighthouse-hall > stairs > landing > gallery  (240 words; facts held on arrival: $boat_count)
if no scene set $boat_count: 1 new loose end (the store is not changed)
finding                    scene or fact  proof route
-------------------------  -------------  -----------
Fact needed but never set  $boat_count
exit code 1
Two keys: 5 scenes, 7 choices, 2 facts, start "Start"
every macro and branch was read
wrote store/my-story
1 loose end in 5 scenes
finding                   scene or fact  why                                                                               proof route
------------------------  -------------  --------------------------------------------------------------------------------  ------------
Gate locks the reader in  Room           A reader can arrive here without $bread or $iron, and then every choice is shut.  Start > Room
exit code 1
Relate v1.5.0
License: Apache 2.0 (binary)
+------------------+
| scene            |
+------------------+
| "old-letter"     |
| "smugglers-cove" |
+------------------+
+-------------+-------------------------+-------------+
| scene       | state                   | missing     |
+-------------+-------------------------+-------------+
| "boathouse" | "boathouse|boat_count," | ["has_oar"] |
+-------------+-------------------------+-------------+
```

**PowerShell** (Windows; no activation is needed, every line calls the virtual environment's own Python). It prints
exactly the same as the Bash block:

```powershell
git clone https://github.com/Midknight56/loose-ends
cd loose-ends
python -m venv .venv
$py = ".\.venv\Scripts\python.exe"
& $py -m pip install -q -r requirements.txt

& $py -m loose_ends check; "exit code $LASTEXITCODE"
& $py -m loose_ends check store/harbour-fixed; "exit code $LASTEXITCODE"
& $py -m loose_ends route
& $py -m loose_ends route gallery
& $py -m loose_ends whatif without-fact boat_count; "exit code $LASTEXITCODE"
& $py -m loose_ends import tests/fixtures/two-exits.twee --to store/my-story
& $py -m loose_ends check store/my-story; "exit code $LASTEXITCODE"

relate --version
Get-Content queries/20-unreachable.cypher | relate query -d store/harbour.rl --read-only --mode table
Get-Content queries/26-gates.cypher | relate query -d store/harbour-play.rl --read-only --mode table
```

What the lines show:

- `check` lists every loose end with the shortest route a reader can really take into it. The route to `gallery`
  never passes `cottage`, the only scene that sets `$keeper_name`, so the gallery's text names someone the reader
  never met.
- `route` gives the shortest playable route to each ending. The route to `ending-relit` passes `oil-store` before
  `fill-lamp`, because filling the lamp needs `$has_oil`.
- `whatif without-fact boat_count` keeps every scene and only stops the start scene from setting the fact: the one
  new loose end is the fact itself. `whatif cut <scene>` lists what breaks if a scene were cut. Nothing is saved.
- `import` reads a Twee file. `tests/fixtures/two-exits.twee` is a 5 scene story: the room's door needs an iron key
  and its hatch needs bread, so a reader who walks straight in holds neither and is shut in.
- `relate query` runs a check file with the `relate` binary alone. `store/harbour-play.rl` already holds the reader
  states, so every check in `queries/` runs on it read only (`20-unreachable` needs no states and also runs on
  `store/harbour.rl` or the notes folder, `-d store/harbour`).

### Your own story

Export your story from Twine as Twee (Twine 2: Build, then Export as Twee). Then either press **Open your story** on
the page, or:

```bash
python -m loose_ends import my-story.twee --to store/my-story
python -m loose_ends check store/my-story
python -m loose_ends build --store store/my-story --rl my-story.rl --play my-story-play.rl --seed my-story.cypher
```

What the importer reads: the four link forms `[[Target]]`, `[[Label->Target]]`, `[[Target<-Label]]`,
`[[Label|Target]]`; `StoryData` for the start; passages tagged `ending`; SugarCube `<<set $x to ...>>` and links
inside `<<if $x>>` or `<<elseif $x>>`; Harlowe `(set: $x to ...)`, `(put: ... into $x)` and links inside the hook
of `(if: $x)[ ]` or `(else-if: $x)[ ]`; a `$x` printed in the text as a fact the scene uses. A condition is read
when it is one or more `$x` joined by `and`, each alone or with `is true`. Everything else is listed by name with a
count, on the page and in the CLI: other macros, other conditions (their links are read as always open), `else`
branches (read as always open), and a set to `false` (read as no change). `script` and `stylesheet` passages are
skipped. Twee 3 is described in the
[Twee 3 specification](https://github.com/iftechfoundation/twine-specs/blob/master/twee-3-specification.md).

### For an agent, over MCP

Relate's own MCP server serves the play store read only. No code of ours runs:

```json
{
  "mcpServers": {
    "loose-ends": {
      "command": "relate",
      "args": ["serve", "--mcp", "stdio", "--database", "store/harbour-play.rl", "--read-only"]
    }
  }
}
```

It offers `read_cypher` and `get_schema`. [docs/AGENT.md](docs/AGENT.md) lists the questions an agent can ask, each
with its Cypher file; `tests/test_mcp.py` asks all of them through the real server.

### The page on your machine

```bash
node web/serve.mjs 4173
```

Then open http://127.0.0.1:4173/. There is no build step and no install: the Relate engine files are in
`web/public/relate/`. A question gets 2 seconds; loading a story and a full check get 30 seconds. When a request
runs over, the page ends the engine's worker and starts a new one.

### Run the tests

The README test cannot run this block, because it would run itself. Expected: `pytest` prints `28 passed` and exits
0; Playwright prints `9 passed`.

```powershell
& $py -m pip install -q -r requirements-dev.txt
$env:RELATE_BIN = (Get-Command relate).Source
& $py -m pytest tests
cd web
npm ci
npx playwright install chromium
npx playwright test tests/page.spec.mjs
```

```bash
pip install -q -r requirements-dev.txt
export RELATE_BIN="$(command -v relate)"
python -m pytest tests
cd web
npm ci
npx playwright install chromium
npx playwright test tests/page.spec.mjs
```

`tests/test_twee_js.py` needs Node.js, and `tests/test_readme.py` needs Git Bash, PowerShell and network access for
pip. A missing tool makes a test fail, never skip.

## Where the data lives

- `story/harbour.twee`: the demo story, "The Harbour Light", written for this entry (73 scenes, 3 endings), with
  10 planted faults. They give the 12 loose ends: the missing permit also locks out the 2 ferry scenes.
  `story/harbour-fixed.twee` is the same story repaired by 8 edits in `tools/make_fixed.py`.
- `store/harbour/` and `store/harbour-fixed/`: the stores, as folders of notes. These are the source of truth.
- `store/harbour.rl`: the same graph as one file. `store/harbour-play.rl`: the same graph plus its reader states.
  Both are made by `python -m loose_ends build`.
- `web/public/seed.cypher`: the same graph as a Cypher script, for the browser.
- `queries/`: one Cypher statement per file. The CLI, the tests and the page all read these same files.
- `tests/planted.json`: the exact list of loose ends in the demo, and the exact what if counts.

More on the demo data: [docs/DATA.md](docs/DATA.md).

## What it does not do

- Facts are on or off. Counters, numbers and random events are not followed.
- A link under `else`, or under a condition it cannot read, is read as always open. The importer lists each such
  branch, so you know where the checks may be too kind.
- The play walk stops, and says so, past 50,000 reader states (the demo has 803). A story with many facts can have
  many more.
- A route it shows is the shortest one, not every route.

## Before and during the contest

Everything in this repo was written during the contest. It uses these open source parts, unchanged:

| Part | Licence | Where |
| --- | --- | --- |
| Relate Python client `relate-db` 1.5.0 | Apache 2.0 | `requirements.txt` |
| Relate WebAssembly build `@relate/relate-wasm` 1.5.0 | Apache 2.0 | `web/public/relate/` (licence text beside it) |
| Playwright 1.64.1 (tests only) | Apache 2.0 | `web/package.json` |
| pytest 9.2.0 (tests only) | MIT | `requirements-dev.txt` |

## Licence

MIT. See [LICENSE](LICENSE).
