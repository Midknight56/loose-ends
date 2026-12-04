"""The checks. Every statement lives in queries/; this file only runs them in order.

First the play walk unfolds the story into reader states: (:State) nodes, each a scene plus the facts the reader
holds when they stand there, joined by [:STEP] when one or more choices lead that reader from one state to the
next. Every check and every
route then reads those states, so a route never takes a choice whose needs the reader does not hold.

The states are written inside a transaction that is rolled back (or into a throwaway copy), so a check never
changes the store it reads.
"""
from __future__ import annotations

from .graph import query_text

KINDS = ['unreachable', 'locked_out', 'trap', 'stuck_visit', 'dead_stop', 'broken_link', 'fact_never_set', 'fact_skipped', 'gate_lock']
LABEL = {
    'unreachable': 'Unreachable scene',
    'locked_out': 'Locked out: no reader can enter',
    'trap': 'Trap: no way to any ending',
    'stuck_visit': 'Stuck visit: this reader can no longer reach an ending',
    'dead_stop': 'Dead stop: no choice, not an ending',
    'broken_link': 'Broken link: scene never written',
    'fact_never_set': 'Fact needed but never set',
    'fact_skipped': 'Fact used, but a reader can arrive without it',
    'gate_lock': 'Gate locks the reader in',
}
# The walk stops here and says so, rather than run on: a story with many facts can have very many states.
MAX_STATES = 50_000
MAX_STEPS = 2_000


class TooBig(Exception):
    pass


def q(conn, name, params=None):
    return conn.execute(query_text(name), params or {}).fetchall()


def all_facts(conn) -> list[str]:
    return sorted(r['name'] for r in conn.execute('MATCH (f:Fact) RETURN f.name AS name').fetchall())


def play(conn) -> int:
    """Unfold the story into reader states. Returns the number of states. Call inside a transaction."""
    facts = {'all': all_facts(conn)}
    if not q(conn, '60-play-start', facts)[0]['states']:
        return 0
    for _ in range(MAX_STEPS):
        q(conn, '61-play-step', facts)
        if q(conn, '62-play-advance')[0]['open'] == 0:
            break
        n = conn.execute('MATCH (s:State) RETURN count(s) AS n').fetchall()[0]['n']
        if n > MAX_STATES:
            raise TooBig(f'more than {MAX_STATES:,} reader states: the walk stopped')
    else:
        raise TooBig(f'more than {MAX_STEPS:,} steps: the walk stopped')
    q(conn, '63-play-mark-can-end')
    while q(conn, '64-play-spread-can-end')[0]['marked']:
        pass
    return conn.execute('MATCH (s:State) RETURN count(s) AS n').fetchall()[0]['n']


def _in_tx(conn, fn, pre=None):
    conn.autocommit = False
    try:
        for name, params in pre or []:
            q(conn, name, params)
        return fn()
    finally:
        conn.rollback()
        conn.autocommit = True


def _route(conn, name, params):
    rows = q(conn, name, params)
    return rows[0]['route'] if rows else None


def route(conn, scene: str):
    """Shortest playable route to a scene. Call after play()."""
    return _route(conn, '30-route', {'scene': scene})


def collect(conn) -> list[dict]:
    """All findings, in a fixed order. Call after play(), inside the same transaction."""
    out = []
    for r in q(conn, '20-unreachable'):
        out.append({'kind': 'unreachable', 'scene': r['scene'], 'fact': None, 'route': None})
    for r in q(conn, '27-locked-out'):
        out.append({'kind': 'locked_out', 'scene': r['scene'], 'fact': None, 'route': None, 'needs': r['needs']})
    for kind, name in (('trap', '21-traps'), ('dead_stop', '22-dead-stops')):
        for r in q(conn, name):
            out.append({'kind': kind, 'scene': r['scene'], 'fact': None, 'route': route(conn, r['scene'])})
    for r in q(conn, '23-broken-links'):
        out.append({'kind': 'broken_link', 'scene': r['scene'], 'fact': None, 'route': route(conn, r['scene']),
                    'from': sorted(r['from'])})
    for r in q(conn, '24-facts-never-set'):
        out.append({'kind': 'fact_never_set', 'scene': None, 'fact': r['fact'], 'route': None,
                    'needed_at': sorted(x for x in r['needed_at'] if x), 'assumed_at': sorted(x for x in r['assumed_at'] if x)})
    for r in q(conn, '25-assumed-facts'):
        out.append({'kind': 'fact_skipped', 'scene': r['scene'], 'fact': r['fact'],
                    'route': _route(conn, '37-route-to-state', {'key': r['state']}), 'set_by': sorted(set(r['set_by']))})
    for r in q(conn, '26-gates'):
        out.append({'kind': 'gate_lock', 'scene': r['scene'], 'fact': ', '.join(sorted(r['missing'])) or None,
                    'closing': sorted(r['closing']), 'route': _route(conn, '37-route-to-state', {'key': r['state']})})
    for r in q(conn, '28-stuck-visits'):
        out.append({'kind': 'stuck_visit', 'scene': r['scene'], 'fact': None, 'held': list(r['held']),
                    'route': _route(conn, '37-route-to-state', {'key': r['state']})})
    order = {k: i for i, k in enumerate(KINDS)}
    out.sort(key=lambda f: (order[f['kind']], f['scene'] or '', f['fact'] or ''))
    return out


def run(conn, pre=None) -> list[dict]:
    """All findings. `pre` is a list of (query, params) run first inside the same transaction: a what-if."""
    def go():
        play(conn)
        return collect(conn)
    return _in_tx(conn, go, pre)


def summary(findings: list[dict]) -> list[tuple[str, str | None, str | None]]:
    """(kind, scene, fact) for each finding: what the planted list holds."""
    return [(f['kind'], f['scene'], f['fact']) for f in findings]


def detail(f: dict) -> str:
    """One plain sentence about a finding."""
    k = f['kind']
    if k == 'unreachable':
        return 'No chain of choices from the start leads here.'
    if k == 'locked_out':
        needs = f.get('needs') or []
        if needs:
            return 'Every way in needs ' + ', '.join('$' + n for n in needs) + ', and no reader can hold it by then.'
        return 'Every way in comes through scenes no reader can enter.'
    if k == 'trap':
        return 'A reader can get here, but on every visit no way on leads to any ending.'
    if k == 'dead_stop':
        return 'No choice here, and it is not an ending: the reader is stuck.'
    if k == 'broken_link':
        return 'Chosen from ' + ', '.join(f.get('from', [])) + ', but this scene was never written.'
    if k == 'fact_never_set':
        where = f.get('needed_at', []) + f.get('assumed_at', [])
        return 'Used at ' + ', '.join(where) + ', but no scene sets it.'
    if k == 'fact_skipped':
        return ('The text uses $' + f['fact'] + ', but a reader can arrive here without passing ' +
                ', '.join(f.get('set_by', [])) + ', the only scene that sets it.')
    if k == 'stuck_visit':
        held = ', '.join('$' + x for x in f.get('held') or []) or 'no facts'
        return ('A reader who arrives holding ' + held + ' can still move, but no choice from here leads to any '
                'ending. Other readers here can still finish.')
    if k == 'gate_lock':
        parts = []
        if f['fact']:
            parts.append('needs ' + ' or '.join('$' + x for x in f['fact'].split(', ')) + ', which this reader does not hold')
        if f.get('closing'):
            parts.append('is closed by ' + ' or '.join('$' + x for x in f['closing']) + ', which this reader holds')
        return 'A reader can arrive here and find every choice shut: each one ' + ' or '.join(parts) + '.'
    return ''


def routes_to_endings(conn) -> list[dict]:
    return _in_tx(conn, lambda: (play(conn), q(conn, '40-routes-to-endings'))[1])


def route_to(conn, scene: str):
    """(route, words, facts held on arrival) or None."""
    def go():
        play(conn)
        rows = q(conn, '30-route', {'scene': scene})
        return rows[0] if rows else None
    return _in_tx(conn, go)
