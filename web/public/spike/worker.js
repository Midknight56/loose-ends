const engine = (file) => new URL(`../relate/${file}`, self.location.href).href;
const ready = (async () => {
  const relate = await import(engine('relate.js'));
  await relate.default();
  return new relate.RelateDb();
})();
self.onmessage = async (event) => {
  const { id, kind, text } = event.data;
  const db = await ready;
  if (kind === 'script') {
    const texts = db.executeScript(text, null);
    self.postMessage({ id, result: texts.map ? texts.map((t) => JSON.parse(t)) : JSON.parse(texts) });
  } else {
    self.postMessage({ id, result: JSON.parse(db.execute(text, null)) });
  }
};
