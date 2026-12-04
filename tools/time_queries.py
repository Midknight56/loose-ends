"""Run every file in queries/ once on an in-memory copy of a store and print the time of each, in ms, as JSON.
Run it under tools/guard.py."""
import json
import os
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from loose_ends import checks, graph  # noqa: E402

PARAMS = {'scene': 'gallery', 'fact': 'has_oil', 'q': 'lamp oil'}
conn = graph.load_memory(sys.argv[1])
times = {}
conn.autocommit = False
for f in sorted(os.listdir(graph.QUERIES)):
    if not f.endswith('.cypher'):
        continue
    text = graph.query_text(f)
    params = {k: v for k, v in PARAMS.items() if '$' + k in text}
    t = time.perf_counter()
    conn.execute(text, params).fetchall()
    times[f] = round(1000 * (time.perf_counter() - t), 2)
conn.rollback()
print(json.dumps(times))
