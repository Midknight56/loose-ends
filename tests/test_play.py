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
    """True when a reader can take this route: every step is a choice, and its needs are held at that point."""
    start = conn.execute('MATCH (s:Scene {start: true}) RETURN s.name AS s').fetchall()[0]['s']
    if route[0] != start:
        return False
    sets = {}
    for r in conn.execute('MATCH (s:Scene)-[:SETS]->(f:Fact) RETURN s.name AS s, f.name AS f').fetchall():
        sets.setdefault(r['s'], set()).add(r['f'])
    links = {}
    for r in conn.execute('MATCH (a:Scene)-[r:LEADS_TO]->(b:Scene) RETURN a.name AS a, b.name AS b, coalesce(r.needs, []) AS n').fetchall():
        links.setdefault((r['a'], r['b']), []).append(set(r['n']))
    held = set(sets.get(start, ()))
    for a, b in zip(route, route[1:]):
        if not any(n <= held for n in links.get((a, b), [])):
            return False
        held |= sets.get(b, set())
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
