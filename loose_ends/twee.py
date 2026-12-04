"""Read a Twee 3 file (the text form every Twine story can export) into scenes, choices and facts.

Twee 3 specification: https://github.com/iftechfoundation/twine-specs/blob/master/twee-3-specification.md
Links are not part of Twee itself (each story format reads them). We read the four common link forms:
[[Target]], [[Label->Target]], [[Target<-Label]], [[Label|Target]].

Facts, a stated subset only:
- SugarCube: <<set $x to ...>> sets x; a link inside <<if $x>> ... <</if>> or <<elseif $x>> needs x.
- Harlowe: (set: $x to ...) and (put: ... into $x) set x; a link inside the hook of (if: $x)[ ... ] or
  (else-if: $x)[ ... ] needs x.
- A condition is read only when it is one or more variables joined by "and", each alone or "is true" / "== true".
- A variable printed in the prose ($x outside any macro) is a fact the scene assumes.
Everything else is counted and reported, never dropped in silence: every other macro; a condition in another form
(its links are read as always open); an else branch (read as always open, since "not x" is not modelled); a set
to false, 0 or null (read as no change).
"""
from __future__ import annotations

import json
import re
from dataclasses import dataclass, field

SKIP_TAGS = {'script', 'stylesheet'}
SPECIAL = {'StoryTitle', 'StoryData'}
READ_SUGAR = {'set', 'if', 'elseif', 'else', '/if', 'endif'}
READ_HARLOWE = {'set', 'if', 'else-if', 'elseif', 'else', 'put'}
_COND_PART = re.compile(r'^\$([A-Za-z_]\w*)(?:\s+is\s+true|\s*==\s*true)?$')
_FALSE = re.compile(r'^\s*(false|0|null|undefined)\s*$')


@dataclass
class Choice:
    target: str
    text: str | None  # None when the link is written as [[Target]]
    needs: list[str] = field(default_factory=list)


@dataclass
class Scene:
    name: str
    tags: list[str]
    source: str
    choices: list[Choice] = field(default_factory=list)
    sets: list[str] = field(default_factory=list)
    assumes: list[str] = field(default_factory=list)
    words: int = 0

    @property
    def ending(self) -> bool:
        return 'ending' in self.tags


@dataclass
class Story:
    title: str
    start: str
    scenes: list[Scene]
    unread_macros: int
    unread_names: dict[str, int]


def _unescape(s: str) -> str:
    return re.sub(r'\\(.)', r'\1', s)


def _split_header(line: str) -> tuple[str, list[str]]:
    """'Name [tag1 tag2] {json}' -> (name, tags). Escaped brackets stay in the name."""
    body = line[2:].strip()
    name_end = len(body)
    i = 0
    while i < len(body):
        c = body[i]
        if c == '\\':
            i += 2
            continue
        if c in '[{':
            name_end = i
            break
        i += 1
    name = _unescape(body[:name_end].strip())
    rest = body[name_end:].strip()
    tags: list[str] = []
    m = re.match(r'\[((?:\\.|[^\]])*)\]', rest)
    if m:
        tags = [_unescape(t) for t in m.group(1).split()]
    return name, tags


def parse_link(inner: str) -> Choice:
    """The text between [[ and ]]."""
    if '->' in inner:
        text, target = inner.rsplit('->', 1)
    elif '<-' in inner:
        target, text = inner.split('<-', 1)
    elif '|' in inner:
        text, target = inner.split('|', 1)
    else:
        return Choice(target=inner.strip(), text=None)
    return Choice(target=target.strip(), text=text.strip())


_VAR = re.compile(r'\$([A-Za-z_][A-Za-z0-9_]*)')
_LINK = re.compile(r'\[\[(.+?)\]\]')
_SUGAR = re.compile(r'<<\s*(/?[A-Za-z][\w-]*)(.*?)>>', re.S)
_HARLOWE = re.compile(r'\(([a-z][a-z0-9-]*):')


def _harlowe_close(text: str, open_at: int) -> int:
    """Index of the ']' that closes the hook opened at open_at."""
    depth = 0
    for i in range(open_at, len(text)):
        if text[i] == '[':
            depth += 1
        elif text[i] == ']':
            depth -= 1
            if depth == 0:
                return i
    return len(text)


def read_condition(cond: str):
    """The facts a condition needs, or None when it is not in the form we read."""
    parts = re.split(r'\s+and\s+', cond.strip())
    out = []
    for part in parts:
        m = _COND_PART.match(part.strip())
        if not m:
            return None
        out.append(m.group(1))
    return out


def _count(unread: dict[str, int], name: str) -> None:
    unread[name] = unread.get(name, 0) + 1


def _sets(args: str, pattern: str, unread: dict[str, int], label: str) -> list[str]:
    out = []
    for var, value in re.findall(pattern, args):
        if _FALSE.match(value.split(';')[0].split(',')[0]):
            _count(unread, label + ' to false (read as no change)')
        else:
            out.append(var)
    return out


def read_scene(name: str, tags: list[str], source: str, unread: dict[str, int]) -> Scene:
    sc = Scene(name=name, tags=tags, source=source)
    # Spans of text that need facts: (start, end, [facts])
    spans: list[tuple[int, int, list[str]]] = []

    def cond_facts(args: str, label: str) -> list[str]:
        facts = read_condition(args)
        if facts is None:
            _count(unread, label + ' condition not read (its links read as always open)')
            return []
        return facts

    # SugarCube <<if>> ... <<elseif>> ... <<else>> ... <</if>>: each branch is a span with its own needs.
    stack: list[tuple[int, list[str]]] = []
    for m in _SUGAR.finditer(source):
        mac, args = m.group(1).lower(), m.group(2)
        if mac == 'set':
            sc.sets += _sets(args, r'\$([A-Za-z_]\w*)\s*(?:to\b|=)\s*([^;,>]*)', unread, '<<set>>')
        elif mac == 'if':
            stack.append((m.end(), cond_facts(args, '<<if>>')))
        elif mac in ('else', 'elseif') and stack:
            start, facts = stack.pop()
            spans.append((start, m.start(), facts))
            if mac == 'elseif':
                stack.append((m.end(), cond_facts(args, '<<elseif>>')))
            else:
                _count(unread, '<<else>> branch (read as always open)')
                stack.append((m.end(), []))
        elif mac in ('/if', 'endif') and stack:
            start, facts = stack.pop()
            spans.append((start, m.start(), facts))
        if mac not in READ_SUGAR:
            _count(unread, mac)
    # Harlowe (set:), (put:), (if:)[hook], (else-if:)[hook], (else:)[hook]
    for m in _HARLOWE.finditer(source):
        mac = m.group(1)
        close = source.find(')', m.end())
        args = source[m.end():close if close >= 0 else len(source)]
        if mac == 'set':
            sc.sets += _sets(args, r'\$([A-Za-z_]\w*)\s*to\b\s*([^,)]*)', unread, '(set:)')
        elif mac == 'put':
            for value, var in re.findall(r'(.*?)\binto\s+\$([A-Za-z_]\w*)', args):
                if _FALSE.match(value):
                    _count(unread, '(put:) to false (read as no change)')
                else:
                    sc.sets.append(var)
        elif mac in ('if', 'else-if', 'elseif', 'else') and close >= 0:
            j = close + 1
            while j < len(source) and source[j] == ' ':
                j += 1
            if j < len(source) and source[j] == '[' and not source.startswith('[[', j):
                if mac == 'else':
                    _count(unread, '(else:) branch (read as always open)')
                    facts = []
                else:
                    facts = cond_facts(args, '(' + mac + ':)')
                spans.append((j, _harlowe_close(source, j), facts))
        if mac not in READ_HARLOWE:
            _count(unread, '(' + mac + ':)')
    for m in _LINK.finditer(source):
        ch = parse_link(m.group(1))
        needs: list[str] = []
        for a, b, facts in spans:
            if a <= m.start() < b:
                needs += [f for f in facts if f not in needs]
        ch.needs = needs
        sc.choices.append(ch)
    # Prose: drop macros and links, then printed variables are assumed facts.
    prose = _SUGAR.sub(' ', source)
    prose = re.sub(r'\([a-z][a-z0-9-]*:[^)]*\)', ' ', prose)
    prose_no_links = _LINK.sub(' ', prose)
    for v in _VAR.findall(prose_no_links):
        if v not in sc.assumes:
            sc.assumes.append(v)
    sc.sets = list(dict.fromkeys(sc.sets))
    sc.words = len(re.findall(r"[A-Za-z0-9']+", _VAR.sub('', prose_no_links)))
    return sc


def parse(text: str) -> Story:
    text = text.replace('\r\n', '\n').lstrip('\ufeff')
    blocks: list[tuple[str, list[str], list[str]]] = []
    for line in text.split('\n'):
        if line.startswith('::'):
            name, tags = _split_header(line)
            blocks.append((name, tags, []))
        elif blocks:
            blocks[-1][2].append(line)
    title, data = 'Untitled', {}
    unread: dict[str, int] = {}
    scenes: list[Scene] = []
    for name, tags, lines in blocks:
        body = '\n'.join(lines).strip('\n')
        if name == 'StoryTitle':
            title = body.strip()
        elif name == 'StoryData':
            try:
                data = json.loads(body)
            except json.JSONDecodeError:
                data = {}
        elif SKIP_TAGS & set(tags):
            continue
        else:
            scenes.append(read_scene(name, tags, body, unread))
    names = {s.name for s in scenes}
    start = data.get('start') or ('Start' if 'Start' in names else (scenes[0].name if scenes else ''))
    return Story(title=title, start=start, scenes=scenes, unread_macros=sum(unread.values()), unread_names=unread)
