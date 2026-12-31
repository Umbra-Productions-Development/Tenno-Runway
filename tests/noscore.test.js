// Who presented without a score, and who lost their turn: the same words on every screen, during the event and after it.
// Natal (c1): Kaelith and Zephyria score, NyxVanta is a guest with old numbers from a judge, Gaunt_Hex lost their turn, SarynSilk is disqualified, TennoTailor can't come.
const assert = require('assert'); const { start } = require('./server'); const { seed, CODES } = require('./seed'); const { open } = require('./browser');
const wait = ms => new Promise(r => setTimeout(r, ms)), SH = process.env.SHOTS;
const ST = { 'p1|c1': 'done', 'p2|c1': 'done', 'p3|c1': 'done', 'p4|c1': 'out', 'p5|c1': 'done' };
async function show(run = {}, event = {}, late) {
  const S = await start(), x = await seed(S, { run: { st: ST, dq: { 'p5|c1': 1 }, order: ['p2|c1', 'p1|c1', 'p3|c1', 'p4|c1', 'p5|c1', 'p6|c1', 'p7|c1', 'p1|c2', 'p3|c2', 'p5|c2', 'p6|c2'], ...run }, event });
  const get = async i => (await S.db.query("select data from wf_docs where coll='people' and id=$1", [i])).rows[0].data, ch = async (i, d) => x.put('people', i, { ...await get(i), ...d });
  await ch('p2', { guest: { c1: 1 } }); await ch('p5', { cats: ['c1', 'c2'] }); await ch('p6', { cats: ['c1', 'c2'], no: true, conf: false, here: false });
  if (late) await x.put('people', 'p7', { id: 'p7', ev: 'ev1', role: 'p', ign: 'LateLotus', cats: ['c1'], conf: true, here: false, created: 9, code: CODES.p(7) });
  for (const [p, a, b] of [['p1', 9, 8], ['p2', 4, 7], ['p3', 6, 7], ['p5', 5, 5]]) { await x.score(p, 'c1', 'j1', a); await x.score(p, 'c1', 'j2', b) }
  await x.put('scores', 'ev1__p5__c1__j2__flag', { id: 'ev1__p5__c1__j2__flag', ev: 'ev1', p: 'p5', c: 'c1', j: 'j2', cr: 'flag', at: Date.now() });
  return { S, x, end: async () => S.close() };
}
const W = { en: ['Without a score', 'Guest · presented', 'Disqualified', 'No-show', 'Did not present'], pt: ['Sem nota', 'Convidado · se apresentou', 'Desclassificado', 'Perdeu a vez', 'Não se apresentou'] };
const list = (p, s = '') => p.$$eval(s + ' .nos dl>div', a => a.map(x => x.children[0].textContent.trim() + ': ' + x.children[1].textContent.trim()));
const fits = p => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
module.exports = async function (t) {
  for (const lang of ['pt', 'en']) await t('during the event: standings and the category page say who has no score and why, ' + lang, async () => {
    const { S, x, end } = await show(), w = W[lang], want = ['NyxVanta: ' + w[1], 'SarynSilk: ' + w[2], 'Gaunt_Hex: ' + w[3]]; try {
      for (const [n, o] of [['anfitriao', { key: x.key }], ['celular', { key: CODES.p(1), m: 'p-p1', w: 390, h: 844 }]]) {
        const p = await open(S, { lang, hash: 'board', ...o }); p.setDefaultTimeout(8000); await wait(400); assert.match(await p.textContent('.aqt[data-s=done] .aqc'), lang === 'pt' ? /^4 se apresentaram$/ : /^4 presented$/);
        await p.click('.aqt[data-aq=c1]'); await wait(200); assert.deepEqual(await list(p, '#stageIn'), want); assert.equal(await p.textContent('.aqd .nos .lbl'), w[0]); assert.equal(await p.locator('.aqd .aql li').count(), 2); assert.ok(await fits(p));
        if (SH) await p.screenshot({ path: `${SH}/durante-${n}-${lang}.png`, fullPage: true }); assert.deepEqual(p.errs, []); await p.context().close() }
    } finally { await end() } });

  await t('while the category runs: guest marked before, during and after; a no-show is not "presented"', async () => {
    const { S, x, end } = await show({ st: { 'p2|c1': 'done', 'p4|c1': 'out' }, dq: {}, cur: 'p1|c1', phase: 'on', hide: true, lastCid: 'c1' }); try {
      const p = await open(S, { key: x.key, hash: 'board' }); await wait(300); assert.equal((await p.textContent('.aqt[data-s=now] .aqc')).trim(), '1 of 4 presented');
      await p.click('.aqt[data-aq=c1]'); await wait(200); const tx = await p.$$eval('.aqd .aql li', a => a.map(l => l.textContent.replace(/\s+/g, ' ').trim())), L = tx.join(' | '); assert.match(L, /NyxVantaGuest · presented/); assert.match(L, /Gaunt_HexNo-show/);
      await p.go('run'); assert.match(await p.textContent('#rhMain'), /1 of 4 presented/); assert.match(await p.textContent('#restWrap'), /guest look · no score/);
      await p.go('overlay'); assert.match(await p.textContent('#ovIn'), /1 of 4 presented/); assert.deepEqual(p.errs, []); await p.context().close() } finally { await end() } });

  await t('live standings: the category on stage lists who has no score', async () => {
    const { S, x, end } = await show({ cur: 'p6|c1', phase: 'on', hideOff: true }); try { const p = await open(S, { key: x.key, hash: 'board' }); await wait(300); assert.deepEqual(await list(p, '#lbBox'), ['NyxVanta: Guest · presented', 'SarynSilk: Disqualified', 'Gaunt_Hex: No-show']); if (SH) await p.screenshot({ path: SH + '/ao-vivo.png', fullPage: true }); await p.context().close() } finally { await end() } });

  await t('hidden scores: the list shows, with no score and no place', async () => {
    const { S, x, end } = await show({ hide: true }); try { const p = await open(S, { key: x.key, hash: 'board' }); await p.click('.aqt[data-aq=c1]'); await wait(200); assert.deepEqual(await list(p, '#stageIn'), ['NyxVanta: Guest · presented', 'SarynSilk: Disqualified', 'Gaunt_Hex: No-show']);
      assert.deepEqual(await p.$$eval('.aqd .aql b', a => a.map(b => b.textContent)), ['Kaelith', 'Zephyria']); await p.context().close() } finally { await end() } });

  for (const lang of ['pt', 'en']) await t('final results: winners first, then who has no score; nobody is told that someone could not come, ' + lang, async () => {
    const { S, x, end } = await show({ final: true, locks: { c1: 1, c2: 1 } }, {}, true), w = W[lang]; try {
      const vk = await S.rpc('wf_link', { p_key: x.key, p_ev: 'ev1', p_on: true });
      for (const [n, o] of [['telao', { key: x.key, w: 1600 }], ['convidado', { key: CODES.p(2), m: 'p-p2', w: 390, h: 844 }], ['jurado', { key: CODES.j1, m: 'j-j1', w: 390, h: 844 }], ...(vk ? [['espectador', { show: vk.key, w: 390, h: 844 }]] : [])]) {
        const p = await open(S, { lang, hash: 'board', ...o }); p.setDefaultTimeout(8000); await wait(500); const L = (await list(p, '#stageIn')).map(l => l.replace(/ (You|Você):/, ':')).filter(l => !/undefined/.test(l)); 
        assert.deepEqual(L.slice(0, 4), ['NyxVanta: ' + w[1], 'SarynSilk: ' + w[2], 'Gaunt_Hex: ' + w[3], 'LateLotus: ' + w[4]], n + ' ' + L); assert.ok(!L.join().includes('TennoTailor')); assert.ok(await fits(p));
        if (SH) await p.screenshot({ path: `${SH}/final-${n}-${lang}.png`, fullPage: true }); assert.deepEqual(p.errs, []);
        if (n === 'convidado') { await p.go('role'); const r = await p.textContent('.resc'); assert.match(r, lang === 'pt' ? /Obrigado por participar[^]*Sem nota · visual convidado/ : /Thanks for presenting[^]*No score · guest look/); if (SH) await p.locator('.resc').screenshot({ path: `${SH}/meu-${lang}.png` }) }
        await p.context().close() }
      const p = await open(S, { lang, key: CODES.p(4), m: 'p-p4', hash: 'role', w: 390, h: 844 }); assert.match(await p.textContent('.resc'), lang === 'pt' ? /Perdeu a vez/ : /Missed your turn/); await p.context().close();
      const q = await open(S, { lang, key: CODES.p(7), m: 'p-p7', hash: 'role', w: 390, h: 844 }); if (await q.locator('.resc').count()) assert.match(await q.textContent('.resc'), lang === 'pt' ? /Você não se apresentou/ : /You did not present/); await q.context().close();
    } finally { await end() } });

  for (const lang of ['pt', 'en']) await t('files: everyone is in the CSV and in the Discord text, in the language of the app, ' + lang, async () => {
    const { S, x, end } = await show({ final: true, locks: { c1: 1, c2: 1 } }, {}, true); try {
      const p = await open(S, { lang, key: x.key, hash: 'results' }), T = c => p.evaluate(c => window.__t(c), c), csv = await T('csvText()'), d = await T('finalText()'); if (process.env.SHOW) console.log(csv + '\n\n' + d);
      const row = n => csv.split('\r\n').find(l => l.startsWith('Halloween') && l.includes(n)), pt = lang === 'pt';
      assert.match(csv, pt ? /^Categoria,Lugar,Nome no jogo,Média,/ : /^Category,Place,In-game name,Average,/);
      assert.match(row('NyxVanta'), pt ? /4 \(não conta\)[^]*Convidado · se apresentou$/ : /4 \(not counted\)[^]*Guest · presented$/); assert.match(row('Gaunt_Hex'), pt ? /Perdeu a vez$/ : /No-show$/); assert.match(row('TennoTailor'), pt ? /Não vai$/ : /Can't come$/);
      assert.match(row('SarynSilk'), pt ? /Desclassificação por infração$/ : /Disqualified by rule break$/); assert.equal(csv.split('\r\n').filter(l => l.startsWith('Halloween')).length, 7);
      const line = d.split('\n').find(l => l.startsWith(W[lang][0])); assert.equal(line, pt ? 'Sem nota: NyxVanta (Convidado · se apresentou), SarynSilk (Desclassificado), Gaunt_Hex (Perdeu a vez), LateLotus (Não se apresentou)' : 'Without a score: NyxVanta (Guest · presented), SarynSilk (Disqualified), Gaunt_Hex (No-show), LateLotus (Did not present)');
      if (pt) assert.ok(!/provisional|final results|\(tie\)|prize:|Overall/.test(csv + d), 'English left: ' + (csv + d).match(/.*(provisional|final results|\(tie\)|prize:|Overall).*/)?.[0]);
      const o = n => T(`auOutcome(people.find(p=>p.ign==='${n}'))`); assert.equal(await o('SarynSilk'), pt ? 'Halloween: Desclassificado; Cyberpunk neon: Não se apresentou' : 'Halloween: Disqualified; Neon cyberpunk: Did not present'); assert.equal(await o('NyxVanta'), W[lang][1]); assert.equal(await o('TennoTailor'), pt ? 'Não vai' : "Can't come"); assert.equal(await T("auOutcome({id:'zz'})"), pt ? 'Sem categoria' : 'No category');
      await p.click('#exMenu summary').catch(() => {}); const [dl] = await Promise.all([p.waitForEvent('download'), p.click('#dlCsv')]); assert.equal(require('fs').readFileSync(await dl.path()).subarray(0, 3).toString('hex'), 'efbbbf'); await p.context().close() } finally { await end() } });

  await t('a just-for-fun category: who walked is in the final results, without a score', async () => {
    const { S, x, end } = await show({ st: { ...ST, 'p1|c2': 'done', 'p3|c2': 'out' }, final: true, locks: { c1: 1 } }, { fun: { c2: 1 } }); try {
      const p = await open(S, { key: x.key, hash: 'board' }); await wait(300); const c = p.locator('#stageIn .lb .card', { hasText: 'Neon cyberpunk' }); assert.match(await c.textContent(), /Just for fun[^]*Presented[^]*Kaelith/); assert.ok(!/Zephyria/.test(await c.textContent()));
      assert.match((await p.evaluate(() => window.__t('csvText()'))).split('\r\n').find(l => /^Neon.*Kaelith/.test(l)), /Just for fun · presented$/); await p.context().close() } finally { await end() } });
};
