import os
import shutil
import subprocess
import sys

import pytest

from conftest import ROOT

RELATE = os.environ.get('RELATE_BIN') or shutil.which('relate')


@pytest.mark.skipif(not RELATE, reason='the relate binary is not on PATH (or RELATE_BIN)')
def test_readme_commands():
    r = subprocess.run([sys.executable, os.path.join(ROOT, 'tests', 'readme_run.py')], capture_output=True, text=True,
                       encoding='utf-8', timeout=900)
    assert r.returncode == 0, r.stdout[-4000:] + r.stderr[-2000:]
    assert ' 0 failed' in r.stdout
