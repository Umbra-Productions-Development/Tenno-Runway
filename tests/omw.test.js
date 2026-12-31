// "On my way" keeps the no-show button off for 15 s on every host's device, once per call, with the outline as the timer.
const assert = require('assert'); const { start } = require('./server'); const { seed, CODES } = require('./seed'); const { open } = require('./browser');
const wait = n => new Promise(r => setTimeout(r, n));
module.exports = async function (t) {
  const SH = process.env.SHOTS, base = { cur: 'p1|c1', phase: 'calling', calls: { 'p1|c1': 3 }, cs: 3, mode: 'manual' };
  const tap = (x, o = {}) => x.put('ready', 'ev1__omw-p1-c1-' + (o.n || 3) + '__p-p1', { id: 'ev1__omw-p1-c1-' + (o.n || 3) + '__p-p1', ev: 'ev1', key: 'omw', k: 'p1|c1', n: 3, cs: 3, m: 'p-p1', at: Date.now(), ...o });
  const off = p => p.$eval('#bNo', b => b.getAttribute('aria-disabled') === 'true');
  const isOff = p => p.waitForSelector('#bNo[aria-disabled=true]', { timeout: 8000 }), isOn = p => p.waitForSelector('#bNo:not([aria-disabled])', { timeout: 17000 });
  await t('host and co-host (clock 73 s slow) both wait, then can mark it', async () => {
    const S = await start(), x = await seed(S, { run: { ...base, callAt: Date.now() } });
    const [H, Q, C] = await Promise.all([open(S, { key: x.key, hash: 'run' }), open(S, { key: CODES.co, m: 'c-k3', hash: 'run', lang: 'pt', skew: -73000 }), open(S, { key: CODES.p(1), m: 'p-p1', hash: 'role', w: 390 })]);
    const T = (p, c) => p.evaluate(c => window.__t(c), c);
    assert.equal(await off(H), false); await H.focus('#bNo'); await C.click('#turn [data-omw]'); const t0 = Date.now(); assert.equal(await C.$('#turn [data-omw]'), null);
    await Promise.all([isOff(H), isOff(Q)]);
    assert.equal(await H.evaluate(() => document.activeElement.id), 'bNo', 'focus stays');
    assert.match(await H.textContent('#noW'), /^No-show available in \d+ s$/); assert.match(await Q.textContent('#noW'), /^Ausência liberada em \d+ s$/);
    assert.match(await H.textContent('#runLv'), /Kaelith is on the way\. No-show available in \d+ s/); assert.equal(await H.getAttribute('#bNo', 'aria-describedby'), 'noW');
    const d = await T(H, 'omwLeft(RS.cur)') - await T(Q, 'omwLeft(RS.cur)'); assert.ok(Math.abs(d) < 1500, 'same time on both: ' + d);
    await Q.evaluate(() => document.getElementById('bNo').click()); await H.keyboard.press('Enter'); await wait(400);
    assert.equal(await T(H, "RS.st['p1|c1']"), undefined); assert.equal(await T(Q, "RS.st['p1|c1']"), undefined); assert.match(await Q.textContent('#toastt'), /está a caminho\. Ausência liberada em/);
    assert.equal(await H.$eval('#bHere', b => b.disabled), false); assert.equal(await H.$eval('#bLater', b => b.disabled), false);
    await Promise.all([isOn(H), isOn(Q)]); const took = Date.now() - t0; assert.ok(took > 14000 && took < 17500, 'took ' + took);
    assert.equal(await H.$('#noW'), null); assert.equal(await H.$('.nob'), null); assert.ok(await H.$('.omw')); assert.equal(await H.textContent('#runLv'), 'No-show is available again');
    await Q.click('#bNo'); await wait(300); assert.equal(await T(Q, "RS.st['p1|c1']"), 'out');
    for (const p of [H, Q, C]) { assert.deepEqual(p.errs, []); await p.context().close() } await S.close() });
  await t('one tap per call; a new call gives a new one; last chance asks again', async () => {
    const S = await start(), x = await seed(S, { run: { ...base, calls: { 'p1|c1': 2 }, cs: 2, callAt: Date.now() } });
    const [H, C] = await Promise.all([open(S, { key: x.key, hash: 'run' }), open(S, { key: CODES.p(1), m: 'p-p1', hash: 'role', w: 390 })]), T = (p, c) => p.evaluate(c => window.__t(c), c), at = () => T(C, "Object.values(readyD).filter(x=>x.key==='omw').map(x=>x.at).join()");
    await C.click('#turn [data-omw]'); const a = await at(); await C.evaluate(() => { const b = document.createElement('button'); b.dataset.omw = 'p1|c1'; document.body.append(b); b.click(); b.remove() }); assert.equal(await at(), a, 'second tap changes nothing');
    await H.waitForSelector('.omw'); assert.equal(await H.$('#noW'), null, 'no no-show button yet, so no word about it');
    await H.click('#bAgain'); await wait(200); assert.equal(await off(H), true, 'the 15 s go on after a new call');
    await C.waitForSelector('#turn [data-omw]', { timeout: 8000 }); await C.click('#turn [data-omw]'); await wait(300);
    await H.click('#bLater'); await H.waitForFunction(() => window.__t('RS.cur') !== 'p1|c1'); await H.evaluate(() => window.__t("runAct(()=>callUp('p1|c1'))")); await wait(200);
    assert.equal(await T(H, "isOmw('p1|c1')"), false); await C.waitForSelector('#turn [data-omw]', { timeout: 8000 });
    for (const p of [H, C]) { assert.deepEqual(p.errs, []); await p.context().close() } await S.close() });
  await t('a tap from a clock that is ahead never waits longer than 15 s', async () => {
    const S = await start(), x = await seed(S, { run: { ...base, callAt: Date.now() } }); await tap(x, { at: Date.now() + 6e5 });
    const H = await open(S, { key: x.key, hash: 'run' }); await isOff(H); await isOn(H); assert.deepEqual(H.errs, []); await H.context().close(); await S.close() });
  await t('Automatic: the walk-up ends as always and nobody is marked a no-show', async () => {
    const S = await start(), x = await seed(S, { run: { ...base, callAt: Date.now() } }), H = await open(S, { key: x.key, hash: 'run' }), T = c => H.evaluate(c => window.__t(c), c);
    await H.evaluate(() => window.__t("runAct(()=>{RS.mode='auto';RS.running=true;RS.driver=DEV;RS.walk=6;RS.callAt=Date.now()})")); await tap(x); await isOff(H);
    await H.waitForFunction(() => window.__t('RS.phase') === 'on', null, { timeout: 12000 }); assert.equal(await T("RS.st['p1|c1']"), undefined); await wait(500); assert.equal(await H.textContent('#runLv'), ''); assert.deepEqual(H.errs, []); await H.context().close(); await S.close() });
  for (const [lang, w, th, sec] of [['pt', 1280, 'dark'], ['pt', 390, 'dark'], ['pt', 360, 'light', 1], ['en', 390, 'light']]) await t(`look and fit, ${lang} ${w} ${th}`, async () => {
    const S = await start(), x = await seed(S, { run: { ...base, callAt: Date.now(), ...(sec ? { later: { 'p1|c1': 'early' } } : {}) } }), p = await open(S, { key: x.key, hash: 'run', lang, w, init: { 'tr-theme': th } });
    await p.emulateMedia({ reducedMotion: w === 360 ? 'reduce' : 'no-preference' }); const y0 = await p.$eval('#bNo', b => b.offsetWidth); await tap(x, { at: Date.now() - 4000 }); await isOff(p); await wait(300);
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); assert.equal(await p.$eval('#bNo', b => b.offsetWidth), y0, 'same size');
    assert.equal(await p.$eval('.nob rect', r => getComputedStyle(r).animationTimingFunction), w === 360 ? 'steps(15)' : 'linear');
    if (SH) { await p.locator('#bNo').scrollIntoViewIfNeeded(); await p.locator('#stageIn').screenshot({ path: `${SH}/omw-${lang}-${w}.png` }) }
    assert.deepEqual(p.errs, []); await p.context().close(); await S.close() });
};
