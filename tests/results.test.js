// Results: one next step on top, who still owes scores, a reminder on the judge's device, people without a score, and the category cards of the reveal.
const assert = require('assert'); const { start } = require('./server'); const { seed, CODES } = require('./seed'); const { open } = require('./browser');
module.exports = async function (t) {
  const T = (p, e) => p.evaluate(e => __t(e), e), tx = async (p, q) => (await p.innerText(q)).replace(/\s+/g, ' '), until = (p, e) => p.waitForFunction(e => __t(e), e, { timeout: 12000 }), wait = ms => new Promise(r => setTimeout(r, ms));
  const order = ['p1|c1', 'p2|c1', 'p3|c1', 'p4|c1', 'p1|c2', 'p3|c2', 'p5|c2', 'p6|c2'], c1 = { 'p1|c1': 'done', 'p2|c1': 'done', 'p3|c1': 'done', 'p4|c1': 'out' }, all = { ...c1, 'p1|c2': 'done', 'p3|c2': 'done', 'p5|c2': 'done', 'p6|c2': 'done' };
  const run = (name, r, fn) => t(name, async () => { const S = await start(), x = await seed(S, { run: { ready: {}, order, half: true, ...r } }); try { await x.put('people', 'p3', { id: 'p3', ev: 'ev1', role: 'p', ign: 'Zephyria', cats: ['c1', 'c2'], guest: { c1: 1 }, conf: true, here: true, created: 2, code: CODES.p(3) }); await fn(S, x) } finally { await S.close() } });
  const done = async (...L) => { for (const p of L) { assert.deepEqual(p.errs, []); await p.context().close() } }, J = { key: CODES.j1, m: 'j-j1' };
  await run('missing scores: who owes them, a reminder only that judge gets, then close, then the next category', { st: c1 }, async (S, x) => {
    await x.score('p1', 'c1', 'j2', 8); await x.score('p2', 'c1', 'j2', 6.5); await x.score('p3', 'c1', 'j2', 5);
    const h = await open(S, { key: x.key, hash: 'results' }), j = await open(S, { ...J, hash: 'role', w: 390, h: 844 }), k = await open(S, { key: CODES.j2, m: 'j-j2', hash: 'role' }), c = await open(S, { key: CODES.p(1), m: 'p-p1' });
    let n = await tx(h, '#resNext'); assert.match(n, /2 scores are missing in Halloween/); assert.match(n, /Lady_Ordis Still to score Kaelith, NyxVanta/); assert.match(n, /Cephalon_K Scored everyone/); assert.match(n, /After that: Neon cyberpunk Reveal the winners/);
    assert.equal(await h.locator('#stTable input').count(), 0); assert.match(await tx(h, '#stTable'), /missing/); n = await tx(h, '#resNo'); assert.match(n, /Zephyria Guest · presented .*Cephalon_K: 5 \(doesn't count\)/); assert.match(n, /Gaunt_Hex No-show/);
    await h.click('[data-rsnag]'); await j.waitForSelector('#msgB [data-rsgo="judge"]', { timeout: 9000 }); assert.match(await tx(j, '#msgB'), /The host asks for your scores Halloween: Kaelith, NyxVanta/); assert.match(await tx(h, '#resNext'), /reminded/);
    assert.ok(await j.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); await wait(1500); for (const p of [k, c, h]) assert.doesNotMatch(await p.evaluate(() => document.getElementById('msgB').innerText), /your scores/);
    await j.click('#msgB [data-rsgo="judge"]'); assert.equal(await j.evaluate(() => document.body.dataset.v), 'judge'); assert.equal(await j.locator('#msgB [data-rsgo]').count(), 0);
    await T(j, "setScore('p1|c1','j1',9)"); await T(j, "setScore('p2|c1','j1',7)"); await j.waitForFunction(() => !/your scores/.test(document.getElementById('msgB').innerText));
    await until(h, "missOf('c1')===0"); await wait(300); assert.match(await tx(h, '#resNext'), /Halloween is ready to close/); await h.click('#resNext [data-lock="c1"]'); await until(h, "isLocked('c1')"); await wait(200);
    assert.match(await tx(h, '#resNext'), /Neon cyberpunk is next on stage/); assert.equal(await T(h, 'stTab'), 'c2'); await h.click('[data-tab="c1"]'); assert.match(await tx(h, '#resHead'), /Open again/); assert.equal(await h.locator('#resNo button').count(), 0);
    await h.click('#lockBtn'); await wait(300); assert.equal(await T(h, "isLocked('c1')"), false); await done(h, j, k, c);
  });
  await run('no answer: the host types the scores, or goes on without them; a guest can become a contestant after presenting', { st: c1 }, async (S, x) => {
    await x.score('p1', 'c1', 'j2', 8); await x.score('p2', 'c1', 'j2', 6); await x.score('p3', 'c1', 'j2', 9); const h = await open(S, { key: x.key, hash: 'results' });
    await h.click('#resNext [data-rsed="c1"]'); await h.fill('#stTable [data-sk="p1|c1"][data-j="j1"]', '7.5'); await h.keyboard.press('Tab'); await until(h, "sv('p1|c1','j1','look')===7.5"); await h.click('#resHead [data-rsed]'); assert.equal(await h.locator('#stTable input').count(), 0);
    await h.click('[data-rscomp]'); await until(h, "!isG('p3|c1')"); assert.match(await tx(h, '#stTable'), /1 Zephyria missing 9/); await wait(400); assert.equal((await S.db.query("select data->'guest' g from wf_docs where coll='people' and id='p3'")).rows[0].g, null);
    await h.click('#toast button'); await until(h, "isG('p3|c1')"); await h.click('#resNext .rsalt [data-lock]'); assert.match(await tx(h, '#dlg'), /Close Halloween\?.*1 judge score missing.*Close it anyway/); await h.click('#dlgok'); await until(h, "isLocked('c1')"); await done(h);
  });
  await run('the reveal opens each category before its places, also for the audience', { st: all, locks: { c1: 1, c2: 1 } }, async (S, x) => {
    for (const [p, c, a] of [['p1', 'c1', 9], ['p2', 'c1', 6], ['p1', 'c2', 8], ['p3', 'c2', 7], ['p5', 'c2', 9], ['p6', 'c2', 5]]) for (const j of ['j1', 'j2']) for (const cr of c === 'c2' ? ['look', 'perf'] : ['look']) await x.score(p, c, j, a, cr);
    const h = await open(S, { key: x.key, hash: 'results' }), a = await open(S, { key: CODES.cam, m: 'c-k1', hash: 'board' }); assert.match(await tx(h, '#resNext'), /Time to reveal the winners/); await h.click('#resNext [data-wrev]'); await h.click('#dlgok');
    const seen = []; while (await h.$('#revNext')) { seen.push(await tx(h, '#revNext')); await h.click('#revNext'); await wait(60); if (seen.length === 4) { await a.waitForSelector('.rvt', { timeout: 9000 }); assert.match(await tx(a, '.rvt'), /Next category Neon cyberpunk Category 2 of 2/i) } }
    assert.deepEqual(seen, ['Open Halloween', 'Reveal 2nd place', 'Reveal 1st place', 'Open Neon cyberpunk', 'Reveal 3rd place', 'Reveal 2nd place', 'Reveal 1st place', 'Open Overall', 'Reveal 3rd place', 'Reveal 2nd place', 'Reveal 1st place']);
    await h.click('#revEnd'); await wait(300); assert.match(await tx(h, '#resNext'), /The winners are out/); const log = (await S.db.query("select data::text d from wf_docs where coll='log'")).rows.map(r => r.d).join('\n'); assert.doesNotMatch(log, /place 0/); await h.click('[data-rsback]'); await until(h, '!RS.final'); await done(h, a);
  });
  await run('a judge sees the page without the host card or any button of it', { st: c1, locks: { c1: 1 } }, async (S, x) => {
    await x.score('p1', 'c1', 'j1', 8); const j = await open(S, { ...J, hash: 'results' }); await j.click('[data-tab="c1"]'); assert.equal((await tx(j, '#resNext')).trim(), ''); assert.equal(await j.locator('#resHead button:visible, #resNo button:visible, #stTable input').count(), 0); await done(j);
  });
};
