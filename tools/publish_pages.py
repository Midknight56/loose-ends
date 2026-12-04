"""Copy web/public to the gh-pages branch and push it. No GitHub Actions: this runs on the owner's machine.

usage: python tools/publish_pages.py [--no-push]
GitHub Pages then serves the branch once Pages is turned on for the repo (Settings, Pages, branch gh-pages, / root).
"""
import os
import shutil
import subprocess
import sys
import tarfile
import io
import tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'web', 'public')
SKIP = {'spike'}


def git(*args, cwd=ROOT):
    return subprocess.run(['git', *args], cwd=cwd, check=True, capture_output=True, text=True).stdout.strip()


def main(push=True):
    head = git('rev-parse', '--short', 'HEAD')
    tmp = tempfile.mkdtemp(prefix='loose-ends-pages-')
    work = os.path.join(tmp, 'site')
    # The committed files of HEAD, not the working copy: same bytes and line endings as the repo.
    src_root = os.path.join(tmp, 'src')
    tar = subprocess.run(['git', 'archive', 'HEAD', 'web/public'], cwd=ROOT, check=True, capture_output=True).stdout
    tarfile.open(fileobj=io.BytesIO(tar)).extractall(src_root, filter='data')
    src = os.path.join(src_root, 'web', 'public')
    try:
        has_branch = subprocess.run(['git', 'rev-parse', '--verify', '--quiet', 'refs/heads/gh-pages'], cwd=ROOT).returncode == 0
        if has_branch:
            git('worktree', 'add', work, 'gh-pages')
        else:
            git('worktree', 'add', '--detach', work)
            git('checkout', '--orphan', 'gh-pages', cwd=work)
        for name in os.listdir(work):
            if name == '.git':
                continue
            p = os.path.join(work, name)
            shutil.rmtree(p) if os.path.isdir(p) else os.remove(p)
        for name in os.listdir(src):
            if name in SKIP:
                continue
            s = os.path.join(src, name)
            (shutil.copytree if os.path.isdir(s) else shutil.copyfile)(s, os.path.join(work, name))
        open(os.path.join(work, '.nojekyll'), 'w').close()
        git('add', '-A', '.', cwd=work)  # this folder holds only the site, made just now
        if git('status', '--porcelain', cwd=work):
            git('commit', '-q', '-m', f'Site from {head}', cwd=work)
            print(f'gh-pages: new commit for {head}')
        else:
            print('gh-pages: no change')
        if push:
            git('push', '-q', 'origin', 'gh-pages', cwd=work)
            print('pushed gh-pages')
    finally:
        subprocess.run(['git', 'worktree', 'remove', '--force', work], cwd=ROOT)
        shutil.rmtree(tmp, ignore_errors=True)


if __name__ == '__main__':
    main(push='--no-push' not in sys.argv)
