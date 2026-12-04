// Read a Twee 3 file in the browser, the same way as loose_ends/twee.py, and turn it into a Cypher script for the
// Relate engine. tests/test_twee_js.py checks that both readers give the same rows on every fixture and the demo.
// Twee 3 specification: https://github.com/iftechfoundation/twine-specs/blob/master/twee-3-specification.md

const SKIP_TAGS = new Set(['script', 'stylesheet']);
const READ_SUGAR = new Set(['set', 'if', 'elseif', 'else', '/if', 'endif']);
const READ_HARLOWE = new Set(['set', 'if', 'else-if', 'elseif', 'else', 'put']);
const COND_PART = /^\$([A-Za-z_]\w*)(?:\s+is\s+true|\s*==\s*true)?$/;
const FALSE = /^\s*(false|null|undefined|-?0+(\.0+)?|""|'')\s*$/;
// The values that set a fact: true, a non-zero number, a non-empty string. Anything else is computed (not read).
const TRUE = /^\s*(true|-?\d+(\.\d+)?|"[^"]+"|'[^']+')\s*$/;
const CHAINED = 'under a condition on a fact set by another condition in the same passage (read against the facts held on arrival)';
const VAR = /\$([A-Za-z_][A-Za-z0-9_]*)/g;
const LINK = /\[\[(.+?)\]\]/g;
const SUGAR = /<<\s*(\/?[A-Za-z][\w-]*)([\s\S]*?)>>/g;
const HARLOWE = /\(([a-z][a-z0-9-]*):/g;

const unescape = (s) => s.replace(/\\(.)/g, '$1');

function splitHeader(line) {
  const body = line.slice(2).trim();
  let nameEnd = body.length;
  for (let i = 0; i < body.length; i++) {
    const c = body[i];
    if (c === '\\') { i++; continue; }
    if (c === '[' || c === '{') { nameEnd = i; break; }
  }
  const name = unescape(body.slice(0, nameEnd).trim());
  const rest = body.slice(nameEnd).trim();
  const m = rest.match(/^\[((?:\\.|[^\]])*)\]/);
  const tags = m ? m[1].split(/\s+/).filter(Boolean).map(unescape) : [];
  return [name, tags];
}

export function parseLink(inner) {
  let text, target;
  if (inner.includes('->')) { const i = inner.lastIndexOf('->'); text = inner.slice(0, i); target = inner.slice(i + 2); }
  else if (inner.includes('<-')) { const i = inner.indexOf('<-'); target = inner.slice(0, i); text = inner.slice(i + 2); }
  else if (inner.includes('|')) { const i = inner.indexOf('|'); text = inner.slice(0, i); target = inner.slice(i + 1); }
  else return { target: inner.trim(), text: null, needs: [], blocks: [] };
  return { target: target.trim(), text: text.trim(), needs: [], blocks: [] };
}

function harloweClose(text, openAt) {
  let depth = 0;
  for (let i = openAt; i < text.length; i++) {
    if (text[i] === '[') depth++;
    else if (text[i] === ']') { depth--; if (depth === 0) return i; }
  }
  return text.length;
}

export function readCondition(cond) {
  const out = [];
  for (const part of cond.trim().split(/\s+and\s+/)) {
    const m = part.trim().match(COND_PART);
    if (!m) return null;
    out.push(m[1]);
  }
  return out;
}

const count = (unread, name) => { unread[name] = (unread[name] || 0) + 1; };

const SUGAR_SET = /^\s*\$([A-Za-z_]\w*)\s*(?:to\b|=(?!=))\s*([\s\S]+?)\s*$/;
const HARLOWE_SET = /^\s*\$([A-Za-z_]\w*)\s+to\b\s*([\s\S]+?)\s*$/;
const HARLOWE_PUT = /^\s*([\s\S]+?)\s+into\s+\$([A-Za-z_]\w*)\s*$/;

// The facts one set macro turns on. Every piece in another form is counted, never skipped in silence.
function setVars(args, pattern, label, unread, put = false) {
  const out = [];
  for (const piece of args.split(/[,;]/)) {
    if (!piece.trim()) continue;
    const m = piece.match(pattern);
    if (!m) { count(unread, label + ' in a form not read'); continue; }
    const [value, v] = put ? [m[1], m[2]] : [m[2], m[1]];
    if (FALSE.test(value)) count(unread, label + ' to false (read as no change)');
    else if (TRUE.test(value)) out.push(v);
    else count(unread, label + ' to a computed value (read as no change)');
  }
  return out;
}

// needs and blocks of one branch: its own condition, and every earlier branch of the chain false.
function branch(chain, cond, label, unread) {
  const blocks = [];
  for (const p of chain) {
    if (p === null) continue;
    if (p.length === 1) { if (!blocks.includes(p[0])) blocks.push(p[0]); }
    else if (p.length > 1) count(unread, label + ' after a condition with "and" (read as if the earlier branch were false)');
  }
  return [[...(cond || [])], blocks];
}

const wordCount = (s) => (s.match(/[A-Za-z0-9']+/g) || []).length;

function readScene(name, tags, source, unread) {
  const sc = { name, tags, source, choices: [], sets: [], assumes: [], words: 0, unread: {} };
  const mine = {};
  const spans = []; // [start, end, needs, blocks]
  const setsAt = []; // [pos, fact, label]
  const condFacts = (args, label) => {
    const facts = readCondition(args);
    if (facts === null) count(mine, label + ' condition not read (its links read as always open)');
    return facts;
  };
  const stack = [];
  for (const m of source.matchAll(SUGAR)) {
    const mac = m[1].toLowerCase();
    const args = m[2];
    const end = m.index + m[0].length;
    if (mac === 'set') for (const v of setVars(args, SUGAR_SET, '<<set>>', mine)) setsAt.push([m.index, v, '<<set>>']);
    else if (mac === 'if') {
      const c = condFacts(args, '<<if>>');
      stack.push({ start: end, needs: [...(c || [])], blocks: [], chain: [c] });
    } else if ((mac === 'else' || mac === 'elseif') && stack.length) {
      const fr = stack.pop();
      spans.push([fr.start, m.index, fr.needs, fr.blocks]);
      const c = mac === 'elseif' ? condFacts(args, '<<elseif>>') : [];
      const [needs, blocks] = branch(fr.chain, c, '<<' + mac + '>>', mine);
      stack.push({ start: end, needs, blocks, chain: [...fr.chain, c] });
    } else if ((mac === '/if' || mac === 'endif') && stack.length) {
      const fr = stack.pop();
      spans.push([fr.start, m.index, fr.needs, fr.blocks]);
    }
    if (!READ_SUGAR.has(mac)) count(mine, mac);
  }
  for (const fr of stack) spans.push([fr.start, source.length, fr.needs, fr.blocks]);
  const hooks = new Map(); // index of a conditional hook's closing ']' -> its chain
  for (const m of source.matchAll(HARLOWE)) {
    const mac = m[1];
    const after = m.index + m[0].length;
    const close = source.indexOf(')', after);
    const args = source.slice(after, close >= 0 ? close : source.length);
    if (mac === 'set') for (const v of setVars(args, HARLOWE_SET, '(set:)', mine)) setsAt.push([m.index, v, '(set:)']);
    else if (mac === 'put') for (const v of setVars(args, HARLOWE_PUT, '(put:)', mine, true)) setsAt.push([m.index, v, '(put:)']);
    else if (['if', 'else-if', 'elseif', 'else'].includes(mac) && close >= 0) {
      let j = close + 1;
      while (j < source.length && source[j] === ' ') j++;
      if (j < source.length && source[j] === '[' && !source.startsWith('[[', j)) {
        const end = harloweClose(source, j);
        let needs, blocks, chain;
        if (mac === 'if') {
          const c = condFacts(args, '(if:)');
          needs = [...(c || [])]; blocks = []; chain = [c];
        } else {
          const c = mac !== 'else' ? condFacts(args, '(' + mac + ':)') : [];
          let k = m.index - 1;
          while (k >= 0 && /\s/.test(source[k])) k--;
          const prev = hooks.get(k);
          if (prev === undefined) {
            count(mine, '(' + mac + ':) not right after an (if:) hook (read as always open)');
            needs = [...(c || [])]; blocks = []; chain = [c];
          } else {
            [needs, blocks] = branch(prev, c, '(' + mac + ':)', mine);
            chain = [...prev, c];
          }
        }
        hooks.set(end, chain);
        spans.push([j, end, needs, blocks]);
      } else count(mine, '(' + mac + ':) with no hook right after it (read as no condition)');
    } else if (['if', 'else-if', 'elseif', 'else'].includes(mac)) count(mine, '(' + mac + ':) with no hook right after it (read as no condition)');
    if (!READ_HARLOWE.has(mac)) count(mine, '(' + mac + ':)');
  }
  const condAt = (pos) => {
    const needs = [], blocks = [];
    for (const [a, b, n, bl] of spans) {
      if (a <= pos && pos < b) {
        for (const f of n) if (!needs.includes(f)) needs.push(f);
        for (const f of bl) if (!blocks.includes(f)) blocks.push(f);
      }
    }
    return [needs, blocks];
  };
  for (const m of source.matchAll(LINK)) {
    const ch = parseLink(m[1]);
    [ch.needs, ch.blocks] = condAt(m.index);
    sc.choices.push(ch);
  }
  const seen = new Set();
  const labels = [];
  for (const [pos, v, label] of setsAt) {
    const [needs, blocks] = condAt(pos);
    const key = JSON.stringify([v, needs, blocks]);
    if (!seen.has(key)) { seen.add(key); sc.sets.push({ name: v, needs, blocks }); labels.push(label); }
  }
  // One rule everywhere: a set's condition is read against the facts held on arrival plus the passage's plain
  // sets. A condition on a fact that another conditional set of this passage sets is read that way, and listed.
  const byCond = new Set(sc.sets.filter((x) => x.needs.length || x.blocks.length).map((x) => x.name));
  sc.sets.forEach((x, i) => {
    if ([...x.needs, ...x.blocks].some((f) => f !== x.name && byCond.has(f))) count(mine, labels[i] + ' ' + CHAINED);
  });
  // Prose: blank out macros and links (same length, so positions stay), then each printed variable is a fact the
  // scene uses, under the condition of the line it sits in.
  const blank = (m) => ' '.repeat(m.length);
  let prose = source.replace(SUGAR, blank);
  prose = prose.replace(/\([a-z][a-z0-9-]*:[^)]*\)/g, blank);
  const noLinks = prose.replace(LINK, blank);
  const printed = new Set();
  for (const m of noLinks.matchAll(VAR)) {
    const [needs, blocks] = condAt(m.index);
    const key = JSON.stringify([m[1], needs, blocks]);
    if (!printed.has(key)) { printed.add(key); sc.assumes.push({ name: m[1], needs, blocks }); }
  }
  sc.words = wordCount(noLinks.replace(VAR, ''));
  sc.unread = mine;
  sc.spans = spans;
  for (const [k, v] of Object.entries(mine)) unread[k] = (unread[k] || 0) + v;
  return sc;
}

export function parse(text) {
  text = text.replace(/\r\n/g, '\n').replace(/^﻿/, '');
  const blocks = [];
  for (const line of text.split('\n')) {
    if (line.startsWith('::')) { const [name, tags] = splitHeader(line); blocks.push([name, tags, []]); }
    else if (blocks.length) blocks[blocks.length - 1][2].push(line);
  }
  let title = 'Untitled';
  let data = {};
  const unread = {};
  const scenes = [];
  for (const [name, tags, lines] of blocks) {
    const body = lines.join('\n').replace(/^\n+|\n+$/g, '');
    if (name === 'StoryTitle') title = body.trim();
    else if (name === 'StoryData') { try { data = JSON.parse(body); } catch { data = {}; } }
    else if (tags.some((t) => SKIP_TAGS.has(t))) continue;
    else scenes.push(readScene(name, tags, body, unread));
  }
  const names = new Set(scenes.map((s) => s.name));
  const start = data.start || (names.has('Start') ? 'Start' : (scenes.length ? scenes[0].name : ''));
  const total = Object.values(unread).reduce((a, b) => a + b, 0);
  return { title, start, scenes, unreadMacros: total, unreadNames: unread };
}

// The spans of a passage that sit inside a condition: [start, end, needs, blocks]. The page's reader uses them to
// show only the lines a reader with these facts would see.
export const conditionSpans = (source) => readScene('', [], source, {}).spans;

export function titleOf(name) {
  const t = name.replace(/[-_]+/g, ' ').trim();
  return t.slice(0, 1).toUpperCase() + t.slice(1);
}

// The same rows as loose_ends/graph.py story_rows.
export function storyRows(story) {
  const names = new Set(story.scenes.map((s) => s.name));
  const scenes = [], sets = [], assumes = [], links = [], bare = [];
  const facts = new Set();
  for (const s of story.scenes) {
    const row = { name: s.name, title: titleOf(s.name), body: s.source, words: s.words };
    if (s.name === story.start) row.start = true;
    if (s.tags.includes('ending')) row.ending = true;
    const extra = s.tags.filter((t) => t !== 'ending');
    if (extra.length) row.tags = extra;
    if (Object.keys(s.unread).length) row.unread = Object.keys(s.unread).sort();
    scenes.push(row);
    for (const st of s.sets) {
      facts.add(st.name);
      [...st.needs, ...st.blocks].forEach((f) => facts.add(f));
      const p = {};
      if (st.needs.length) p.needs = st.needs;
      if (st.blocks.length) p.blocks = st.blocks;
      sets.push({ s: s.name, f: st.name, p });
    }
    for (const a of s.assumes) {
      facts.add(a.name);
      [...a.needs, ...a.blocks].forEach((f) => facts.add(f));
      const p = {};
      if (a.needs.length) p.needs = a.needs;
      if (a.blocks.length) p.blocks = a.blocks;
      assumes.push({ s: s.name, f: a.name, p });
    }
    for (const c of s.choices) {
      [...c.needs, ...c.blocks].forEach((f) => facts.add(f));
      if (c.text === null && !c.needs.length && !c.blocks.length) bare.push({ a: s.name, b: c.target });
      else {
        const p = { choice: c.text !== null ? c.text : titleOf(c.target) };
        if (c.needs.length) p.needs = c.needs;
        if (c.blocks.length) p.blocks = c.blocks;
        links.push({ a: s.name, b: c.target, p });
      }
    }
  }
  const missing = [...new Set([...links, ...bare].map((r) => r.b))].filter((b) => !names.has(b)).sort();
  return { scenes, facts: [...facts].sort(), sets, assumes, links, bare, missing };
}

function lit(v) {
  if (v === null || v === undefined) return 'null';
  if (typeof v === 'boolean') return v ? 'true' : 'false';
  if (typeof v === 'number') return String(v);
  if (typeof v === 'string') {
    return "'" + v.replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\n/g, '\\n').replace(/\r/g, '').replace(/\t/g, '\\t') + "'";
  }
  if (Array.isArray(v)) return '[' + v.map(lit).join(', ') + ']';
  return '{' + Object.keys(v).sort().map((k) => '`' + k + '`: ' + lit(v[k])).join(', ') + '}';
}

const SCHEMA = [
  'CREATE CONSTRAINT scene_name IF NOT EXISTS FOR (s:Scene) REQUIRE s.name IS UNIQUE',
  'CREATE CONSTRAINT fact_name IF NOT EXISTS FOR (f:Fact) REQUIRE f.name IS UNIQUE',
  'CREATE FULLTEXT INDEX scene_text IF NOT EXISTS FOR (s:Scene) ON EACH [s.title, s.body]',
];

// A Cypher script with the same write statements as loose_ends/graph.py write_story, one per line.
export function seedScript(rows) {
  const out = ['// A story read in the browser by twee.js.', ...SCHEMA.map((q) => q + ';')];
  if (rows.scenes.length) out.push(`UNWIND ${lit(rows.scenes)} AS r CREATE (n:Scene) SET n = r;`);
  if (rows.missing.length) out.push(`UNWIND ${lit(rows.missing)} AS name CREATE (:Scene {name: name});`);
  if (rows.facts.length) out.push(`UNWIND ${lit(rows.facts)} AS name CREATE (:Fact {name: name});`);
  if (rows.sets.length) out.push(`UNWIND ${lit(rows.sets)} AS r MATCH (s:Scene {name: r.s}) MATCH (f:Fact {name: r.f}) CREATE (s)-[x:SETS]->(f) SET x = r.p;`);
  if (rows.assumes.length) out.push(`UNWIND ${lit(rows.assumes)} AS r MATCH (s:Scene {name: r.s}) MATCH (f:Fact {name: r.f}) CREATE (s)-[x:ASSUMES]->(f) SET x = r.p;`);
  if (rows.links.length) out.push(`UNWIND ${lit(rows.links)} AS r MATCH (a:Scene {name: r.a}) MATCH (b:Scene {name: r.b}) CREATE (a)-[x:LEADS_TO]->(b) SET x = r.p;`);
  if (rows.bare.length) out.push(`UNWIND ${lit(rows.bare)} AS r MATCH (a:Scene {name: r.a}) MATCH (b:Scene {name: r.b}) CREATE (a)-[:LEADS_TO]->(b);`);
  return out.join('\n') + '\n';
}
