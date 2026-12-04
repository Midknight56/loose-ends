"""Run every command in the README's "Setup and run" from a fresh copy of the repo, and compare each output with
the text block under it.

usage: python tests/readme_run.py [--update]
--update writes the real outputs into the README (then read the diff before committing it).
Needs bash and the `relate` binary on PATH (or RELATE_BIN).
"""
from __future__ import annotations

import os
import re
import shutil
import subprocess
import sys
import tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
README = os.path.join(ROOT, 'README.md')
# Lines the test does in its own way (it makes its own copy and its own environment), or that do not end.
SKIP = ('git clone', 'cd loose-ends', 'activate', 'my-story', 'node web/serve.mjs', 'pytest', 'requirements-dev')
FENCE = re.compile(r'```bash\n(.*?)```(\s*```text\n(.*?)```)?', re.S)


def blocks(text):
    sec = text[text.index('## Setup and run'):text.index('## Where the data lives')]
    off = text.index('## Setup and run')
    return [(m, off) for m in FENCE.finditer(sec)]


def find_bash():
    for p in (shutil.which('bash'), r'C:\Program Files\Git\bin\bash.exe'):
        if p and os.path.exists(p) and 'System32' not in p:
            return p
    raise SystemExit('bash not found')


def copy_repo(dst):
    # Tracked files only (stage new files first): a store that needs an untracked file must fail here.
    files = subprocess.run(['git', 'ls-files', '--cached'], cwd=ROOT,
                           capture_output=True, text=True, check=True).stdout.splitlines()
    for f in files:
        src = os.path.join(ROOT, f)
        if not os.path.isfile(src) or f.startswith('web/node_modules'):
            continue
        out = os.path.join(dst, f)
        os.makedirs(os.path.dirname(out), exist_ok=True)
        shutil.copyfile(src, out)


def norm(s):
    return '\n'.join(l.rstrip() for l in s.replace('\r\n', '\n').strip('\n').split('\n'))


def main(update=False):
    text = open(README, encoding='utf-8').read()
    bash = find_bash()
    relate_bin = os.environ.get('RELATE_BIN') or shutil.which('relate')
    if not relate_bin:
        raise SystemExit('relate not found: put it on PATH or set RELATE_BIN')
    tmp = tempfile.mkdtemp(prefix='loose-ends-readme-')
    try:
        work = os.path.join(tmp, 'loose-ends')
        copy_repo(work)
        bindir = os.path.join(tmp, 'bin')
        os.makedirs(bindir)
        shutil.copyfile(relate_bin, os.path.join(bindir, 'relate.exe' if os.name == 'nt' else 'relate'))
        if os.name != 'nt':
            os.chmod(os.path.join(bindir, 'relate'), 0o755)
        venv_bin = os.path.join(work, '.venv', 'Scripts' if os.name == 'nt' else 'bin')
        env = dict(os.environ, PATH=os.pathsep.join([venv_bin, bindir, os.environ['PATH']]), RELATE_TELEMETRY='0',
                   RELATE_AGENT_MODE='0', PYTHONIOENCODING='utf-8', COLUMNS='400')
        env.pop('VIRTUAL_ENV', None)
        results, fails = [], []
        for m, off in blocks(text):
            out = []
            for line in m.group(1).strip().split('\n'):
                if not line.strip() or any(s in line for s in SKIP):
                    continue
                if line.startswith('python -m venv'):
                    subprocess.run([sys.executable, '-m', 'venv', '.venv'], cwd=work, check=True)
                    continue
                r = subprocess.run([bash, '-c', line], cwd=work, env=env, capture_output=True, text=True,
                                   encoding='utf-8', timeout=300)
                if r.returncode not in (0, 1):
                    fails.append(f'{line}: exit {r.returncode}: {r.stderr[-400:]}')
                out.append(r.stdout)
            if m.group(3) is not None:
                got = norm(''.join(out))
                want = norm(m.group(3))
                results.append((off + m.start(3), off + m.end(3), got))
                if got != want:
                    fails.append(f'{m.group(1).strip()}\n--- README\n{want}\n--- got\n{got}')
        if update:
            for a, b, got in sorted(results, reverse=True):
                text = text[:a] + got + '\n' + text[b:]
            open(README, 'w', encoding='utf-8', newline='\n').write(text)
            print(f'updated {len(results)} output blocks')
            return 0
        for f in fails:
            print('FAIL', f, '\n')
        print(f'{len(results)} output blocks compared, {len(fails)} failed')
        return 1 if fails else 0
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


if __name__ == '__main__':
    sys.exit(main('--update' in sys.argv))
