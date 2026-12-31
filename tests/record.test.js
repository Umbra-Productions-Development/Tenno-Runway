// Save the record: one save lets the event go on, and every host still saves their own copy, also after the event is finished. A list one host hides stays on the others' screens.
const assert = require('assert'); const { start } = require('./server'); const { seed, CODES } = require('./seed'); const { open } = require('./browser');
const ALL = ['p1|c1', 'p2|c1', 'p3|c1', 'p4|c1', 'p1|c2', 'p3|c2', 'p5|c2', 'p6|c2'], T = (p, c) => p.evaluate(c => window.__t(c), c), tx = async p => (await p.innerText('.wrapc')).replace(/\s+/g, ' ');
const until = (p, x) => p.waitForFunction(x => { try { return __t(x) } catch (e) { return false } }, x, { timeout: 9000 }), SH = process.env.SHOTS;
module.exports = async function (t) {
  const on = (name, fn) => t(name, async () => { const S = await start(), x = await seed(S, { event: { prizes: [] }, run: { order: ALL, st: Object.fromEntries(ALL.map(k => [k, 'done'])), final: true, audEnd: true, hall: { at: 0 }, pic: { at: 0, end: 1 } } });
    for (const k of ALL) for (const j of ['j1', 'j2']) { const [q, c] = k.split('|'); await x.score(q, c, j, 8); if (c === 'c2') await x.score(q, c, j, 8, 'perf') }
    try { await fn(S, x, (o = {}) => open(S, { key: x.key, hash: 'run', ...o }), (o = {}) => open(S, { key: CODES.co, m: 'c-k3', hash: 'run', ...o })) } finally { await S.close() } });
  const save = async p => { const got = [], f = d => got.push(d.suggestedFilename()); p.on('download', f); await p.click('.wrapc [data-wsave]', { timeout: 5000 }).catch(async () => { throw Error('no save button: ' + await tx(p)) }); await p.waitForTimeout(1200); p.off('download', f); assert.deepEqual(got.sort(), ['Winter-runway-backup.json', 'Winter-runway-results.csv']) };
  const end = async (...ps) => { for (const p of ps) { assert.deepEqual(p.errs, []); await p.context().close() } };
  await on('the host saves: the event goes on, the co-host keeps the button, also after the event is finished', async (S, x, host, cohost) => {
    const h = await host(), c = await cohost(); assert.match(await tx(c), /Save the record/); assert.equal(await c.locator('.wrapc .nx [data-wsave].pri').count(), 1);
    await save(h); await until(c, '!!RS.saved'); assert.match(await tx(c), /The record is saved Saved by Host Save my copy/); assert.match(await tx(h), /Saved by Host Save again/);
    assert.equal(await c.locator('.wrapc .pri').count(), 1); assert.equal(await c.locator('.wrapc .pri[data-finev="1"]').count(), 1);   // the next step is the only gold button
    await h.click('.wrapc [data-finev="1"]'); await h.click('#dlgok'); await until(c, '!!curEv().done'); await c.waitForTimeout(200);
    await save(c); assert.match(await tx(c), /Saved by Host, Quen Save again/); await until(h, "Object.keys(RS.handed).length===2"); assert.match(await tx(h), /Saved by Host, Quen Save again/);
    await c.reload(); await c.waitForSelector('.wrapc [data-wsave]'); assert.match(await tx(c), /Save again/);
    const L = (await S.rpc('wf_pull', { p_key: x.key, p_since: 0 })).docs.filter(d => d.c === 'log').map(d => JSON.stringify(d.d)); assert.equal(L.filter(l => /Saved the record/.test(l)).length, 2); assert.ok(!L.some(l => /Handed over/.test(l)));
    const link = (await S.rpc('wf_link', { p_key: x.key, p_ev: 'ev1', p_on: true })).key; for (const k of [CODES.p(1), link]) assert.ok(!('handed' in (await S.rpc('wf_pull', { p_key: k, p_since: 0 })).docs.find(d => d.c === 'runs').d));
    await end(h, c) });
  await on('an event finished before anyone saved can still be saved, and the step is done', async (S, x, host) => {
    const h = await host(); await T(h, "(()=>{const e=curEv();e.done=Date.now();save('events',e);render()})()"); await save(h); assert.ok(await T(h, 'RS.saved')); assert.match(await tx(h), /Saved by Host/); await end(h) });
  await on('one host hides the list: only theirs, with Undo, and it stays hidden after a reload', async (S, x, host, cohost) => {
    const h = await host(), c = await cohost(); await h.click('.wrapc [data-wx]'); await h.waitForTimeout(3500); assert.equal(await h.locator('.wrapc').count(), 0); assert.equal(await c.locator('.wrapc').count(), 1);
    await h.reload(); await h.waitForTimeout(1200); assert.equal(await h.locator('.wrapc').count(), 0);
    await c.click('.wrapc [data-wx]'); await c.waitForTimeout(150); assert.equal(await c.locator('.wrapc').count(), 0); await c.getByRole('button', { name: 'Undo' }).last().click(); await c.waitForTimeout(150); assert.equal(await c.locator('.wrapc').count(), 1); await end(h, c) });
  for (const [w, th] of [[1280, 'dark'], [390, 'dark'], [360, 'light']]) await on(`it fits in Portuguese, ${w} px, ${th}`, async (S, x, host, cohost) => {
    const h = await host(); await save(h); await end(h); const c = await cohost({ w, lang: 'pt', init: { 'tr-theme': th } }); await c.waitForSelector('.wrapc [data-wsave]'); assert.match(await tx(c), /O registro está salvo Salvo por Anfitrião Salvar minha cópia/);
    assert.ok(await c.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); if (SH) await c.locator('.wrapc').screenshot({ path: `${SH}/record-${w}-${th}.png` }); await end(c) });
};
