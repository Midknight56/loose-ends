"""Start `relate serve --mcp stdio` on the .rl store (read-only), ask it for its tools, run one query, and stop it.
usage: python tools/mcp_probe.py <relate binary> <store> [query file]"""
import json
import subprocess
import sys

relate, store = sys.argv[1], sys.argv[2]
p = subprocess.Popen([relate, 'serve', '--mcp', 'stdio', '--database', store, '--read-only'], stdin=subprocess.PIPE,
                     stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, encoding='utf-8',
                     env={**__import__('os').environ, 'RELATE_TELEMETRY': '0'})


def send(msg):
    p.stdin.write(json.dumps(msg) + '\n')
    p.stdin.flush()


def recv(want_id):
    while True:
        line = p.stdout.readline()
        if not line:
            raise SystemExit('no answer: ' + p.stderr.read()[:500])
        m = json.loads(line)
        if m.get('id') == want_id:
            return m


try:
    send({'jsonrpc': '2.0', 'id': 1, 'method': 'initialize', 'params': {'protocolVersion': '2025-06-18', 'capabilities': {},
          'clientInfo': {'name': 'probe', 'version': '0'}}})
    init = recv(1)
    send({'jsonrpc': '2.0', 'method': 'notifications/initialized'})
    send({'jsonrpc': '2.0', 'id': 2, 'method': 'tools/list'})
    tools = recv(2)['result']['tools']
    names = [t['name'] for t in tools]
    print(json.dumps({'server': init['result'].get('serverInfo'), 'tools': names}))
    q = open(sys.argv[3], encoding='utf-8').read() if len(sys.argv) > 3 else 'MATCH (s:Scene) RETURN count(s) AS scenes'
    q = ' '.join(l for l in q.splitlines() if not l.strip().startswith('//')).strip().rstrip(';')
    send({'jsonrpc': '2.0', 'id': 3, 'method': 'tools/call', 'params': {'name': 'read_cypher', 'arguments': {'statement': q}}})
    res = recv(3)['result']
    print(json.dumps(res))
finally:
    p.kill()
