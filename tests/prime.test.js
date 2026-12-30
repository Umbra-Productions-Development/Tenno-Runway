// Prime in free categories (Dec 30): allowed by default, one switch for Prime accessories, and started events keep the rules they had.
const assert = require('assert'); const { start } = require('./server'); const { seed, CODES } = require('./seed'); const { open } = require('./browser');
const cat = (id, o = {}) => ({ id, name: id, tier: 'free', theme: '', base: 'all', rules: {}, items: [], created: 5, ...o });
const PAID = ['skin:Deluxe', 'skin:TennoGen', 'skin:Heirloom'], none = Object.fromEntries([...PAID, 'skin:Prime'].map(k => [k, 'none']));
const docs = async (S, key) => JSON.parse(JSON.stringify((await S.db.query("select id,data from wf_docs where coll='categories'")).rows)).reduce((a, r) => (a[r.id] = r.data, a), {});
module.exports = async function (t) {
  const SH = process.env.SHOTS, snap = async (p, n) => { if (SH) await p.screenshot({ path: `${SH}/prime-${n}.png`, fullPage: true }) };
  const can = (p, c, n) => p.evaluate(([c, n]) => __t(`canOne(cats.find(c=>c.id==='${c}'),CATIX[${JSON.stringify(n.toLowerCase())}])[0]`), [c, n]);
  const noWide = async p => assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'wider than the screen');
  await t('what is a Prime accessory: every Prime item in the list is sorted as the wiki says', async () => {
    const S = await start(), x = await seed(S), p = await open(S, { key: x.key });
    const L = await p.evaluate(() => __t("CAT.filter(x=>/\\bPrime\\b/.test(x.n)).map(x=>[x.t,x.n,primeOf(x.n),costFull(x.n,x.t)])")), of = n => L.find(x => x[1] === n);
    if (process.env.LIST) console.log(L.filter(x => x[2] === 'own' && x[0] !== 'Skin' && x[0] !== 'Helmet').map(x => x[1]).join(', '));
    for (const n of ['Ember Prime Skin', 'Ember Prime Helmet', 'Voruna Prime Leg Armor', 'Lavos Prime Arterial Tubes', 'Eos Prime Chest Plate', 'Nikana Prime Sugatra', 'Chordalla Prime']) assert.deepEqual(of(n).slice(2), ['own', 'free'], n);
    for (const n of ['Avia Prime Syandana', 'Edo Prime Chest Plate', 'Oni Prime Ephemera', 'Cycuta Prime Sigil', 'Mesa Prime Montesa Helmet', 'Merulina Prime Syandana', 'Prime Finish Palette', 'Saita Prime Hood']) assert.deepEqual(of(n).slice(2), ['acc', ''], n);
    assert.equal(of('Excalibur Prime Skin')[3], 'paid'); assert.equal(await p.evaluate(() => __t("primeOf('Primed Ammo Chain')")), '');
    for (const T of ['Syandana', 'Ephemera', 'Sigil', 'Operator outfit', 'Operator look', 'Palette']) assert.ok(L.filter(x => x[0] === T).every(x => x[2] === 'acc'), T);
    await p.context().close(); await S.close() });
  await t('new free category: Prime is open, the switch blocks only the accessories, everywhere', async () => {
    const S = await start(), x = await seed(S), p = await open(S, { key: x.key, hash: 'cats' });
    await p.evaluate(() => __t("goCat(newCategory('Fresh','','','free',false).id);render()")); const id = await p.evaluate(() => __t('selCat'));
    await p.click('[data-wg=skins]'); assert.equal(await p.getAttribute('[data-kr="skin:Prime|all"]', 'aria-pressed'), 'true'); assert.equal(await p.locator('#rulesT .wlk').count(), 3);
    assert.equal(await p.getAttribute('#catPrimeSw [data-pacc=ok]', 'aria-pressed'), 'true'); await snap(p, 'host-ok');
    assert.equal(await can(p, id, 'Ember Prime Skin'), 'ok'); assert.equal(await can(p, id, 'Avia Prime Syandana'), 'ok'); assert.equal(await can(p, id, 'Excalibur Prime Skin'), 'no'); assert.equal(await can(p, id, 'Abrasys Syandana'), 'ask');
    await p.evaluate(() => __t("addItem('Avia Prime Syandana','Syandana')")); await p.click('#catPrimeSw [data-pacc=no]'); await p.waitForTimeout(500);
    assert.equal(await can(p, id, 'Ember Prime Skin'), 'ok'); assert.equal(await can(p, id, 'Ember Prime Armor'), 'ok'); assert.equal(await can(p, id, 'Avia Prime Syandana'), 'no'); assert.match(await p.innerText('#rulesT'), /no Prime accessories/);
    await snap(p, 'host-no'); await p.click('#catPvB'); assert.match(await p.innerText('#catPv'), /Prime accessories\s*Not allowed/); await snap(p, 'view-no'); await p.click('#catPvB');
    assert.equal((await docs(S))[id].pa, 'no'); await p.click('#catPrimeSw [data-pacc=ok]'); await p.click('#catPvB'); assert.match(await p.innerText('#catPv'), /Prime accessories\s*Allowed/); await p.click('#catPvB');
    await p.click('#catTierSw [data-tier=paid]'); assert.equal(await can(p, id, 'Avia Prime Syandana'), 'ok'); await p.click('#catPrimeSw [data-pacc=no]'); assert.equal(await can(p, id, 'Avia Prime Syandana'), 'no');
    await p.click('#catCopy', { force: true }).catch(() => {}); assert.deepEqual(p.errs, []); await p.context().close(); await S.close() });
  await t('older categories: open up once before the show, never after it starts', async () => {
    const S = await start(), x = await seed(S);
    await x.put('categories', 'c1', cat('c1')); await x.put('categories', 'old', cat('old', { base: undefined, rules: none })); await x.put('categories', 'lst', cat('lst', { base: 'list' })); await x.put('categories', 'paid', cat('paid', { tier: 'paid' })); await x.put('categories', 'said', cat('said', { rules: { 'skin:Prime': 'none' } }));
    const j = await open(S, { key: CODES.j1, m: 'j-j1' }); await j.waitForTimeout(900); assert.equal((await docs(S)).c1.pr, undefined, 'only the host updates'); assert.equal(await can(j, 'c1', 'Ember Prime Skin'), 'no'); await j.context().close();
    const p = await open(S, { key: x.key, hash: 'cats' }); await p.waitForTimeout(1500); const d = await docs(S);
    assert.equal(d.c1.pr, 1); assert.equal(d.old.rules['skin:Prime'], 'all'); assert.equal(d.old.rules['skin:Deluxe'], 'none'); assert.equal(d.paid.pr, undefined); assert.equal(d.said.rules['skin:Prime'], 'none');
    assert.equal(await can(p, 'c1', 'Ember Prime Skin'), 'ok'); assert.equal(await can(p, 'lst', 'Ember Prime Skin'), 'no'); assert.equal(await can(p, 'said', 'Ember Prime Skin'), 'no'); assert.deepEqual(p.errs, []); await p.context().close(); await S.close() });
  for (const [n, run, event] of [['started', { st: { 'p1|c1': 'done' } }, {}], ['locked', { locks: { c1: 1 } }, {}], ['finished', {}, { done: 1 }]]) await t(`an event that is ${n} keeps its rules; the host can still open Prime by hand`, async () => {
    const S = await start(), own = cat('own1', { ev: 'ev1' }), x = await seed(S, { run, event: { own: { own1: own }, cats: ['c1', 'c2', 'own1'], ...event } }); await x.put('categories', 'c1', cat('c1')); const before = JSON.stringify((await docs(S)).c1);
    const p = await open(S, { key: x.key, hash: 'cats' }); await p.waitForTimeout(1500); assert.equal(JSON.stringify((await docs(S)).c1), before);
    assert.equal(await p.evaluate(() => __t("events[0].own.own1.pr")), undefined); assert.equal(await can(p, 'c1', 'Ember Prime Skin'), 'no'); assert.equal(await can(p, 'c1', 'Avia Prime Syandana'), 'ask');
    if (n === 'started') { await p.evaluate(() => __t("goCat('c1');render()")); await p.click('[data-wg=skins]'); await p.click('[data-kr="skin:Prime|all"]'); assert.equal(await can(p, 'c1', 'Ember Prime Skin'), 'ok') }
    assert.deepEqual(p.errs, []); await p.context().close(); await S.close() });
  await t('copy rules, duplicate and undo carry the switch', async () => {
    const S = await start(), x = await seed(S); await x.put('categories', 'c1', cat('c1', { pr: 1, pa: 'no' }));
    const p = await open(S, { key: x.key, hash: 'cats' }); await p.waitForTimeout(700);
    await p.evaluate(() => __t("goCat('c2');render();document.getElementById('catCopy').click()")); await p.click('[data-crf=c1]'); assert.equal(await p.evaluate(() => __t('curCat().pa')), 'no');
    await p.click('button:text-is("Undo"):visible'); assert.equal(await p.evaluate(() => __t('curCat().pa')), undefined);
    await p.evaluate(() => __t("goCat('c1');render();document.getElementById('catDup').click()")); assert.equal(await p.evaluate(() => __t('curCat().pa')), 'no'); assert.deepEqual(p.errs, []); await p.context().close(); await S.close() });
  for (const [lang, w] of [['pt', 1280], ['pt', 390], ['en', 390]]) await t(`${lang} ${w} px: host editor, contestant and judge`, async () => {
    const S = await start(), x = await seed(S); await x.put('categories', 'c1', cat('c1', { name: 'Halloween', pr: 1, pa: 'no' }));
    const p = await open(S, { key: x.key, hash: 'cats', w, lang, init: { 'tr-theme': 'dark' } }); await p.waitForTimeout(500); await p.evaluate(() => __t("goCat('c1');render();wgOpen.add('skins');render()"));
    if (lang === 'pt') assert.match(await p.innerText('#primRow'), /Acessórios Prime\s*Permitido|Acessórios Prime\s*Pode/); await noWide(p); await snap(p, `host-${lang}-${w}`); assert.deepEqual(p.errs, []);
    if (lang === 'pt') { const miss = await p.evaluate(() => [...window.__m].filter(s => /Prime/.test(s) && !Object.values(TR_PT).includes(s) && !/ (Skin|Armor|Syandana)$/.test(s))); assert.deepEqual(miss, []) } await p.context().close();
    for (const [k, m, n] of [[CODES.p(1), 'p-p1', 'contestant'], [CODES.j1, 'j-j1', 'judge']]) { const q = await open(S, { key: k, m, hash: 'cats', w, lang, init: { 'tr-theme': 'dark' } });
      assert.match(await q.innerText('.wrap.lite'), lang === 'pt' ? /Acessórios Prime\s*Não p/ : /Prime accessories\s*Not allowed/); await q.fill('[data-canq=c1]', 'avia prime'); await q.waitForTimeout(150); await noWide(q); await snap(q, `${n}-${lang}-${w}`); assert.deepEqual(q.errs, []); await q.context().close() }
    await S.close() });
};
