import os
import sys

import pytest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)
VENV_PY = os.path.join(ROOT, '.venv', 'Scripts', 'python.exe')


def pytest_addoption(parser):
    parser.addoption('--red', action='store_true',
                     help='swap in a broken checker and parser, to prove the tests fail on them')


@pytest.fixture(autouse=True)
def _red(request, monkeypatch):
    if request.config.getoption('--red'):
        from loose_ends import checks, twee
        monkeypatch.setattr(checks, 'run', lambda conn, pre=None: [])
        monkeypatch.setattr(twee, 'parse_link', lambda inner: twee.Choice(target=inner, text=None))
        monkeypatch.setattr(twee, 'read_scene', lambda name, tags, source, unread: twee.Scene(name, tags, source))


@pytest.fixture
def root():
    return ROOT
