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


def scene(st, name):
    return next(s for s in st.scenes if s.name == name)


def test_only_plain_true_values_set_a_fact():
    """true, a non-zero number or a non-empty string sets the fact. Anything computed or false does not, and is listed."""
    sc = scene(parse('set-values.twee'), 'Start')
    assert [x.name for x in sc.sets] == ['t', 'n', 'm', 's', 'q', 'h', 'p']
    assert sc.unread == {
        '<<set>> to false (read as no change)': 3,
        '<<set>> to a computed value (read as no change)': 3,
        '(set:) to a computed value (read as no change)': 1,
        '(put:) to a computed value (read as no change)': 1,
    }


def test_a_computed_value_is_not_a_set_and_the_check_is_partial(tmp_path):
    """The runner's story: $key is set to 1 - 1, which is 0, so the only exit stays shut."""
    st = parse('computed-gate.twee')
    assert scene(st, 'Start').sets == []
    assert scene(st, 'Start').unread == {'<<set>> to a computed value (read as no change)': 1}
    store = str(tmp_path / 's')
    assert run_cli('import', os.path.join(FIX, 'computed-gate.twee'), '--to', store).returncode == 0
    r = run_cli('check', store)
    assert r.returncode == 3, r.stdout + r.stderr
    assert 'Start: <<set>> to a computed value' in r.stdout
    assert '0 loose ends' not in r.stdout


def test_a_fact_printed_inside_its_own_condition_is_never_missing(tmp_path):
    """The runner's story: $keeper is printed only inside <<if $keeper>>, so no reader sees it without the fact."""
    st = parse('guarded-prose.twee')
    assert [(a.name, a.needs, a.blocks) for a in scene(st, 'Gallery').assumes] == [('keeper', ['keeper'], [])]
    conn = graph.memory_from_story(st)
    try:
        assert checks.summary(checks.run(conn)) == []
    finally:
        conn.close()
    store = str(tmp_path / 's')
    assert run_cli('import', os.path.join(FIX, 'guarded-prose.twee'), '--to', store).returncode == 0
    r = run_cli('check', store)
    assert r.returncode == 0, r.stdout + r.stderr


def test_a_fact_printed_under_another_condition_is_missing_when_that_line_shows():
    st = parse('printed-under-other.twee')
    assert [(a.name, a.needs, a.blocks) for a in scene(st, 'Hall').assumes] == [('keeper', ['lamp'], []), ('keeper', ['keeper'], [])]
    conn = graph.memory_from_story(st)
    try:
        fs = checks.run(conn)
        assert checks.summary(fs) == [('fact_skipped', 'Hall', 'keeper')]
        assert fs[0]['route'] == ['Start', 'Hall']
    finally:
        conn.close()


def test_a_set_whose_condition_is_set_in_the_same_passage_is_read_on_arrival_and_listed():
    """One rule for the CLI, the page and the database: a set's condition is read against the facts held on arrival
    plus the passage's plain sets. A condition on another conditional set of the same passage is listed."""
    sc = scene(parse('chain-set.twee'), 'Room')
    assert [(x.name, x.needs, x.blocks) for x in sc.sets] == [('y', ['x'], []), ('z', ['y'], [])]
    assert sc.unread == {'<<set>> under a condition on a fact set by another condition in the same passage (read against the facts held on arrival)': 1}
    conn = graph.memory_from_story(parse('chain-set.twee'))
    try:
        assert ('gate_lock', 'Room', 'z') in checks.summary(checks.run(conn))
    finally:
        conn.close()


def test_what_if_on_a_partial_check_says_so(tmp_path):
    store = str(tmp_path / 's')
    assert run_cli('import', os.path.join(FIX, 'computed-gate.twee'), '--to', store).returncode == 0
    r = run_cli('whatif', 'cut', 'Finish', '--store', store)
    assert r.returncode == 3, r.stdout + r.stderr
    assert r.stdout.startswith('PARTIAL CHECK: 1 passage holds forms that were not read')
    full = str(tmp_path / 'full')
    assert run_cli('import', os.path.join(FIX, 'two-exits.twee'), '--to', full).returncode == 0
    r = run_cli('whatif', 'cut', 'Smith', '--store', full)
    assert r.returncode == 1 and 'PARTIAL' not in r.stdout, r.stdout + r.stderr


def test_a_harlowe_condition_with_no_hook_after_it_is_listed():
    st = twee.parse(':: Start\n(if: $a) the hook is missing\n[[End]]\n\n:: End [ending]\nEnd.\n')
    assert scene(st, 'Start').unread == {'(if:) with no hook right after it (read as no condition)': 1}
