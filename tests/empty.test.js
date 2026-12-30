// Empty screens: one look everywhere, and a button only when it really works for that person.
const assert = require('assert'); const { start } = require('./server'); const { seed, CODES } = require('./seed'); const { open } = require('./browser');
module.exports = async function (t) {
  const S = await start(), x = await seed(S, {}), SH = process.env.SHOTS, me = { id: 'p1', ev: 'ev1', role: 'p', ign: 'Kaelith', cats: [], conf: true, created: 0, code: CODES.p(1) };
  const as = (o = {}) => open(S, { key: CODES.p(1), m: 'p-p1', hash: 'cats', ...o }), txt = p => p.innerText('.wrap.lite .emp'), snap = async (p, n) => { if (SH) await p.screenshot({ path: `${SH}/empty-${n}.png` }) };
  await x.put('people', 'p1', me);
  for (const w of [1280, 390]) await t(`contestant without a category, ${w} px: picks one, waits, takes it back`, async () => {
    const p = await as({ w, init: { 'tr-theme': 'dark' } }); assert.match(await txt(p), /You are not in a category yet/); await snap(p, 'none-' + w);
    await p.click('.wrap.lite .emp [data-nl=looks]'); await p.waitForSelector('#nldlg [data-askc=c1]', { state: 'visible' }); await snap(p, 'dialog-' + w);
    await p.click('#nldlg [data-askc=c1]'); await p.click('#nldlg [data-nlx].pri'); await p.waitForTimeout(200);
    assert.match(await txt(p), /Waiting for the host[\s\S]*Halloween/); await snap(p, 'wait-' + w);
    await p.click('.wrap.lite .emp [data-nl=looks]'); await p.click('#nldlg [data-askc=c1]'); await p.click('#nldlg [data-nlx].pri'); await p.waitForTimeout(200);
    assert.match(await txt(p), /not in a category yet/); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await p.go('role'); assert.equal(await p.locator('#roleBody [data-nl=looks]:visible').count(), 1); await snap(p, 'role-' + w); assert.deepEqual(p.errs, []); await p.context().close() });
  await t("can't come, or the show has started: it says so, with no button that goes nowhere", async () => {
    await x.put('people', 'p1', { ...me, conf: false, no: true }); let p = await as(); assert.match(await txt(p), /You said you can't come/); await p.context().close();
    await x.put('people', 'p1', me); const h = await open(S, { key: x.key }); await h.evaluate(() => __t("runAct(()=>{RS.st[order()[0]]='done'})")); await h.waitForTimeout(600); await h.context().close();
    p = await as(); assert.match(await txt(p), /The show has started/); assert.equal(await p.locator('.wrap.lite .emp button').count(), 0); assert.deepEqual(p.errs, []); await p.context().close() });
  await t('host with nothing yet: every page says what is missing and leads on', async () => {
    const N = await start(), o = await N.rpc('wf_new_org', { p_name: 'New clan', p_password: 'password1' });
    const p = await open(N, { key: o.key }); await p.go('cats'); assert.match(await p.innerText('#catNone'), /No categories yet/); assert.equal(await p.isVisible('#catAdd'), false);
    await p.click('#catNew0'); await p.waitForTimeout(200); assert.ok(await p.isVisible('#acdlg')); await p.keyboard.press('Escape');
    for (const v of ['people', 'audit', 'run', 'judge', 'results', 'access']) { await p.go(v); assert.equal(await p.locator('.emp:visible').count(), 1, v); assert.match(await p.locator('.emp:visible').innerText(), /No event yet/) }
    await p.click('.emp:visible [data-newev]'); await p.waitForSelector('#newev', { state: 'visible' }); await p.waitForTimeout(300); await snap(p, 'newevent'); assert.deepEqual(p.errs, []); await p.context().close(); await N.close() });
};
