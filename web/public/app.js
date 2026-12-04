// Loose Ends try-it page. Every question to the graph is a file in queries/, run by the Relate engine in worker.js.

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

const KIND = {
  unreachable: { label: 'Unreachable scene', glyph: '⊘', files: ['20-unreachable'] },
  trap: { label: 'Trap: no way to any ending', glyph: '↻', files: ['10-mark-reachable', '11-mark-can-end', '21-traps', '30-route'] },
  dead_stop: { label: 'Dead stop: no choice, not an ending', glyph: '■', files: ['22-dead-stops', '30-route'] },
  broken_link: { label: 'Broken link: scene never written', glyph: '✂', files: ['23-broken-links', '30-route'] },
  fact_never_set: { label: 'Fact needed but never set', glyph: '?', files: ['24-facts-never-set'] },
  fact_skipped: { label: 'Fact assumed, but a route skips it', glyph: '↷', files: ['25-assumed-facts', '31-remove-setters', '30-route'] },
  gate_lock: { label: 'Gate can lock the reader in', glyph: '#', files: ['26-gates', '31-remove-setters', '30-route'] },
};

function detail(f) {
  switch (f.kind) {
    case 'unreachable': return 'No route from the start leads here.';
    case 'trap': return 'A reader can get here, but no way on leads to any ending.';
    case 'dead_stop': return 'No choice here, and it is not an ending: the reader is stuck.';
    case 'broken_link': return `Chosen from ${f.from.join(', ')}, but this scene was never written.`;
    case 'fact_never_set': return `Used at ${[...f.needed_at, ...f.assumed_at].join(', ')}, but no scene sets it.`;
    case 'fact_skipped': return `The text uses $${f.fact}, but this route never passes ${f.set_by.join(', ')}, the only scene that sets it.`;
    case 'gate_lock': return `Every choice here needs ${f.fact}, and this route never sets it.`;
    default: return '';
  }
}

// ---------- the worker, with a watchdog ----------
// The browser build has no statement timeout and no cancel. So the page gives every request a time limit;
// when it passes, the page ends the worker and starts a new one, loaded from the same seed.

const LIMIT_MS = 2000;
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
      try { await call('init', initData, 30000); } catch { /* reported by the next call */ }
    }, ms);
    pending.set(id, { resolve, reject, timer });
    worker.postMessage({ id, op, ...data });
  });
}

// ---------- state ----------
const S = { scenes: [], byName: {}, choices: [], out: {}, inn: {}, findings: [], pos: {}, scale: 1, base: { w: 800, h: 400 },
  raw: {}, questions: {}, flagged: {}, trapSet: new Set() };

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
  const queries = {};
  await Promise.all(names.map(async (n) => {
    const t = await loadText('queries/' + n);
    const key = n.replace(/\.cypher$/, '');
    S.raw[key] = t.trim();
    S.questions[key] = t.split('\n')[0].replace(/^\/\/\s*/, '');
    queries[key] = statementOf(t);
  }));
  initData = { seed, queries };
  await call('init', initData, 30000);
  S.scenes = await call('query', { name: '50-map-scenes' });
  S.choices = await call('query', { name: '51-map-choices' });
  for (const s of S.scenes) {
    if (s.missing) s.title = s.name.replace(/[-_]+/g, ' ').replace(/^./, (c) => c.toUpperCase());
    S.byName[s.name] = s; S.out[s.name] = []; S.inn[s.name] = []; }
  for (const c of S.choices) { S.out[c.from].push(c); S.inn[c.to].push(c); }
  layout();
  draw();
  fitHeight();
  S.findings = await call('checks', { pre: [] }, 20000);
  S.trapSet = new Set(S.findings.filter((f) => f.kind === 'trap').map((f) => f.scene));
  markFindings();
  renderFindings();
  renderCounter();
  setupReader();
  setupWhatIf();
  setupAsk();
  document.body.dataset.ready = '1';
  const tab = params.get('tab');
  if (tab) showTab(tab);
  if (params.get('scene')) readAt(params.get('scene'));
  if (params.get('light')) lightRoute(params.get('light').split(','));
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
  readAt(name);
  showTab('read');
}

// ---------- findings ----------
function renderCounter() {
  const n = S.findings.length;
  const lost = S.findings.filter((f) => f.kind === 'unreachable').reduce((a, f) => a + (S.byName[f.scene]?.words || 0), 0);
  const total = S.scenes.reduce((a, s) => a + s.words, 0);
  $('counter').replaceChildren(`${n} loose end${n === 1 ? '' : 's'} in ${S.scenes.length} scenes`,
    el('small', { text: `${lost} of ${total} words sit in scenes no reader can reach` }));
  $('wasted').textContent = `The demo story, "The Harbour Light", has ${S.scenes.length} scenes, ${S.choices.length} choices and 3 endings. ` +
    'Every loose end below was found by a graph walk in your browser. Click one to see the route into it.';
  $('storytitle').textContent = 'The Harbour Light';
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

function card(f) {
  const k = KIND[f.kind];
  const who = f.scene || '$' + f.fact;
  const li = el('li', { class: 'card', style: `--kind: var(--k-${f.kind})`, 'data-kind': f.kind, 'data-scene': f.scene || '', 'data-fact': f.fact || '' });
  const pre = el('pre', { hidden: '' });
  pre.textContent = k.files.map((n) => S.raw[n]).join('\n\n');
  const acts = el('div', { class: 'acts' });
  if (f.route) acts.append(el('button', { type: 'button', text: 'Show the route', onclick: () => lightRoute(f.route) }));
  else if (f.scene) acts.append(el('button', { type: 'button', text: 'Show on the map', onclick: () => { clearLight(); S.nodeEls[f.scene].classList.add('lit'); $('clearlight').hidden = false; scrollTo(f.scene); } }));
  acts.append(el('button', { type: 'button', class: 'quiet', text: 'Show the query', onclick: (e) => {
    pre.hidden = !pre.hidden; e.target.textContent = pre.hidden ? 'Show the query' : 'Hide the query'; } }));
  if (f.scene && !S.byName[f.scene]?.missing) acts.append(el('button', { type: 'button', class: 'quiet', text: 'Read it', onclick: () => onNode(f.scene) }));
  li.append(...[
    el('h3', {}, el('span', { class: 'badge', 'aria-hidden': 'true', text: k.glyph }), k.label, el('span', { class: 'who', text: who })),
    el('p', { text: detail(f) }),
    routeLine(f.route),
    acts, pre].filter(Boolean));
  return li;
}

function renderFindings() {
  $('findings').replaceChildren(...S.findings.map(card));
  const legend = $('legend');
  legend.replaceChildren(
    ...Object.entries(KIND).map(([kind, k]) => el('li', {}, el('span', { class: 'badge', style: `--kind: var(--k-${kind})`, 'aria-hidden': 'true', text: k.glyph }), k.label.split(':')[0])),
    el('li', { text: '⚑ ending' }), el('li', { text: '- - - choice that needs a fact' }));
}

// ---------- read from here ----------
const R = { at: null, facts: new Set(), trail: [] };

function setupReader() {
  $('readstart').onclick = () => { R.facts.clear(); R.trail = []; readAt(S.scenes.find((s) => s.start).name); };
  R.trail = [];
  readAt(S.scenes.find((s) => s.start).name);
}

function prose(body) {
  return body
    .replace(/<<[\s\S]*?>>/g, '')
    .replace(/\([a-z][a-z0-9-]*:[^)]*\)/g, '')
    .replace(/\[\[[^\]]*\]\]/g, '')
    .replace(/^\s*\[\s*\]\s*$/gm, '')
    .trim();
}

async function readAt(name) {
  const s = S.byName[name];
  if (!s) return;
  document.querySelectorAll('.scene-node.here').forEach((g) => g.classList.remove('here'));
  S.nodeEls[name]?.classList.add('here');
  if (!document.querySelector('.scene-node.lit')) scrollTo(name);
  R.at = name;
  R.trail.push(name);
  const box = $('scene');
  const list = $('choices');
  if (s.missing) {
    box.replaceChildren(el('h2', { text: s.title }), el('p', { class: 'warn', text: 'A choice leads here, but this scene was never written. A reader would see an error.' }));
    list.replaceChildren();
    renderTrail();
    return;
  }
  const [row] = await call('query', { name: '52-scene', params: { scene: name } });
  for (const f of row.sets) R.facts.add(f);
  const h = el('h2', { text: row.title + (row.ending ? '  ⚑' : '') });
  const parts = prose(row.body || '').split(/\n\s*\n/).filter(Boolean).map((para) => {
    const p = el('p');
    para.split(/(\$[A-Za-z_]\w*)/).forEach((bit) => {
      if (bit.startsWith('$')) {
        const f = bit.slice(1);
        const ok = R.facts.has(f);
        p.append(el('span', { class: 'var' + (ok ? '' : ' unset'), title: ok ? 'set on your route' : 'not set on your route', text: bit }));
      } else p.append(bit);
    });
    return p;
  });
  const warns = [];
  const proseVars = prose(row.body || '').match(/\$[A-Za-z_]\w*/g) || [];
  for (const v of new Set(proseVars)) if (!R.facts.has(v.slice(1))) warns.push(`This text uses ${v}, but nothing on your route set it.`);
  const choices = row.choices.filter((c) => c.target);
  if (!choices.length && !row.ending) warns.push('No choice here, and it is not an ending. The reader is stuck.');
  if (S.trapSet.has(name)) warns.push('From here, no way on leads to any ending.');
  const open = choices.filter((c) => c.needs.every((f) => R.facts.has(f)));
  if (choices.length && !open.length) warns.push('Every choice here needs a fact your route never set. The reader is locked in.');
  box.replaceChildren(h, ...parts, ...warns.map((w) => el('p', { class: 'warn', text: w })));
  list.replaceChildren(...choices.map((c) => {
    const missingNeeds = c.needs.filter((f) => !R.facts.has(f));
    const b = el('button', { type: 'button', onclick: () => readAt(c.target) }, c.choice,
      c.needs.length ? el('span', { class: 'need', text: `needs ${c.needs.map((f) => '$' + f).join(', ')}${missingNeeds.length ? ' (not set on your route)' : ''}` }) : null,
      c.missing ? el('span', { class: 'need', text: 'never written' }) : null);
    if (missingNeeds.length) b.disabled = true;
    return el('li', {}, b);
  }));
  $('readfacts').textContent = R.facts.size ? 'Facts set on your route: ' + [...R.facts].map((f) => '$' + f).join(', ') : 'No facts set yet.';
  renderTrail();
}

function renderTrail() {
  $('trail').textContent = 'Your route: ' + R.trail.join(' › ');
}

// ---------- what if ----------
function setupWhatIf() {
  const written = S.scenes.filter((s) => !s.missing).map((s) => s.name).sort();
  $('cutscene').replaceChildren(...written.map((n) => el('option', { value: n, text: n })));
  $('cutscene').value = 'lighthouse-door';
  const facts = [...new Set(S.choices.flatMap((c) => c.needs).concat(S.findings.map((f) => f.fact).filter(Boolean)))];
  const allFacts = new Set(facts);
  for (const f of ['has_oil', 'has_oar', 'keeper_name', 'boat_count', 'boat_name']) allFacts.add(f);
  $('cutfact').replaceChildren(...[...allFacts].sort().map((n) => el('option', { value: n, text: '$' + n })));
  $('cutfact').value = 'has_oil';
  $('cutgo').onclick = async () => {
    const scene = $('cutscene').value;
    const out = $('whatifout');
    out.replaceChildren(el('p', { class: 'status', text: 'Checking a copy without ' + scene + '…' }));
    clearMarks('whatif');
    document.querySelectorAll('.scene-node.cut').forEach((g) => g.classList.remove('cut'));
    try {
      const after = await call('checks', { pre: [{ query: '32-cut-scene', params: { scene } }] }, 20000);
      const before = new Set(S.findings.map((f) => `${f.kind}|${f.scene}|${f.fact}`));
      const fresh = after.filter((f) => !before.has(`${f.kind}|${f.scene}|${f.fact}`));
      S.nodeEls[scene]?.classList.add('cut');
      markFindings(fresh, 'whatif');
      markFindings(S.findings, 'flag');
      out.replaceChildren(el('h4', { text: `If "${scene}" is cut: ${fresh.length} new loose end${fresh.length === 1 ? '' : 's'}` }),
        el('ol', { class: 'cards' }, ...fresh.map(card)));
    } catch (e) {
      out.replaceChildren(el('p', { class: 'status bad', text: e.message }));
    }
  };
  $('factgo').onclick = async () => {
    const fact = $('cutfact').value;
    const out = $('whatifout');
    out.replaceChildren(el('p', { class: 'status', text: 'Checking…' }));
    try {
      const rows = await call('without-fact', { fact }, 20000);
      const reach = rows.filter((r) => r.route);
      out.replaceChildren(el('h4', { text: `If no scene set $${fact}: ${reach.length} scene${reach.length === 1 ? '' : 's'} that use it can still be reached` }),
        el('ol', { class: 'cards' }, ...rows.map((r) => el('li', { class: 'card', style: '--kind: var(--k-fact_skipped)' },
          el('h3', {}, el('span', { class: 'who', text: r.scene })),
          r.route ? routeLine(r.route) : el('p', { text: 'Cannot be reached without it.' }),
          r.route ? el('div', { class: 'acts' }, el('button', { type: 'button', text: 'Show the route', onclick: () => lightRoute(r.route) })) : null))));
    } catch (e) {
      out.replaceChildren(el('p', { class: 'status bad', text: e.message }));
    }
  };
}

// ---------- ask ----------
const READY = [
  ['Which scenes can no reader reach?', ['20-unreachable']],
  ['Which scenes trap the reader?', ['10-mark-reachable', '11-mark-can-end', '21-traps']],
  ['Which scenes stop with no choice?', ['22-dead-stops']],
  ['Which choices lead to a missing scene?', ['23-broken-links']],
  ['Which facts are never set?', ['24-facts-never-set']],
  ['Shortest route to each ending', ['40-routes-to-endings']],
];

function table(res) {
  if (!res.rows.length) return el('p', { class: 'status', text: 'No rows.' });
  const cols = res.columns && res.columns.length ? res.columns : Object.keys(res.rows[0]);
  const fmt = (v) => (v === null || v === undefined ? 'null' : typeof v === 'object' ? JSON.stringify(v) : String(v));
  return el('table', {}, el('thead', {}, el('tr', {}, ...cols.map((c) => el('th', { text: c })))),
    el('tbody', {}, ...res.rows.map((r) => el('tr', {}, ...cols.map((c) => el('td', { text: fmt(r[c]) }))))));
}

async function runAsk(statements, shown, params) {
  const status = $('askstatus');
  const out = $('askout');
  status.className = 'status';
  status.textContent = 'Running…';
  out.replaceChildren();
  $('cypher').value = shown;
  try {
    let res = null;
    for (const s of statements) res = await call('ask', { text: s, params: params || null });
    status.textContent = `${res.rows.length} row${res.rows.length === 1 ? '' : 's'} in ${res.ms} ms`;
    out.replaceChildren(table(res));
  } catch (e) {
    status.className = 'status bad';
    status.textContent = e instanceof Timeout
      ? 'That query gave no answer in 2 seconds, so the page stopped it and started the engine again. Try a smaller question.'
      : e.message;
  }
}

function setupAsk() {
  $('ready').replaceChildren(...READY.map(([label, files]) => el('button', { type: 'button', text: label,
    onclick: () => runAsk(files.map((f) => statementOf(S.raw[f])), files.map((f) => S.raw[f]).join('\n\n')) })));
  $('askgo').onclick = () => {
    const text = $('cypher').value;
    const parts = text.split(/;\s*(?:\n|$)/).map(statementOf).filter(Boolean);
    runAsk(parts, text);
  };
  $('askreset').onclick = async () => { await call('reset-ask', {}, 30000); $('askstatus').textContent = 'The store was loaded again from the seed.'; $('askout').replaceChildren(); };
  const search = () => {
    const q = $('search').value.trim() || 'lamp oil';
    runAsk([statementOf(S.raw['42-search'])], S.raw['42-search'], { q });
  };
  $('searchgo').onclick = search;
  $('search').addEventListener('keydown', (e) => { if (e.key === 'Enter') search(); });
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
