"""Make store/harbour.rl, store/harbour-play.rl and web/public/seed.cypher from the notes folder, and copy queries/ for
the page. The play store holds the story plus every reader state, so read-only tools can ask for playable routes."""
from __future__ import annotations

import json
import os
import shutil

import relate

from . import checks, graph


def build(store: str, rl: str, seed: str, play_rl: str | None = None) -> None:
    nodes, rels = graph.read_rows(store)
    text = graph.seed_script(nodes, rels)
    if os.path.dirname(seed):
        os.makedirs(os.path.dirname(seed), exist_ok=True)
    open(seed, 'w', encoding='utf-8', newline='\n').write(text)
    if os.path.exists(rl):
        os.remove(rl)
    with relate.connect(rl) as conn:
        graph.run_script(conn, text)
    states = 0
    if play_rl:
        if os.path.exists(play_rl):
            os.remove(play_rl)
        with relate.connect(play_rl) as conn:
            graph.run_script(conn, text)
            states = checks.play(conn)
    # The page reads the same query files as text.
    web_q = os.path.join(graph.ROOT, 'web', 'public', 'queries')
    os.makedirs(web_q, exist_ok=True)
    names = sorted(f for f in os.listdir(graph.QUERIES) if f.endswith('.cypher'))
    for f in os.listdir(web_q):
        if f.endswith('.cypher') and f not in names:
            os.remove(os.path.join(web_q, f))
    for f in names:
        shutil.copyfile(os.path.join(graph.QUERIES, f), os.path.join(web_q, f))
    with open(os.path.join(web_q, 'index.json'), 'w', encoding='utf-8', newline=chr(10)) as fh:
        json.dump(names, fh, indent=1)
    print(f'wrote {rl} ({len(nodes)} nodes, {len(rels)} relationships), {seed}, {len(names)} query files')
    if play_rl:
        print(f'wrote {play_rl} (the same graph plus {states} reader states)')
