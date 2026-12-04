"""The play walk: routes and checks follow only the choices a reader can really take."""
import os

from conftest import ROOT
from loose_ends import checks, graph, twee

NOTES = os.path.join(ROOT, 'store', 'harbour')
FIX = os.path.join(ROOT, 'tests', 'fixtures')


def story_conn(name):
    return graph.memory_from_story(twee.parse(open(os.path.join(FIX, name), encoding='utf-8').read()))


def found(conn):
    return checks.summary(checks.run(conn))


def playable(conn, route):
    """True when a reader can take this route: every step is a choice whose needs the reader holds and whose blocks
    (facts that close it) the reader does not hold. A scene's sets apply on arrival; a set inside a condition only
    when the condition holds then. Written apart from the queries, in plain Python."""
    start = conn.execute('MATCH (s:Scene {start: true}) RETURN s.name AS s').fetchall()[0]['s']
    if route[0] != start:
        return False
    sets = {}
    for r in conn.execute('MATCH (s:Scene)-[x:SETS]->(f:Fact) RETURN s.name AS s, f.name AS f, '
                          'coalesce(x.needs, []) AS n, coalesce(x.blocks, []) AS b').fetchall():
        sets.setdefault(r['s'], []).append((r['f'], set(r['n']), set(r['b'])))
    links = {}
    for r in conn.execute('MATCH (a:Scene)-[r:LEADS_TO]->(b:Scene) RETURN a.name AS a, b.name AS b, '
                          'coalesce(r.needs, []) AS n, coalesce(r.blocks, []) AS bl').fetchall():
        links.setdefault((r['a'], r['b']), []).append((set(r['n']), set(r['bl'])))

    def arrive(scene, held):
        base = held | {f for f, n, b in sets.get(scene, []) if not n and not b}
        return base | {f for f, n, b in sets.get(scene, []) if (n or b) and n <= base and not (b & base)}

    held = arrive(start, set())
    for a, b in zip(route, route[1:]):
        if not any(n <= held and not (bl & held) for n, bl in links.get((a, b), [])):
            return False
        held = arrive(b, held)
    return True


def test_hall_is_not_a_gate_when_the_reader_always_holds_silver():
    conn = story_conn('hall.twee')
    try:
        got = found(conn)
        assert ('gate_lock', 'Hall', 'ruby') not in got
        assert not [f for f in got if f[0] == 'gate_lock']
        # the permit is never set, so its ending is locked out, and no route to it is offered
        assert ('locked_out', 'Locked Ending', None) in got
        assert ('fact_never_set', None, 'permit') in got
        ends = {r['ending'] for r in checks.routes_to_endings(conn)}
        assert ends == {'Ruby Ending', 'Silver Ending'}
    finally:
        conn.close()


def test_two_exits_that_need_different_facts():
    conn = story_conn('two-exits.twee')
    try:
        fs = checks.run(conn)
        gates = [f for f in fs if f['kind'] == 'gate_lock']
        # straight from the start the reader holds neither key: that one visit is shut
        assert [(f['scene'], f['fact'], f['route']) for f in gates] == [('Room', 'bread, iron', ['Start', 'Room'])]
        # with either fact the room opens, so it is not a trap
        assert 'trap' not in {f['kind'] for f in fs}
    finally:
        conn.close()


def test_ferry_is_locked_out():
    conn = graph.load_memory(NOTES)
    try:
        fs = checks.run(conn)
        locked = {f['scene']: f for f in fs if f['kind'] == 'locked_out'}
        assert set(locked) == {'ferry', 'ferry-deck'}
        assert locked['ferry']['needs'] == ['has_permit']
        assert checks.route_to(conn, 'ferry') is None
    finally:
        conn.close()


def test_oil_route_fills_the_lamp_only_with_oil():
    conn = graph.load_memory(NOTES)
    try:
        ends = {r['ending']: r['route'] for r in checks.routes_to_endings(conn)}
        relit = ends['ending-relit']
        assert 'oil-store' in relit
        assert relit.index('oil-store') < relit.index('fill-lamp')
    finally:
        conn.close()


def test_every_route_is_playable():
    for conn in (graph.load_memory(NOTES), story_conn('hall.twee'), story_conn('two-exits.twee')):
        try:
            routes = [f['route'] for f in checks.run(conn) if f['route']]
            routes += [r['route'] for r in checks.routes_to_endings(conn)]
            assert routes
            for r in routes:
                assert playable(conn, r), r
        finally:
            conn.close()


def test_routes_are_shortest():
    # the gallery visit without the keeper's name: 9 scenes is the fewest choices that get there
    conn = graph.load_memory(NOTES)
    try:
        f = [x for x in checks.run(conn) if x['kind'] == 'fact_skipped'][0]
        assert f['route'][-1] == 'gallery' and len(f['route']) == 9
        assert checks.route_to(conn, 'gallery')['route'] == f['route']
    finally:
        conn.close()


def test_removing_a_fact_keeps_every_scene():
    conn = graph.load_memory(NOTES)
    try:
        count = lambda: conn.execute('MATCH (s:Scene) RETURN count(s) AS n').fetchall()[0]['n']
        n = count()
        got = checks.summary(checks.run(conn, pre=[('31-remove-setters', {'fact': 'boat_count'})]))
        assert ('fact_never_set', None, 'boat_count') in got
        # the start scene sets boat_count; it must still be there, so the rest of the story is still read
        assert ('unreachable', 'dock', None) not in got
        assert len([g for g in got if g[0] == 'unreachable']) == 2
        assert count() == n
    finally:
        conn.close()


def test_whatif_counts_are_exact():
    import json
    want = json.load(open(os.path.join(ROOT, 'tests', 'planted.json'), encoding='utf-8'))['whatif']
    conn = graph.load_memory(NOTES)
    try:
        before = set(checks.summary(checks.run(conn)))
        new = lambda pre: [f for f in checks.summary(checks.run(conn, pre=pre)) if f not in before]
        assert len(new([('32-cut-scene', {'scene': 'lighthouse-door'})])) == want['cut lighthouse-door']
        assert len(new([('31-remove-setters', {'fact': 'has_oil'})])) == want['without has_oil']
        assert new([('31-remove-setters', {'fact': 'boat_count'})]) == [('fact_never_set', None, 'boat_count')]
    finally:
        conn.close()


def test_a_visit_without_the_key_is_stuck_though_others_can_finish():
    conn = story_conn('key-loop.twee')
    try:
        fs = checks.run(conn)
        assert checks.summary(fs) == [('stuck_visit', 'Hall', None)]
        f = fs[0]
        assert f['route'] == ['Start', 'Hall']
        assert f['held'] == []
        assert playable(conn, f['route'])
        assert 'can still move, but no choice from here leads to any ending' in checks.detail(f)
        # the same hall, entered with the key, still finishes
        assert checks.route_to(conn, 'Out')['route'] == ['Start', 'Shed', 'Hall', 'Maze', 'Maze2', 'Out']
    finally:
        conn.close()


def test_whatif_routes_are_playable_in_the_edited_copy_only():
    """Without $has_oil, every what if route is playable in the edited copy. The relit route passes the oil store;
    in the original it can fill the lamp, in the edited copy that choice is shut."""
    conn = graph.load_memory(NOTES)
    try:
        relit = checks.route_to(conn, 'ending-relit')['route']
        i = relit.index('fill-lamp')
        assert 'oil-store' in relit[:i]
        assert playable(conn, relit[:i + 1])
        before = {(f['kind'], f['scene'], f['fact']) for f in checks.run(conn)}
        pre = [('31-remove-setters', {'fact': 'has_oil'})]
        new = [f for f in checks.run(conn, pre) if (f['kind'], f['scene'], f['fact']) not in before]
        assert len(new) == 23
        conn.autocommit = False
        try:
            conn.execute(graph.query_text('31-remove-setters'), {'fact': 'has_oil'})
            for f in new:
                if f['route']:
                    assert playable(conn, f['route']), f
            assert playable(conn, relit[:i])
            assert not playable(conn, relit[:i + 1])
        finally:
            conn.rollback()
            conn.autocommit = True
    finally:
        conn.close()


def test_the_demo_numbers_quoted_in_the_readme():
    """803 reader states, 1,112 steps, the step statement run 25 times (the last adds nothing), and the cut of
    lighthouse-door split as 14 unreachable scenes, 5 traps and 2 dead stops."""
    from collections import Counter
    conn = graph.load_memory(NOTES)
    runs = []
    real = checks.q
    checks.q = lambda c, name, *a: (runs.append(name), real(c, name, *a))[1]
    try:
        conn.autocommit = False
        assert checks.play(conn) == 803
        assert conn.execute('MATCH (:State)-[s:STEP]->(:State) RETURN count(s) AS n').fetchall()[0]['n'] == 1112
        assert runs.count('61-play-step') == 25
        conn.rollback()
        conn.autocommit = True
        before = set(checks.summary(checks.run(conn)))
        cut = [f for f in checks.summary(checks.run(conn, pre=[('32-cut-scene', {'scene': 'lighthouse-door'})])) if f not in before]
        assert Counter(k for k, _, _ in cut) == {'unreachable': 14, 'trap': 5, 'dead_stop': 2}
    finally:
        checks.q = real
        conn.close()
