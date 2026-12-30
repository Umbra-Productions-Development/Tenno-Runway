// The ready check on top of every page: only the team, one tap answers, its own sound once, and it can stand together with an announcement.
const assert = require('assert'); const { start } = require('./server'); const { seed, CODES } = require('./seed'); const { open } = require('./browser');
module.exports = async function (t) {
  const SH = process.env.SHOTS, spy = p => p.evaluate(() => { window.__notes = []; const o = OscillatorNode.prototype.start; OscillatorNode.prototype.start = function (...a) { window.__notes.push(this.frequency.value); return o.apply(this, a) } });
  const n = (p, f) => p.evaluate(f => window.__notes.filter(x => x === f).length, f), rdy = p => n(p, 1760), msg = p => n(p, 784);   // one note only that sound has
  const sees = p => p.waitForSelector('[data-rdytop]', { timeout: 9000 }), gone = p => p.waitForFunction(() => !document.querySelector('[data-rdytop]'), null, { timeout: 9000 });
  const on = async (S, o) => { const p = await open(S, o); await spy(p); await p.mouse.click(2, 2); return p }, done = async (...L) => { for (const p of L) { assert.deepEqual(p.errs, []); await p.context().close() } };
  const run = (name, fn) => t(name, async () => { const S = await start(), x = await seed(S, { run: { ready: null } }); try { await fn(S, x) } finally { await S.close() } });
  const J = { key: CODES.j1, m: 'j-j1' }, C = { key: CODES.cam, m: 'c-k1' };
  await run('the team sees it on any page, hears it once and answers with one tap; contestants and viewers do not', async (S, x) => {
    const link = (await S.rpc('wf_link', { p_key: x.key, p_ev: 'ev1', p_on: true })).key;
    const h = await on(S, { key: x.key, hash: 'run' }), j = await on(S, { ...J, hash: 'judge' }), c = await on(S, { ...C, hash: 'board', w: 390, h: 844, lang: 'pt' }), p = await on(S, { key: CODES.p(1), m: 'p-p1' }), v = await on(S, { show: link, hash: 'board' });
    await h.click('#rdyAsk'); await sees(j); await sees(c); await j.waitForTimeout(1500);
    assert.deepEqual([await rdy(j), await rdy(c), await rdy(h), await rdy(p), await rdy(v), await msg(j)], [1, 1, 0, 0, 0, 0]); for (const q of [h, p, v]) assert.equal(await q.locator('[data-rdytop]').count(), 0);
    if (SH) { await j.screenshot({ path: SH + '/r-judge.png' }); await c.screenshot({ path: SH + '/r-cam-pt.png' }) }
    await h.click('#msgOpen'); await h.fill('#msgT', 'HORA DO SHOW !!!'); await h.click('#msgGo'); await c.waitForSelector('.msgs [data-msgx]'); await c.waitForTimeout(1200); assert.equal(await msg(c), 1); assert.equal(await rdy(c), 1); assert.equal(await c.locator('#msgB .msgs').count(), 2);
    await c.go('role'); await c.waitForSelector('#roleBody .rdy [data-rdyme]', { timeout: 4000 }); if (SH) await c.screenshot({ path: SH + '/r-both-pt.png' }); assert.ok(await c.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await c.click('[data-rdytop]'); await gone(c); assert.match(await c.innerText('#roleBody .rdy'), /marcado como pronto/); assert.equal(await c.locator('#msgB .msgs').count(), 1); await h.waitForFunction(() => document.querySelector('.rdy .chip.ok'));
    await c.click('#undo'); await sees(c); await c.click('#roleBody .rdy [data-rdyme]'); await gone(c); assert.equal(await rdy(c), 1);
    await h.click('#rdySkip'); await gone(j); await done(h, j, c, p, v) });
  await run('a page opened later shows it without the sound, and it goes when the host changes to automatic', async (S, x) => {
    const h = await on(S, { key: x.key, hash: 'run' }); await h.click('#rdyAsk'); await h.waitForTimeout(1200); const j = await on(S, { ...J, hash: 'role' }); await sees(j); await j.waitForTimeout(1300); assert.equal(await rdy(j), 0);
    const d = (await S.rpc('wf_pull', { p_key: x.key, p_since: 0 })).docs.find(d => d.c === 'runs' && d.i === 'ev1').d; assert.equal(d.ready.go, false); await x.put('runs', 'ev1', { ...d, mode: 'auto' }); await gone(j); await done(h, j) });
};
