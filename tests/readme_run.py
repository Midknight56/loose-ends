"""Run the README's two complete setup blocks (Bash and PowerShell) in a fresh clone of this repo, line for line,
and compare what they print with the text block under the Bash block.

usage: python tests/readme_run.py [--update]
--update writes the real Bash output into the README (then read the diff before committing it).

What it does, so nothing is hidden:
- It clones the committed HEAD of this repo (git clone of the local folder), so commit first. The one change to the
  README's lines: the clone URL is replaced by this folder, because the test must check this code, not GitHub's.
- Every other line runs as written, in one script per block: venv, activation, pip install, the checks with their
  exit codes, the import of a story, and the relate CLI questions.
- It needs bash (Git Bash on Windows), PowerShell on Windows, network access for pip, and the relate binary on PATH
  (or RELATE_BIN). If one is missing it fails; it never skips.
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
URL = 'https://github.com/Midknight56/loose-ends'


def section(text):
    a = text.index('## Setup and run')
    return text[a:text.index('\n## ', a + 5)], a


def blocks(text):
    sec, off = section(text)
    # the first bash block, then (after a line of text, with no other block between) its output block
    bash = re.search(r'```bash\n(.*?)```(?:(?!```).)*?```text\n(.*?)```', sec, re.S)
    ps = re.search(r'```powershell\n(.*?)```', sec, re.S)
    assert bash and ps, 'the README needs one bash block with its text block, and one powershell block'
    return bash, ps, off


def find_bash():
    for p in (shutil.which('bash'), r'C:\Program Files\Git\bin\bash.exe'):
        if p and os.path.exists(p) and 'System32' not in p:
            return p
    raise SystemExit('bash not found')


def norm(s):
    return '\n'.join(l.rstrip() for l in s.replace('\r\n', '\n').strip('\n').split('\n'))


def run_block(kind, script, env, tmp):
    work = os.path.join(tmp, kind)
    os.makedirs(work)
    script = script.replace(URL, ROOT.replace('\\', '/'))
    if kind == 'bash':
        path = os.path.join(work, 'block.sh')
        open(path, 'w', encoding='utf-8', newline='\n').write('set -u\n' + script)
        cmd = [find_bash(), path]
    else:
        path = os.path.join(work, 'block.ps1')
        open(path, 'w', encoding='utf-8-sig', newline='\r\n').write(script)
        cmd = ['powershell.exe', '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path]
    r = subprocess.run(cmd, cwd=work, env=env, capture_output=True, text=True, encoding='utf-8', timeout=900)
    return r


def main(update=False):
    text = open(README, encoding='utf-8').read()
    bash, ps, off = blocks(text)
    relate_bin = os.environ.get('RELATE_BIN') or shutil.which('relate')
    if not relate_bin:
        raise SystemExit('relate not found: put it on PATH or set RELATE_BIN')
    tmp = tempfile.mkdtemp(prefix='loose-ends-readme-')
    try:
        bindir = os.path.join(tmp, 'bin')
        os.makedirs(bindir)
        shutil.copyfile(relate_bin, os.path.join(bindir, 'relate.exe' if os.name == 'nt' else 'relate'))
        if os.name != 'nt':
            os.chmod(os.path.join(bindir, 'relate'), 0o755)
        # `python` is the Python running this test; `relate` is the binary above. Nothing else is put on PATH.
        env = dict(os.environ, PATH=os.pathsep.join([bindir, os.path.dirname(sys.executable), os.environ['PATH']]),
                   RELATE_TELEMETRY='0', RELATE_AGENT_MODE='0', PYTHONIOENCODING='utf-8', COLUMNS='400',
                   PIP_DISABLE_PIP_VERSION_CHECK='1')
        env.pop('VIRTUAL_ENV', None)
        want = norm(bash.group(2))
        fails = []
        rb = run_block('bash', bash.group(1), env, tmp)
        got = norm(rb.stdout)
        if update:
            a, b = off + bash.start(2), off + bash.end(2)
            open(README, 'w', encoding='utf-8', newline='\n').write(text[:a] + got + '\n' + text[b:])
            print('updated the bash output block; stderr:', rb.stderr[-800:])
            return 0
        if got != want:
            fails.append(f'bash block output differs\n--- README\n{want}\n--- got\n{got}\n--- stderr\n{rb.stderr[-1500:]}')
        if os.name == 'nt':
            rp = run_block('powershell', ps.group(1), env, tmp)
            gotp = norm(rp.stdout)
            if gotp != want:
                fails.append(f'powershell block output differs\n--- README\n{want}\n--- got\n{gotp}\n--- stderr\n{rp.stderr[-1500:]}')
        for f in fails:
            print('FAIL', f, '\n')
        n = 2 if os.name == 'nt' else 1
        print(f'{n} blocks run, {len(want.splitlines())} lines compared each, {len(fails)} failed')
        return 1 if fails else 0
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


if __name__ == '__main__':
    sys.exit(main('--update' in sys.argv))
