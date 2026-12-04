# Questions an agent can ask

Start Relate's MCP server on the store, read only:

```bash
relate serve --mcp stdio --database store/harbour.rl --read-only
```

It offers two tools: `get_schema` and `read_cypher` (a statement and its parameters). An agent that is asked to add a
branch to the story can ask these questions first. Each one is a file in `queries/`, and `tests/test_mcp.py` asks all
five through the real server.

| Question | File | Parameters | Answer on the demo story |
| --- | --- | --- | --- |
| Which choices lead into this scene, and from where? | [`34-leads-into.cypher`](../queries/34-leads-into.cypher) | `{"scene": "boathouse"}` | from `net-shed` and from `slipway` |
| Which facts does the shortest route to this scene set? | [`35-facts-on-route.cypher`](../queries/35-facts-on-route.cypher) | `{"scene": "gallery"}` | only `boat_count` (set at the start): the route never meets `keeper_name` |
| Which scenes set this fact? | [`36-fact-setters.cypher`](../queries/36-fact-setters.cypher) | `{"fact": "keeper_name"}` | `cottage` |
| Which scenes can no reader reach? | [`20-unreachable.cypher`](../queries/20-unreachable.cypher) | none | `old-letter`, `smugglers-cove` |
| What is the shortest route to each ending? | [`40-routes-to-endings.cypher`](../queries/40-routes-to-endings.cypher) | none | 3 routes, 6 to 13 scenes long |

So before writing a new line in `gallery` that names the keeper, the agent sees that the shortest route there never
passes `cottage`, the only scene that sets `keeper_name`.

The server is read only. The checks that mark sets with labels (`21-traps`) or delete inside a transaction
(`31-remove-setters`, `32-cut-scene`) need a store that can be written: use the Python CLI for those
(`python -m loose_ends check`, `python -m loose_ends whatif ...`).
