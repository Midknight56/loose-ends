import hashlib
import json
import os
import re
import shutil
import subprocess
import time

import pytest

from conftest import ROOT, VENV_PY
from loose_ends import checks, graph, twee

PLANTED = json.load(open(os.path.join(ROOT, 'tests', 'planted.json'), encoding='utf-8'))
NOTES = os.path.join(ROOT, 'store', 'harbour')
FIXED = os.path.join(ROOT, 'store', 'harbour-fixed')
RL = os.path.join(ROOT, 'store', 'harbour.rl')
SEED = os.path.join(ROOT, 'web', 'public', 'seed.cypher')
GUARD = os.path.join(ROOT, 'tools', 'guard.py')


def findings(path):
    conn = graph.load_memory(path)
    try:
        return checks.run(conn)
    finally:
        conn.close()


def test_guard():
    out = subprocess.run([VENV_PY, '-I', GUARD, '--selftest', VENV_PY], capture_output=True, text=True, timeout=120)
    assert out.stdout.count('PASS') == 4, out.stdout + out.stderr


def test_findings_exact():
    got = [list(t) for t in checks.summary(findings(NOTES))]
    assert got == PLANTED['findings']


def test_clean_copy_is_clean():
    assert findings(FIXED) == []
    # the clean copy is the same story: it still has every scene
    conn = graph.load_memory(FIXED)
    assert conn.execute(graph.query_text('41-counts')).fetchall()[0]['scenes'] == PLANTED['scenes']
    conn.close()


def _everything(path):
    """Every node with every property, every relationship with its ends and properties, and every finding with its
    route: the whole graph and the whole result, not only counts."""
    conn = graph.load_memory(path)
    try:
        nodes, rels = graph.export(conn)
        nodes = sorted(json.dumps(n, sort_keys=True) for n in nodes)
        rels = sorted(json.dumps(r, sort_keys=True) for r in rels)
        return nodes, rels, checks.run(conn), checks.routes_to_endings(conn)
    finally:
        conn.close()


def test_three_stores_agree():
    base = _everything(NOTES)
    assert base[2], 'the demo store must have findings'
    assert len(base[0]) > 80 and len(base[1]) > 120
    for other in (RL, SEED):
        got = _everything(other)
        assert got[0] == base[0], f'{other}: nodes differ'
        assert got[1] == base[1], f'{other}: relationships differ'
        assert got[2] == base[2], f'{other}: findings or routes differ'
        assert got[3] == base[3], f'{other}: routes to endings differ'


BANNED = [r'\bALL\s+SHORTEST\b', r'\bSHORTEST\s+\d', r'\(\s*\(\s*\)\s*-\[[^\]]*\]->\s*\([^)]*\bWHERE\b', r'\bnodes\(p\)\s*WHERE']
VARLEN = re.compile(r'\[[^\]]*\*[^\]]*\]')


def test_queries_are_safe():
    files = sorted(f for f in os.listdir(graph.QUERIES) if f.endswith('.cypher'))
    assert len(files) >= 10
    for f in files:
        text = graph.query_text(f)
        assert text.count(';') == 0, f'{f}: one statement per file'
        assert graph.question_of(f), f'{f}: first line must say the question'
        for b in BANNED:
            assert not re.search(b, text, re.I), f'{f}: banned shape {b}'
        assert len(VARLEN.findall(text)) <= 1, f'{f}: two variable-length patterns'
        # A long walk over the reader states lists paths: 1,624 MB in 1.6 s on 803 states (4 Dec). Only shortestPath.
        if re.search(r':STEP\*', text):
            assert 'shortestPath' in text, f'{f}: a walk over states outside shortestPath'
        if VARLEN.search(text) and 'shortestPath' not in text:
            # A filter right after a walk is pushed down into the walk by the planner (300 MB in 0.5 s, 3 Dec).
            # So the clause after a walk must close the set first.
            after = text[VARLEN.search(text).end():]
            after = after[after.index(')') + 1:].lstrip()
            assert re.match(r'WITH collect\(DISTINCT \w+\) AS \w+|WITH DISTINCT \w+ SET ', after), f'{f}: unsafe clause after the walk: {after[:40]}'
    # every file runs under the guard, under 2 s and 300 MB
    runner = os.path.join(ROOT, 'tools', 'time_queries.py')
    out = subprocess.run([VENV_PY, '-I', GUARD, '--mem-mb', '300', '--secs', '30', '--', VENV_PY, runner, NOTES],
                         capture_output=True, text=True, timeout=60)
    assert out.returncode == 0, out.stdout + out.stderr
    times = json.loads(out.stdout.splitlines()[0])
    assert set(times) == set(files)
    assert max(times.values()) < 2000, times


def _store_hash(conn):
    nodes, rels = graph.export(conn)
    return hashlib.sha256(json.dumps([nodes, rels], sort_keys=True, default=str).encode()).hexdigest()


def _files_hash(folder):
    h = hashlib.sha256()
    for d, dirs, fs in sorted(os.walk(folder)):
        dirs.sort()
        for f in sorted(fs):
            p = os.path.join(d, f)
            h.update(os.path.relpath(p, folder).encode())
            h.update(open(p, 'rb').read())
    return h.hexdigest()


def test_whatif_leaves_no_trace():
    files_before = _files_hash(NOTES)
    conn = graph.load_memory(NOTES)
    before = _store_hash(conn)
    cut = checks.run(conn, pre=[('32-cut-scene', {'scene': 'lighthouse-door'})])
    assert len(cut) > len(PLANTED['findings'])  # the what-if really changed something inside the transaction
    checks.run(conn, pre=[('31-remove-setters', {'fact': 'has_oil'})])
    assert _store_hash(conn) == before
    dump = json.dumps(graph.export(conn))
    assert 'State' not in dump and 'CanFinish' not in dump  # no state or mark survived the rollback
    conn.close()
    assert _files_hash(NOTES) == files_before


def test_twee_links():
    st = twee.parse(open(os.path.join(ROOT, 'tests', 'fixtures', 'links.twee'), encoding='utf-8').read())
    assert st.start == 'Front Door'
    assert [s.name for s in st.scenes] == ['Front Door', 'Hall']  # the script passage is skipped
    front = st.scenes[0]
    got = [(c.target, c.text, c.needs) for c in front.choices]
    assert got == [('Hall', None, []), ('Kitchen', 'Go in', []), ('Garden', 'Step out', []), ('Roof', 'Climb', []),
                   ('Cellar', 'Unlock', ['key']), ('Attic', 'Shine', ['lamp'])]
    assert [(a.name, a.needs, a.blocks) for a in st.scenes[1].assumes] == [('guest', [], [])]


def test_macros_counted():
    st = twee.parse(open(os.path.join(ROOT, 'tests', 'fixtures', 'links.twee'), encoding='utf-8').read())
    assert st.unread_macros == 3, st.unread_names  # <<link>>, <</link>>, (link-goto:)
    assert st.unread_names == {'link': 1, '/link': 1, '(link-goto:)': 1}


def test_conditions_read_or_counted():
    """Every branch keeps its needs, or the importer says it could not read it. Nothing is lost in silence."""
    st = twee.parse(open(os.path.join(ROOT, 'tests', 'fixtures', 'conditions.twee'), encoding='utf-8').read())
    s = st.scenes[0]
    assert [(c.target, c.needs, c.blocks) for c in s.choices] == [
        ('One', ['a'], []), ('Two', ['b'], ['a']), ('Three', [], ['a', 'b']), ('Four', [], []),
        ('Five', ['c', 'd'], []), ('Six', ['e'], []), ('Seven', [], ['e'])]
    assert [x.name for x in s.sets] == ['lamp']
    assert st.unread_names == {
        '<<if>> condition not read (its links read as always open)': 1,
        '<<set>> to false (read as no change)': 1,
        '(else-if:) after a condition with "and" (read as if the earlier branch were false)': 1,
        '(else:) after a condition with "and" (read as if the earlier branch were false)': 1,
    }
    assert st.unread_macros == 4


def test_hand_edit(tmp_path):
    copy = tmp_path / 'harbour'
    shutil.copytree(NOTES, copy)
    before = checks.summary(findings(str(copy)))
    note = copy / 'Scene' / 'kitchen.md'
    text = note.read_text(encoding='utf-8')
    text = text.replace('LEADS_TO:\n', 'LEADS_TO:\n  - "[[Scene/old-letter]]"\n', 1)
    note.write_text(text, encoding='utf-8', newline='\n')
    after = checks.summary(findings(str(copy)))
    assert ('unreachable', 'old-letter', None) in before
    assert ('unreachable', 'old-letter', None) not in after
    assert len(after) == len(before) - 1


def test_route_is_a_real_route():
    conn = graph.load_memory(NOTES)
    try:
        links = {(r['a'], r['b']) for r in conn.execute('MATCH (a)-[:LEADS_TO]->(b) RETURN a.name AS a, b.name AS b').fetchall()}
        start = conn.execute('MATCH (s:Scene {start: true}) RETURN s.name AS s').fetchall()[0]['s']
        routes = [f['route'] for f in checks.run(conn) if f['route']]
        routes += [r['route'] for r in checks.routes_to_endings(conn)]
    finally:
        conn.close()
    assert len(routes) >= 10
    for r in routes:
        assert r[0] == start
        for a, b in zip(r, r[1:]):
            assert (a, b) in links, (a, b)
