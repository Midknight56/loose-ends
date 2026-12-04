# Loose Ends

Tagline:

Loose Ends finds the scenes no reader can reach, the gates that shut a reader in, and lines that name someone they never met. Check your own Twine story in your browser, or the demo's 12 loose ends.

## Judging criteria at a glance

**Creativity.** Loose Ends unfolds a branching story inside Relate into reader states. Each `(:State)` node is a scene
plus the facts a reader holds when they stand there. Each `[:STEP]` joins two states when one or more choices are
open to that reader: they hold every fact the choice needs and none that closes it. On the demo that gives 803 states
and 1,112 steps. A trap, a visit from which no ending can be reached, a gate that shuts every way out, and a line that
names a person the reader never met then become plain graph questions about those states. For each one a reader can
reach, the proof is a `shortestPath` over those states, so it follows the story as the importer reads it. The story's folder of notes is the database too: add
a choice to a note by hand, and the next check sees it.

**Relate and connected context.** The graph ships three ways: a folder of markdown notes (the `markdown` codec store),
one `.rl` file of 118,784 bytes, and a seed script of 29,022 bytes that Relate's WebAssembly build loads in the
browser. A test loads all three into Relate through the Python client and compares every node, every property,
every relationship, every finding and every route; a browser test checks that the page finds the same loose ends. A
fourth file, `store/harbour-play.rl`, holds the story plus its reader states, so the check files run read only through
the `relate` CLI and through Relate's own MCP server. The walk that makes the states and the two "what if" edits write,
inside a transaction that the CLI rolls back. The queries are 29 Cypher files, one statement each.
They use variable length walks, `MERGE`, `shortestPath`, transactions with rollback, constraints and a full text index.

**Functionality and completeness.** On the demo story (73 scenes, 113 choices, 3 endings, 8 facts) the checks find
exactly the 12 loose ends in `tests/planted.json`, and the repaired copy has 0. Tests assert both. The CLI imports a
Twine story (Twee 3), checks it, gives the shortest playable route into each loose end a reader can reach and to each
ending a reader can reach, and answers "what if I cut this scene" and "what if no scene set this fact". The page does
the same on the demo or on a Twee file you open, and its reader plays any route's scenes from the start, in the edited
copy for a "what if". The importer reads a stated subset of Twine, listed beside "Open your story". A passage with a
form outside it makes the check partial: `check` and `whatif` name the passage and exit 3, and the page labels the
results. 53 Python tests and 12 browser tests pass on this machine.

**Usefulness.** A writer cannot read every route by hand. Choice of Games, a publisher of interactive novels, writes
on its "We're Looking for Writers" page: "A player might read around 20% of those words on one playthrough." So a
scene that no reader reaches, or a line that names a person some readers never met, hides well. In the demo, 92 of
1,810 words sit in scenes no reader can reach. `check` exits 0 with no loose end, 1 with one, and 3 when the check is
partial, so it can stop a writer's build script. The page needs nothing but a browser.

**Documentation and reproducibility.** The README gives one complete Bash block and one complete PowerShell block,
with the tested versions (Python 3.12.10, Relate 1.5.0, Node.js 24.19.0, Playwright 1.64.1) and the exit codes. A
test clones the repo and runs both blocks line by line, with the clone line pointed at that folder and trailing spaces
ignored. On Windows each prints the same 50 lines that the README shows. The same test then runs the README's "Your own
story" commands (import, check, build) in Bash and compares their output too. No key and no account are needed.

## Inspiration

Branching stories are graphs that people write as text. A Twine story is a pile of passages joined by links. A game's
dialogue is lines joined by choices. Writers keep the shape in their heads, and the shape breaks quietly. A passage
gets renamed and the link to it now points nowhere. A new branch loops back on itself with no way out. A late scene
names the lighthouse keeper, but a reader can get there without ever meeting her.

A reader finds these faults one at a time, by getting stuck. The writer finds them by reading the story again and
again, and still misses the ones on routes they never take. Choice of Games says a player might read around 20% of a
story's words on one playthrough. So most of what a writer writes is read on routes that the writer did not just
read.

Every question here is a path question. Can a reader reach this scene? From here, can a reader still reach an ending?
Can a reader arrive at this scene without the fact its text uses? But the honest answer depends on what the reader is
carrying. A door that needs a key is not a way through for a reader without the key. So the graph has to hold the
reader too, and that is the idea behind Loose Ends.

## What it does

Loose Ends reads a branching story into a Relate graph and reports 9 kinds of loose end:

1. **Unreachable scene.** No chain of links from the start leads to it, whatever the links need. In the demo:
   `old-letter` and `smugglers-cove`.
2. **Locked out.** Links lead to it, but no reader can enter it with the facts they can hold. In the demo: the ferry
   needs a permit that nobody gives you, so `ferry` and `ferry-deck` are locked out.
3. **Trap.** A reader can get there and still take a choice, but no visit there can reach an ending. In the demo: a
   fog path of 3 scenes that loop into each other.
4. **Stuck visit.** A reader who could still finish one step before arrives holding facts with which they can still
   move, but never reach an ending, while other readers at the same scene can. The demo has none. A test story has one: a maze whose gate opens only for a
   reader who fetched the key first.
5. **Dead stop.** A reader can get there, it has no choice, and it is not an ending. In the demo: `old-pier`, where
   the boards give way.
6. **Broken link.** A choice points at a scene that was never written. In the demo: the market offers the fish stall.
7. **Fact never set.** A choice needs a fact, or a scene prints it, and no scene sets it. In the demo: `$has_permit`.
8. **Fact skipped.** A scene prints a fact in a line that shows, and a reader can arrive there without it. A line
   inside `<<if $keeper>>` shows only to a reader who holds `$keeper`, so it is never counted. In the demo: the gallery says
   "$keeper_name is sitting against the wall", and a reader can arrive after 8 choices without passing the cottage,
   where you learn her name.
9. **Gate lock.** A reader can arrive and find every choice shut: each one needs a fact this reader does not hold,
   or is closed by one they do. In the demo: the boathouse only lets you row out with an oar, and the slipway leads you in without one.

A gate lock is only reported when every exit is shut on the same visit. A room with a door that needs iron and a
hatch that needs bread is fine for a reader who holds either one; it is a gate lock only if some reader can walk in
holding neither. A test checks exactly that case.

Each finding that a reader can reach comes with its proof: the shortest route from the start into the fault, where
each move on the route is open to the reader at that point, as the importer reads the story. An unreachable scene
and a locked out scene have no route, because no reader gets there. A fact never set has no route either: it is a
finding about the whole story, not one place. On the page, "Show the route" lights it on the story
map, and "Read it" plays it in the reader from a fresh start, so you can watch the reader arrive without the fact.

There is also "what if". Cut a scene, and Loose Ends tells you what breaks before you cut it: in the demo, cutting the
lighthouse door makes 21 new loose ends (14 unreachable scenes, 5 traps, 2 dead stops). Stop a fact being set, and it
checks the story again with every scene still in place: without `$has_oil` there are 23 new loose ends, because no
reader can fill the lamp.

## How it uses Relate

The graph:

| Thing | Form |
| --- | --- |
| A scene | `(:Scene {name, title, body, words, start, ending, unread})` |
| A choice | `(:Scene)-[:LEADS_TO {choice, needs, blocks}]->(:Scene)` |
| A fact | `(:Fact {name})` |
| A scene sets a fact | `(:Scene)-[:SETS {needs, blocks}]->(:Fact)` |
| A scene's text uses a fact | `(:Scene)-[:ASSUMES]->(:Fact)` |
| A reader state | `(:State {key, scene, facts, depth})-[:AT]->(:Scene)` |
| One or more choices that take that reader to the next state | `(:State)-[:STEP]->(:State)` |

**The store is a folder of notes.** With Relate's markdown codec, each scene is a note in `store/harbour/Scene/`, and
its frontmatter holds its choices as links. A choice with text and needs uses the map form: `choice: Board the
ferry`, `needs: [has_permit]`, `target: "[[Scene/ferry]]"`. The note's body is the scene's own text, so the store
reads like the story on GitHub. The importer writes everything through Cypher; Relate's codec writes the files.

**The same graph as one file.** `python -m loose_ends build` reads the notes folder and writes `store/harbour.rl`,
`store/harbour-play.rl` and `web/public/seed.cypher`. The page loads the graph into an in-memory store from that
script.

**The play walk.** One statement puts a reader at the first scene with the facts it sets. A second statement takes
every choice whose `needs` the reader holds and whose `blocks` they do not, adds the facts the next scene sets (a set
inside a condition only when the condition holds against the facts held on arrival plus the scene's plain sets; the
page's reader uses the same rule), and `MERGE`s that state, so a state reached twice is stored once.
A third opens the new states for the next round. On the demo the step statement runs 25 times; the last run adds
nothing, and the walk stops with 803 states. Then the states at an ending are marked, and the mark spreads back one step per statement until it stops.
A trap is a scene where no state carries the mark and some state has a step out. A stuck visit is a state without
the mark that still has a step out, entered from a state with the mark, at a scene where another state has the mark. A gate lock is a state with no step out at a scene that has
choices. A skipped fact is a state at a scene whose text uses a fact the state does not hold.

**Routes are `shortestPath` over states.** The route into a fault is the shortest path from the first state to the
earliest state that shows it. Because a step exists only where a choice is open, the route never makes a move the
reader cannot make. The route to `ending-relit` is 14 scenes and passes the oil store before it fills the lamp. A test
replays every route against the imported graph, step by step, in plain Python apart from the queries, and checks that
each step is open with the facts held so far. A test pins the demo's numbers: 803 states, 1,112 steps, 25 runs of
the step statement, and the 14, 5 and 2 split of the cut below.

**What if is a transaction.** The CLI opens a transaction, cuts the scene or removes the `SETS` links of a fact, runs
the play walk and every check, and rolls back. A test hashes the store before and after, and checks that no state and
no mark survived. In the browser, the page loads a fresh copy into memory from the seed, changes it, and checks it.
"Read it" on a "what if" card plays the route in that edited copy, and says so. A test reads the route to the lamp
room in both: the lamp choice is open in the story and shut in the copy without `$has_oil`.

**Search.** A full text index over scene titles and text backs the page's search box, with Relate's `SEARCH` clause.

**Agents.** The README holds the MCP block for Relate's own server on the play store. No code of mine runs there.
`docs/AGENT.md` lists 13 questions an agent can ask before it writes a new branch, such as "can a reader arrive at the
gallery without `keeper_name`" (yes, after 8 choices). A test starts the real server and asks all 13.

## The page

The page is static files. The Relate engine runs in a module worker. Each request to the engine has a time limit: 2
seconds for a typed question, 30 seconds for loading a story, a full check, or a ready question that runs the play
walk. Reading a file and turning it into rows happens in the page, outside those limits. When a request runs over,
the page ends the worker, starts a new one from the seed, and says which limit it hit. A test sends a runaway query and checks that the page answers the next question.

- **The story map.** Scenes are boxes in columns by their distance from the start, choices are arrows, endings are
  rounded and flagged, and a choice that needs a fact is dashed. Every kind of loose end has its own colour and its
  own icon, so colour is never the only signal.
- **Loose ends.** One card per finding, with the plain reason, the route, "Show the route", "Show the query" (the
  Cypher file of the check first, then the play walk files) and "Read it". When the import was partial, the counter
  says "Partial check" and the text names the passages.
- **Read it.** Play the story by clicking choices. The facts you pick up are listed. A choice that needs a fact you do
  not hold, or that a fact you hold closes, is greyed out. A line inside a condition you do not meet is left out, and
  a printed fact you never picked up is marked red. "Read it" on a finding plays that
  finding's route from a fresh start. A click on the map shows a preview of that scene and says so; it never adds a
  step to your route.
- **What if.** Cut a scene or stop a fact being set. The new loose ends appear on the map with dashed outlines. On a
  partial check, the results say so.
- **Ask the graph.** 7 ready questions, a search box and free Cypher.
- **Open your story.** Pick a `.twee` file. "What it reads", beside the button, lists the subset of Twine it reads.
  The page reads the file in the tab (nothing is uploaded; there is no server), lists the forms it could not read with
  a count and the number of passages that hold them, and then runs the same map, loose ends, reader and what if on it.
  Loading a story clears the reader and any what if copy.

## The CLI

```
python -m loose_ends import story.twee --to store/my-story
python -m loose_ends check store/my-story
python -m loose_ends route
python -m loose_ends route gallery
python -m loose_ends whatif cut lighthouse-door
python -m loose_ends whatif without-fact has_oil
python -m loose_ends build
```

`check` prints a table and exits 1 when there is a loose end, 0 when there is none, and 3 when the check is partial;
`--json` prints the same as JSON. `route gallery` also prints the facts the reader holds on arrival. `import` lists the
forms it did not read with a count, and says how many passages hold them. `check` and `whatif` name each such passage
with its forms.

The importer reads the four Twee link forms, `StoryData` for the start, passages tagged `ending`, SugarCube `<<set>>`,
`<<if>>`, `<<elseif>>` and `<<else>>`, Harlowe `(set:)`, `(put:)`, `(if:)[ ]`, `(else-if:)[ ]` and `(else:)[ ]`, and a
`$fact` printed in the text. Branches are read in order: a later branch also needs each earlier one to be false, and a
link, a set or a printed fact inside a branch keeps its condition. A set turns a fact on when its value is `true`, a
number other than 0, or a non-empty string. A condition is read when it is one or more facts joined by "and".
Anything else is listed by name, and the check is partial: another macro, another kind of condition, a branch after a
condition with "and", a set to false or to a computed value such as `1 - 1`, a set whose condition is set by another
condition in the same passage, or a Harlowe condition with no hook after it. The page's reader and the CLI's reader
are two programs, so one test runs both on 16 stories and checks that they give the same rows.

## How I built it

I wrote the demo story first, "The Harbour Light": the night the lighthouse goes dark with 6 boats still out. It has
72 written scenes, 3 endings and 10 faults planted on purpose. They give 12 loose ends, because the missing permit
also locks out the 2 ferry scenes. A script writes the repaired copy with 8 edits. For the fixes after each test
round, the new tests were first run on the old code and seen to fail, and the commit messages give those counts.

I ran Relate during the build through a small guard that puts the process in a Windows job with a hard memory cap and
a time limit. That guard earned its place.

## Challenges I ran into

**The first version ignored what the reader carries.** It walked the links alone. Readers in a test round pointed out
what that missed: the ferry counted as reachable although no reader can board it, the route to the relit ending skipped the oil
store and then filled the lamp, and a hall with two exits that need different facts was called a lock although every
reader holds one of them. So I rebuilt the checks on reader states, and each of those cases is now a test.

**Branch order.** A later test reader wrote a story where both facts are set, so Twine shows only the first branch of
an `<<if>>`, but the importer opened the `<<elseif>>` link too. Now each branch also needs the earlier ones to be false,
a set inside a branch keeps its condition, and a form the importer cannot apply makes the check partial. That story is
a test in both importers. The next round found two more: a set to a computed value such as `1 - 1` counted as setting
the fact, and a name printed inside its own `<<if>>` counted as missing. Now only plain values set a fact, and a
printed fact keeps the condition of its line.

**A long walk over states eats memory.** A backward walk with a variable length pattern over the 803 states hit the
guard's 1,500 MB cap in 1.6 seconds, because it lists paths. So I ask the same question one step at a time, repeated
until nothing changes. A lint test now refuses a `:STEP*` walk outside `shortestPath`. Earlier in the build I had found a second unsafe shape: a filter right after a walk ran inside the
walk. The lint refuses that too.

## Accomplishments that I'm proud of

- The checks find the 12 loose ends and nothing else, on all 3 forms of the store, with the same routes.
- Every route is one a reader can play in the imported graph: a test replays each one, step by step, with the facts
  held so far, and each "what if" route in its edited copy.
- The page checks your own Twine story with no install and no upload.
- The notes folder round trips: a choice added by hand to a note is seen by the next check.

## What I learned

The right graph for a question is not always the graph you were given. The story's links answer "is there a path".
The reader's states answer "can a reader take it". Building the second graph from the first, inside the same
database, made every hard question a short one.

## What's next for Loose Ends

- Facts with values: follow a counter like `$coins` above a number.
- Read Twine's HTML export directly, beside Twee.
- Check a larger story from outside the test suite.
- Find stuck visits reached from any visit, not only one step after a visit that could still finish.
- A watch mode that checks the notes folder each time a note is saved.
- More story formats: Ink and Yarn Spinner scripts are graphs too.

## Built with

Relate (markdown codec store, single file store, WebAssembly build, MCP server, CLI, Python client), Cypher, Python,
JavaScript, WebAssembly, HTML, CSS, SVG, Twee 3 (Twine), Markdown, Node.js, Playwright, pytest, GitHub Pages.
