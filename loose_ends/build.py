"""Make store/harbour.rl and web/public/seed.cypher from the notes folder, and copy queries/ for the page."""
from __future__ import annotations

import json
import os
import shutil

import relate

from . import graph


def build(store: str, rl: str, seed: str) -> None:
    nodes, rels = graph.read_rows(store)
    text = graph.seed_script(nodes, rels)
    os.makedirs(os.path.dirname(seed), exist_ok=True)
    open(seed, 'w', encoding='utf-8', newline='\n').write(text)
    if os.path.exists(rl):
        os.remove(rl)
    with relate.connect(rl) as conn:
        graph.run_script(conn, text)
    # The page reads the same query files as text.
    web_q = os.path.join(os.path.dirname(seed), 'queries')
    os.makedirs(web_q, exist_ok=True)
    names = sorted(f for f in os.listdir(graph.QUERIES) if f.endswith('.cypher'))
    for f in os.listdir(web_q):
        if f.endswith('.cypher') and f not in names:
            os.remove(os.path.join(web_q, f))
    for f in names:
        shutil.copyfile(os.path.join(graph.QUERIES, f), os.path.join(web_q, f))
    with open(os.path.join(web_q, 'index.json'), 'w', encoding='utf-8', newline=chr(10)) as fh:
        json.dump(names, fh, indent=1)
    print(f'wrote {rl} ({os.path.getsize(rl):,} bytes), {seed} ({len(nodes)} nodes, {len(rels)} relationships), '
          f'{len(names)} query files')
