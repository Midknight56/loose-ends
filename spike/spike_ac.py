"""Spike (a) part 1 and (c): make a small .rl store from Python; write a link with properties into a markdown store."""
import os, shutil, sys
import relate
HERE = os.path.dirname(os.path.abspath(__file__))
out = os.path.join(HERE, 'out'); os.makedirs(out, exist_ok=True)
rl = os.path.join(out, 'tiny.rl')
if os.path.exists(rl): os.remove(rl)
with relate.connect(rl) as c:
    c.execute("CREATE (:Scene {name:'gate', start:true})-[:LEADS_TO {choice:'Go in', needs:['key']}]->(:Scene {name:'hall'})-[:LEADS_TO {choice:'On', needs:[]}]->(:Scene {name:'end', ending:true})")
print('rl written', os.path.getsize(rl))
vault = os.path.join(out, 'vault')
if os.path.isdir(vault): shutil.rmtree(vault)
os.environ['RELATE_SNAPSHOT_FORMAT'] = 'markdown'
with relate.connect(vault) as c:
    c.execute("CREATE (a:Scene {name:'gate', body:'At the gate.', start:true})-[:LEADS_TO {choice:'Go in', needs:['key']}]->(b:Scene {name:'hall', body:'Hall.'}), (b)-[:LEADS_TO {choice:'On', needs:[]}]->(:Scene {name:'end', body:'End.', ending:true}), (a)-[:LEADS_TO]->(b2:Scene {name:'yard', body:'Yard'})")
for d, _, fs in os.walk(vault):
    for f in fs:
        p = os.path.join(d, f); print('---', os.path.relpath(p, vault)); print(open(p, encoding='utf-8', errors='replace').read()[:800])
with relate.connect(vault, read_only=True) as c:
    print('READBACK', c.execute("MATCH (a)-[r:LEADS_TO]->(b) RETURN a.name, b.name, r.choice, r.needs ORDER BY a.name, b.name").fetchall())
