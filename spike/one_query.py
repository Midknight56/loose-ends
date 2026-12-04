import os, sys, time
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from loose_ends import graph
conn = graph.load_memory(sys.argv[1]); text = graph.query_text(sys.argv[2])
if len(sys.argv) > 3:
    for m in sys.argv[3:]: conn.execute(graph.query_text(m))
t = time.perf_counter(); rows = conn.execute(text, {'scene': 'gallery', 'fact': 'has_oil'}).fetchall()
print(sys.argv[2], round(1000*(time.perf_counter()-t),1), 'ms', str(rows)[:120])
