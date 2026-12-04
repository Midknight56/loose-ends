import os
import shutil
import subprocess
import sys

import pytest

from conftest import ROOT

RELATE = os.environ.get('RELATE_BIN') or shutil.which('relate')


def test_readme_commands():
    assert RELATE, 'the relate binary is needed: put it on PATH or set RELATE_BIN (see the README)'
    r = subprocess.run([sys.executable, os.path.join(ROOT, 'tests', 'readme_run.py')], capture_output=True, text=True,
                       encoding='utf-8', timeout=900)
    assert r.returncode == 0, r.stdout[-4000:] + r.stderr[-2000:]
    assert ' 0 failed' in r.stdout
