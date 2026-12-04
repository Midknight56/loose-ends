# Loose Ends

Loose Ends checks a branching story for scenes no reader can reach, choices that trap a reader, and facts a scene
assumes that some routes never set. The story is a Relate graph, and every check is a graph walk.

**Try it in your browser:** https://midknight56.github.io/loose-ends/ (no install, no account, no key)

![The story map with its loose ends marked, and one route into a fault lit in red](docs/pictures/02-route-lit.png)

## Judging criteria at a glance

**Relate and connected context.** The story lives in Relate three ways, and they agree (a test proves it): a folder
of markdown notes (`store/harbour/`, one note per scene, choices as `[[links]]` with their text and the facts they
need), one `.rl` file (`store/harbour.rl`) for the `relate` CLI and `relate serve --mcp`, and a seed script that the
WebAssembly build loads in your browser. All 7 checks are Cypher files in [`queries/`](queries/): variable length
walks, `shortestPath` for proof routes, transactions with rollback for "what if" questions, and a full text index for
search. Judges can run them with the `relate` binary alone (see Setup and run).

**Functionality and completeness.** On the demo story (73 scenes, 113 choices, 3 endings) the checks find exactly
the 10 planted faults and nothing else, and the repaired copy has 0. That is asserted by a test. The CLI imports
Twine stories (Twee 3), checks, prints proof routes, answers "what if I cut this scene", and builds the `.rl` file
and the browser seed. The page shows the map, the faults, the route into each one, a reader that can walk into a
trap, the same what-if, and a Cypher box. 13 Python tests and 6 browser tests pass.

**Usefulness.** A writer of branching stories cannot read every route by hand. One publisher of interactive novels
says a player "might read around 20% of those words on one playthrough"
([Choice of Games](https://choiceofgames.com/looking-for-writers/)). So a scene no route reaches, or a line that
names a character the reader never met, hides easily, and it is still written, edited and paid for. In the demo,
54 of 1,810 words sit in scenes no reader can reach. `python -m loose_ends check` exits 1 when it finds a loose
end, so it can stop a writer's own build script.

**Documentation and reproducibility.** Every command below was run from a fresh copy of this repo by a test
(`tests/test_readme.py`), and its output below is what that run printed. No key is needed anywhere.

**Creativity.** The notes folder is the story and the database at once: a writer can open `store/harbour/` in a
notes app, add a choice by hand, and the next check sees it. A fact the text assumes (`$keeper_name` printed in
the gallery) is checked by deleting every scene that sets it inside a transaction, asking for a route, and rolling
back. A route found is the proof.

## Use case

A writer of a branching story (Twine and the like) or of a game's dialogue wants to know, before a reader finds
out: which scenes can no reader reach, where does a reader get stuck, which choices point at a scene that was never
written, and which lines assume a fact that some route never set. A second user is a writing agent that is asked
to add a branch: it can ask the same graph over MCP what a reader already knows on every way in.

The checks:

| Loose end | What it means |
| --- | --- |
| Unreachable scene | No route from the start leads to it |
| Trap | A reader can get there, but no way on leads to any ending |
| Dead stop | No choice, and it is not an ending |
| Broken link | A choice points at a scene that was never written |
| Fact never set | A choice needs a fact, or a scene prints it, and no scene sets it |
| Fact skipped | A scene prints a fact, and some route reaches it without passing any scene that sets it |
| Gate lock | Every choice out of a scene needs a fact, and some route reaches it without that fact |

## How it uses Relate

**Mode:** directory (a folder of markdown notes, the `markdown` codec) and single file (`store/harbour.rl`). The
browser page runs Relate's WebAssembly build in memory, loaded from `web/public/seed.cypher`.

**Why this mode:** the notes folder is a form a writer can read and edit by hand, and it reads well on GitHub. Each
scene is a note; its frontmatter holds its choices. The `.rl` file is one file for the `relate` CLI and the MCP
server. The browser build cannot open a file or a URL, so the page loads the same graph from a seed script. One
command (`python -m loose_ends build`) makes the `.rl` file and the seed from the notes folder.

**What the graph models:**

| Thing | Form |
| --- | --- |
| A scene | `(:Scene {name, title, body, words, start, ending})` |
| A choice | `(:Scene)-[:LEADS_TO {choice, needs}]->(:Scene)` (`needs` is a list of fact names) |
| A fact | `(:Fact {name})` |
| A scene sets a fact | `(:Scene)-[:SETS]->(:Fact)` |
| A scene's text assumes a fact | `(:Scene)-[:ASSUMES]->(:Fact)` |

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
`shortestPath`, transactions with rollback, a full text index with `SEARCH`, uniqueness constraints, the
WebAssembly build in a module worker, the MCP server of `relate serve` (read only), the `relate` CLI, and the Python
client.

## Setup and run

You need Python 3.9 or newer. Clone the repo, make a virtual environment and install the one package:

```bash
git clone https://github.com/Midknight56/loose-ends
cd loose-ends
python -m venv .venv
. .venv/bin/activate
pip install -r requirements.txt
```

On Windows, activate with `.venv\Scripts\activate` instead.

### Check the demo story

```bash
python -m loose_ends check
```

```text
10 loose ends in 73 scenes
finding                              scene or fact   why                                                                                            proof route
-----------------------------------  --------------  ---------------------------------------------------------------------------------------------  -----------------------------------------------------------------------------------------------------------
Unreachable scene                    old-letter      No route from the start leads here.
Unreachable scene                    smugglers-cove  No route from the start leads here.
Trap: no way to any ending           fog-1           A reader can get here, but no way on leads to any ending.                                      dock > cliff-foot > cliff-path > fog-1
Trap: no way to any ending           fog-2           A reader can get here, but no way on leads to any ending.                                      dock > cliff-foot > cliff-path > fog-1 > fog-2
Trap: no way to any ending           fog-3           A reader can get here, but no way on leads to any ending.                                      dock > cliff-foot > cliff-path > fog-1 > fog-2 > fog-3
Dead stop: no choice, not an ending  old-pier        No choice here, and it is not an ending: the reader is stuck.                                  dock > cliff-foot > old-pier
Broken link: scene never written     fishmonger      Chosen from market, but this scene was never written.                                          dock > market > fishmonger
Fact needed but never set            $has_permit     Used at ferry-office, but no scene sets it.
Fact assumed, but a route skips it   gallery         The text uses $keeper_name, but this route never passes cottage, the only scene that sets it.  dock > cliff-foot > cliff-path > cliff-top > lighthouse-door > lighthouse-hall > stairs > landing > gallery
Gate can lock the reader in          boathouse       Every choice here needs has_oar, and this route never sets it.                                 dock > slipway > boathouse
```

The repaired copy has none:

```bash
python -m loose_ends check store/harbour-fixed
```

```text
0 loose ends in 73 scenes
```

### Routes and what if

```bash
python -m loose_ends route
```

```text
ending          scenes  words  shortest route
--------------  ------  -----  ---------------------------------------------------------------------------------------------------------------------------------------------------------------
ending-beacon   8       228    dock > cliff-foot > cliff-path > cliff-top > beacon-hill > gather-wood > build-fire > ending-beacon
ending-relit    13      338    dock > cliff-foot > cliff-path > cliff-top > lighthouse-door > lighthouse-hall > stairs > landing > gallery > lamp-room > fill-lamp > light-wick > ending-relit
ending-shelter  6       180    dock > market > square > town-hall > storm-cellar > ending-shelter
```

```bash
python -m loose_ends whatif without-fact has_oar
```

```text
if no scene set $has_oar: 1 scene(s) that use it can still be reached
scene      route
---------  --------------------------
boathouse  dock > slipway > boathouse
```

`whatif cut <scene>` lists the new loose ends if a scene were cut. Nothing is saved: the change happens inside a
transaction that is rolled back.

### With the relate CLI only

If you have the `relate` binary ([install](https://relatedb.ai/docs/get-started/install.md)), every check is a plain
Cypher file. Most of them run on the `.rl` file read only:

```bash
relate query -d store/harbour.rl --read-only --mode table < queries/20-unreachable.cypher
```

```text
+------------------+
| scene            |
+------------------+
| "old-letter"     |
| "smugglers-cove" |
+------------------+
```

```bash
relate query -d store/harbour.rl --read-only --mode table < queries/40-routes-to-endings.cypher
```

```text
+------------------+--------+-------+---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------+
| ending           | scenes | words | route                                                                                                                                                                           |
+------------------+--------+-------+---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------+
| "ending-beacon"  | 8      | 228   | ["dock", "cliff-foot", "cliff-path", "cliff-top", "beacon-hill", "gather-wood", "build-fire", "ending-beacon"]                                                                  |
| "ending-relit"   | 13     | 338   | ["dock", "cliff-foot", "cliff-path", "cliff-top", "lighthouse-door", "lighthouse-hall", "stairs", "landing", "gallery", "lamp-room", "fill-lamp", "light-wick", "ending-relit"] |
| "ending-shelter" | 6      | 180   | ["dock", "market", "square", "town-hall", "storm-cellar", "ending-shelter"]                                                                                                     |
+------------------+--------+-------+---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------+
```

The trap check marks two sets with labels first, so it needs a store it can write to. `--load` copies the `.rl`
file to a new throwaway path and leaves the original alone:

```bash
cat queries/10-mark-reachable.cypher queries/11-mark-can-end.cypher queries/21-traps.cypher | relate query --load store/harbour.rl -d "$(mktemp -u).rl" --mode table
```

```text
+---------+
| scene   |
+---------+
| "fog-1" |
| "fog-2" |
| "fog-3" |
+---------+
```

The notes folder works the same way: `relate query -d store/harbour --read-only --mode table < queries/20-unreachable.cypher`.
In PowerShell, pipe the file instead of `<`: `Get-Content queries/20-unreachable.cypher | relate query -d store/harbour.rl --read-only --mode table`.

### Your own story

Export your Twine story as Twee 3 (Twine 2: Build, Export as Twee), then:

```bash
python -m loose_ends import my-story.twee --to store/my-story
python -m loose_ends check store/my-story
```

What the importer reads: the four link forms `[[Target]]`, `[[Label->Target]]`, `[[Target<-Label]]`,
`[[Label|Target]]`; `StoryData` for the start; passages tagged `ending`; SugarCube `<<set $x to ...>>` and links
inside `<<if $x>> ... <</if>>`; Harlowe `(set: $x to ...)` and links inside `(if: $x)[ ... ]`; a `$x` printed in
the text as a fact the scene assumes. Every other macro is counted and the count is printed ("3 macros were not
read"). `script` and `stylesheet` passages are skipped. Twee 3 is described in the
[Twee 3 specification](https://github.com/iftechfoundation/twine-specs/blob/master/twee-3-specification.md).

### For an agent, over MCP

Relate's own MCP server serves the store read only. No code of ours runs:

```json
{
  "mcpServers": {
    "loose-ends": {
      "command": "relate",
      "args": ["serve", "--mcp", "stdio", "--database", "store/harbour.rl", "--read-only"]
    }
  }
}
```

It offers `read_cypher` and `get_schema`. Five questions an agent can ask, each with its Cypher, are in
[docs/AGENT.md](docs/AGENT.md).

### The try-it page on your machine

```bash
node web/serve.mjs 4173
```

Then open http://127.0.0.1:4173/. The page needs no build step and no install: the Relate engine files are in
`web/public/relate/`.

### Tests

```bash
pip install -r requirements-dev.txt
python -m pytest tests
```

Browser tests: `cd web`, `npm ci`, `npx playwright test tests/page.spec.mjs`.

## Where the data lives

- `story/harbour.twee`: the demo story, "The Harbour Light", written for this entry (73 scenes, 3 endings), with
  10 planted faults. `story/harbour-fixed.twee` is the same story with each fault repaired
  (`tools/make_fixed.py` makes it, one edit per fault).
- `store/harbour/` and `store/harbour-fixed/`: the stores, as folders of notes. These are the source of truth.
- `store/harbour.rl`: the same graph as one file, made by `python -m loose_ends build`.
- `web/public/seed.cypher`: the same graph as a Cypher script, for the browser.
- `queries/`: one Cypher statement per file. The CLI, the tests and the page all read these same files.
- `tests/planted.json`: the exact list of planted faults.

More on the demo data: [docs/DATA.md](docs/DATA.md).

## What it does not do

These are checks of the story's structure. Loose Ends does not play every state of a story: counters, random
events, and facts set to values other than "set" are not followed. A link inside an `<<else>>` part has no stated
need. It reads the macro subset listed above and counts the rest. A route it shows is the shortest one, not every
route.

## Before and during the contest

Everything in this repo was written during the contest. It uses these open source parts, unchanged:

| Part | Licence | Where |
| --- | --- | --- |
| Relate Python client `relate-db` 1.5.0 | Apache 2.0 | `requirements.txt` |
| Relate WebAssembly build `@relate/relate-wasm` 1.5.0 | Apache 2.0 | `web/public/relate/` (licence text beside it) |
| Playwright 1.64.1 (tests only) | Apache 2.0 | `web/package.json` |
| pytest (tests only) | MIT | `requirements-dev.txt` |

## Licence

MIT. See [LICENSE](LICENSE).
