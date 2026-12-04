import os, shutil, sys, json
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from loose_ends import twee, graph, checks
out = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'out', 'harbour')
if os.path.isdir(out): shutil.rmtree(out)
st = twee.parse(open('story/harbour.twee', encoding='utf-8').read())
graph.create_notes_store(out, st)
conn = graph.load_memory(out)
print(graph.query_text('41-counts'), conn.execute(graph.query_text('41-counts')).fetchall())
for f in checks.run(conn): print(json.dumps(f))
