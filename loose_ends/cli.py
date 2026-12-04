"""python -m loose_ends import|check|route|whatif|build|ask"""
from __future__ import annotations

import argparse
import json
import os
import sys

from . import __version__, checks, graph, twee

DEFAULT = os.path.join(graph.ROOT, 'store', 'harbour')


def _table(rows: list[list[str]], head: list[str]) -> str:
    w = [max(len(str(x)) for x in col) for col in zip(head, *rows)] if rows else [len(h) for h in head]
    line = lambda r: '  '.join(str(x).ljust(n) for x, n in zip(r, w)).rstrip()
    return '\n'.join([line(head), line(['-' * n for n in w])] + [line(r) for r in rows])


def _route_text(r):
    return ' > '.join(r) if r else ''


def cmd_import(a):
    st = twee.parse(open(a.story, encoding='utf-8').read())
    rows = graph.create_notes_store(a.to, st)
    n = lambda k, w: f'{k} {w}' + ('' if k == 1 else 's')
    print(f'{st.title}: {n(len(rows["scenes"]), "scene")}, {n(len(rows["links"]) + len(rows["bare"]), "choice")}, '
          f'{n(len(rows["facts"]), "fact")}, start "{st.start}"')
    if rows['missing']:
        print(f'{len(rows["missing"])} choice target(s) were never written: {", ".join(rows["missing"])}')
    if st.unread_macros:
        where = [s for s in st.scenes if s.unread]
        print(f'{st.unread_macros} forms in {len(where)} passage{"" if len(where) == 1 else "s"} were not read, '
              'so the check of this story will be partial:')
        for k, v in sorted(st.unread_names.items(), key=lambda kv: (-kv[1], kv[0])):
            print(f'  {k} x{v}')
    else:
        print('every macro, branch and set was read')
    print(f'wrote {a.to}')
    return 0


def _findings(path, pre=None):
    conn = graph.load_memory(path)
    try:
        return checks.run(conn, pre)
    finally:
        conn.close()


PARTIAL = 3  # exit code: the check ran, but some passages hold forms that were not read


def _partial(conn) -> list[dict]:
    return [{'scene': r['scene'], 'unread': list(r['unread'])} for r in conn.execute(graph.query_text('43-partial')).fetchall()]


def _print_partial(part: list[dict]) -> None:
    """The partial notice, first, with each passage and the forms in it that were not read."""
    if part:
        print(f'PARTIAL CHECK: {len(part)} passage{" holds" if len(part) == 1 else "s hold"} forms that were not read. '
              'Loose ends that depend on them can be missing or wrong:')
        for p in part:
            print(f'  {p["scene"]}: ' + '; '.join(p['unread']))


def cmd_check(a):
    fs = _findings(a.store)
    conn = graph.load_memory(a.store)
    c = conn.execute(graph.query_text('41-counts')).fetchall()[0]
    part = _partial(conn)
    conn.close()
    if a.json:
        print(json.dumps({'partial': part, 'findings': [dict(f, detail=checks.detail(f)) for f in fs]}, indent=2))
    else:
        _print_partial(part)
        print(f'{len(fs)} loose end{"" if len(fs) == 1 else "s"} in {c["scenes"]} scenes')
        if fs:
            rows = [[checks.LABEL[f['kind']], f['scene'] or '$' + f['fact'], checks.detail(f), _route_text(f['route'])] for f in fs]
            print(_table(rows, ['finding', 'scene or fact', 'why', 'proof route']))
    if part:
        return PARTIAL
    return 1 if fs else 0


def cmd_route(a):
    """The shortest route a reader can really take: every choice on it is open to them at that point."""
    conn = graph.load_memory(a.store)
    try:
        if a.scene:
            r = checks.route_to(conn, a.scene)
            if not r:
                print(f'no reader can reach {a.scene}')
                return 1
            held = ', '.join('$' + f for f in r['facts']) or 'none'
            print(f'{_route_text(r["route"])}  ({r["words"]} words; facts held on arrival: {held})')
        else:
            rows = checks.routes_to_endings(conn)
            print(_table([[r['ending'], r['scenes'], r['words'], _route_text(r['route'])] for r in rows],
                         ['ending', 'scenes', 'words', 'shortest playable route']))
    finally:
        conn.close()
    return 0


def cmd_whatif(a):
    if a.what == 'cut':
        pre, what = [('32-cut-scene', {'scene': a.name})], f'if "{a.name}" is cut'
    else:
        pre, what = [('31-remove-setters', {'fact': a.name})], f'if no scene set ${a.name}'
    before = {(f['kind'], f['scene'], f['fact']) for f in _findings(a.store)}
    after = _findings(a.store, pre=pre)
    new = [f for f in after if (f['kind'], f['scene'], f['fact']) not in before]
    conn = graph.load_memory(a.store)
    part = _partial(conn)
    conn.close()
    _print_partial(part)
    print(f'{what}: {len(new)} new loose end{"" if len(new) == 1 else "s"} (the store is not changed)')
    if new:
        print(_table([[checks.LABEL[f['kind']], f['scene'] or '$' + f['fact'], _route_text(f['route'])] for f in new],
                     ['finding', 'scene or fact', 'proof route']))
    if part:
        return PARTIAL
    return 1 if new else 0


def cmd_ask(a):
    """Run one file from queries/ and print its rows. The play walk runs first, so the play queries work too."""
    conn = graph.load_memory(a.store)
    try:
        params = dict(p.split('=', 1) for p in a.param)
        print(graph.question_of(a.query))
        conn.autocommit = False
        checks.play(conn)
        rows = conn.execute(graph.query_text(a.query), params).fetchall()
        conn.rollback()
        print(json.dumps(rows, indent=1))
    finally:
        conn.close()
    return 0


def cmd_build(a):
    from .build import build
    build(a.store, a.rl, a.seed, a.play)
    return 0


def main(argv=None) -> int:
    p = argparse.ArgumentParser(prog='python -m loose_ends', description='Find the loose ends in a branching story.')
    p.add_argument('--version', action='version', version=f'loose_ends {__version__}')
    sub = p.add_subparsers(dest='cmd', required=True)
    s = sub.add_parser('import', help='read a Twee 3 file into a new folder of notes (a Relate store)')
    s.add_argument('story')
    s.add_argument('--to', required=True)
    s.set_defaults(fn=cmd_import)
    s = sub.add_parser('check', help='list every loose end; exit 0 when none, 1 when there is one, 3 when the check is partial')
    s.add_argument('store', nargs='?', default=DEFAULT)
    s.add_argument('--json', action='store_true')
    s.set_defaults(fn=cmd_check)
    s = sub.add_parser('route', help='shortest playable route to each ending, or to one scene')
    s.add_argument('scene', nargs='?')
    s.add_argument('--store', default=DEFAULT)
    s.set_defaults(fn=cmd_route)
    s = sub.add_parser('whatif', help='cut a scene, or stop every scene from setting a fact, and see what breaks (the store is not changed)')
    s.add_argument('what', choices=['cut', 'without-fact'])
    s.add_argument('name')
    s.add_argument('--store', default=DEFAULT)
    s.set_defaults(fn=cmd_whatif)
    s = sub.add_parser('ask', help='run one file from queries/')
    s.add_argument('query')
    s.add_argument('--param', action='append', default=[], help='name=value')
    s.add_argument('--store', default=DEFAULT)
    s.set_defaults(fn=cmd_ask)
    s = sub.add_parser('build', help='write the .rl files and the browser seed from the notes folder')
    s.add_argument('--store', default=DEFAULT)
    s.add_argument('--rl', default=os.path.join(graph.ROOT, 'store', 'harbour.rl'))
    s.add_argument('--seed', default=os.path.join(graph.ROOT, 'web', 'public', 'seed.cypher'))
    s.add_argument('--play', default=os.path.join(graph.ROOT, 'store', 'harbour-play.rl'))
    s.set_defaults(fn=cmd_build)
    a = p.parse_args(argv)
    return a.fn(a)
