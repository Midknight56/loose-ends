# Loose Ends

Tagline:

Loose Ends finds the scenes no reader can reach and the choices that trap a reader in your branching story. On the demo it finds all 10 planted faults in 73 scenes, right in your browser.

## Judging criteria at a glance

**Relate and connected context.** The story is a Relate graph, and the checks are graph walks over it. The same graph
ships three ways that a test proves equal: a folder of 73 markdown notes (the `markdown` codec store, one note per
scene, choices as links with their text and the facts they need), one `.rl` file of 118,784 bytes for the `relate` CLI
and its MCP server, and a 29 KB seed script that Relate's WebAssembly build loads in your browser. All 7 checks are
plain Cypher files in the repo's `queries/` folder (22 files in all). They use variable length walks, `shortestPath`
for proof routes, transactions with rollback for "what if" questions, uniqueness constraints and a full text index.
Judges can run them with the `relate` binary alone, with the Python client, over MCP, or on the page in a browser.

**Functionality and completeness.** On the demo story (73 scenes, 113 choices, 3 endings, 8 facts) the checks find
exactly the 10 planted faults and nothing else, and the repaired copy of the same story has 0. A test asserts both.
The CLI imports Twine stories (Twee 3), checks them, prints the shortest route into each fault, answers "what if I cut
this scene" and "what if no scene set this fact", and builds the `.rl` file and the browser seed. The page does all of
that too, plus a reader that lets you walk into a trap yourself and a Cypher box. 12 Python tests and 6 browser tests
pass, each shown failing first on a broken version.

**Usefulness.** A writer of branching stories cannot read every route by hand. One publisher of interactive novels
says a player "might read around 20% of those words on one playthrough" (Choice of Games, "We're Looking for
Writers"). So a scene no route reaches, or a line that names a character the reader never met, hides easily. It is
still written, edited and paid for. In the demo, 54 of 1,810 words sit in scenes no reader can reach. `check` exits 1
when it finds a loose end, so it can stop a writer's own build script before a reader finds the fault.

**Documentation and reproducibility.** The README follows the sponsor's template order. Every command in its "Setup
and run" section was run from a fresh copy of the repo by a test, and the output pasted under each command is what
that run printed: 7 output blocks, 0 differences. No key, no account and no server are needed anywhere.

**Creativity.** The notes folder is the story and the database at once. A writer can open it in a notes app, add a
choice by hand, and the next check sees it (a test does exactly that). A fact the text assumes is checked by deleting
every scene that sets it inside a transaction, asking Relate for a route to the scene that uses it, and rolling back.
A route found is the proof, and the page lights it on the map.

## Inspiration

Branching stories are graphs that people write as text. A Twine story is a pile of passages joined by links. A game's
dialogue is lines joined by choices. Writers keep the shape in their heads, and the shape breaks quietly: a passage
gets renamed and the link to it now points nowhere, a new branch loops back on itself with no way out, a late scene
mentions the lighthouse keeper by name, and only one of the four ways into that scene ever met her.

A reader finds these faults one at a time, by getting stuck. The writer finds them by reading the story again and
again, and still misses the ones on routes they never take. Choice of Games, a publisher of interactive novels, says a
player might read around 20% of a story's words on one playthrough. If a single reader sees a fifth of the text, the
other four fifths are tested by luck.

Every question a writer asks here is a path question. Can any route reach this scene? From here, can any route reach
an ending? Is there a route to this scene that never passes the scene that sets this fact? Those are exactly the
questions a graph database answers well, and Relate can answer them from a folder of notes the writer can read.

## What it does

Loose Ends reads a branching story into a Relate graph and runs 7 checks on it:

1. **Unreachable scene.** No route from the start leads to it. In the demo: `old-letter` and `smugglers-cove`.
2. **Trap.** A reader can get there, but no way on leads to any ending. In the demo: a fog path of 3 scenes that loop
   into each other.
3. **Dead stop.** A scene with no choice that is not an ending. In the demo: `old-pier`, where the boards give way.
4. **Broken link.** A choice points at a scene that was never written. In the demo: the market offers the fish stall,
   and the fish stall was never written.
5. **Fact never set.** A choice needs a fact, or a scene prints it, and no scene sets it. In the demo: the ferry needs
   a permit, and nobody ever gives you one.
6. **Fact skipped.** A scene prints a fact, and some route reaches it without passing any scene that sets it. In the
   demo: the gallery says "$keeper_name is sitting against the wall", and the shortest route there, 9 scenes long,
   never passes the cottage where you learn her name.
7. **Gate lock.** Every choice out of a scene needs a fact, and some route reaches it without that fact. In the demo:
   the boathouse only lets you row out with an oar, and the slipway leads you in without one.

Each finding comes with its proof: the shortest route from the start into the fault, as a list of scenes. On the
page, "Show the route" lights that route on the story map.

There is also "what if". Cut a scene, and Loose Ends tells you what breaks before you cut it. In the demo, cutting
the lighthouse door makes 23 new loose ends: 14 scenes become unreachable, 7 become traps, and 2 become dead stops.
Remove a fact, and it tells you which scenes that use it can still be reached, and by which route.

## How it uses Relate

The graph:

| Thing | Form |
| --- | --- |
| A scene | `(:Scene {name, title, body, words, start, ending})` |
| A choice | `(:Scene)-[:LEADS_TO {choice, needs}]->(:Scene)` |
| A fact | `(:Fact {name})` |
| A scene sets a fact | `(:Scene)-[:SETS]->(:Fact)` |
| A scene's text assumes a fact | `(:Scene)-[:ASSUMES]->(:Fact)` |

**The store is a folder of notes.** With Relate's markdown codec, each scene is a note in `store/harbour/Scene/`, and
its frontmatter holds its choices as links. A choice with text and needs uses the map form: `choice: Board the
ferry`, `needs: [has_permit]`, `target: "[[Scene/ferry]]"`. The note's body is the scene's own text, so the store
reads like the story on GitHub. The importer writes everything through Cypher; Relate's codec writes the files. A
choice that points at a scene that was never written becomes a scene with only its name, which is also what the codec
does for a link to a missing note, so the broken link check is simply "a scene with no text".

**The same graph as one file.** `python -m loose_ends build` reads the notes folder and writes `store/harbour.rl`
and `web/public/seed.cypher`. The `.rl` file is for the `relate` CLI and for `relate serve --mcp`. The seed is for the
browser: Relate's WebAssembly build opens only in memory or browser storage, so the page builds the graph from the
script. A test loads all three and checks that node counts, relationship counts and findings are equal.

**The checks are walks.** "Which scenes can a reader reach?" is one variable length walk from the start:
`MATCH (s:Scene {start: true})-[:LEADS_TO*0..]->(x:Scene)`. "Which scenes can reach an ending?" is one walk backwards
from the endings. A trap is a scene in the first set and not in the second. Each walk marks its set with a label
(`:Reachable`, `:CanEnd`) in its own statement, and the trap check is then a plain label test.

**What if is a transaction.** To ask "is there a route to the gallery that never learns the keeper's name", Loose
Ends opens a transaction, deletes every scene that sets `keeper_name`, asks for `shortestPath` from the start to the
gallery, and rolls back. A test hashes the store before and after and checks that nothing changed, and that no label
survived. In the browser, which has no transactions, the page loads a fresh copy in memory from the seed, changes it,
asks, and drops it.

**Search.** A full text index over scene titles and text backs the page's search box, with Relate's `SEARCH` clause.

**Agents.** The README holds the MCP block for Relate's own server: `relate serve --mcp stdio --database
store/harbour.rl --read-only`. No code of mine runs there. `docs/AGENT.md` lists 5 questions an agent can ask before
it writes a new branch, such as "which facts does the shortest route to this scene set". A test starts the real
server and asks all 5.

## The page

The page is static files. The Relate engine runs in a module worker, so a slow query never freezes the page.
On this PC the page is ready about 0.4 seconds after it opens, and a "what if" answers in about 0.13 seconds.

- **The story map.** Scenes are boxes in columns by their distance from the start, choices are arrows, endings are
  rounded and flagged, scenes no route reaches sit in their own column. Every loose end has its own colour and its own
  icon, so colour is never the only signal.
- **Loose ends.** One card per finding, with the plain reason, the proof route, "Show the route", "Show the query"
  (the exact Cypher files it ran) and "Read it".
- **Read from here.** Walk the story by clicking choices. Facts you pick up are tracked. A choice that needs a fact you
  do not have is greyed out. A printed fact you never picked up is marked red. You can walk into the fog and find out
  for yourself that there is no way out.
- **What if.** Cut a scene or remove a fact. The new loose ends appear on the map with dashed outlines.
- **Ask the graph.** 6 ready questions, a search box and free Cypher. The browser build has no statement timeout and
  no cancel, so the page gives every request 2 seconds. If a query runs longer, the page ends the worker, starts a new
  one from the seed, and says so. A test sends a runaway query and checks that the page still answers after it.

## The CLI

```
python -m loose_ends import story.twee --to store/my-story
python -m loose_ends check store/my-story
python -m loose_ends route
python -m loose_ends whatif cut lighthouse-door
python -m loose_ends whatif without-fact has_oar
python -m loose_ends build
```

`check` prints a table and exits 1 when there is a loose end; `--json` prints the same as JSON. `import` prints how
many macros it did not read, so it never claims more than it read. It reads the four Twee link forms, `StoryData` for
the start, passages tagged `ending`, SugarCube `<<set>>` and `<<if>>`, Harlowe `(set:)` and `(if:)[ ]`, and a `$fact`
printed in the text as a fact the scene assumes.

## How I built it

I wrote the demo story first, "The Harbour Light": the night the lighthouse goes dark with 6 boats still out. It has
72 written scenes, 3 endings and 10 faults planted on purpose, listed in `tests/planted.json`. A script writes the
repaired copy with one edit per fault. Then every check was written test first: the test asserts the exact planted
list, and it was shown failing on a checker that returns nothing before the real checker made it pass.

Every Relate run during the build went through a small guard that puts the process in a Windows job with a hard
memory cap and a time limit. That guard earned its place.

## Challenges I ran into

**Some query shapes eat memory.** Early tests on this PC showed that `ALL SHORTEST` over a few thousand scenes could
take tens of gigabytes, and that two variable length patterns in one statement could run for more than a minute. So every query
file follows rules: one walk per statement, `DISTINCT` on its end node, set arithmetic by labels, and "what if" by
transaction. During the build I found one more shape: a walk followed by `WITH DISTINCT x WHERE ...` reached the
guard's 300 MB cap in half a second on 73 scenes, because the filter seemed to run inside the walk. Closing the set
first, `WITH collect(DISTINCT x) AS seen UNWIND seen AS x`, answered the same question in 1 millisecond. A lint test
now reads every query file and fails on the unsafe shapes, and another test runs every file and fails if any takes
more than 2 seconds or 300 MB. On the demo, the slowest of the 22 files takes 0.91 milliseconds.

**A read only copy cannot hold marks.** The trap check marks two sets with labels. `relate query --load` into memory
opens the store read only, so the marks fail there. Loading into a new throwaway `.rl` path works, and the README
shows that form.

**Map form links need a plain link.** Relate's markdown codec only reads links with properties under a key if some
note also has a plain link under that key. The importer writes a choice with no label text and no needs as a plain
link, and the demo story has 3 of them.

## Accomplishments that I'm proud of

- The checks find the 10 planted faults and nothing else, on all 3 forms of the store.
- Every proof route is a real route: a test walks each one link by link.
- The notes folder round trips: a choice added by hand to a note is seen by the next check, and the unreachable scene
  it points at leaves the findings.
- The page works on a phone 360 pixels wide with no sideways scroll, and a runaway query cannot freeze it.

## What I learned

Graph questions that sound expensive are cheap when each statement asks one thing. "Can a reader get from here to an
ending" for every scene at once is one backwards walk from the endings, not one walk per scene. And a transaction
that is always rolled back is a clean way to ask "what if" of a store that must not change.

## What's next for Loose Ends

- Read Twine's HTML export directly, beside Twee.
- Follow simple counters (`$coins` above a number) as facts with values.
- A watch mode that checks the notes folder each time a note is saved.
- More story formats: Ink and Yarn Spinner scripts are graphs too.

## Built with

Relate (markdown codec store, single file store, WebAssembly build, MCP server, CLI, Python client), Cypher, Python,
JavaScript, WebAssembly, HTML, CSS, SVG, Twee 3 (Twine), Markdown, Node.js, Playwright, pytest, GitHub Pages.
