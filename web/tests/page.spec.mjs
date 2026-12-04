import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const planted = JSON.parse(fs.readFileSync(path.join(root, 'tests', 'planted.json'), 'utf8'));
const fixture = (name) => path.join(root, 'tests', 'fixtures', name);
const shots = process.env.SHOTS ? path.resolve(process.env.SHOTS) : null;
const shot = async (page, name) => { if (shots) await page.screenshot({ path: path.join(shots, name + '.png') }); };

async function open(page, url = '/') {
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(url);
  await page.waitForSelector('body[data-ready]', { timeout: 60000 });
  expect(await page.getAttribute('body', 'data-ready')).toBe('1');
  await expect(page.locator('#counter')).toContainText('loose end', { timeout: 60000 });
  return errors;
}

const cards = (page, sel = '#findings') => page.locator(`${sel} .card[data-kind]`).evaluateAll((cs) =>
  cs.map((c) => [c.dataset.kind, c.dataset.scene || null, c.dataset.fact || null]));

test('the page shows the same graph and the same loose ends as the store', async ({ page }) => {
  const errors = await open(page);
  await expect(page.locator('#counter')).toContainText(`${planted.findings.length} loose ends in ${planted.scenes} scenes`);
  await expect(page.locator('#counter')).toHaveText(`${planted.findings.length} loose ends in ${planted.scenes} scenes92 of 1810 words sit in scenes no reader can reach`);
  await expect(page.locator('.scene-node')).toHaveCount(planted.scenes);
  expect(await cards(page)).toEqual(planted.findings);
  await expect(page.locator('#wasted')).toContainText('803 reader states');
  await shot(page, '01-first-view');
  expect(errors).toEqual([]);
});

test('a click on a loose end lights its route on the map', async ({ page }) => {
  await open(page);
  const trap = page.locator('#findings .card[data-kind="trap"][data-scene="fog-3"]');
  await trap.getByRole('button', { name: 'Show the route' }).click();
  await expect(page.locator('.scene-node.lit')).toHaveCount(6);
  expect(await page.locator('.edge.lit').count()).toBeGreaterThanOrEqual(5);
  await shot(page, '02-route-lit');
  const skipped = page.locator('#findings .card[data-kind="fact_skipped"]');
  await skipped.getByRole('button', { name: 'Show the query' }).click();
  await expect(skipped.locator('pre')).toContainText('play walk');
  await expect(skipped.locator('pre')).toContainText('NOT f.name IN x.facts');
  expect((await skipped.locator('pre').textContent()).startsWith('// The check:')).toBe(true);
});

test('reading from the start can fall into the fog trap and meet an unset fact', async ({ page }) => {
  await open(page, '/?tab=read');
  await page.getByRole('button', { name: 'Take the cliff path' }).click();
  await page.getByRole('button', { name: 'Climb the cliff path' }).click();
  await page.getByRole('button', { name: 'Follow the edge into the fog' }).click();
  await expect(page.locator('#scene .warn')).toContainText('no way on leads to any ending');
  await page.getByRole('button', { name: 'Start again' }).click();
  await expect(page.locator('#trail')).toHaveText('Your route: dock');
  for (const name of ['Take the cliff path', 'Climb the cliff path', 'Keep climbing', 'Go down to the lighthouse', 'Go inside', 'Climb the stairs', 'Keep climbing', 'Climb to the gallery']) {
    await page.getByRole('button', { name, exact: true }).click();
  }
  await expect(page.locator('#scene .var.unset')).toHaveText('$keeper_name');
  await shot(page, '03-reader-unset-fact');
});

test('"Read it" replays the route from a fresh reader, and a map click is only a preview', async ({ page }) => {
  await open(page);
  // walk somewhere first and pick up a fact, so a replay that kept old facts would show
  await page.getByRole('tab', { name: 'Read it' }).click();
  await page.getByRole('button', { name: 'Run to the harbour master' }).click();
  await expect(page.locator('#readfacts')).toContainText('$boat_name');
  await page.getByRole('tab', { name: 'Loose ends' }).click();
  const gallery = page.locator('#findings .card[data-kind="fact_skipped"][data-scene="gallery"]');
  const route = (await gallery.locator('.route').textContent()).split(' › ');
  await gallery.getByRole('button', { name: 'Read it' }).click();
  await expect(page.locator('#trail')).toHaveText('Your route: ' + route.join(' › '));
  await expect(page.locator('#readfacts')).toHaveText('Facts set on your route: $boat_count');
  await expect(page.locator('#scene .var.unset')).toHaveText('$keeper_name');
  // a map click shows the scene, but the route and the facts stay as they were
  await page.locator('.scene-node[data-scene="cottage"]').click();
  await expect(page.locator('#readmode')).toHaveText('Preview of cottage. This is not a step on your route.');
  await expect(page.locator('#trail')).toHaveText('Your route: ' + route.join(' › '));
  await expect(page.locator('#readfacts')).toHaveText('Facts set on your route: $boat_count');
  await page.getByRole('button', { name: 'Back to your route' }).click();
  await expect(page.locator('#readmode')).toHaveText('');
  // the gate: replayed, every choice is shut
  await page.getByRole('tab', { name: 'Loose ends' }).click();
  await page.locator('#findings .card[data-kind="gate_lock"]').getByRole('button', { name: 'Read it' }).click();
  await expect(page.locator('#trail')).toHaveText('Your route: dock › slipway › boathouse');
  await expect(page.locator('#scene .warn')).toContainText('The reader is locked in');
  await expect(page.locator('#choices button:enabled')).toHaveCount(0);
  await shot(page, '12-gate-replayed');
});

test('what if: cutting the lighthouse door makes new loose ends, and nothing is saved', async ({ page }) => {
  await open(page, '/?tab=whatif');
  await page.locator('#cutscene').selectOption('lighthouse-door');
  await page.getByRole('button', { name: 'Check without this scene' }).click();
  await expect(page.locator('#whatifout h4')).toHaveText(`If "lighthouse-door" is cut: ${planted.whatif['cut lighthouse-door']} new loose ends`);
  await expect(page.locator('#whatifout .card')).toHaveCount(planted.whatif['cut lighthouse-door']);
  await shot(page, '04-whatif-cut');
  await page.getByRole('tab', { name: 'Loose ends' }).click();
  await expect(page.locator('#findings .card')).toHaveCount(planted.findings.length);
});

test('what if: removing a fact keeps every scene', async ({ page }) => {
  await open(page, '/?tab=whatif');
  await page.locator('#cutfact').selectOption('has_oil');
  await page.getByRole('button', { name: 'Check without this fact' }).click();
  await expect(page.locator('#whatifout h4')).toHaveText(`If no scene set $has_oil: ${planted.whatif['without has_oil']} new loose ends`);
  await page.locator('#cutfact').selectOption('boat_count');
  await page.getByRole('button', { name: 'Check without this fact' }).click();
  await expect(page.locator('#whatifout h4')).toHaveText('If no scene set $boat_count: 1 new loose end');
  expect(await cards(page, '#whatifout')).toEqual([['fact_never_set', null, 'boat_count']]);
  await expect(page.locator('.scene-node.cut')).toHaveCount(0);
  await expect(page.locator('.scene-node')).toHaveCount(planted.scenes);
});

test('what if: a card replays in the edited copy, where a choice open in the story is shut', async ({ page }) => {
  await open(page);
  // in the story: the shortest route to the oil store, then up to the lamp room, where the lamp can be filled
  await page.locator('.scene-node[data-scene="oil-store"]').click();
  await page.getByRole('button', { name: 'Read the shortest route here' }).click();
  await expect(page.locator('#readfacts')).toContainText('$has_oil');
  await expect(page.locator('#readcopy')).toHaveText('');
  const up = ['Climb the stairs', 'Keep climbing', 'Climb to the gallery', 'Go into the lamp room'];
  for (const name of up) await page.getByRole('button', { name, exact: true }).click();
  await expect(page.getByRole('button', { name: 'Fill the lamp with oil' })).toBeEnabled();
  // in the copy with no scene setting $has_oil: the same walk, and the choice is shut
  await page.getByRole('tab', { name: 'What if' }).click();
  await page.locator('#cutfact').selectOption('has_oil');
  await page.getByRole('button', { name: 'Check without this fact' }).click();
  const oil = page.locator('#whatifout .card[data-kind="trap"][data-scene="oil-store"]');
  await oil.getByRole('button', { name: 'Read it' }).click();
  await expect(page.locator('#readcopy')).toContainText('You are reading the edited copy: if no scene set $has_oil');
  await expect(page.locator('#readfacts')).not.toContainText('$has_oil');
  await expect(page.locator('#scene .warn')).toContainText('no way on leads to any ending');
  for (const name of up) await page.getByRole('button', { name, exact: true }).click();
  await expect(page.getByRole('button', { name: 'Fill the lamp with oil' })).toBeDisabled();
  await shot(page, '13-whatif-replay');
});

test('open your story: a local Twee file gets the same map, checks, reader and what if', async ({ page }) => {
  await open(page);
  await page.locator('#openfile').setInputFiles(fixture('conditions.twee'));
  await expect(page.locator('#importnote')).toContainText('Read "Conditions" from conditions.twee: 1 scene, 7 choices, 6 facts');
  await expect(page.locator('#importnote')).toContainText('4 forms in 1 passage could not be read, so this check is partial');
  await expect(page.locator('#importnote .unread li')).toHaveCount(4);
  await expect(page.locator('#importnote')).toContainText('<<if>> condition not read (its links read as always open) ×1');
  await expect(page.locator('#counter')).toContainText('in 8 scenes');
  await expect(page.locator('#counter')).toContainText('Partial check: 1 passage not read in full');
  await expect(page.locator('#wasted')).toContainText('This check is partial: Start hold forms that were not read');

  // the branch order story: both facts are set, so only the first branch shows, and the fog is never entered
  await page.locator('#openfile').setInputFiles(fixture('branch-order.twee'));
  await expect(page.locator('#importnote')).toContainText('Every macro, branch and set in it was read.');
  await expect(page.locator('#counter')).toContainText('1 loose end in 3 scenes');
  await expect(page.locator('#counter')).not.toContainText('Partial');
  expect(await cards(page)).toEqual([['locked_out', 'Fog', null]]);
  await page.getByRole('tab', { name: 'Read it' }).click();
  await expect(page.getByRole('button', { name: 'Enter fog' })).toBeDisabled();
  await expect(page.locator('#choices')).toContainText('closed by $pass');
  await page.getByRole('tab', { name: 'Loose ends' }).click();

  await page.locator('#openfile').setInputFiles(fixture('two-exits.twee'));
  await expect(page.locator('#importnote')).toContainText('Every macro, branch and set in it was read.');
  await expect(page.locator('#importnote')).not.toContainText('null');
  await expect(page.locator('#importnote p')).toHaveCount(2);
  await expect(page.locator('#counter')).toContainText('1 loose end in 5 scenes');
  await expect(page.locator('.scene-node')).toHaveCount(5);
  expect(await cards(page)).toEqual([['gate_lock', 'Room', 'bread, iron']]);
  await shot(page, '11-open-your-story');
  await page.locator('#findings .card[data-kind="gate_lock"]').getByRole('button', { name: 'Read it' }).click();
  await expect(page.locator('#trail')).toHaveText('Your route: Start › Room');
  await expect(page.locator('#choices button:enabled')).toHaveCount(0);
  await page.getByRole('tab', { name: 'What if' }).click();
  await page.locator('#cutscene').selectOption('Smith');
  await page.getByRole('button', { name: 'Check without this scene' }).click();
  // with the smith gone, nobody sets $iron any more
  await expect(page.locator('#whatifout h4')).toHaveText('If "Smith" is cut: 1 new loose end');
  await expect(page.locator('#whatifout')).not.toContainText('null');
  await expect(page.locator('#whatifout')).not.toContainText('partial');
  expect(await cards(page, '#whatifout')).toEqual([['fact_never_set', null, 'iron']]);

  await page.getByRole('button', { name: 'Back to the demo' }).click();
  await expect(page.locator('#counter')).toContainText(`${planted.findings.length} loose ends in ${planted.scenes} scenes`);
});

test('freeze test: a runaway query is stopped and the page still answers', async ({ page }) => {
  await open(page, '/?tab=ask');
  await page.locator('#cypher').fill('UNWIND range(1, 200000000) AS i WITH i WHERE i % 7 = 3 RETURN count(*) AS n');
  const t0 = Date.now();
  await page.getByRole('button', { name: 'Run', exact: true }).click();
  await expect(page.locator('#askstatus')).toContainText('no answer in 2 seconds', { timeout: 15000 });
  expect(Date.now() - t0).toBeLessThan(8000);
  await page.getByRole('button', { name: 'Which scenes does no link reach?' }).click();
  await expect(page.locator('#askout td')).toHaveText(['old-letter', 'smugglers-cove'], { timeout: 15000 });
  await page.getByRole('button', { name: 'Where can every way out be shut?' }).click();
  await expect(page.locator('#askout td').first()).toHaveText('boathouse', { timeout: 15000 });
  await page.locator('#search').fill('lamp oil');
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  await expect(page.locator('#askout td').first()).toHaveText('lamp-room');
  await shot(page, '05-ask-search');
});

test('fits a small phone with no sideways scroll', async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 360, height: 740 } });
  await open(page);
  const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(over).toBeLessThanOrEqual(0);
  await shot(page, '06-phone');
  await page.close();
});

test('one rule for facts: computed sets, guarded lines and chained sets read the same in the page as in the checks', async ({ page }) => {
  await open(page);
  // a what if copy is in use ...
  await page.getByRole('tab', { name: 'What if' }).click();
  await page.locator('#cutfact').selectOption('has_oil');
  await page.getByRole('button', { name: 'Check without this fact' }).click();
  await page.locator('#whatifout .card[data-kind="trap"][data-scene="oil-store"]').getByRole('button', { name: 'Read it' }).click();
  await expect(page.locator('#readcopy')).not.toHaveText('');
  // ... and a new story clears it
  await page.locator('#openfile').setInputFiles(fixture('guarded-prose.twee'));
  await expect(page.locator('#counter')).toContainText('0 loose ends in 3 scenes');
  await page.getByRole('tab', { name: 'Read it' }).click();
  await page.getByRole('button', { name: 'Start again' }).click();
  await expect(page.locator('#readcopy')).toHaveText('');
  // the line inside <<if $keeper>> does not show for a reader without $keeper
  await page.locator('#choices').getByRole('button', { name: 'Gallery', exact: true }).click();
  await expect(page.locator('#scene')).not.toContainText('greets you');
  await expect(page.locator('#scene')).not.toContainText('nothing on your route set it');
  await page.getByRole('button', { name: 'Start again' }).click();
  await page.locator('#choices').getByRole('button', { name: 'Cottage', exact: true }).click();
  await expect(page.locator('#scene h2')).toContainText('Cottage');
  await page.locator('#choices').getByRole('button', { name: 'Gallery', exact: true }).click();
  await expect(page.locator('#scene')).toContainText('greets you');

  // a computed value sets nothing: the check is partial and the only exit stays shut
  await page.locator('#openfile').setInputFiles(fixture('computed-gate.twee'));
  await expect(page.locator('#counter')).toContainText('Partial check: 1 passage not read in full');
  await expect(page.locator('#importnote')).toContainText('<<set>> to a computed value (read as no change) ×1');
  await page.getByRole('tab', { name: 'Read it' }).click();
  await page.getByRole('button', { name: 'Start again' }).click();
  await expect(page.locator('#choices').getByRole('button', { name: /^Finish/ })).toBeDisabled();
  // a what if on a partial check says so
  await page.getByRole('tab', { name: 'What if' }).click();
  await page.locator('#cutscene').selectOption('Finish');
  await page.getByRole('button', { name: 'Check without this scene' }).click();
  await expect(page.locator('#whatifout')).toContainText('This check is partial: Start holds forms that were not read');
  await expect(page.locator('#whatifout')).not.toContainText('null');

  // chained sets: $z depends on $y, set in the same passage, so it is read against the facts held on arrival
  await page.locator('#openfile').setInputFiles(fixture('chain-set.twee'));
  await expect(page.locator('#counter')).toContainText('Partial check');
  await page.getByRole('tab', { name: 'Read it' }).click();
  await page.getByRole('button', { name: 'Start again' }).click();
  await page.locator('#choices').getByRole('button', { name: 'Go in', exact: true }).click();
  await expect(page.locator('#readfacts')).toContainText('$y');
  await expect(page.locator('#readfacts')).not.toContainText('$z');
  await expect(page.locator('#choices').getByRole('button', { name: /^Out/ })).toBeDisabled();
});

test('the forms the importer reads are listed beside "Open your story"', async ({ page }) => {
  await open(page);
  const forms = page.locator('.maptools #forms');
  await expect(forms).toBeVisible();
  await forms.locator('summary').click();
  await expect(forms).toContainText('<<elseif>>');
  await expect(forms).toContainText('(else-if:)[ ]');
  await expect(forms).toContainText('set to true, a number other than 0, or some text');
  await expect(forms).toContainText('listed for its passage, and the check is labelled partial');
  await shot(page, '14-what-it-reads');
});
