"""The checks. Every statement lives in queries/; this file only runs them in order.

The marks the checks write (:Reachable, :CanEnd, :BrokenLink) go into a transaction that is rolled back, so a
check never changes the store it reads.
"""
from __future__ import annotations

from .graph import query_text

KINDS = ['unreachable', 'trap', 'dead_stop', 'broken_link', 'fact_never_set', 'fact_skipped', 'gate_lock']
LABEL = {
    'unreachable': 'Unreachable scene',
    'trap': 'Trap: no way to any ending',
    'dead_stop': 'Dead stop: no choice, not an ending',
    'broken_link': 'Broken link: scene never written',
    'fact_never_set': 'Fact needed but never set',
    'fact_skipped': 'Fact assumed, but a route skips it',
    'gate_lock': 'Gate can lock the reader in',
}


def q(conn, name, params=None):
    return conn.execute(query_text(name), params or {}).fetchall()


def route(conn, scene: str):
    rows = q(conn, '30-route', {'scene': scene})
    return rows[0]['route'] if rows else None


def _in_tx(conn, fn, pre=None):
    conn.autocommit = False
    try:
        for name, params in pre or []:
            q(conn, name, params)
        return fn()
    finally:
        conn.rollback()
        conn.autocommit = True


def route_without_setters(conn, fact: str, scene: str, pre=None):
    """What if no scene set this fact: is there still a route to the scene? (transaction, then roll back)"""
    def go():
        q(conn, '31-remove-setters', {'fact': fact})
        return route(conn, scene)
    return _in_tx(conn, go, pre)


def mark(conn):
    for name in ('10-mark-reachable', '11-mark-can-end', '12-mark-broken'):
        q(conn, name)


def run(conn, pre=None) -> list[dict]:
    """All findings, in a fixed order. `pre` is a list of (query, params) run first in every transaction: a what-if."""
    def base():
        mark(conn)
        out = []
        for r in q(conn, '20-unreachable'):
            out.append({'kind': 'unreachable', 'scene': r['scene'], 'fact': None, 'route': None})
        for kind, name in (('trap', '21-traps'), ('dead_stop', '22-dead-stops')):
            for r in q(conn, name):
                out.append({'kind': kind, 'scene': r['scene'], 'fact': None, 'route': route(conn, r['scene'])})
        for r in q(conn, '23-broken-links'):
            out.append({'kind': 'broken_link', 'scene': r['scene'], 'fact': None, 'route': route(conn, r['scene']),
                        'from': sorted(r['from'])})
        for r in q(conn, '24-facts-never-set'):
            out.append({'kind': 'fact_never_set', 'scene': None, 'fact': r['fact'], 'route': None,
                        'needed_at': sorted(x for x in r['needed_at'] if x), 'assumed_at': sorted(x for x in r['assumed_at'] if x)})
        assumed = [(r['scene'], r['fact'], r['set_by']) for r in q(conn, '25-assumed-facts')]
        gates = [(r['scene'], sorted(set(r['facts']))) for r in q(conn, '26-gates')]
        return out, assumed, gates

    out, assumed, gates = _in_tx(conn, base, pre)
    never = {f['fact'] for f in out if f['kind'] == 'fact_never_set'}
    for scene, fact, set_by in assumed:
        if fact in never:
            continue  # already reported as never set
        r = route_without_setters(conn, fact, scene, pre)
        if r:
            out.append({'kind': 'fact_skipped', 'scene': scene, 'fact': fact, 'route': r, 'set_by': sorted(set_by)})
    for scene, facts in gates:
        for fact in facts:
            r = route_without_setters(conn, fact, scene, pre)
            if r:
                out.append({'kind': 'gate_lock', 'scene': scene, 'fact': fact, 'route': r})
                break
    order = {k: i for i, k in enumerate(KINDS)}
    out.sort(key=lambda f: (order[f['kind']], f['scene'] or '', f['fact'] or ''))
    return out


def summary(findings: list[dict]) -> list[tuple[str, str | None, str | None]]:
    """(kind, scene, fact) for each finding: what the planted list holds."""
    return [(f['kind'], f['scene'], f['fact']) for f in findings]


def detail(f: dict) -> str:
    """One plain sentence about a finding."""
    k = f['kind']
    if k == 'unreachable':
        return 'No route from the start leads here.'
    if k == 'trap':
        return 'A reader can get here, but no way on leads to any ending.'
    if k == 'dead_stop':
        return 'No choice here, and it is not an ending: the reader is stuck.'
    if k == 'broken_link':
        return 'Chosen from ' + ', '.join(f.get('from', [])) + ', but this scene was never written.'
    if k == 'fact_never_set':
        where = f.get('needed_at', []) + f.get('assumed_at', [])
        return 'Used at ' + ', '.join(where) + ', but no scene sets it.'
    if k == 'fact_skipped':
        return ('The text uses $' + f['fact'] + ', but this route never passes ' + ', '.join(f.get('set_by', [])) +
                ', the only scene that sets it.')
    if k == 'gate_lock':
        return 'Every choice here needs ' + f['fact'] + ', and this route never sets it.'
    return ''


def without_fact(conn, fact: str) -> list[dict]:
    """What if no scene set this fact: which scenes that use it can still be reached, and by which route?"""
    def go():
        q(conn, '31-remove-setters', {'fact': fact})
        rows = q(conn, '33-uses-fact', {'fact': fact})
        return [{'scene': r['scene'], 'route': route(conn, r['scene'])} for r in rows]
    return _in_tx(conn, go)
