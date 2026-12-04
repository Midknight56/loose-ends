# Video plan (at most 2:00, no voice, captions only)

Record once, when the code is done, from the live try-it page (or `node web/serve.mjs 4173`), 1920x1080, browser
window only. Music: none, or a licence clean track the lead picks. The captions are in `captions.srt`, word for word.

| Time | Shot | What is on screen |
| --- | --- | --- |
| 0:00 to 0:08 | The page opens | The map with its marks, the counter "10 loose ends in 73 scenes" |
| 0:08 to 0:20 | Click "Show the route" on `fog-3` | The red route lights from Dock into the fog loop |
| 0:20 to 0:34 | Read from here: Take the cliff path, Climb the cliff path, Follow the edge into the fog | The warning "From here, no way on leads to any ending" |
| 0:34 to 0:48 | Card "Fact assumed, but a route skips it", Show the route | The route to Gallery lights; then Read it shows `$keeper_name` in red |
| 0:48 to 0:58 | Card "Gate can lock the reader in", Show the query | The Cypher files open under the card |
| 0:58 to 1:12 | What if: cut `lighthouse-door` | "23 new loose ends", dashed marks on the map |
| 1:12 to 1:26 | Ask the graph: "Which scenes can no reader reach?", then search "lamp oil" | Rows from Relate in the browser |
| 1:26 to 1:42 | Terminal: `python -m loose_ends check`, then `relate query -d store/harbour.rl --read-only --mode table < queries/20-unreachable.cypher` | The same 10 loose ends; the same 2 scenes from the `relate` binary |
| 1:42 to 1:52 | GitHub: `store/harbour/Scene/ferry-office.md` | A scene as a note, its choices as links |
| 1:52 to 2:00 | The page again, Fit | The whole map; end card with the repo link |
