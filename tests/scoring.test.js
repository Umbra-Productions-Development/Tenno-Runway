// A judge's score: the half point before the card closes, changing it later, and no false "could not save".
const assert = require('assert'); const { start } = require('./server'); const { seed, CODES } = require('./seed'); const { open } = require('./browser');
const wait = ms => new Promise(r => setTimeout(r, ms));
module.exports = async function (t) {
  const on = (name, run, fn, opt = {}) => t(name, async () => {
    const S = await start(), x = await seed(S, { run: { half: true, ...run }, ...opt }), bad = [], rpc = S.rpc; S.rpc = async (f, a) => { const r = await rpc(f, a); if (r && r.error) bad.push(a.p_coll + '/' + a.p_id + ' ' + r.error); return r };
    const J = await open(S, { key: CODES.j1, m: 'j-j1', hash: 'judge', w: 390, h: 844, lang: opt.lang || 'en' }), sc = async (id = 'p1__c1__j1') => (await S.db.query('select data from wf_docs where coll=$1 and id=$2', ['scores', 'ev1__' + id])).rows[0]?.data;
    const until = async (f, v) => { for (let i = 0; i < 50; i++) { if ((await f()) === v) return; await wait(100) } assert.equal(await f(), v) };
    try { await fn({ S, x, J, bad, sc, until, card: n => J.locator('#jBody .card', { hasText: n }).filter({ has: J.locator('.pad') }), st: () => J.evaluate(() => document.getElementById('status').textContent) }); assert.deepEqual(J.errs, []) } finally { await J.context().close(); await S.close() }
  });
  const voting = (o = {}) => ({ st: { 'p1|c1': 'done' }, voting: { k: 'p1|c1', at: Date.now(), ms: 60000, by: 'other', next: false, ...o } });

  await on('missing scores: a whole number keeps the card open for the half, Done closes it', { st: { 'p1|c1': 'done', 'p2|c1': 'done', 'p3|c1': 'out', 'p4|c1': 'out' } }, async ({ J, card, sc, until, bad }) => {
    const A = card('Kaelith'); await A.locator('[data-score="6"]').click(); await wait(3500); await A.locator('[data-plus]').click(); await until(async () => (await sc())?.v, 6.5); if (process.env.SHOTS) await J.screenshot({ path: process.env.SHOTS + '/held.png', fullPage: true });
    await A.locator('[data-plus]').click(); await until(async () => (await sc())?.v, 6); await A.locator('[data-plus]').click(); assert.match(await J.textContent('.jrs h3'), /Still to score \(1\)/);
    const B = card('NyxVanta'); await B.locator('[data-score="8"]').scrollIntoViewIfNeeded(); const y = (await B.locator('[data-score="8"]').boundingBox()).y; await B.locator('[data-score="8"]').click(); assert.equal(await A.count(), 0);          // scoring the next look closes the one before
    assert.ok(Math.abs((await B.locator('[data-score="8"]').boundingBox()).y - y) < 2 || await J.evaluate(() => scrollY === 0)); await B.locator('[data-plus]').click(); await until(async () => (await sc('p2__c1__j1'))?.v, 8.5);
    assert.equal(await J.locator('.finc').count(), 0); await J.click('[data-jdone]'); await J.waitForSelector('.finc'); assert.match(await J.textContent('.finl2'), /6\.5[^]*8\.5/);
    await J.click('[data-fine="p1|c1"]'); await J.click('.fine [data-score="7"]'); await J.click('.fine [data-plus]'); await until(async () => (await sc())?.v, 7.5); assert.deepEqual(bad, []) });

  await on('live vote: the last vote ends the voting, and the half still fits', voting(), async ({ x, J, sc, until, bad }) => {
    await x.score('p1', 'c1', 'j2', 9); await wait(3300); await J.click('.jnow [data-score="6"]'); await until(() => J.evaluate(() => __t('voteOpen()')), false); await wait(500);
    assert.match(await J.textContent('.jnow .lbl'), /Your vote is in · you can still change it/); await J.click('.jnow [data-plus]'); await until(async () => (await sc())?.v, 6.5); await J.click('[data-jdone]'); assert.equal(await J.locator('.jnow').count(), 0); assert.deepEqual(bad, []) });

  await on('the next look goes on stage: it comes first and the scored one waits below', voting(), async ({ S, x, J, sc, until }) => {
    await J.click('.jnow [data-score="6"]'); await wait(300); const r = (await S.db.query("select data from wf_docs where coll='runs'")).rows[0].data; await x.put('runs', 'ev1', { ...r, voting: null, cur: 'p2|c1', phase: 'on', rev: 9 });
    await until(() => J.evaluate(() => __t('RS.cur')), 'p2|c1'); assert.match(await J.textContent('.jnow'), /NyxVanta/); await J.click('.jrs [data-plus="p1|c1"]'); await until(async () => (await sc())?.v, 6.5); await J.click('.jnow [data-score="9"]'); assert.equal(await J.locator('.jrs [data-plus="p1|c1"]').count(), 0) });

  await on('Change opens the score and keeps it until another is picked', { st: { 'p1|c1': 'done' }, half: true }, async ({ J, sc, until }) => {
    await J.click('[data-score="6"]'); await J.click('[data-jdone]'); await J.evaluate(() => { document.querySelector('#jDone').open = true }); await J.click('[data-unscore]'); await wait(1500); assert.equal((await sc()).v, 6);
    assert.equal(await J.getAttribute('[data-score="6"]', 'aria-pressed'), 'true'); await J.click('[data-score="8"]'); await until(async () => (await sc())?.v, 8) });

  await on('writing a note or a flag in steps saves all of it, with no error', voting(), async ({ S, J, sc, bad, st, until }) => {
    await J.click('.jnow [data-score="6"]'); for (const v of ['Nice', 'Nice cape', '', 'Great cape']) { await J.fill('.jnow .ntw input', v); await wait(1100) }
    await J.click('.jnow [data-flag]'); for (const v of ['sky', 'sky wings']) { await J.fill('.jnow .flw input', v); await wait(1100) }
    await until(async () => (await sc('p1__c1__j1__note'))?.note, 'Great cape'); assert.equal((await sc('p1__c1__j1__flag')).note, 'sky wings'); assert.deepEqual(bad, []); assert.equal(await st(), 'Saved automatically');
    const L = (await S.db.query("select data from wf_docs where coll='log' order by (data->>'at')::bigint")).rows.map(r => r.data.s + '|' + (r.data.n || '')); assert.deepEqual(L.filter(s => /note for/.test(s)).map(s => s.split(' ')[0]), ['Wrote', 'Removed', 'Wrote']); assert.match(L[L.length - 1], /sky wings$/) });

  await on('a tab that ran the show and now belongs to a judge does not run it', {}, async ({ S, x, J, bad }) => {
    const d = await J.evaluate(() => __t('DEV')), r = (await S.db.query("select data from wf_docs where coll='runs'")).rows[0].data;
    await x.put('runs', 'ev1', { ...r, rev: 5, st: { 'p1|c1': 'done' }, mode: 'auto', running: true, driver: d, voting: { k: 'p1|c1', at: Date.now(), ms: 6000, by: d, next: false } }); await wait(9500); assert.deepEqual(bad, []) });

  for (const lang of ['en', 'pt']) await on('the last look names who gets no score, in words (' + lang + ')', { order: ['p1|c1', 'p2|c1', 'p6|c1', 'p3|c1', 'p4|c1', 'p5|c1'], st: { 'p1|c1': 'done', 'p2|c1': 'out', 'p3|c1': 'done', 'p4|c1': 'done', 'p6|c1': 'done' }, dq: { 'p4|c1': 1 } }, async ({ S, x, J }) => {
    const p5 = (await S.db.query("select data from wf_docs where coll='people' and id='p5'")).rows[0].data; await x.put('people', 'p5', { ...p5, cats: ['c1', 'c2'], conf: false, here: false, no: true }); const p6 = (await S.db.query("select data from wf_docs where coll='people' and id='p6'")).rows[0].data; await x.put('people', 'p6', { ...p6, cats: ['c1', 'c2'], guest: { c1: 1 } });
    for (const p of ['p1', 'p3', 'p4']) await x.score(p, 'c1', 'j1', 7); await x.put('scores', 'ev1__p4__c1__j2__flag', { id: 'ev1__p4__c1__j2__flag', ev: 'ev1', p: 'p4', c: 'c1', j: 'j2', cr: 'flag', at: Date.now() }); await J.waitForSelector('.finl2 .off >> nth=3', { timeout: 9000 });
    const L = await J.$$eval('.finl2 li', a => a.map(x => [...x.firstChild.children].map(y => y.textContent.trim()).join(' / '))), W = lang === 'pt' ? ['Perdeu a vez', 'Convidado', 'Infração', 'Desclassificado', 'Não vai', 'Sem nota'] : ['No-show', 'Guest', 'Rule break', 'Disqualified', "Can't come", 'No score'];
    assert.deepEqual(L.map(l => l.split(' / ')[0]), ['Kaelith', 'NyxVanta', 'TennoTailor', 'Zephyria', 'Gaunt_Hex', 'SarynSilk']); console.log('        ' + L.join(' ; ')); [[1, 0, 5], [2, 1, 5], [4, 2, 3], [5, 4, 5]].forEach(([i, a, b]) => assert.ok(L[i].endsWith(W[a] + ' / ' + W[b]), L[i]));
    assert.equal(await J.locator('.finl2 .off button, .finl2 button.off').count(), 0); if (process.env.SHOTS) await J.screenshot({ path: process.env.SHOTS + '/fin-' + lang + '.png' }) }, { lang });

  await on('Portuguese: no English left on the voting card', voting(), async ({ J }) => {
    assert.match(await J.textContent('.jnow .lbl'), /^Vote agora · faltam 0:\d\d$/); await J.click('.jnow [data-score="6"]'); await wait(200); assert.match(await J.textContent('.jnow .lbl'), /^Seu voto foi registrado · dá para mudar por 0:\d\d$/); if (process.env.SHOTS) await J.screenshot({ path: process.env.SHOTS + '/vote-pt.png' }) }, { lang: 'pt' });

  await on('every look scored: only a thank you', { st: Object.fromEntries(['p1|c1', 'p2|c1', 'p3|c1', 'p4|c1', 'p1|c2', 'p3|c2', 'p5|c2', 'p6|c2'].map(k => [k, 'done'])) }, async ({ J, x }) => {
    for (const k of ['p1|c1', 'p2|c1', 'p3|c1', 'p4|c1', 'p1|c2', 'p3|c2', 'p5|c2', 'p6|c2']) { const [p, c] = k.split('|'); await x.score(p, c, 'j1', 7); if (c === 'c2') await x.score(p, c, 'j1', 7, 'perf') } await J.waitForSelector('.nxj .fino', { timeout: 8000 }); assert.equal((await J.textContent('.nxj .muted')).trim(), 'Thank you!') });
};
