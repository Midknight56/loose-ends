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


@pytest.mark.skipif(not RELATE, reason='the relate binary is not on PATH (or RELATE_BIN)')
def test_agent_questions_over_mcp():
    m = Mcp(os.path.join(ROOT, 'store', 'harbour.rl'))
    try:
        tools = [t['name'] for t in m.call('tools/list', {})['tools']]
        assert {'read_cypher', 'get_schema'} <= set(tools)
        assert [r['from'] for r in m.cypher('34-leads-into', {'scene': 'boathouse'})] == ['net-shed', 'slipway']
        assert [r['fact'] for r in m.cypher('35-facts-on-route', {'scene': 'gallery'})] == ['boat_count']
        assert [r['scene'] for r in m.cypher('36-fact-setters', {'fact': 'keeper_name'})] == ['cottage']
        assert [r['scene'] for r in m.cypher('20-unreachable')] == ['old-letter', 'smugglers-cove']
        lengths = sorted(r['scenes'] for r in m.cypher('40-routes-to-endings'))
        assert len(lengths) == 3 and lengths[0] == 6 and lengths[-1] == 13
    finally:
        m.close()
