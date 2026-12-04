"""The page reads a story with web/public/twee.js; the CLI with loose_ends/twee.py. Both must give the same rows."""
import json
import os
import shutil
import subprocess

import pytest

from conftest import ROOT
from loose_ends import graph, twee

NODE = shutil.which('node')
FILES = ['tests/fixtures/links.twee', 'tests/fixtures/conditions.twee', 'tests/fixtures/hall.twee',
         'tests/fixtures/two-exits.twee', 'tests/fixtures/branch-order.twee', 'tests/fixtures/else-chain.twee',
         'tests/fixtures/cond-set.twee', 'tests/fixtures/key-loop.twee', 'tests/fixtures/computed-gate.twee',
         'tests/fixtures/guarded-prose.twee', 'tests/fixtures/set-values.twee', 'tests/fixtures/chain-set.twee',
         'tests/fixtures/printed-under-other.twee', 'tests/fixtures/no-hook.twee', 'story/harbour.twee', 'story/harbour-fixed.twee']


@pytest.mark.parametrize('name', FILES)
def test_browser_reader_matches_python(name):
    assert NODE, 'Node.js is needed for this test (see the README, "Run the tests")'
    path = os.path.join(ROOT, name)
    out = subprocess.run([NODE, os.path.join(ROOT, 'web', 'tools', 'twee_dump.mjs'), path], capture_output=True,
                         text=True, encoding='utf-8', timeout=60)
    assert out.returncode == 0, out.stderr
    js = json.loads(out.stdout)
    st = twee.parse(open(path, encoding='utf-8').read())
    py = {'title': st.title, 'start': st.start, 'unread': st.unread_names, 'rows': graph.story_rows(st)}
    assert js == json.loads(json.dumps(py))
