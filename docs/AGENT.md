# Questions an agent can ask

Start Relate's MCP server on the play store, read only:

```bash
relate serve --mcp stdio --database store/harbour-play.rl --read-only
```

`store/harbour-play.rl` holds the story and its 803 reader states (a reader state is a scene plus the facts a reader
holds there; `python -m loose_ends build` makes it). So every question below runs read only, with no code of ours.
The server offers two tools: `get_schema` and `read_cypher` (a statement and its parameters). Each question is a file
in `queries/`, and `tests/test_mcp.py` asks every one of them through the real server and checks the answer below.

An agent asked to add a branch to the story can ask these first (13 questions):

| Question | File | Parameters | Answer on the demo story |
| --- | --- | --- | --- |
| Which choices lead into this scene, and from where? | [`34-leads-into`](../queries/34-leads-into.cypher) | `{"scene": "boathouse"}` | from `net-shed` and from `slipway` |
| On the shortest route a reader can take here, which facts do they hold? | [`35-facts-on-route`](../queries/35-facts-on-route.cypher) | `{"scene": "gallery"}` | only `boat_count` |
| Can a reader arrive here without this fact? | [`38-arrive-without`](../queries/38-arrive-without.cypher) | `{"scene": "gallery", "fact": "keeper_name"}` | yes, after 8 choices |
| What is the shortest route a reader can take here? | [`30-route`](../queries/30-route.cypher) | `{"scene": "gallery"}` | 9 scenes from `dock`, holding `boat_count` |
| Which scenes set this fact? | [`36-fact-setters`](../queries/36-fact-setters.cypher) | `{"fact": "keeper_name"}` | `cottage` |
| Which scenes does no link reach? | [`20-unreachable`](../queries/20-unreachable.cypher) | none | `old-letter`, `smugglers-cove` |
| Which scenes do links reach, but no reader can enter? | [`27-locked-out`](../queries/27-locked-out.cypher) | none | `ferry`, `ferry-deck` |
| Which scenes trap the reader? | [`21-traps`](../queries/21-traps.cypher) | none | `fog-1`, `fog-2`, `fog-3` |
| Where can every way out be shut? | [`26-gates`](../queries/26-gates.cypher) | none | `boathouse`: each choice needs `has_oar` (`missing`); none is closed by a fact held (`closing`) |
| Where can a reader still move, but never reach an ending, while other readers there can? | [`28-stuck-visits`](../queries/28-stuck-visits.cypher) | none | none in the demo (`tests/fixtures/key-loop.twee` has one, at `Hall`) |
| Which passages hold forms the importer could not read (so the check is partial)? | [`43-partial`](../queries/43-partial.cypher) | none | none: the demo is read in full |
| Which lines use a fact a reader can arrive without? | [`25-assumed-facts`](../queries/25-assumed-facts.cypher) | none | `gallery`, `keeper_name` |
| What is the shortest playable route to each ending? | [`40-routes-to-endings`](../queries/40-routes-to-endings.cypher) | none | 3 routes; the one to `ending-relit` passes `oil-store` before `fill-lamp` |

So before writing a new line in `gallery` that names the keeper, the agent learns that a reader can arrive there
holding only `boat_count`, and that only `cottage` sets `keeper_name`.

The server is read only, so a "what if" (cut a scene, or stop a fact being set) needs a store it can write. Use the
CLI for those: `python -m loose_ends whatif cut <scene>` and `python -m loose_ends whatif without-fact <fact>`.
