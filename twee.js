// Read a Twee 3 file in the browser, the same way as loose_ends/twee.py, and turn it into a Cypher script for the
// Relate engine. tests/test_twee_js.py checks that both readers give the same rows on every fixture and the demo.
// Twee 3 specification: https://github.com/iftechfoundation/twine-specs/blob/master/twee-3-specification.md

const SKIP_TAGS = new Set(['script', 'stylesheet']);
const READ_SUGAR = new Set(['set', 'if', 'elseif', 'else', '/if', 'endif']);
const READ_HARLOWE = new Set(['set', 'if', 'else-if', 'elseif', 'else', 'put']);
const COND_PART = /^\$([A-Za-z_]\w*)(?:\s+is\s+true|\s*==\s*true)?$/;
const FALSE = /^\s*(false|0|null|undefined)\s*$/;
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
  else return { target: inner.trim(), text: null, needs: [] };
  return { target: target.trim(), text: text.trim(), needs: [] };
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

function setsOf(args, pattern, unread, label) {
  const out = [];
  for (const m of args.matchAll(pattern)) {
    if (FALSE.test(m[2].split(';')[0].split(',')[0])) count(unread, label + ' to false (read as no change)');
    else out.push(m[1]);
  }
  return out;
}

const uniq = (xs) => [...new Set(xs)];
const wordCount = (s) => (s.match(/[A-Za-z0-9']+/g) || []).length;

function readScene(name, tags, source, unread) {
  const sc = { name, tags, source, choices: [], sets: [], assumes: [], words: 0 };
  const spans = [];
  const condFacts = (args, label) => {
    const facts = readCondition(args);
    if (facts === null) { count(unread, label + ' condition not read (its links read as always open)'); return []; }
    return facts;
  };
  const stack = [];
  for (const m of source.matchAll(SUGAR)) {
    const mac = m[1].toLowerCase();
    const args = m[2];
    const end = m.index + m[0].length;
    if (mac === 'set') sc.sets.push(...setsOf(args, /\$([A-Za-z_]\w*)\s*(?:to\b|=)\s*([^;,>]*)/g, unread, '<<set>>'));
    else if (mac === 'if') stack.push([end, condFacts(args, '<<if>>')]);
    else if ((mac === 'else' || mac === 'elseif') && stack.length) {
      const [start, facts] = stack.pop();
      spans.push([start, m.index, facts]);
      if (mac === 'elseif') stack.push([end, condFacts(args, '<<elseif>>')]);
      else { count(unread, '<<else>> branch (read as always open)'); stack.push([end, []]); }
    } else if ((mac === '/if' || mac === 'endif') && stack.length) {
      const [start, facts] = stack.pop();
      spans.push([start, m.index, facts]);
    }
    if (!READ_SUGAR.has(mac)) count(unread, mac);
  }
  for (const m of source.matchAll(HARLOWE)) {
    const mac = m[1];
    const after = m.index + m[0].length;
    const close = source.indexOf(')', after);
    const args = source.slice(after, close >= 0 ? close : source.length);
    if (mac === 'set') sc.sets.push(...setsOf(args, /\$([A-Za-z_]\w*)\s*to\b\s*([^,)]*)/g, unread, '(set:)'));
    else if (mac === 'put') {
      for (const p of args.matchAll(/(.*?)\binto\s+\$([A-Za-z_]\w*)/g)) {
        if (FALSE.test(p[1])) count(unread, '(put:) to false (read as no change)');
        else sc.sets.push(p[2]);
      }
    } else if (['if', 'else-if', 'elseif', 'else'].includes(mac) && close >= 0) {
      let j = close + 1;
      while (j < source.length && source[j] === ' ') j++;
      if (j < source.length && source[j] === '[' && !source.startsWith('[[', j)) {
        let facts;
        if (mac === 'else') { count(unread, '(else:) branch (read as always open)'); facts = []; }
        else facts = condFacts(args, '(' + mac + ':)');
        spans.push([j, harloweClose(source, j), facts]);
      }
    }
    if (!READ_HARLOWE.has(mac)) count(unread, '(' + mac + ':)');
  }
  for (const m of source.matchAll(LINK)) {
    const ch = parseLink(m[1]);
    for (const [a, b, facts] of spans) if (a <= m.index && m.index < b) for (const f of facts) if (!ch.needs.includes(f)) ch.needs.push(f);
    sc.choices.push(ch);
  }
  let prose = source.replace(SUGAR, ' ');
  prose = prose.replace(/\([a-z][a-z0-9-]*:[^)]*\)/g, ' ');
  const noLinks = prose.replace(LINK, ' ');
  for (const m of noLinks.matchAll(VAR)) if (!sc.assumes.includes(m[1])) sc.assumes.push(m[1]);
  sc.sets = uniq(sc.sets);
  sc.words = wordCount(noLinks.replace(VAR, ''));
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
    scenes.push(row);
    for (const f of s.sets) { facts.add(f); sets.push({ s: s.name, f }); }
    for (const f of s.assumes) { facts.add(f); assumes.push({ s: s.name, f }); }
    for (const c of s.choices) {
      c.needs.forEach((f) => facts.add(f));
      if (c.text === null && !c.needs.length) bare.push({ a: s.name, b: c.target });
      else {
        const p = { choice: c.text !== null ? c.text : titleOf(c.target) };
        if (c.needs.length) p.needs = c.needs;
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
  if (rows.sets.length) out.push(`UNWIND ${lit(rows.sets)} AS r MATCH (s:Scene {name: r.s}) MATCH (f:Fact {name: r.f}) CREATE (s)-[:SETS]->(f);`);
  if (rows.assumes.length) out.push(`UNWIND ${lit(rows.assumes)} AS r MATCH (s:Scene {name: r.s}) MATCH (f:Fact {name: r.f}) CREATE (s)-[:ASSUMES]->(f);`);
  if (rows.links.length) out.push(`UNWIND ${lit(rows.links)} AS r MATCH (a:Scene {name: r.a}) MATCH (b:Scene {name: r.b}) CREATE (a)-[x:LEADS_TO]->(b) SET x = r.p;`);
  if (rows.bare.length) out.push(`UNWIND ${lit(rows.bare)} AS r MATCH (a:Scene {name: r.a}) MATCH (b:Scene {name: r.b}) CREATE (a)-[:LEADS_TO]->(b);`);
  return out.join('\n') + '\n';
}
