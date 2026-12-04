// The Relate engine runs here, in a module worker, so a slow query never freezes the page.
// The page ends this worker and starts a new one when a request gets no answer in time.
//
// Stores in this worker (all in memory, all loaded from the same seed script):
//   main  the story, for the map, the reader and search. Nothing writes to it.
//   ask   the store behind the free Cypher box. A visitor may change it; "Reset" loads it again.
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

function route(db, scene) {
  const r = rows(db, '30-route', { scene });
  return r.length ? r[0].route : null;
}

const KINDS = ['unreachable', 'trap', 'dead_stop', 'broken_link', 'fact_never_set', 'fact_skipped', 'gate_lock'];

// The same order of queries as loose_ends/checks.py.
function checks(pre) {
  const base = fresh(pre, (db) => {
    rows(db, '10-mark-reachable');
    rows(db, '11-mark-can-end');
    const out = [];
    for (const r of rows(db, '20-unreachable')) out.push({ kind: 'unreachable', scene: r.scene, fact: null, route: null });
    for (const r of rows(db, '21-traps')) out.push({ kind: 'trap', scene: r.scene, fact: null, route: route(db, r.scene) });
    for (const r of rows(db, '22-dead-stops')) out.push({ kind: 'dead_stop', scene: r.scene, fact: null, route: route(db, r.scene) });
    for (const r of rows(db, '23-broken-links')) out.push({ kind: 'broken_link', scene: r.scene, fact: null, route: route(db, r.scene), from: r.from.slice().sort() });
    for (const r of rows(db, '24-facts-never-set')) {
      out.push({ kind: 'fact_never_set', scene: null, fact: r.fact, route: null,
        needed_at: r.needed_at.filter(Boolean).sort(), assumed_at: r.assumed_at.filter(Boolean).sort() });
    }
    return { out, assumed: rows(db, '25-assumed-facts'), gates: rows(db, '26-gates') };
  });
  const out = base.out;
  const never = new Set(out.filter((f) => f.kind === 'fact_never_set').map((f) => f.fact));
  const skipRoute = (fact, scene) => fresh([...(pre || []), { query: '31-remove-setters', params: { fact } }], (db) => route(db, scene));
  for (const a of base.assumed) {
    if (never.has(a.fact)) continue;
    const r = skipRoute(a.fact, a.scene);
    if (r) out.push({ kind: 'fact_skipped', scene: a.scene, fact: a.fact, route: r, set_by: a.set_by.slice().sort() });
  }
  for (const g of base.gates) {
    for (const fact of [...new Set(g.facts)].sort()) {
      const r = skipRoute(fact, g.scene);
      if (r) { out.push({ kind: 'gate_lock', scene: g.scene, fact, route: r }); break; }
    }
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

function withoutFact(fact) {
  return fresh([{ query: '31-remove-setters', params: { fact } }], (db) =>
    rows(db, '33-uses-fact', { fact }).map((r) => ({ scene: r.scene, route: route(db, r.scene) })));
}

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
      result = rows(dbs.main, event.data.name, event.data.params);
    } else if (op === 'checks') {
      result = checks(event.data.pre);
    } else if (op === 'without-fact') {
      result = withoutFact(event.data.fact);
    } else if (op === 'ask') {
      const t0 = performance.now();
      const env = exec(dbs.ask, event.data.text, event.data.params);
      result = { columns: env.columns, rows: env.rows, ms: Math.round(performance.now() - t0) };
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
