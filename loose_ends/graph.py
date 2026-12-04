"""Write a story into a Relate store through Cypher, read a store back, and turn it into a seed script.

The package never writes note files itself: the store's markdown codec writes the notes.
"""
from __future__ import annotations

import os
import re

import relate

from .twee import Story

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
QUERIES = os.path.join(ROOT, 'queries')

SCHEMA = [
    'CREATE CONSTRAINT scene_name IF NOT EXISTS FOR (s:Scene) REQUIRE s.name IS UNIQUE',
    'CREATE CONSTRAINT fact_name IF NOT EXISTS FOR (f:Fact) REQUIRE f.name IS UNIQUE',
    'CREATE FULLTEXT INDEX scene_text IF NOT EXISTS FOR (s:Scene) ON EACH [s.title, s.body]',
]


def title_of(name: str) -> str:
    t = re.sub(r'[-_]+', ' ', name).strip()
    return t[:1].upper() + t[1:]


def story_rows(story: Story) -> dict:
    """Plain rows for the write statements."""
    names = {s.name for s in story.scenes}
    scenes, facts, sets, assumes, links, bare = [], set(), [], [], [], []
    for s in story.scenes:
        row = {'name': s.name, 'title': title_of(s.name), 'body': s.source, 'words': s.words}
        if s.name == story.start:
            row['start'] = True
        if s.ending:
            row['ending'] = True
        extra = [t for t in s.tags if t != 'ending']
        if extra:
            row['tags'] = extra
        if s.unread:
            row['unread'] = sorted(s.unread)
        scenes.append(row)
        for st in s.sets:
            facts.add(st.name)
            facts.update(st.needs + st.blocks)
            props = {}
            if st.needs:
                props['needs'] = st.needs
            if st.blocks:
                props['blocks'] = st.blocks
            sets.append({'s': s.name, 'f': st.name, 'p': props})
        for a in s.assumes:
            facts.add(a.name)
            facts.update(a.needs + a.blocks)
            props = {}
            if a.needs:
                props['needs'] = a.needs
            if a.blocks:
                props['blocks'] = a.blocks
            assumes.append({'s': s.name, 'f': a.name, 'p': props})
        for c in s.choices:
            facts.update(c.needs + c.blocks)
            if c.text is None and not c.needs and not c.blocks:
                bare.append({'a': s.name, 'b': c.target})
            else:
                props = {'choice': c.text if c.text is not None else title_of(c.target)}
                if c.needs:
                    props['needs'] = c.needs
                if c.blocks:
                    props['blocks'] = c.blocks
                links.append({'a': s.name, 'b': c.target, 'p': props})
    missing = sorted({r['b'] for r in links + bare} - names)
    return {'scenes': scenes, 'facts': sorted(facts), 'sets': sets, 'assumes': assumes, 'links': links,
            'bare': bare, 'missing': missing}


def write_story(conn, story: Story) -> dict:
    rows = story_rows(story)
    for q in SCHEMA:
        conn.execute(q)
    conn.execute('UNWIND $rows AS r CREATE (n:Scene) SET n = r', {'rows': rows['scenes']})
    # A choice to a scene that was never written makes a scene with only its name (the codec does the same
    # for a hand-written link to a missing note).
    conn.execute('UNWIND $rows AS name CREATE (:Scene {name: name})', {'rows': rows['missing']})
    conn.execute('UNWIND $rows AS name CREATE (:Fact {name: name})', {'rows': rows['facts']})
    conn.execute('UNWIND $rows AS r MATCH (s:Scene {name: r.s}) MATCH (f:Fact {name: r.f}) CREATE (s)-[x:SETS]->(f) SET x = r.p',
                 {'rows': rows['sets']})
    conn.execute('UNWIND $rows AS r MATCH (s:Scene {name: r.s}) MATCH (f:Fact {name: r.f}) CREATE (s)-[x:ASSUMES]->(f) SET x = r.p',
                 {'rows': rows['assumes']})
    conn.execute('UNWIND $rows AS r MATCH (a:Scene {name: r.a}) MATCH (b:Scene {name: r.b}) CREATE (a)-[x:LEADS_TO]->(b) SET x = r.p',
                 {'rows': rows['links']})
    conn.execute('UNWIND $rows AS r MATCH (a:Scene {name: r.a}) MATCH (b:Scene {name: r.b}) CREATE (a)-[:LEADS_TO]->(b)',
                 {'rows': rows['bare']})
    return rows


def is_notes_folder(path: str) -> bool:
    return not path.endswith('.rl') and path != ':memory:'


def open_store(path: str, read_only: bool = True):
    return relate.connect(path, read_only=read_only)


def create_notes_store(path: str, story: Story) -> dict:
    """A new folder of notes. The codec must be named before the store is first opened."""
    if os.path.exists(path) and os.listdir(path):
        raise FileExistsError(f'{path} exists and is not empty')
    os.environ['RELATE_SNAPSHOT_FORMAT'] = 'markdown'
    try:
        with relate.connect(path) as conn:
            rows = write_story(conn, story)
    finally:
        os.environ.pop('RELATE_SNAPSHOT_FORMAT', None)
    return rows


# ---------- read a store back, as plain rows ----------

def export(conn) -> tuple[list[dict], list[dict]]:
    nodes = conn.execute('MATCH (n) RETURN labels(n) AS labels, properties(n) AS props ORDER BY labels(n)[0], n.name').fetchall()
    rels = conn.execute(
        'MATCH (a)-[r]->(b) RETURN type(r) AS type, labels(a)[0] AS la, a.name AS a, labels(b)[0] AS lb, b.name AS b, '
        'properties(r) AS props ORDER BY type, a, b, coalesce(r.choice, "")').fetchall()
    nodes = [{'labels': sorted(n['labels']), 'props': n['props']} for n in nodes]
    return nodes, rels


def read_rows(path: str) -> tuple[list[dict], list[dict]]:
    with open_store(path, read_only=True) as conn:
        return export(conn)


# ---------- the seed script (the browser build loads this; it cannot open a .rl file) ----------

def lit(v) -> str:
    """A Cypher literal."""
    if v is None:
        return 'null'
    if isinstance(v, bool):
        return 'true' if v else 'false'
    if isinstance(v, (int, float)):
        return repr(v)
    if isinstance(v, str):
        s = v.replace('\\', '\\\\').replace("'", "\\'").replace('\n', '\\n').replace('\r', '').replace('\t', '\\t')
        return "'" + s + "'"
    if isinstance(v, (list, tuple)):
        return '[' + ', '.join(lit(x) for x in v) + ']'
    if isinstance(v, dict):
        return '{' + ', '.join(f'`{k}`: {lit(x)}' for k, x in sorted(v.items())) + '}'
    raise TypeError(type(v))


def seed_script(nodes: list[dict], rels: list[dict]) -> str:
    """One statement per line. Nodes are matched by label and name."""
    out = ['// The Loose Ends demo graph as a Cypher script. Made by `python -m loose_ends build`. Do not edit by hand.']
    out += [q + ';' for q in SCHEMA]
    by_label: dict[str, list] = {}
    for n in nodes:
        by_label.setdefault(n['labels'][0], []).append(n['props'])
    for label, rows in by_label.items():
        out.append(f'UNWIND {lit(rows)} AS p CREATE (n:{label}) SET n = p;')
    groups: dict[tuple, list] = {}
    for r in rels:
        groups.setdefault((r['type'], r['la'], r['lb']), []).append({'a': r['a'], 'b': r['b'], 'p': r['props']})
    for (t, la, lb), rows in groups.items():
        out.append(f'UNWIND {lit(rows)} AS r MATCH (a:{la} {{name: r.a}}) MATCH (b:{lb} {{name: r.b}}) '
                   f'CREATE (a)-[x:{t}]->(b) SET x = r.p;')
    return '\n'.join(out) + '\n'


def run_script(conn, text: str) -> None:
    for line in text.splitlines():
        line = line.strip()
        if line and not line.startswith('//'):
            conn.execute(line.rstrip(';'))


def memory_from_rows(nodes, rels):
    conn = relate.connect(':memory:')
    run_script(conn, seed_script(nodes, rels))
    return conn


def memory_from_story(story: Story):
    """A new in-memory store holding one story (for a quick check without writing notes)."""
    conn = relate.connect(':memory:')
    write_story(conn, story)
    return conn


def load_memory(path: str):
    """Read any store (notes folder or .rl file) read-only, and give an in-memory copy to work on."""
    if path.endswith('.cypher'):
        conn = relate.connect(':memory:')
        run_script(conn, open(path, encoding='utf-8').read())
        return conn
    return memory_from_rows(*read_rows(path))


def query_text(name: str) -> str:
    """The statement in queries/<name>.cypher, without its comment lines or the final ';'."""
    path = os.path.join(QUERIES, name if name.endswith('.cypher') else name + '.cypher')
    lines = [l for l in open(path, encoding='utf-8').read().splitlines() if not l.strip().startswith('//')]
    return ' '.join(l.strip() for l in lines if l.strip()).rstrip(';')


def question_of(name: str) -> str:
    path = os.path.join(QUERIES, name if name.endswith('.cypher') else name + '.cypher')
    first = open(path, encoding='utf-8').readline().strip()
    return first.lstrip('/').strip()
