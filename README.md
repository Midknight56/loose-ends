# Loose Ends

Loose Ends finds the scenes no reader can reach, the gates that shut a reader in, and lines that name someone they never met.

**Try it in your browser:** https://midknight56.github.io/loose-ends/ (no install, no account, no key).

## Use case

![The story map with its loose ends marked, and one route into a fault lit in red](docs/pictures/02-route-lit.png)

Loose Ends checks a branching story for scenes no reader can reach, choices that trap a reader, and lines that use a
fact some readers never learned. The story is a Relate graph. The checks for traps, stuck visits, gates and facts,
and every route it shows, follow only the choices a reader can take with the facts their route has set, as the
importer reads them. The importer reads a stated subset of Twine (listed under "Your own story" and beside the
page's "Open your story" button) and labels the check "partial" when a passage holds a form outside it. Press **Open your story** on the page to check your own Twine story; the file stays in your browser.

A writer of a branching story (Twine and the like) or of a game's dialogue wants to know, before a reader finds
out: which scenes can no reader reach, where does a reader get stuck, which choices point at a scene that was never
written, and which lines use a fact that some reader never learned. A second user is a writing agent asked to add a
branch: over MCP it can ask what a reader holds when they arrive at a scene.

| Loose end | What it means |
| --- | --- |
| Unreachable scene | No chain of links from the start leads to it (this check follows links, whatever they need) |
| Locked out | Links lead to it, but no reader can enter it with the facts they can hold |
| Trap | A reader can get there and still take a choice, but no visit there can reach an ending |
| Stuck visit | A reader who could still finish one step before arrives holding facts with which they can still move but never reach an ending, while other readers there can |
| Dead stop | A reader can get there, it has no choice, and it is not an ending |
| Broken link | A choice points at a scene that was never written |
| Fact never set | A choice needs a fact, or a scene prints it, and no scene sets it |
| Fact skipped | A scene prints a fact in a line that shows, and a reader can arrive there without it |
| Gate lock | A reader can arrive and find every choice shut: each one needs a fact they do not hold, or is closed by one they do |

A loose end a reader can reach (trap, stuck visit, dead stop, broken link, fact skipped, gate lock) comes with the
shortest route into it. An unreachable scene and a locked out scene have no route, because no reader gets there. A
fact never set has no route either: it is a finding about the whole story, not one place.

## How it uses Relate

- Mode: directory. The story is a folder of markdown notes (`store/harbour/`, Relate's `markdown` codec).
- Why this mode: a writer can read and edit the notes folder by hand, and it reads well on GitHub. Each scene is a note; its frontmatter holds its choices. A choice added to a note by hand is seen by the next check.
- What the graph models: the table below.

One command, `python -m loose_ends build`, makes copies of the same graph from the notes folder: `store/harbour.rl` (one file, for the `relate` CLI), `store/harbour-play.rl` (the same graph plus its reader states, for the CLI and the MCP server) and `web/public/seed.cypher` (a script the page loads into Relate's WebAssembly build in memory).

The graph:

| Thing | Form |
| --- | --- |
| A scene | `(:Scene {name, title, body, words, start, ending, unread})` (`unread` lists forms the importer could not read) |
| A choice | `(:Scene)-[:LEADS_TO {choice, needs, blocks}]->(:Scene)`: open when the reader holds every fact in `needs` and none in `blocks` |
| A fact | `(:Fact {name})` |
| A scene sets a fact | `(:Scene)-[:SETS {needs, blocks}]->(:Fact)` (`needs` and `blocks` only when the set sits inside a condition) |
| A scene's text uses a fact | `(:Scene)-[:ASSUMES {needs, blocks}]->(:Fact)` (`needs` and `blocks` only when the line sits inside a condition) |
| A reader state | `(:State {key, scene, facts, depth})-[:AT]->(:Scene)` |
| One or more choices that take that reader to the next state | `(:State)-[:STEP]->(:State)` |

**The play walk.** [`60-play-start`](queries/60-play-start.cypher) puts a reader at the first scene with the facts
it sets. [`61-play-step`](queries/61-play-step.cypher) takes every open choice, adds the facts the next scene sets
(a set inside a condition only when the condition holds on arrival), and `MERGE`s the next state. It repeats until a
round adds no new state. The marks for "can still get to an ending" spread back one step at a time
([`63`](queries/63-play-mark-can-end.cypher), [`64`](queries/64-play-spread-can-end.cypher)). The checks and routes
then read the states. The CLI writes the states in a transaction that is rolled back; the page writes them into a
copy that it drops.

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
python -m loose_ends import tests/fixtures/two-exits.twee --to store/two-exits
python -m loose_ends check store/two-exits; echo "exit code $?"

relate --version
relate query -d store/harbour.rl --read-only --mode table < queries/20-unreachable.cypher
relate query -d store/harbour-play.rl --read-only --mode table < queries/26-gates.cypher
```

It prints this (exit code 0 means "no loose end", 1 means "loose ends found", 3 means "the check is partial"):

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
Fact used, but a reader can arrive without it  gallery         A line this reader sees uses $keeper_name, but the reader arrives without it. Set at: cottage.                  dock > cliff-foot > cliff-path > cliff-top > lighthouse-door > lighthouse-hall > stairs > landing > gallery
Gate locks the reader in                       boathouse       A reader can arrive here and find every choice shut: each one needs $has_oar, which this reader does not hold.  dock > slipway > boathouse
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
every macro, branch and set was read
wrote store/two-exits
1 loose end in 5 scenes
finding                   scene or fact  why                                                                                                                    proof route
------------------------  -------------  ---------------------------------------------------------------------------------------------------------------------  ------------
Gate locks the reader in  Room           A reader can arrive here and find every choice shut: each one needs $bread or $iron, which this reader does not hold.  Start > Room
exit code 1
Relate v1.5.0
License: Apache 2.0 (binary)
+------------------+
| scene            |
+------------------+
| "old-letter"     |
| "smugglers-cove" |
+------------------+
+-------------+-------------------------+-------------+---------+
| scene       | state                   | missing     | closing |
+-------------+-------------------------+-------------+---------+
| "boathouse" | "boathouse|boat_count," | ["has_oar"] | []      |
+-------------+-------------------------+-------------+---------+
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
& $py -m loose_ends import tests/fixtures/two-exits.twee --to store/two-exits
& $py -m loose_ends check store/two-exits; "exit code $LASTEXITCODE"

relate --version
Get-Content queries/20-unreachable.cypher | relate query -d store/harbour.rl --read-only --mode table
Get-Content queries/26-gates.cypher | relate query -d store/harbour-play.rl --read-only --mode table
```

What the lines show:

- `check` lists every loose end. Each one a reader can reach comes with the shortest route a reader can take into
  it. The route to `gallery` never passes `cottage`, the only scene that sets `$keeper_name`, so the gallery's text
  names someone the reader never met.
- `route` gives the shortest playable route to each ending a reader can reach. The route to `ending-relit` passes `oil-store` before
  `fill-lamp`, because filling the lamp needs `$has_oil`.
- `whatif without-fact boat_count` keeps every scene and only stops the start scene from setting the fact: the one
  new loose end is the fact itself. `whatif cut <scene>` lists what breaks if a scene were cut. Nothing is saved,
  and each route it prints is playable in the edited copy.
- `import` reads a Twee file. `tests/fixtures/two-exits.twee` is a 5 scene story: the room's door needs an iron key
  and its hatch needs bread, so a reader who walks straight in holds neither and is shut in.
- `relate query` runs a check file with the `relate` binary alone. `store/harbour-play.rl` already holds the reader
  states, so the check files `20` to `28` run on it read only (`20-unreachable` needs no states and also runs on
  `store/harbour.rl` or the notes folder, `-d store/harbour`).

### Your own story

In Twine 2, select the story in the library and choose **Export as Twee** from the **Build** tab
([Twine reference](https://twinery.org/reference/en/story-library/exporting.html)). Then press **Open your story** on
the page, or run these lines in the cloned folder, after the Bash block above (the first line copies a small test
story; put your own file there instead):

```bash
cp tests/fixtures/key-loop.twee my-story.twee
python -m loose_ends import my-story.twee --to store/my-story
python -m loose_ends check store/my-story; echo "exit code $?"
python -m loose_ends build --store store/my-story --rl ./my-story.rl --play ./my-story-play.rl --seed ./my-story.cypher
```

It prints this. `key-loop.twee` has a maze whose gate opens only for a reader who fetched the key; a reader who walks
straight to the hall can still move, but never get out:

```text
The maze and the key: 6 scenes, 7 choices, 1 fact, start "Start"
every macro, branch and set was read
wrote store/my-story
1 loose end in 6 scenes
finding                                                 scene or fact  why                                                                                                                                      proof route
------------------------------------------------------  -------------  ---------------------------------------------------------------------------------------------------------------------------------------  ------------
Stuck visit: this reader can no longer reach an ending  Hall           A reader who arrives holding no facts can still move, but no choice from here leads to any ending. Other readers here can still finish.  Start > Hall
exit code 1
wrote ./my-story.rl (7 nodes, 8 relationships), ./my-story.cypher, 29 query files
wrote ./my-story-play.rl (the same graph plus 9 reader states)
```

What the importer reads:

- Links: `[[Target]]`, `[[Label->Target]]`, `[[Target<-Label]]`, `[[Label|Target]]`. `StoryData` gives the start.
  A passage tagged `ending` is an ending. `script` and `stylesheet` passages are skipped.
- SugarCube: `<<set $x to true>>` sets `x`. `<<if>>`, `<<elseif>>` and `<<else>>` are read in order: a branch needs
  its own condition, and that each earlier branch of the same `<<if>>` was false. A link or a `<<set>>` inside a
  branch keeps that condition, so `<<if $map>><<set $gold to true>><</if>>` sets `gold` only for a reader who
  holds `map`.
- Harlowe: `(set: $x to true)` and `(put: true into $x)` set `x`. `(if:)[ ]`, `(else-if:)[ ]` and `(else:)[ ]`
  are read the same way, when each hook follows the one before it.
- A set turns a fact on when its value is `true`, a number other than 0, or a non-empty string in quotes. A
  condition is read when it is one or more `$x` joined by `and`, each alone or with `is true`. "That earlier branch
  was false" is read when that earlier condition is one `$x`.
- A `$x` printed in the text is a fact that line uses. A line inside a condition shows only to a reader who meets
  the condition, so `<<if $keeper>>$keeper waves.<</if>>` never counts as a missing fact.
- One rule for when a fact takes effect, the same in the CLI, the database and the page: on arrival the reader gets
  the passage's plain sets, then each set inside a condition whose condition holds against those facts.
- Everything else is listed by name: other macros, other conditions (their links are read as always open), a branch
  after a condition with `and` (read as if that condition were false), a set to `false` or to a computed value such
  as `1 - 1` (read as no change), a set in another form such as `$x += 1`, a set whose condition is set by another
  condition in the same passage, and a Harlowe condition with no hook after it. Then the check is partial. `import`
  and the page list these forms with a count and say how many passages hold them; `check` and `whatif` print
  `PARTIAL CHECK` first, name each passage with its forms, and exit 3.

Twee 3 is described in the
[Twee 3 specification](https://github.com/iftechfoundation/twine-specs/blob/master/twee-3-specification.md).
One test runs both importers (`loose_ends/twee.py` and `web/public/twee.js`) on 16 stories and checks that they
give the same rows. Other tests check what the rows mean, such as the branch order story
(`tests/fixtures/branch-order.twee`), which must never open the fog.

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
`web/public/relate/`. Each request to the engine has a time limit: 2 seconds for a typed question, 30 seconds for
loading a story, a full check, or a ready question that runs the play walk. Reading your file and turning it into
rows happens in the page itself, outside those limits. When a request runs over, the page ends the engine's worker,
starts a new one, and says which limit it hit.

### Run the tests

The README test cannot run this block, because it would run itself. Expected: `pytest` prints `53 passed`
and exits 0; Playwright prints `12 passed` and exits 0.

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
- `tests/fixtures/`: small stories, one per case the tests check (branch order, a set inside a condition, the maze
  and the key, two exits, the hall).

More on the demo data: [docs/DATA.md](docs/DATA.md).

## Judging criteria at a glance

**Creativity.** The story is unfolded inside Relate into reader states: one `(:State)` node for each scene plus the
facts a reader holds there, and a `[:STEP]` wherever one or more choices take that reader to the next state. A trap,
a visit from which no ending can be reached, a gate that shuts every way out, and a line that names someone the reader
never met are then plain graph questions about those states. For each one a reader can reach, the proof is a
`shortestPath` the reader can follow. The notes folder is the story and the database at once: add a choice to a note
by hand and the next check sees it (a test does that).

**Relate and connected context.** The same graph ships three ways: a folder of markdown notes (`store/harbour/`),
one `.rl` file (`store/harbour.rl`) and a seed script for Relate's WebAssembly build in the browser. A test loads all
three into Relate through the Python client and compares every node, property and relationship, every finding and
every route. A fourth file, `store/harbour-play.rl`, holds the story plus its 803 reader states, so the 9 check files
(`20` to `28`) and the route and question files run read only on it, through the `relate` CLI and through
`relate serve --mcp`. The play walk (`60` to `64`) and the two "what if" edits (`31`, `32`) write; the CLI runs them
in a transaction that it rolls back. The checks are Cypher files in [`queries/`](queries/). They use variable length
walks, `MERGE`, `shortestPath`, transactions with rollback, constraints and a full text index.

**Functionality and completeness.** On the demo story (73 scenes, 113 choices, 3 endings, 8 facts) the checks find
exactly the 12 loose ends listed in `tests/planted.json`, and the repaired copy has 0. Both are asserted by tests.
The CLI imports Twine stories (Twee 3), checks them, prints the shortest playable route into each loose end a reader
can reach and to each ending a reader can reach, and answers "what if I cut this scene" and "what if no scene set
this fact". The page does the same on the demo or on a story you open. When the importer meets a form outside its
subset, the import lists the form, `check` names each passage with its forms and exits 3, `whatif` does the same,
and the page labels the counter and the what if results "partial".

**Usefulness.** A writer cannot read every route by hand. Choice of Games, a publisher of interactive novels, says
"A player might read around 20% of those words on one playthrough"
([We're Looking for Writers](https://choiceofgames.com/looking-for-writers/)). A scene no reader reaches is still
written and edited. In the demo, 92 of 1,810 words sit in scenes no reader can reach. `python -m loose_ends check`
exits 0 with no loose end, 1 with one, and 3 when the check is partial, so it can stop a writer's own build script.

**Documentation and reproducibility.** The two blocks under "Setup and run" are complete: one for Bash, one for
PowerShell. A test (`tests/test_readme.py`) clones this repo and runs both blocks line by line, with two changes: the
clone line points at this folder, and trailing spaces are ignored when it compares the output. On Windows it runs
both blocks; elsewhere only the Bash block. It then runs the "Your own story" block in Bash. It needs no key and no
account.

## What it does not do

- Facts are on or off. Counters, numbers and random events are not followed.
- A scene's sets apply when the reader arrives. A link's condition is read against the facts held after all of the
  scene's sets, wherever in the passage they are written.
- It reads a subset of Twine, listed above. A link under a condition it cannot read is read as always open, and a
  branch after a condition with `and` is read as if that condition were false. The importer lists each one, and the
  check is labelled partial.
- A set inside a condition is read against the facts held on arrival, not in the order it is written in the
  passage. When that could matter (one conditional set depends on another), the passage is listed.
- "Read it" plays a route's scenes in order in the page's reader. The route itself comes from the database walk.
- Two choices that take the same reader to the same next state are one `STEP`. A route lists scenes, not the
  choice text.
- The play walk stops, and says so, after the round in which it passes 50,000 reader states (the demo has 803). A
  story with many facts can have many more.
- A stuck visit is found when the visit just before it could still finish. A losing visit reached only from other
  losing visits is not listed on its own.
- A route it shows is the shortest one, not every route.

## What's next

- Read Twine's HTML export directly, beside Twee.
- Check a larger story from outside the test suite.
- Find stuck visits reached from any visit, not only one step after a visit that could still finish.

## Before and during the contest

Everything in this repo was written during the contest; its git history starts on 3 Dec 2026. It uses these open
source parts, unchanged:

| Part | Licence | Where |
| --- | --- | --- |
| Relate Python client `relate-db` 1.5.0 | Apache 2.0 | `requirements.txt` |
| Relate WebAssembly build `@relate/relate-wasm` 1.5.0 | Apache 2.0 | `web/public/relate/` (licence text beside it) |
| Playwright 1.64.1 (tests only) | Apache 2.0 | `web/package.json` |
| pytest 9.2.0 (tests only) | MIT | `requirements-dev.txt` |

## Licence

MIT. See [LICENSE](LICENSE).
