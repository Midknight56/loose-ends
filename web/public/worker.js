// The Relate engine runs here, in a module worker, so a slow query never freezes the page.
// The page ends this worker and starts a new one when a request gets no answer in time.
//
// Stores in this worker (all in memory, all loaded from the same seed script):
//   main  the story, for the map, the reader and search. Nothing writes to it.
//   ask   the store behind the free Cypher box. A visitor may change it; "Reset" loads it again.
//   edit  the copy changed by the last what-if, so its findings replay against that copy. Replaced by the next one.
//   a fresh store for every what-if and every check, dropped after use (the browser build has no transactions).

const engine = (file) => new URL(`./relate/${file}`, self.location.href).href;
let relate = null;
let seed = '';
let Q = {};
const dbs = {};

const ready = (async () => {
  relate = await import(engine('relate.js'));
  await relate.default();
})();

function message(err) {
  if (!err) return 'unknown error';
  if (typeof err === 'string') return err;
  return err.message || err.code || JSON.stringify(err);
}

function exec(db, text, params) {
  const env = JSON.parse(db.execute(text, params ? JSON.stringify(params) : null));
  if (env.error) throw new Error(message(env.error));
  return env;
}

const rows = (db, name, params) => exec(db, Q[name], params).rows;

function load() {
  const db = new relate.RelateDb();
  const texts = db.executeScript(seed, null);
  for (const t of texts) {
    const env = JSON.parse(t);
    if (env.error) throw new Error('seed: ' + message(env.error));
  }
  return db;
}

function fresh(pre, fn) {
  const db = load();
  try {
    for (const p of pre || []) rows(db, p.query, p.params);
    return fn(db);
  } finally {
    db.free();
  }
}

const KINDS = ['unreachable', 'locked_out', 'trap', 'stuck_visit', 'dead_stop', 'broken_link', 'fact_never_set', 'fact_skipped', 'gate_lock'];
const MAX_STATES = 50000;
const MAX_STEPS = 2000;

// The play walk, the same statements in the same order as loose_ends/checks.py: unfold the story into reader states.
function play(db) {
  const all = exec(db, 'MATCH (f:Fact) RETURN f.name AS name').rows.map((r) => r.name).sort();
  if (!rows(db, '60-play-start', { all })[0].states) return 0;
  let done = false;
  for (let i = 0; i < MAX_STEPS; i++) {
    rows(db, '61-play-step', { all });
    if (rows(db, '62-play-advance')[0].open === 0) { done = true; break; }
    const n = exec(db, 'MATCH (s:State) RETURN count(s) AS n').rows[0].n;
    if (n > MAX_STATES) throw new Error(`more than ${MAX_STATES} reader states: the walk stopped`);
  }
  if (!done) throw new Error(`more than ${MAX_STEPS} steps: the walk stopped`);
  rows(db, '63-play-mark-can-end');
  while (rows(db, '64-play-spread-can-end')[0].marked) { /* spread back one step at a time */ }
  return exec(db, 'MATCH (s:State) RETURN count(s) AS n').rows[0].n;
}

const routeOf = (db, name, params) => { const r = rows(db, name, params); return r.length ? r[0].route : null; };
const route = (db, scene) => routeOf(db, '30-route', { scene });

function collect(db) {
  const out = [];
  for (const r of rows(db, '20-unreachable')) out.push({ kind: 'unreachable', scene: r.scene, fact: null, route: null });
  for (const r of rows(db, '27-locked-out')) out.push({ kind: 'locked_out', scene: r.scene, fact: null, route: null, needs: r.needs });
  for (const r of rows(db, '21-traps')) out.push({ kind: 'trap', scene: r.scene, fact: null, route: route(db, r.scene) });
  for (const r of rows(db, '22-dead-stops')) out.push({ kind: 'dead_stop', scene: r.scene, fact: null, route: route(db, r.scene) });
  for (const r of rows(db, '23-broken-links')) out.push({ kind: 'broken_link', scene: r.scene, fact: null, route: route(db, r.scene), from: r.from.slice().sort() });
  for (const r of rows(db, '24-facts-never-set')) {
    out.push({ kind: 'fact_never_set', scene: null, fact: r.fact, route: null,
      needed_at: r.needed_at.filter(Boolean).sort(), assumed_at: r.assumed_at.filter(Boolean).sort() });
  }
  for (const r of rows(db, '25-assumed-facts')) {
    out.push({ kind: 'fact_skipped', scene: r.scene, fact: r.fact, route: routeOf(db, '37-route-to-state', { key: r.state }),
      set_by: [...new Set(r.set_by)].sort() });
  }
  for (const r of rows(db, '26-gates')) {
    out.push({ kind: 'gate_lock', scene: r.scene, fact: r.missing.slice().sort().join(', ') || null,
      closing: r.closing.slice().sort(), route: routeOf(db, '37-route-to-state', { key: r.state }) });
  }
  for (const r of rows(db, '28-stuck-visits')) {
    out.push({ kind: 'stuck_visit', scene: r.scene, fact: null, held: r.held,
      route: routeOf(db, '37-route-to-state', { key: r.state }) });
  }
  const order = Object.fromEntries(KINDS.map((k, i) => [k, i]));
  const key = (f) => [order[f.kind], f.scene || '', f.fact || ''];
  out.sort((x, y) => {
    const a = key(x), b = key(y);
    for (let i = 0; i < 3; i++) { if (a[i] < b[i]) return -1; if (a[i] > b[i]) return 1; }
    return 0;
  });
  return out;
}

// Findings on a fresh copy, after the what-if statements in `pre` (the browser build has no transactions).
const checks = (pre) => fresh(pre, (db) => {
  const states = play(db);
  return { findings: collect(db), states, partial: rows(db, '43-partial') };
});
const endings = () => fresh([], (db) => { play(db); return rows(db, '40-routes-to-endings'); });

self.onmessage = async (event) => {
  const { id, op } = event.data;
  try {
    await ready;
    let result;
    if (op === 'init') {
      seed = event.data.seed;
      Q = event.data.queries;
      for (const name of Object.keys(dbs)) { dbs[name].free(); delete dbs[name]; }
      dbs.main = load();
      dbs.ask = load();
      result = true;
    } else if (op === 'query') {
      result = rows(dbs[event.data.db || 'main'], event.data.name, event.data.params);
    } else if (op === 'edit') {
      if (dbs.edit) dbs.edit.free();
      dbs.edit = load();
      for (const p of event.data.pre) rows(dbs.edit, p.query, p.params);
      result = true;
    } else if (op === 'checks') {
      result = checks(event.data.pre);
    } else if (op === 'endings') {
      result = endings();
    } else if (op === 'facts') {
      result = exec(dbs.main, 'MATCH (f:Fact) RETURN f.name AS name ORDER BY name').rows.map((r) => r.name);
    } else if (op === 'route') {
      result = fresh([], (db) => { play(db); const r = rows(db, '30-route', { scene: event.data.scene }); return r.length ? r[0] : null; });
    } else if (op === 'ask') {
      // A play question runs on a fresh copy after the play walk; a typed question runs on the ask store.
      const run = (db) => {
        const t0 = performance.now();
        let env = null;
        for (const t of event.data.texts) env = exec(db, t, event.data.params);
        return { columns: env.columns, rows: env.rows, ms: Math.round(performance.now() - t0) };
      };
      result = event.data.play ? fresh([], (db) => { play(db); return run(db); }) : run(dbs.ask);
    } else if (op === 'reset-ask') {
      dbs.ask.free();
      dbs.ask = load();
      result = true;
    } else {
      throw new Error('unknown op ' + op);
    }
    self.postMessage({ id, result });
  } catch (err) {
    self.postMessage({ id, error: message(err) });
  }
};
