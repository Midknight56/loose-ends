"""The importer reads branch order and conditional sets the way Twine does, or says the check is partial."""
import os
import subprocess
import sys

from conftest import ROOT
from loose_ends import checks, graph, twee

FIX = os.path.join(ROOT, 'tests', 'fixtures')


def parse(name):
    return twee.parse(open(os.path.join(FIX, name), encoding='utf-8').read())


def links(story, scene):
    sc = next(s for s in story.scenes if s.name == scene)
    return {c.target: (c.needs, c.blocks) for c in sc.choices}


def test_branch_order_the_earlier_branch_wins():
    """Both facts are set, so Twine shows only the first branch. The fog link must not be open."""
    st = parse('branch-order.twee')
    assert links(st, 'Start') == {'End': (['pass'], []), 'Fog': (['coin'], ['pass'])}
    assert st.unread_macros == 0
    conn = graph.memory_from_story(st)
    try:
        fs = checks.run(conn)
        assert checks.summary(fs) == [('locked_out', 'Fog', None)]
        assert all(f['route'] is None or 'Fog' not in f['route'] for f in fs)
    finally:
        conn.close()


def test_else_chains_in_both_formats():
    st = parse('else-chain.twee')
    got = links(st, 'Start')
    assert got['One'] == (['a'], [])
    assert got['Two'] == (['b'], ['a'])
    assert got['Three'] == ([], ['a', 'b'])
    assert got['Four'] == (['a'], [])
    assert got['Five'] == ([], ['a'])
    assert got['Six'] == (['a', 'b'], [])
    # "not (a and b)" cannot be written as facts that close a choice: the branch is open, and it is listed
    assert got['Seven'] == ([], [])
    start = next(s for s in st.scenes if s.name == 'Start')
    assert start.unread == {
        '<<else>> after a condition with "and" (read as if the earlier branch were false)': 1,
        '<<set>> in a form not read': 1,
    }
    assert [x.name for x in start.sets] == ['a', 'c']


def test_a_set_inside_a_condition_happens_only_when_it_holds():
    st = parse('cond-set.twee')
    start = next(s for s in st.scenes if s.name == 'Start')
    assert [(x.name, x.needs, x.blocks) for x in start.sets] == [('gold', ['map'], [])]
    conn = graph.memory_from_story(st)
    try:
        assert checks.summary(checks.run(conn)) == []
        r = checks.route_to(conn, 'Rich')
        # the reader must fetch the map, come back to the square (now gold is set), then open the vault
        assert r['route'] == ['Start', 'Shop', 'Start', 'Vault', 'Rich']
        assert checks.route_to(conn, 'Vault')['facts'] == []
    finally:
        conn.close()


def run_cli(*args):
    return subprocess.run([sys.executable, '-m', 'loose_ends', *args], cwd=ROOT, capture_output=True, text=True,
                          encoding='utf-8')


def test_partial_check_has_its_own_exit_code(tmp_path):
    full = str(tmp_path / 'full')
    part = str(tmp_path / 'part')
    assert run_cli('import', os.path.join(FIX, 'cond-set.twee'), '--to', full).returncode == 0
    r = run_cli('import', os.path.join(FIX, 'else-chain.twee'), '--to', part)
    assert r.returncode == 0
    assert 'the check of this story will be partial' in r.stdout
    r = run_cli('check', full)
    assert r.returncode == 0, r.stdout + r.stderr
    assert 'partial' not in r.stdout
    r = run_cli('check', part)
    assert r.returncode == 3, r.stdout + r.stderr
    assert r.stdout.startswith('PARTIAL CHECK: 1 passage holds forms that were not read')
    assert 'Start: <<else>> after a condition with "and"' in r.stdout
    r = run_cli('check', part, '--json')
    assert r.returncode == 3
    import json
    d = json.loads(r.stdout)
    assert d['partial'] == [{'scene': 'Start', 'unread': ['<<else>> after a condition with "and" (read as if the earlier branch were false)', '<<set>> in a form not read']}]


def test_the_demo_is_read_in_full():
    st = twee.parse(open(os.path.join(ROOT, 'story', 'harbour.twee'), encoding='utf-8').read())
    assert st.unread_macros == 0


def test_build_takes_bare_file_names(tmp_path, monkeypatch):
    store = str(tmp_path / 'story')
    assert run_cli('import', os.path.join(FIX, 'key-loop.twee'), '--to', store).returncode == 0
    monkeypatch.chdir(tmp_path)
    from loose_ends.build import build
    build(store, 'story.rl', 'story.cypher', 'story-play.rl')
    for f in ('story.rl', 'story.cypher', 'story-play.rl'):
        assert (tmp_path / f).exists(), f
