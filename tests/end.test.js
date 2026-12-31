// Ending a presentation: the two buttons say what happens next, and do it. They fit on a phone in both languages.
const assert = require('assert'); const { start } = require('./server'); const { seed } = require('./seed'); const { open } = require('./browser');
module.exports = async function (t) {
  const S = await start(), x = await seed(S, { run: { vote: 0, cur: 'p1|c1', phase: 'on', timer: { start: null, acc: 5000, run: false } } }), SH = process.env.SHOTS;
  const W = { en: ['End', 'End without calling the next'], pt: ['Encerrar', 'Encerrar sem chamar o próximo'] };
  for (const [lang, w] of [['pt', 390], ['en', 390], ['pt', 360], ['pt', 1280]]) await t(`labels and fit, ${lang}, ${w} px`, async () => {
    const p = await open(S, { key: x.key, hash: 'run', w, lang, init: { 'tr-theme': 'dark' } }); await p.waitForSelector('#bDone', { state: 'visible' }); await p.waitForTimeout(150);
    assert.deepEqual([await p.innerText('#bDone'), await p.innerText('#bDoneOnly')], W[lang]);
    assert.equal(await p.getAttribute('#bDone', 'title'), lang === 'pt' ? 'Encerra esta apresentação e chama o próximo participante' : 'Ends this presentation and calls the next entrant');
    assert.ok(await p.evaluate(() => ['bDone', 'bDoneOnly'].every(i => { const e = document.getElementById(i), r = e.getBoundingClientRect(); return e.scrollWidth <= e.clientWidth && r.right <= innerWidth && r.height < 50 }) && document.documentElement.scrollWidth <= innerWidth));
    if (SH) { await p.locator('#bDone').scrollIntoViewIfNeeded(); await p.locator('#stageIn').screenshot({ path: `${SH}/end-${lang}-${w}.png` }) } assert.deepEqual(p.errs, []); await p.context().close() });
  await t('End without calling the next calls nobody, End calls the next person', async () => {
    const p = await open(S, { key: x.key, hash: 'run' }), T = c => p.evaluate(c => window.__t(c), c);
    await p.click('#bDoneOnly'); await p.waitForTimeout(300); assert.equal(await T('RS.cur'), null); assert.equal(await T("RS.st['p1|c1']"), 'done');
    await p.click('#bCall'); await p.waitForTimeout(200); const a = await T('RS.cur'); assert.ok(a); await p.click('#bHere'); await p.click('#bDone'); await p.waitForTimeout(300);
    const b = await T('RS.cur'); assert.ok(b && b !== a); assert.equal(await T('RS.phase'), 'calling'); assert.deepEqual(p.errs, []); await p.context().close() });
  await t('with voting time, the hint on End says the judges vote first', async () => {
    const N = await start(), y = await seed(N, { run: { vote: 30, cur: 'p1|c1', phase: 'on' } }), p = await open(N, { key: y.key, hash: 'run' });
    assert.match(await p.getAttribute('#bDone', 'title'), /^Ends this presentation\. Judges get 30 s to vote/); await p.context().close(); await N.close() });
};
