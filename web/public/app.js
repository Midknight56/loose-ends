// Loose Ends try-it page. Every question to the graph is a file in queries/, run by the Relate engine in worker.js.

import { parse, storyRows, seedScript, conditionSpans } from './twee.js';

const params = new URLSearchParams(location.search);
if (['chart', 'night', 'storm'].includes(params.get('palette'))) document.documentElement.dataset.palette = params.get('palette');

const $ = (id) => document.getElementById(id);
const el = (tag, attrs = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') e.className = v;
    else if (k === 'text') e.textContent = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v);
  }
  for (const k of kids) if (k != null) e.append(k);
  return e;
};
const SVGNS = 'http://www.w3.org/2000/svg';
const svgEl = (tag, attrs = {}) => {
  const e = document.createElementNS(SVGNS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  return e;
};

// The play walk runs before every check that reads reader states (queries 60 to 64).
const PLAY = ['60-play-start', '61-play-step', '62-play-advance', '63-play-mark-can-end', '64-play-spread-can-end'];
const KIND = {
  unreachable: { label: 'Unreachable scene', glyph: '⊘', files: ['20-unreachable'] },
  locked_out: { label: 'Locked out: no reader can enter', glyph: '⊠', play: true, files: ['27-locked-out'] },
  trap: { label: 'Trap: no way to any ending', glyph: '↻', play: true, files: ['21-traps', '30-route'] },
  stuck_visit: { label: 'Stuck visit: this reader can no longer reach an ending', glyph: '⤵', play: true, files: ['28-stuck-visits', '37-route-to-state'] },
  dead_stop: { label: 'Dead stop: no choice, not an ending', glyph: '■', play: true, files: ['22-dead-stops', '30-route'] },
  broken_link: { label: 'Broken link: scene never written', glyph: '✂', play: true, files: ['23-broken-links', '30-route'] },
  fact_never_set: { label: 'Fact needed but never set', glyph: '?', files: ['24-facts-never-set'] },
  fact_skipped: { label: 'Fact used, but a reader can arrive without it', glyph: '↷', play: true, files: ['25-assumed-facts', '37-route-to-state'] },
  gate_lock: { label: 'Gate locks the reader in', glyph: '#', play: true, files: ['26-gates', '37-route-to-state'] },
};

const dollars = (xs) => xs.map((x) => '$' + x).join(', ');
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

// The same sentences as loose_ends/checks.py detail().
function detail(f) {
  switch (f.kind) {
    case 'unreachable': return 'No chain of choices from the start leads here.';
    case 'locked_out': return f.needs && f.needs.length
      ? `Every way in needs ${dollars(f.needs)}, and no reader can hold it by then.`
      : 'Every way in comes through scenes no reader can enter.';
    case 'trap': return 'A reader can get here, but on every visit no way on leads to any ending.';
    case 'dead_stop': return 'No choice here, and it is not an ending: the reader is stuck.';
    case 'broken_link': return `Chosen from ${f.from.join(', ')}, but this scene was never written.`;
    case 'fact_never_set': return `Used at ${[...f.needed_at, ...f.assumed_at].join(', ')}, but no scene sets it.`;
    case 'fact_skipped': return `A line this reader sees uses $${f.fact}, but the reader arrives without it. Set at: ${f.set_by.join(', ')}.`;
    case 'stuck_visit': return `A reader who arrives holding ${f.held.length ? dollars(f.held) : 'no facts'} can still move, but no choice from here leads to any ending. Other readers here can still finish.`;
    case 'gate_lock': {
      const parts = [];
      if (f.fact) parts.push(`needs ${f.fact.split(', ').map((x) => '$' + x).join(' or ')}, which this reader does not hold`);
      if (f.closing && f.closing.length) parts.push(`is closed by ${f.closing.map((x) => '$' + x).join(' or ')}, which this reader holds`);
      return `A reader can arrive here and find every choice shut: each one ${parts.join(' or ')}.`;
    }
    default: return '';
  }
}

// ---------- the worker, with a watchdog ----------
// The browser build has no statement timeout and no cancel. So the page gives every request a time limit: 2 seconds
// for a typed question, 30 seconds for loading a story, a full check, and a ready question that runs the play walk. When it passes, the page ends the worker and
// starts a new one, loaded from the same seed.

const LIMIT_MS = 2000;
const LOAD_MS = 30000;
const CHECK_MS = 30000;
let worker = null;
let nextId = 0;
const pending = new Map();
let initData = null;

function startWorker() {
  worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
  worker.onmessage = (e) => {
    const p = pending.get(e.data.id);
    if (!p) return;
    pending.delete(e.data.id);
    clearTimeout(p.timer);
    if (e.data.error) p.reject(new Error(e.data.error));
    else p.resolve(e.data.result);
  };
}

class Timeout extends Error {}

function call(op, data = {}, ms = LIMIT_MS) {
  return new Promise((resolve, reject) => {
    const id = nextId++;
    const timer = setTimeout(async () => {
      pending.delete(id);
      for (const [, p] of pending) { clearTimeout(p.timer); p.reject(new Timeout('restarted')); }
      pending.clear();
      worker.terminate();
      startWorker();
      reject(new Timeout(`No answer in ${ms / 1000} seconds`));
      if (R.copy) R.copy.ready = false;
      try { await call('init', initData, LOAD_MS); } catch { /* reported by the next call */ }
    }, ms);
    pending.set(id, { resolve, reject, timer });
    worker.postMessage({ id, op, ...data });
  });
}

// ---------- state ----------
const S = { scenes: [], byName: {}, choices: [], out: {}, inn: {}, findings: [], states: 0, pos: {}, scale: 1, base: { w: 800, h: 400 },
  raw: {}, questions: {}, queries: {}, flagged: {}, trapSet: new Set(), partial: [], title: '', demo: true, demoSeed: '', facts: [] };

async function loadText(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  return r.text();
}

function statementOf(text) {
  return text.split('\n').filter((l) => !l.trim().startsWith('//')).map((l) => l.trim()).filter(Boolean).join(' ').replace(/;\s*$/, '');
}

async function boot() {
  startWorker();
  const [seed, names] = await Promise.all([loadText('seed.cypher'), fetch('queries/index.json').then((r) => r.json())]);
  await Promise.all(names.map(async (n) => {
    const t = await loadText('queries/' + n);
    const key = n.replace(/\.cypher$/, '');
    S.raw[key] = t.trim();
    S.questions[key] = t.split('\n')[0].replace(/^\/\/\s*/, '');
    S.queries[key] = statementOf(t);
  }));
  S.demoSeed = seed;
  setupReader();
  setupWhatIf();
  setupAsk();
  setupOpen();
  await loadStory(seed, 'The Harbour Light', true);
  document.body.dataset.ready = '1';
  const tab = params.get('tab');
  if (tab) showTab(tab);
  if (params.get('scene')) preview(params.get('scene'));
  if (params.get('light')) lightRoute(params.get('light').split(','));
}

// Load a story into the engine and draw everything again: the demo, or a story the visitor opened.
async function loadStory(seed, title, demo) {
  initData = { seed, queries: S.queries };
  await call('init', initData, LOAD_MS);
  S.title = title;
  S.demo = demo;
  S.scenes = await call('query', { name: '50-map-scenes' });
  S.choices = await call('query', { name: '51-map-choices' });
  S.facts = await call('facts');
  S.byName = {}; S.out = {}; S.inn = {}; S.pos = {};
  for (const s of S.scenes) {
    if (s.missing) s.title = s.name.replace(/[-_]+/g, ' ').replace(/^./, (c) => c.toUpperCase());
    S.byName[s.name] = s; S.out[s.name] = []; S.inn[s.name] = [];
  }
  for (const c of S.choices) { S.out[c.from].push(c); S.inn[c.to].push(c); }
  $('storytitle').textContent = title;
  // A new story: the reader starts fresh, and no what if copy of the last story is kept.
  R.copy = null; R.facts = new Set(); R.trail = []; R.at = null;
  $('readcopy').textContent = '';
  $('counter').replaceChildren('Checking every route…');
  $('findings').replaceChildren();
  $('whatifout').replaceChildren();
  $('askout').replaceChildren();
  $('askstatus').textContent = '';
  layout();
  draw();
  fitHeight();
  const res = await call('checks', { pre: [] }, CHECK_MS);
  S.findings = res.findings;
  S.states = res.states;
  S.partial = res.partial;
  S.trapSet = new Set(S.findings.filter((f) => f.kind === 'trap').map((f) => f.scene));
  markFindings();
  renderFindings();
  renderCounter();
  refreshWhatIf();
  await startReading();
}

// ---------- map layout: columns by distance from the start ----------
const W = 128, H = 30, GX = 40, GY = 10, PAD = 24;

function layout() {
  const start = S.scenes.find((s) => s.start);
  const depth = {};
  const bfs = (roots, d0) => {
    let frontier = roots.map((r) => { depth[r] = d0; return r; });
    let d = d0;
    while (frontier.length) {
      d += 1;
      const next = [];
      for (const n of frontier) for (const c of S.out[n]) if (depth[c.to] === undefined) { depth[c.to] = d; next.push(c.to); }
      frontier = next;
    }
  };
  if (start) bfs([start.name], 0);
  const reached = Math.max(0, ...Object.values(depth));
  // Scenes no route reaches go in their own columns at the far right.
  const rest = S.scenes.filter((s) => depth[s.name] === undefined).map((s) => s.name);
  const roots = rest.filter((n) => S.inn[n].every((c) => depth[c.from] === undefined && !rest.includes(c.from)) || S.inn[n].length === 0);
  if (rest.length) bfs(roots.length ? roots : [rest[0]], reached + 2);
  for (const n of rest) if (depth[n] === undefined) depth[n] = reached + 2;
  S.unreachedCol = rest.length ? reached + 2 : null;
  const cols = {};
  for (const s of S.scenes) (cols[depth[s.name]] ||= []).push(s.name);
  const order = {};
  const keys = Object.keys(cols).map(Number).sort((a, b) => a - b);
  for (const k of keys) cols[k].sort();
  for (let pass = 0; pass < 4; pass++) {
    for (const k of keys) {
      cols[k].forEach((n, i) => { order[n] = i; });
    }
    for (const k of keys) {
      const bary = (n) => {
        const ps = S.inn[n].map((c) => c.from).filter((p) => depth[p] < depth[n]);
        return ps.length ? ps.reduce((a, p) => a + order[p], 0) / ps.length : order[n];
      };
      cols[k].sort((a, b) => bary(a) - bary(b) || a.localeCompare(b));
    }
  }
  let maxRows = 0;
  for (const k of keys) {
    maxRows = Math.max(maxRows, cols[k].length);
    cols[k].forEach((n, i) => { S.pos[n] = { x: PAD + k * (W + GX), y: PAD + 26 + i * (H + GY), col: k }; });
  }
  // centre short columns
  for (const k of keys) {
    const off = ((maxRows - cols[k].length) * (H + GY)) / 2;
    for (const n of cols[k]) S.pos[n].y += off;
  }
  S.base = { w: PAD * 2 + (keys[keys.length - 1] + 1) * (W + GX) - GX, h: PAD * 2 + 26 + maxRows * (H + GY) };
}

function edgePath(a, b) {
  const p = S.pos[a], q = S.pos[b];
  if (q.col > p.col) {
    const x1 = p.x + W, y1 = p.y + H / 2, x2 = q.x, y2 = q.y + H / 2, mx = (x1 + x2) / 2;
    return `M${x1},${y1} C${mx},${y1} ${mx},${y2} ${x2 - 4},${y2}`;
  }
  // a choice that goes back (or stays in the same column) bends below the boxes
  const x1 = p.x + W / 2, y1 = p.y + H, x2 = q.x + W / 2 + 10, y2 = q.y + H, drop = 26 + Math.abs(p.col - q.col) * 6;
  return `M${x1},${y1} C${x1},${Math.max(y1, y2) + drop} ${x2},${Math.max(y1, y2) + drop} ${x2},${y2 + 4}`;
}

function draw() {
  const svg = $('svg');
  svg.replaceChildren();
  svg.setAttribute('viewBox', `0 0 ${S.base.w} ${S.base.h}`);
  const defs = svgEl('defs');
  const marker = svgEl('marker', { id: 'arrow', viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 8, markerHeight: 8, markerUnits: 'userSpaceOnUse', orient: 'auto-start-reverse' });
  marker.append(svgEl('path', { d: 'M0,0 L10,5 L0,10 z', fill: 'var(--edge)' }));
  const markerLit = svgEl('marker', { id: 'arrowlit', viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 11, markerHeight: 11, markerUnits: 'userSpaceOnUse', orient: 'auto-start-reverse' });
  markerLit.append(svgEl('path', { d: 'M0,0 L10,5 L0,10 z', fill: 'var(--accent)' }));
  defs.append(marker, markerLit);
  svg.append(defs);
  const startPos = S.pos[(S.scenes.find((s) => s.start) || {}).name];
  if (startPos) { const t = svgEl('text', { x: startPos.x, y: PAD + 8, class: 'colhead' }); t.textContent = 'Start'; svg.append(t); }
  if (S.unreachedCol !== null) {
    const t = svgEl('text', { x: PAD + S.unreachedCol * (W + GX), y: PAD + 8, class: 'colhead' });
    t.textContent = 'Never reached';
    svg.append(t);
  }
  const edges = svgEl('g');
  S.edgeEls = {};
  for (const c of S.choices) {
    const p = svgEl('path', { d: edgePath(c.from, c.to), class: 'edge' + (c.needs.length ? ' needs' : ''), 'marker-end': 'url(#arrow)' });
    const tip = svgEl('title'); tip.textContent = `${c.choice}${c.needs.length ? ' (needs ' + c.needs.join(', ') + ')' : ''}`; p.append(tip);
    edges.append(p);
    (S.edgeEls[c.from + '>' + c.to] ||= []).push(p);
  }
  svg.append(edges);
  S.nodeEls = {};
  for (const s of S.scenes) {
    const { x, y } = S.pos[s.name];
    const g = svgEl('g', { class: 'scene-node' + (s.ending ? ' ending' : '') + (s.start ? ' start' : '') + (s.missing ? ' missing' : ''),
      transform: `translate(${x},${y})`, tabindex: 0, role: 'button', 'data-scene': s.name,
      'aria-label': `${s.title}${s.ending ? ', an ending' : ''}${s.start ? ', the start' : ''}${s.missing ? ', never written' : ''}` });
    g.append(svgEl('rect', { width: W, height: H, rx: s.ending ? H / 2 : 5 }));
    const label = svgEl('text', { x: s.ending ? 14 : 8, y: H / 2 + 4 });
    const t = s.title.length > 15 ? s.title.slice(0, 14) + '…' : s.title;
    label.textContent = (s.ending ? '⚑ ' : '') + t;
    g.append(label);
    const tip = svgEl('title'); tip.textContent = s.name; g.append(tip);
    g.addEventListener('click', () => onNode(s.name));
    g.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onNode(s.name); } });
    svg.append(g);
    S.nodeEls[s.name] = g;
  }
  applyScale();
}

function applyScale() {
  const svg = $('svg');
  svg.setAttribute('width', Math.round(S.base.w * S.scale));
  svg.setAttribute('height', Math.round(S.base.h * S.scale));
}
// First view: the whole height of the map, read from the start at the left; the map scrolls sideways.
function fitHeight() {
  const box = $('map');
  S.scale = Math.max(0.55, Math.min(1, (box.clientHeight - 8) / S.base.h));
  applyScale();
  box.scrollLeft = 0;
}
// The Fit button: the whole map in view.
function fit() {
  const box = $('map');
  S.scale = Math.max(0.2, Math.min(1, (box.clientWidth - 4) / S.base.w, (box.clientHeight - 4) / S.base.h));
  applyScale();
}
$('zoomin').onclick = () => { S.scale = Math.min(2, S.scale * 1.25); applyScale(); };
$('zoomout').onclick = () => { S.scale = Math.max(0.25, S.scale / 1.25); applyScale(); };
$('zoomfit').onclick = fit;

function badge(g, kind, i) {
  const b = svgEl('g', { class: 'glyph-badge', transform: `translate(${W - 12 - i * 20},${H / 2})` });
  b.append(svgEl('circle', { r: 9, cx: 0, cy: 0, fill: `var(--k-${kind})` }));
  const t = svgEl('text', { x: 0, y: 4.5, 'text-anchor': 'middle', class: 'glyph', fill: '#fff' });
  t.textContent = KIND[kind].glyph;
  b.append(t);
  g.append(b);
}

function markFindings(list = S.findings, cls = 'flag') {
  const by = {};
  for (const f of list) {
    const where = f.scene ? [f.scene] : [...(f.needed_at || []), ...(f.assumed_at || [])];
    for (const n of where) (by[n] ||= new Set()).add(f.kind);
  }
  for (const [n, kinds] of Object.entries(by)) {
    const g = S.nodeEls[n];
    if (!g) continue;
    g.classList.add(cls);
    const first = [...kinds][0];
    g.querySelector('rect').style.stroke = `var(--k-${first})`;
    [...kinds].forEach((k, i) => badge(g, k, i));
  }
  S.flagged = by;
}

function clearMarks(cls) {
  for (const g of Object.values(S.nodeEls)) {
    if (g.classList.contains(cls)) {
      g.classList.remove(cls);
      g.querySelector('rect').style.stroke = '';
      g.querySelectorAll('.glyph-badge').forEach((b) => b.remove());
    }
  }
}

function lightRoute(route) {
  clearLight();
  if (!route) return;
  route.forEach((n) => S.nodeEls[n] && S.nodeEls[n].classList.add('lit'));
  for (let i = 0; i + 1 < route.length; i++) {
    for (const p of S.edgeEls[route[i] + '>' + route[i + 1]] || []) {
      p.classList.add('lit'); p.setAttribute('marker-end', 'url(#arrowlit)');
      p.parentNode.append(p); // draw on top
    }
  }
  $('clearlight').hidden = false;
  scrollTo(route[route.length - 1]);
}
function clearLight() {
  document.querySelectorAll('.scene-node.lit').forEach((g) => g.classList.remove('lit'));
  document.querySelectorAll('.edge.lit').forEach((p) => { p.classList.remove('lit'); p.setAttribute('marker-end', 'url(#arrow)'); });
  $('clearlight').hidden = true;
}
$('clearlight').onclick = clearLight;

function scrollTo(name) {
  const p = S.pos[name];
  if (!p) return;
  const box = $('map');
  box.scrollTo({ left: Math.max(0, p.x * S.scale - box.clientWidth / 2), top: Math.max(0, p.y * S.scale - box.clientHeight / 2), behavior: 'smooth' });
}

function onNode(name) {
  preview(name);
  showTab('read');
}

// ---------- findings ----------
const wordsIn = (kinds) => S.findings.filter((f) => kinds.includes(f.kind)).reduce((a, f) => a + (S.byName[f.scene]?.words || 0), 0);

function renderCounter() {
  const n = S.findings.length;
  const lost = wordsIn(['unreachable', 'locked_out']);
  const total = S.scenes.reduce((a, s) => a + s.words, 0);
  const part = S.partial.length;
  $('counter').replaceChildren(...[`${n} loose end${n === 1 ? '' : 's'} in ${S.scenes.length} scenes`,
    part ? el('small', { class: 'partial', text: `Partial check: ${plural(part, 'passage')} not read in full` }) : null,
    el('small', { text: `${lost} of ${total} words sit in scenes no reader can reach` })].filter(Boolean));
  $('counter').classList.toggle('is-partial', part > 0);
  const endings = S.scenes.filter((s) => s.ending).length;
  const who = S.demo ? `The demo story, "${S.title}",` : `"${S.title}"`;
  $('wasted').textContent = `${who} has ${S.scenes.length} scenes, ${S.choices.length} choices and ${endings} ending${endings === 1 ? '' : 's'}. ` +
    `Every loose end below was found in your browser by Cypher queries over ${S.states} reader states ` +
    '(a reader state is a scene plus the facts the reader holds there). A loose end a reader can reach comes with ' +
    'the route into it.' + (part ? ` This check is partial: ${S.partial.map((p) => p.scene).join(', ')} hold forms that were not read, so loose ends that depend on them can be missing or wrong.` : '');
}

function routeLine(route) {
  if (!route) return null;
  const p = el('p', { class: 'route' });
  route.forEach((n, i) => {
    if (i) p.append(' › ');
    p.append(i === route.length - 1 ? el('b', { text: n }) : n);
  });
  return p;
}

function queryText(k) {
  const walk = k.play ? ['// It reads the reader states that the play walk made first (61 and 62 repeat until no state is new, 64 until it marks none):', ...PLAY.map((n) => S.raw[n])] : [];
  return ['// The check:', ...k.files.map((n) => S.raw[n]), ...walk].join('\n\n');
}

function card(f, copy = null) {
  const k = KIND[f.kind];
  const who = f.scene || '$' + f.fact;
  const li = el('li', { class: 'card', style: `--kind: var(--k-${f.kind})`, 'data-kind': f.kind, 'data-scene': f.scene || '', 'data-fact': f.fact || '' });
  const pre = el('pre', { hidden: '' });
  pre.textContent = queryText(k);
  const acts = el('div', { class: 'acts' });
  if (f.route) acts.append(el('button', { type: 'button', text: 'Show the route', onclick: () => lightRoute(f.route) }));
  else if (f.scene) acts.append(el('button', { type: 'button', text: 'Show on the map', onclick: () => { clearLight(); S.nodeEls[f.scene].classList.add('lit'); $('clearlight').hidden = false; scrollTo(f.scene); } }));
  acts.append(el('button', { type: 'button', class: 'quiet', text: 'Show the query', onclick: (e) => {
    pre.hidden = !pre.hidden; e.target.textContent = pre.hidden ? 'Show the query' : 'Hide the query'; } }));
  if (f.route) acts.append(el('button', { type: 'button', class: 'quiet', text: 'Read it', onclick: () => { showTab('read'); replay(f.route, copy); } }));
  else if (f.scene && !S.byName[f.scene]?.missing) acts.append(el('button', { type: 'button', class: 'quiet', text: 'Preview it', onclick: () => onNode(f.scene) }));
  li.append(...[
    el('h3', {}, el('span', { class: 'badge', 'aria-hidden': 'true', text: k.glyph }), k.label, el('span', { class: 'who', text: who })),
    el('p', { text: detail(f) }),
    routeLine(f.route),
    acts, pre].filter(Boolean));
  return li;
}

function renderFindings() {
  $('findings').replaceChildren(...S.findings.map((f) => card(f)));
  if (!S.findings.length) $('findings').append(el('li', { class: 'card', text: 'No loose ends: every scene can be reached, and every reader can get to an ending.' }));
  $('legend').replaceChildren(
    ...Object.entries(KIND).map(([kind, k]) => el('li', {}, el('span', { class: 'badge', style: `--kind: var(--k-${kind})`, 'aria-hidden': 'true', text: k.glyph }), k.label.split(':')[0])),
    el('li', { text: '⚑ ending' }), el('li', { text: '- - - choice that needs a fact' }));
}

// ---------- read it ----------
// The reader plays a route: it starts with no facts, takes choices one by one, and holds the facts each scene sets
// (a set inside a condition only when the condition holds on arrival). A choice is open when the reader holds its
// needs and none of its blocks. A click on the map only previews a scene; it is never a step on the route.
// A what-if card replays against the edited copy (R.copy), not the story.
const R = { at: null, facts: new Set(), trail: [], copy: null };

const startName = () => (S.scenes.find((s) => s.start) || S.scenes[0] || {}).name;
async function sceneRow(name) {
  if (R.copy) {
    if (!R.copy.ready) { await call('edit', { pre: R.copy.pre }, LOAD_MS); R.copy.ready = true; }
    return (await call('query', { name: '52-scene', params: { scene: name }, db: 'edit' }))[0];
  }
  return (await call('query', { name: '52-scene', params: { scene: name } }))[0];
}
const isOpen = (c, facts) => c.needs.every((f) => facts.has(f)) && !c.blocks.some((f) => facts.has(f));
// The one rule for when a fact takes effect, the same as queries/60 and 61: on arrival the reader gets the scene's
// plain sets, then every set inside a condition whose condition holds against that one fixed set of facts.
function factsOnArrival(held, sets) {
  const base = new Set([...held, ...sets.filter((x) => !x.needs.length && !x.blocks.length).map((x) => x.n)]);
  const extra = sets.filter((x) => (x.needs.length || x.blocks.length) && isOpen(x, base)).map((x) => x.n);
  return new Set([...base, ...extra]);
}
// The passage as a reader with these facts sees it: text inside a condition that does not hold is left out.
function shown(body, facts) {
  const drop = new Array(body.length).fill(false);
  for (const [a, b, needs, blocks] of conditionSpans(body)) {
    if (isOpen({ needs, blocks }, facts)) continue;
    for (let i = a; i < b; i++) drop[i] = true;
    if (body[a] === '[' && body[b] === ']') drop[b] = true;
  }
  return [...body].filter((_, i) => !drop[i]).join('');
}

function setupReader() {
  $('readstart').onclick = () => startReading();
}

async function startReading() {
  if (startName()) await replay([startName()], R.copy);
}

async function step(name) {
  R.trail.push(name);
  if (!S.byName[name] || S.byName[name].missing) return;
  const row = await sceneRow(name);
  if (!row) return;
  R.facts = factsOnArrival(R.facts, row.sets);
}

// Play a route from a fresh reader: no facts, empty trail, then each scene in turn. `copy` is a what-if copy.
async function replay(route, copy = null) {
  R.copy = copy;
  R.facts = new Set();
  R.trail = [];
  for (const n of route) await step(n);
  await show(route[route.length - 1]);
}

async function choose(target) {
  await step(target);
  await show(target);
}

function prose(body) {
  return body
    .replace(/<<[\s\S]*?>>/g, '')
    .replace(/\([a-z][a-z0-9-]*:[^)]*\)/g, '')
    .replace(/\[\[[^\]]*\]\]/g, '')
    .replace(/^\s*\[\s*\]\s*$/gm, '')
    .trim();
}

function paragraphs(body, mark) {
  return prose(body || '').split(/\n\s*\n/).filter(Boolean).map((para) => {
    const p = el('p');
    para.split(/(\$[A-Za-z_]\w*)/).forEach((bit) => p.append(bit.startsWith('$') ? mark(bit) : bit));
    return p;
  });
}

function here(name) {
  document.querySelectorAll('.scene-node.here').forEach((g) => g.classList.remove('here'));
  S.nodeEls[name]?.classList.add('here');
  if (!document.querySelector('.scene-node.lit')) scrollTo(name);
}

async function show(name) {
  const s = S.byName[name];
  if (!s) return;
  R.at = name;
  here(name);
  $('readmode').textContent = '';
  $('readcopy').textContent = R.copy ? `You are reading the edited copy: ${R.copy.what}. Choices and facts come from that copy.` : '';
  const box = $('scene');
  const list = $('choices');
  if (s.missing) {
    box.replaceChildren(el('h2', { text: s.title }), el('p', { class: 'warn', text: 'A choice leads here, but this scene was never written. A reader would see an error.' }));
    list.replaceChildren();
    renderTrail();
    return;
  }
  const row = await sceneRow(name);
  if (!row) {
    box.replaceChildren(el('h2', { text: s.title }), el('p', { class: 'warn', text: 'This scene is not in the edited copy.' }));
    list.replaceChildren();
    renderTrail();
    return;
  }
  const h = el('h2', { text: row.title + (row.ending ? '  ⚑' : '') });
  const seen = shown(row.body || '', R.facts);
  const parts = paragraphs(seen, (bit) => {
    const ok = R.facts.has(bit.slice(1));
    return el('span', { class: 'var' + (ok ? '' : ' unset'), title: ok ? 'set on your route' : 'not set on your route', text: bit });
  });
  const warns = [];
  for (const v of new Set(prose(seen).match(/\$[A-Za-z_]\w*/g) || [])) if (!R.facts.has(v.slice(1))) warns.push(`This text uses ${v}, but nothing on your route set it.`);
  const choices = row.choices.filter((c) => c.target);
  if (!choices.length && !row.ending) warns.push('No choice here, and it is not an ending. The reader is stuck.');
  if ((R.copy ? R.copy.traps : S.trapSet).has(name)) warns.push('From here, no way on leads to any ending.');
  const open = choices.filter((c) => isOpen(c, R.facts));
  if (choices.length && !open.length) warns.push('Every choice here is shut for this reader. The reader is locked in.');
  box.replaceChildren(h, ...parts, ...warns.map((w) => el('p', { class: 'warn', text: w })));
  list.replaceChildren(...choices.map((c) => {
    const missingNeeds = c.needs.filter((f) => !R.facts.has(f));
    const closing = c.blocks.filter((f) => R.facts.has(f));
    const b = el('button', { type: 'button', onclick: () => choose(c.target) }, c.choice,
      c.needs.length ? el('span', { class: 'need', text: `needs ${dollars(c.needs)}${missingNeeds.length ? ' (not set on your route)' : ''}` }) : null,
      closing.length ? el('span', { class: 'need', text: `closed by ${dollars(closing)} (an earlier branch is shown instead)` }) : null,
      c.missing ? el('span', { class: 'need', text: 'never written' }) : null);
    if (missingNeeds.length || closing.length) b.disabled = true;
    return el('li', {}, b);
  }));
  renderTrail();
}

// A look at one scene, outside the route: its text and its choices, with no facts and no step taken.
async function preview(name) {
  const s = S.byName[name];
  if (!s) return;
  here(name);
  $('readmode').textContent = `Preview of ${name}. This is not a step on your route.`;
  $('readcopy').textContent = '';
  const back = el('button', { type: 'button', class: 'quiet', text: 'Back to your route', onclick: () => show(R.at) });
  const go = el('button', { type: 'button', text: 'Read the shortest route here', onclick: async () => {
    go.disabled = true;
    try {
      const r = await call('route', { scene: name }, CHECK_MS);
      if (r) await replay(r.route, null);
      else { go.textContent = 'No reader can get here'; }
    } catch (e) { go.textContent = e.message; }
  } });
  const acts = el('div', { class: 'acts' }, go, R.at ? back : null);
  if (s.missing) {
    $('scene').replaceChildren(el('h2', { text: s.title }), el('p', { class: 'warn', text: 'A choice leads here, but this scene was never written.' }), acts);
    $('choices').replaceChildren();
    return;
  }
  const row = (await call('query', { name: '52-scene', params: { scene: name } }))[0];
  $('scene').replaceChildren(el('h2', { text: row.title + (row.ending ? '  ⚑' : '') }),
    ...paragraphs(row.body, (bit) => el('span', { class: 'var', text: bit })), acts);
  $('choices').replaceChildren(...row.choices.filter((c) => c.target).map((c) => el('li', { class: 'preview-choice' },
    c.choice, c.needs.length ? el('span', { class: 'need', text: `needs ${dollars(c.needs)}` }) : null,
    c.blocks.length ? el('span', { class: 'need', text: `closed by ${dollars(c.blocks)}` }) : null)));
}

function renderTrail() {
  $('readfacts').textContent = R.facts.size ? 'Facts set on your route: ' + dollars([...R.facts]) : 'No facts set yet.';
  $('trail').textContent = 'Your route: ' + R.trail.join(' › ');
}

// ---------- what if ----------
function refreshWhatIf() {
  const written = S.scenes.filter((s) => !s.missing).map((s) => s.name).sort();
  $('cutscene').replaceChildren(...written.map((n) => el('option', { value: n, text: n })));
  $('cutscene').value = written.includes('lighthouse-door') ? 'lighthouse-door' : written[0] || '';
  $('cutfact').replaceChildren(...S.facts.map((n) => el('option', { value: n, text: '$' + n })));
  $('cutfact').value = S.facts.includes('has_oil') ? 'has_oil' : S.facts[0] || '';
  $('factgo').disabled = !S.facts.length;
}

async function whatIf(pre, what, scene) {
  const out = $('whatifout');
  out.replaceChildren(el('p', { class: 'status', text: `Checking a copy ${what}…` }));
  clearMarks('whatif');
  document.querySelectorAll('.scene-node.cut').forEach((g) => g.classList.remove('cut'));
  try {
    const after = (await call('checks', { pre }, CHECK_MS)).findings;
    const copy = { pre, what, ready: false, traps: new Set(after.filter((f) => f.kind === 'trap').map((f) => f.scene)) };
    const before = new Set(S.findings.map((f) => `${f.kind}|${f.scene}|${f.fact}`));
    const fresh = after.filter((f) => !before.has(`${f.kind}|${f.scene}|${f.fact}`));
    if (scene) S.nodeEls[scene]?.classList.add('cut');
    markFindings(fresh, 'whatif');
    markFindings(S.findings, 'flag');
    out.replaceChildren(...[el('h4', { text: `${what[0].toUpperCase()}${what.slice(1)}: ${fresh.length} new loose end${fresh.length === 1 ? '' : 's'}` }),
      el('p', { class: 'status', text: '"Read it" on these cards plays the route in the edited copy.' }),
      S.partial.length ? el('p', { class: 'status bad', text: `This check is partial: ${S.partial.map((p) => p.scene).join(', ')} ${S.partial.length === 1 ? 'holds' : 'hold'} forms that were not read, so these results can be missing or wrong.` }) : null,
      el('ol', { class: 'cards' }, ...fresh.map((f) => card(f, copy)))].filter(Boolean));
  } catch (e) {
    out.replaceChildren(el('p', { class: 'status bad', text: e.message }));
  }
}

function setupWhatIf() {
  $('cutgo').onclick = () => {
    const scene = $('cutscene').value;
    whatIf([{ query: '32-cut-scene', params: { scene } }], `if "${scene}" is cut`, scene);
  };
  $('factgo').onclick = () => {
    const fact = $('cutfact').value;
    whatIf([{ query: '31-remove-setters', params: { fact } }], `if no scene set $${fact}`, null);
  };
}

// ---------- ask ----------
const READY = [
  ['Which scenes does no link reach?', ['20-unreachable'], false],
  ['Which scenes trap the reader?', ['21-traps'], true],
  ['Where can every way out be shut?', ['26-gates'], true],
  ['Where can a reader get stuck on one visit?', ['28-stuck-visits'], true],
  ['Which choices lead to a missing scene?', ['23-broken-links'], false],
  ['Which facts are never set?', ['24-facts-never-set'], false],
  ['Shortest playable route to each ending', ['40-routes-to-endings'], true],
];

function table(res) {
  if (!res.rows.length) return el('p', { class: 'status', text: 'No rows.' });
  const cols = res.columns && res.columns.length ? res.columns : Object.keys(res.rows[0]);
  const fmt = (v) => (v === null || v === undefined ? 'null' : typeof v === 'object' ? JSON.stringify(v) : String(v));
  return el('table', {}, el('thead', {}, el('tr', {}, ...cols.map((c) => el('th', { text: c })))),
    el('tbody', {}, ...res.rows.map((r) => el('tr', {}, ...cols.map((c) => el('td', { text: fmt(r[c]) }))))));
}

async function runAsk(statements, shown, params, play = false) {
  const status = $('askstatus');
  const out = $('askout');
  status.className = 'status';
  status.textContent = 'Running…';
  out.replaceChildren();
  $('cypher').value = shown;
  try {
    let res = null;
    if (play) res = await call('ask', { texts: statements, params: params || null, play: true }, CHECK_MS);
    else for (const s of statements) res = await call('ask', { texts: [s], params: params || null });
    status.textContent = `${res.rows.length} row${res.rows.length === 1 ? '' : 's'} in ${res.ms} ms` + (play ? ' (after the play walk)' : '');
    out.replaceChildren(table(res));
  } catch (e) {
    status.className = 'status bad';
    status.textContent = e instanceof Timeout
      ? `That query gave no answer in ${(play ? CHECK_MS : LIMIT_MS) / 1000} seconds, so the page stopped it and started the engine again. Try a smaller question.`
      : e.message;
  }
}

function setupAsk() {
  $('ready').replaceChildren(...READY.map(([label, files, play]) => el('button', { type: 'button', text: label,
    onclick: () => runAsk(files.map((f) => S.queries[f]),
      (play ? '// The play walk (queries 60 to 64) runs first, on a copy.\n\n' : '') + files.map((f) => S.raw[f]).join('\n\n'), null, play) })));
  $('askgo').onclick = () => {
    const text = $('cypher').value;
    const parts = text.split(/;\s*(?:\n|$)/).map(statementOf).filter(Boolean);
    runAsk(parts, text);
  };
  $('askreset').onclick = async () => { await call('reset-ask', {}, LOAD_MS); $('askstatus').textContent = 'The store was loaded again from the seed.'; $('askout').replaceChildren(); };
  const search = () => {
    const q = $('search').value.trim() || 'lamp oil';
    runAsk([S.queries['42-search']], S.raw['42-search'], { q });
  };
  $('searchgo').onclick = search;
  $('search').addEventListener('keydown', (e) => { if (e.key === 'Enter') search(); });
}

// ---------- open your story ----------
// The file is read in this tab only. Nothing is uploaded: there is no server.
function setupOpen() {
  $('openbtn').onclick = () => $('openfile').click();
  $('openfile').onchange = async () => {
    const file = $('openfile').files[0];
    $('openfile').value = '';
    if (file) await openStory(await file.text(), file.name);
  };
  $('demobtn').onclick = async () => {
    $('importnote').replaceChildren();
    $('importnote').hidden = true;
    $('demobtn').hidden = true;
    await loadStory(S.demoSeed, 'The Harbour Light', true);
  };
}

async function openStory(text, fileName) {
  const note = $('importnote');
  note.hidden = false;
  showTab('findings');
  try {
    const story = parse(text);
    const rows = storyRows(story);
    if (!rows.scenes.length) throw new Error(`${fileName}: no passages found. Export the story from Twine as Twee.`);
    const title = story.title === 'Untitled' ? fileName.replace(/\.(twee|tw)$/i, '') : story.title;
    const unread = Object.entries(story.unreadNames).sort((a, b) => b[1] - a[1]);
    note.replaceChildren(...[
      el('p', { text: `Read "${title}" from ${fileName}: ${plural(rows.scenes.length, 'scene')}, ${plural(rows.links.length + rows.bare.length, 'choice')}, ${plural(rows.facts.length, 'fact')}, start "${story.start}".` }),
      rows.missing.length ? el('p', { text: `${rows.missing.length} choice target${rows.missing.length === 1 ? ' was' : 's were'} never written: ${rows.missing.join(', ')}.` }) : null,
      unread.length
        ? el('div', {}, el('p', { class: 'warn', text: `${plural(story.unreadMacros, 'form')} in ${plural(story.scenes.filter((x) => Object.keys(x.unread).length).length, 'passage')} could not be read, so this check is partial. Loose ends that depend on them can be missing or wrong:` }),
          el('ul', { class: 'unread' }, ...unread.map(([name, n]) => el('li', { text: `${name} ×${n}` }))))
        : el('p', { text: 'Every macro, branch and set in it was read.' })].filter(Boolean));
    $('demobtn').hidden = false;
    await loadStory(seedScript(rows), title, false);
  } catch (e) {
    note.append(el('p', { class: 'status bad', text: e instanceof Timeout ? `The story did not load in ${LOAD_MS / 1000} seconds.` : e.message }));
  }
}

// ---------- tabs ----------
function showTab(name) {
  for (const b of document.querySelectorAll('.tabs button')) b.setAttribute('aria-selected', String(b.dataset.tab === name));
  for (const p of document.querySelectorAll('.pane')) p.hidden = p.id !== 'pane-' + name;
}
for (const b of document.querySelectorAll('.tabs button')) b.onclick = () => showTab(b.dataset.tab);

boot().catch((e) => {
  $('counter').textContent = 'The page could not start: ' + e.message;
  document.body.dataset.ready = 'error';
  console.error(e);
});
