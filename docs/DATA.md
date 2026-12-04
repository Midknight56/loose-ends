# The demo data

## The Harbour Light

`story/harbour.twee` is a short branching story written for this entry: the night the lighthouse on Gull Point goes
dark while the fishing boats are still out. 73 scenes (72 written, 1 named by a choice but never written), 113
choices, 3 endings. All ages. The town, the people and the places are made up. No real person, brand or place is in
it. It is under the same MIT licence as the code.

It holds 10 planted faults, listed in `tests/planted.json`:

| Fault | Where |
| --- | --- |
| 2 unreachable scenes | `old-letter`, `smugglers-cove` |
| 1 loop with no way out (3 traps) | `fog-1`, `fog-2`, `fog-3` |
| 1 dead stop | `old-pier` |
| 1 broken link | `market` offers `fishmonger`, which was never written |
| 1 fact never set | `ferry-office` needs `$has_permit` |
| 1 fact a route can skip | `gallery` prints `$keeper_name`; only `cottage` sets it |
| 1 gate that can lock the reader in | `boathouse` only offers a choice that needs `$has_oar`; `slipway` leads in without it |

`story/harbour-fixed.twee` is the same story with each fault repaired, made by `tools/make_fixed.py` (one edit per
fault). Its store, `store/harbour-fixed/`, has 0 loose ends.

## How the stores are made

```bash
python -m loose_ends import story/harbour.twee --to store/harbour
python -m loose_ends import story/harbour-fixed.twee --to store/harbour-fixed
python -m loose_ends build
```

The importer writes the graph through Cypher. Relate's markdown codec writes the notes. `build` reads the notes
folder and writes `store/harbour.rl` and `web/public/seed.cypher`.

## Formats and sources

- Twee 3, the text form Twine exports: the
  [Twee 3 specification](https://github.com/iftechfoundation/twine-specs/blob/master/twee-3-specification.md). Link
  syntax is not part of Twee itself; the importer reads the four common forms listed in the README.
- No third party story, text or data is used.
