# Video plan (at most 2:00, no voice, captions only)

Recorded headless from the page served from `web/public` (`node web/serve.mjs`), 1920x1080. No sound. The captions
are in `captions.srt`, word for word, burned into the picture.

| Time | Shot | What is on screen |
| --- | --- | --- |
| 0:00 to 0:10 | The page opens | The map with its marks, the counter "12 loose ends in 73 scenes" |
| 0:10 to 0:18 | Show the route on `fog-3` | The route lights from Dock into the fog loop |
| 0:18 to 0:30 | Read it on the boathouse gate | The reader replays dock, slipway, boathouse; the only choice is shut |
| 0:30 to 0:40 | Read it on the gallery | The reader replays 9 scenes; `$keeper_name` is red |
| 0:40 to 0:48 | A click on Cottage in the map | "Preview of cottage. This is not a step on your route." |
| 0:48 to 0:56 | Show the query on the ferry card | The Cypher file under the card |
| 0:56 to 1:08 | What if: cut `lighthouse-door` | "21 new loose ends", dashed marks on the map |
| 1:08 to 1:24 | Open your story: `tests/fixtures/two-exits.twee` | The import note, a 5 scene map, one gate lock at Room |
| 1:24 to 1:40 | Terminal: `python -m loose_ends check`, then `relate query -d store/harbour-play.rl --read-only --mode table < queries/26-gates.cypher` | The same 12 loose ends; the boathouse gate from the `relate` binary |
| 1:40 to 1:50 | `store/harbour/Scene/ferry-office.md` | A scene as a note, its choices as links |
| 1:50 to 2:00 | The page again, Fit | The whole map; end card with the repo link |
