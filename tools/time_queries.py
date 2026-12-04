"""Run every file in queries/ on an in-memory copy of a store and print the time of each, in ms, as JSON.
The play walk files (60 to 64) are timed on every run they get in one walk, and the slowest run is kept.
Run it under tools/guard.py."""
import json
import os
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from loose_ends import checks, graph  # noqa: E402

conn = graph.load_memory(sys.argv[1])
times = {}
real_q = checks.q


def timed(conn, name, params=None):
    t = time.perf_counter()
    rows = real_q(conn, name, params)
    ms = round(1000 * (time.perf_counter() - t), 2)
    key = name + '.cypher'
    times[key] = max(times.get(key, 0), ms)
    return rows


checks.q = timed
conn.autocommit = False
checks.play(conn)
first = conn.execute('MATCH (s:State {first: true}) RETURN s.key AS k').fetchall()[0]['k']
PARAMS = {'scene': 'gallery', 'fact': 'has_oil', 'q': 'lamp oil', 'key': first, 'all': checks.all_facts(conn)}
names = sorted(f for f in os.listdir(graph.QUERIES) if f.endswith('.cypher') and f not in times)
# the two that delete go last
names.sort(key=lambda f: f.startswith(('31-', '32-')))
for f in names:
    text = graph.query_text(f)
    params = {k: v for k, v in PARAMS.items() if '$' + k in text}
    t = time.perf_counter()
    conn.execute(text, params).fetchall()
    times[f] = round(1000 * (time.perf_counter() - t), 2)
conn.rollback()
print(json.dumps(times))
