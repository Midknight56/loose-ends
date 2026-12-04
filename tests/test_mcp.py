import json
import os
import shutil
import subprocess

import pytest

from conftest import ROOT
from loose_ends import graph

RELATE = os.environ.get('RELATE_BIN') or shutil.which('relate')


class Mcp:
    def __init__(self, store):
        self.p = subprocess.Popen([RELATE, 'serve', '--mcp', 'stdio', '--database', store, '--read-only'],
                                  stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True,
                                  encoding='utf-8', env=dict(os.environ, RELATE_TELEMETRY='0'))
        self.n = 0
        self.call('initialize', {'protocolVersion': '2025-06-18', 'capabilities': {}, 'clientInfo': {'name': 'test', 'version': '0'}})
        self.send({'jsonrpc': '2.0', 'method': 'notifications/initialized'})

    def send(self, m):
        self.p.stdin.write(json.dumps(m) + '\n')
        self.p.stdin.flush()

    def call(self, method, params):
        self.n += 1
        self.send({'jsonrpc': '2.0', 'id': self.n, 'method': method, 'params': params})
        while True:
            line = self.p.stdout.readline()
            assert line, self.p.stderr.read()[:500]
            m = json.loads(line)
            if m.get('id') == self.n:
                return m['result']

    def cypher(self, name, params=None):
        res = self.call('tools/call', {'name': 'read_cypher', 'arguments': {'statement': graph.query_text(name), 'parameters': params or {}}})
        return json.loads(res['content'][0]['text'])['rows']

    def close(self):
        self.p.kill()
        self.p.wait(10)


def test_agent_questions_over_mcp():
    """Every question in docs/AGENT.md, asked through Relate's own read-only MCP server on the play store."""
    assert RELATE, 'the relate binary is needed: put it on PATH or set RELATE_BIN (see the README)'
    m = Mcp(os.path.join(ROOT, 'store', 'harbour-play.rl'))
    try:
        tools = [t['name'] for t in m.call('tools/list', {})['tools']]
        assert {'read_cypher', 'get_schema'} <= set(tools)
        assert [r['from'] for r in m.cypher('34-leads-into', {'scene': 'boathouse'})] == ['net-shed', 'slipway']
        assert [r['fact'] for r in m.cypher('35-facts-on-route', {'scene': 'gallery'})] == ['boat_count']
        assert [r['scene'] for r in m.cypher('36-fact-setters', {'fact': 'keeper_name'})] == ['cottage']
        assert m.cypher('38-arrive-without', {'scene': 'gallery', 'fact': 'keeper_name'})[0]['steps'] == 8
        route = m.cypher('30-route', {'scene': 'gallery'})[0]
        assert route['route'][0] == 'dock' and route['route'][-1] == 'gallery' and route['facts'] == ['boat_count']
        assert [r['scene'] for r in m.cypher('20-unreachable')] == ['old-letter', 'smugglers-cove']
        assert [r['scene'] for r in m.cypher('27-locked-out')] == ['ferry', 'ferry-deck']
        assert [r['scene'] for r in m.cypher('21-traps')] == ['fog-1', 'fog-2', 'fog-3']
        assert [(r['scene'], r['missing'], r['closing']) for r in m.cypher('26-gates')] == [('boathouse', ['has_oar'], [])]
        assert [(r['scene'], r['fact']) for r in m.cypher('25-assumed-facts')] == [('gallery', 'keeper_name')]
        assert m.cypher('28-stuck-visits') == []
        assert m.cypher('43-partial') == []
        ends = {r['ending']: r['route'] for r in m.cypher('40-routes-to-endings')}
        assert sorted(ends) == ['ending-beacon', 'ending-relit', 'ending-shelter']
        assert ends['ending-relit'].index('oil-store') < ends['ending-relit'].index('fill-lamp')
    finally:
        m.close()
