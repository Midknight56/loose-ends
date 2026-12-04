"""Read a Twee 3 file (the text form every Twine story can export) into scenes, choices and facts.

Twee 3 specification: https://github.com/iftechfoundation/twine-specs/blob/master/twee-3-specification.md
Links are not part of Twee itself (each story format reads them). We read the four common link forms:
[[Target]], [[Label->Target]], [[Target<-Label]], [[Label|Target]].

Facts, a stated subset only:
- SugarCube: <<set $x to ...>> sets x. <<if>>, <<elseif>> and <<else>> are read in order: a branch needs its own
  condition, and that every earlier branch of the same <<if>> was false. A link or a <<set>> inside a branch keeps
  that condition, so a fact set inside <<if $a>> is set only for a reader who holds a.
- Harlowe: (set: $x to ...) and (put: ... into $x) set x. (if:)[ ], (else-if:)[ ] and (else:)[ ] are read the same
  way, when each hook follows the one before it.
- A condition is read only when it is one or more variables joined by "and", each alone or "is true" / "== true".
  "Earlier branch false" is read only when that earlier condition is one variable.
- A variable printed in the prose ($x outside any macro) is a fact the scene assumes.
Everything else is listed by name for the passage it sits in, never dropped in silence: every other macro; a
condition in another form (its links are read as always open); a branch after a condition with "and" or an unread
condition; a set to false, 0 or null (read as no change); a set or put in another form. A story with any of these is
checked only in part, and the CLI and the page say so.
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
_FALSE = re.compile(r"""^\s*(false|null|undefined|-?0+(\.0+)?|""|'')\s*$""")
# The values that set a fact: true, a non-zero number, a non-empty string. Anything else is computed (not read).
_TRUE = re.compile(r"""^\s*(true|-?\d+(\.\d+)?|"[^"]+"|'[^']+')\s*$""")
CHAINED = 'under a condition on a fact set by another condition in the same passage (read against the facts held on arrival)'


@dataclass
class Choice:
    target: str
    text: str | None  # None when the link is written as [[Target]]
    needs: list[str] = field(default_factory=list)
    blocks: list[str] = field(default_factory=list)  # facts the reader must NOT hold


@dataclass
class SetFact:
    name: str
    needs: list[str] = field(default_factory=list)
    blocks: list[str] = field(default_factory=list)


@dataclass
class Printed:
    """A fact printed in the prose, and the condition under which that line shows."""
    name: str
    needs: list[str] = field(default_factory=list)
    blocks: list[str] = field(default_factory=list)


@dataclass
class Scene:
    name: str
    tags: list[str]
    source: str
    choices: list[Choice] = field(default_factory=list)
    sets: list[SetFact] = field(default_factory=list)
    assumes: list[Printed] = field(default_factory=list)
    words: int = 0
    unread: dict[str, int] = field(default_factory=dict)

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


_SUGAR_SET = re.compile(r'^\s*\$([A-Za-z_]\w*)\s*(?:to\b|=(?!=))\s*(.+?)\s*$', re.S)
_HARLOWE_SET = re.compile(r'^\s*\$([A-Za-z_]\w*)\s+to\b\s*(.+?)\s*$', re.S)
_HARLOWE_PUT = re.compile(r'^\s*(.+?)\s+into\s+\$([A-Za-z_]\w*)\s*$', re.S)


def _set_vars(args: str, pattern, label: str, unread: dict[str, int], put: bool = False) -> list[str]:
    """The facts one set macro turns on. Every piece in another form is counted, never skipped in silence."""
    out = []
    for piece in re.split(r'[,;]', args):
        if not piece.strip():
            continue
        m = pattern.match(piece)
        if not m:
            _count(unread, label + ' in a form not read')
            continue
        value, var = (m.group(1), m.group(2)) if put else (m.group(2), m.group(1))
        if _FALSE.match(value):
            _count(unread, label + ' to false (read as no change)')
        elif _TRUE.match(value):
            out.append(var)
        else:
            _count(unread, label + ' to a computed value (read as no change)')
    return out


def _branch(chain: list, cond, label: str, unread: dict[str, int]) -> tuple[list[str], list[str]]:
    """needs and blocks of one branch: its own condition, and every earlier branch of the chain false."""
    blocks: list[str] = []
    for p in chain:
        if p is None:
            continue  # that condition was not read, and is already counted
        if len(p) == 1:
            if p[0] not in blocks:
                blocks.append(p[0])
        elif len(p) > 1:
            _count(unread, label + ' after a condition with "and" (read as if the earlier branch were false)')
    return list(cond or []), blocks


def read_scene(name: str, tags: list[str], source: str, unread: dict[str, int]) -> Scene:
    sc = Scene(name=name, tags=tags, source=source)
    mine: dict[str, int] = {}
    # Spans of text with a condition: (start, end, needs, blocks)
    spans: list[tuple[int, int, list[str], list[str]]] = []
    sets_at: list[tuple[int, str, str]] = []  # (position, fact, label)

    def cond_facts(args: str, label: str):
        facts = read_condition(args)
        if facts is None:
            _count(mine, label + ' condition not read (its links read as always open)')
        return facts

    # SugarCube <<if>> ... <<elseif>> ... <<else>> ... <</if>>, read in order.
    stack: list[dict] = []
    for m in _SUGAR.finditer(source):
        mac, args = m.group(1).lower(), m.group(2)
        if mac == 'set':
            sets_at += [(m.start(), v, '<<set>>') for v in _set_vars(args, _SUGAR_SET, '<<set>>', mine)]
        elif mac == 'if':
            c = cond_facts(args, '<<if>>')
            stack.append({'start': m.end(), 'needs': list(c or []), 'blocks': [], 'chain': [c]})
        elif mac in ('else', 'elseif') and stack:
            fr = stack.pop()
            spans.append((fr['start'], m.start(), fr['needs'], fr['blocks']))
            c = cond_facts(args, '<<elseif>>') if mac == 'elseif' else []
            needs, blocks = _branch(fr['chain'], c, '<<' + mac + '>>', mine)
            stack.append({'start': m.end(), 'needs': needs, 'blocks': blocks, 'chain': fr['chain'] + [c]})
        elif mac in ('/if', 'endif') and stack:
            fr = stack.pop()
            spans.append((fr['start'], m.start(), fr['needs'], fr['blocks']))
        if mac not in READ_SUGAR:
            _count(mine, mac)
    for fr in stack:
        spans.append((fr['start'], len(source), fr['needs'], fr['blocks']))
    # Harlowe (set:), (put:), (if:)[hook], (else-if:)[hook], (else:)[hook]
    hooks: dict[int, list] = {}  # index of a conditional hook's closing ']' -> its chain
    for m in _HARLOWE.finditer(source):
        mac = m.group(1)
        close = source.find(')', m.end())
        args = source[m.end():close if close >= 0 else len(source)]
        if mac == 'set':
            sets_at += [(m.start(), v, '(set:)') for v in _set_vars(args, _HARLOWE_SET, '(set:)', mine)]
        elif mac == 'put':
            sets_at += [(m.start(), v, '(put:)') for v in _set_vars(args, _HARLOWE_PUT, '(put:)', mine, put=True)]
        elif mac in ('if', 'else-if', 'elseif', 'else') and close >= 0:
            j = close + 1
            while j < len(source) and source[j] == ' ':
                j += 1
            if j < len(source) and source[j] == '[' and not source.startswith('[[', j):
                end = _harlowe_close(source, j)
                if mac == 'if':
                    c = cond_facts(args, '(if:)')
                    needs, blocks, chain = list(c or []), [], [c]
                else:
                    c = cond_facts(args, '(' + mac + ':)') if mac != 'else' else []
                    k = m.start() - 1
                    while k >= 0 and source[k].isspace():
                        k -= 1
                    prev = hooks.get(k)
                    if prev is None:
                        _count(mine, '(' + mac + ':) not right after an (if:) hook (read as always open)')
                        needs, blocks, chain = list(c or []), [], [c]
                    else:
                        needs, blocks = _branch(prev, c, '(' + mac + ':)', mine)
                        chain = prev + [c]
                hooks[end] = chain
                spans.append((j, end, needs, blocks))
            else:
                _count(mine, '(' + mac + ':) with no hook right after it (read as no condition)')
        elif mac in ('if', 'else-if', 'elseif', 'else'):
            _count(mine, '(' + mac + ':) with no hook right after it (read as no condition)')
        if mac not in READ_HARLOWE:
            _count(mine, '(' + mac + ':)')

    def cond_at(pos: int) -> tuple[list[str], list[str]]:
        needs: list[str] = []
        blocks: list[str] = []
        for a, b, n, bl in spans:
            if a <= pos < b:
                needs += [f for f in n if f not in needs]
                blocks += [f for f in bl if f not in blocks]
        return needs, blocks

    for m in _LINK.finditer(source):
        ch = parse_link(m.group(1))
        ch.needs, ch.blocks = cond_at(m.start())
        sc.choices.append(ch)
    labels = []
    seen = set()
    for pos, var, label in sets_at:
        needs, blocks = cond_at(pos)
        key = (var, tuple(needs), tuple(blocks))
        if key not in seen:
            seen.add(key)
            sc.sets.append(SetFact(var, needs, blocks))
            labels.append(label)
    # One rule everywhere: a set's condition is read against the facts held on arrival plus the passage's plain
    # sets. A condition on a fact that another conditional set of this passage sets is read that way, and listed.
    by_cond = {x.name for x in sc.sets if x.needs or x.blocks}
    for x, label in zip(sc.sets, labels):
        if set(x.needs + x.blocks) & (by_cond - {x.name}):
            _count(mine, label + ' ' + CHAINED)
    # Prose: blank out macros and links (same length, so positions stay), then each printed variable is a fact
    # the scene uses, under the condition of the line it sits in.
    blank = lambda m: ' ' * len(m.group(0))
    prose = _SUGAR.sub(blank, source)
    prose = re.sub(r'\([a-z][a-z0-9-]*:[^)]*\)', blank, prose)
    prose_no_links = _LINK.sub(blank, prose)
    for m in _VAR.finditer(prose_no_links):
        needs, blocks = cond_at(m.start())
        pr = Printed(m.group(1), needs, blocks)
        if pr not in sc.assumes:
            sc.assumes.append(pr)
    sc.words = len(re.findall(r"[A-Za-z0-9']+", _VAR.sub('', prose_no_links)))
    sc.unread = mine
    for k, v in mine.items():
        unread[k] = unread.get(k, 0) + v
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
