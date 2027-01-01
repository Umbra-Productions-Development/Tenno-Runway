// Judge scoring on a finished event: names drawn once, any judge's scores readable, nothing to press that changes a score.
const assert = require('assert'); const { start } = require('./server'); const { seed, CODES } = require('./seed'); const { open } = require('./browser');
const SH = process.env.SHOTS, K = ['p1|c1', 'p2|c1', 'p3|c1', 'p4|c1', 'p1|c2', 'p3|c2', 'p5|c2', 'p6|c2'];
module.exports = async function (t) {
  const S = await start(), x = await seed(S, { event: { done: Date.now() }, run: { order: K, st: Object.fromEntries(K.map(k => [k, 'done'])), final: true, locks: { c1: 1, c2: 1 } } });
  for (const [i, k] of K.entries()) { const [p, c] = k.split('|'); await x.score(p, c, 'j1', 6.5); if (c === 'c2') await x.score(p, c, 'j1', 6.5, 'perf'); if (i < 2) await x.score(p, c, 'j2', 9) }
  await x.put('scores', 'ev1__p1__c1__j1__note', { id: 'ev1__p1__c1__j1__note', ev: 'ev1', p: 'p1', c: 'c1', j: 'j1', cr: 'note', note: 'Great cape', at: Date.now() });
  const ghosts = P => P.evaluate(() => [...document.querySelectorAll('.dd>select')].filter(e => getComputedStyle(e).opacity !== '0').map(e => e.id)), rows = P => P.locator('#jBody .q2 li'), fits = P => P.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
  for (const [w, lang, theme] of [[1280, 'pt', 'dark'], [390, 'pt', 'light'], [360, 'en', 'dark']]) await t(`host, ${w} px ${lang} ${theme}: reads one judge, then another`, async () => {
    const P = await open(S, { key: x.key, hash: 'judge', w, h: 900, lang }); await P.evaluate(v => { document.documentElement.dataset.theme = v }, theme); await P.waitForSelector('#jBody .q2'); assert.deepEqual(await ghosts(P), []);
    assert.match(await P.textContent('.msgs.own.nlok .t'), lang === 'pt' ? /^Encerrado em \d+ de \S+\. Só visualização\.$/ : /^Finished on \w+ \d+\. View only\.$/);
    const pick = async n => { await P.click('#jPick .ddb'); await P.click(`#ddList li:has-text("${n}")`); await P.waitForFunction(n => document.querySelector('#jPick .ddb span').textContent === n, n) };
    assert.equal(await P.textContent('#jMeL'), lang === 'pt' ? 'Notas de' : 'Scores from'); assert.equal(await P.evaluate(() => getComputedStyle(document.querySelector('#jPick .ddb')).opacity), '1');
    await pick('Lady_Ordis'); assert.equal(await rows(P).count(), 8); assert.match(await rows(P).first().textContent(), /Kaelith6\.5Great cape/); if (SH) await P.screenshot({ path: `${SH}/ended-host-${w}.png`, fullPage: true });
    await pick('Cephalon_K'); assert.match(await rows(P).first().textContent(), /Kaelith9/); assert.match(await rows(P).nth(2).textContent(), lang === 'pt' ? /Sem nota/ : /No score/);
    assert.equal(await P.locator('#jBody button, #jBody .nxj').count(), 0); assert.ok(await fits(P)); assert.deepEqual(P.errs, []); await P.context().close() });
  await t('judge: thank you and their own scores, no picker', async () => {
    const P = await open(S, { key: CODES.j1, m: 'j-j1', hash: 'judge', w: 390, h: 844, lang: 'pt' }); await P.waitForSelector('#jBody .q2'); assert.equal(await P.locator('#jPick').isVisible(), false); assert.match(await P.textContent('.nxj'), /Você deu nota a todos os visuaisObrigado!/); assert.equal(await rows(P).count(), 8);
    assert.equal(await P.locator('#jBody button').count(), 0); assert.doesNotMatch(await P.textContent('#jSub'), /Dê nota/); assert.ok(await fits(P)); if (SH) await P.screenshot({ path: SH + '/ended-judge.png', fullPage: true }); assert.deepEqual(P.errs, []); await P.context().close() });
  await t('no dropdown is drawn twice on any page of a finished event', async () => {
    const P = await open(S, { key: x.key, hash: 'judge' }); for (const v of ['setup', 'people', 'run', 'results', 'judge']) { await P.evaluate(v => { location.hash = v }, v); await P.waitForFunction(v => document.body.dataset.v === v && document.body.classList.contains('ro'), v); assert.deepEqual(await ghosts(P), [], v) } await P.context().close() });
  await t('open it again: scoring is back', async () => {
    const P = await open(S, { key: x.key, hash: 'judge' }), e = (await S.db.query("select data from wf_docs where coll='events'")).rows[0].data; await P.waitForSelector('.jends'); await x.put('events', 'ev1', { ...e, done: 0 }); await P.waitForFunction(() => !document.querySelector('.jends') && document.querySelector('#jDone'), null, { timeout: 12000 }); assert.equal(await P.textContent('#jMeL'), 'Enter scores for'); assert.deepEqual(P.errs, []); await P.context().close() });
  await S.close();
};
