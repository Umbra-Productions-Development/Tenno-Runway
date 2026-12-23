// Sign-up link, audience votes in the app, criteria, overall rules, room to change, category break, practice show, backup.
const assert = require('assert'); const fs = require('fs'), path = require('path'), os = require('os');
const { start } = require('./server'); const { seed, CODES } = require('./seed'); const { open } = require('./browser');
const wait = ms => new Promise(r => setTimeout(r, ms)), SH = process.env.SHOTS;
module.exports = async function (t) {
  const parts = [];
  const part = (name, opt, fn) => parts.push(() => t(name, async () => {
    const S = await start(opt.start || {}), x = await seed(S, opt), pages = [];
    const on = async o => { const p = await open(S, o); pages.push(p); return p };
    const all = async () => (await S.rpc('wf_pull', { p_key: x.key, p_since: 0 })).docs.filter(d => d.d), run = async () => (await all()).find(d => d.c === 'runs' && d.i === 'ev1').d;
    const shot = async (p, n) => { if (SH) await p.screenshot({ path: path.join(SH, n + '.png') }) };
    try { await fn({ S, x, on, run, all, shot }); pages.forEach(p => assert.deepEqual(p.errs, [])) } finally { await Promise.all(pages.map(p => p.context().close())) }
  }));
  const done = { 'p1|c1': 'done', 'p2|c1': 'done', 'p3|c1': 'done', 'p4|c1': 'done' };

  part('sign-up link: sent, accepted, and the phone is in; a full category waits in line', {}, async ({ S, x, on, all, shot }) => {
    const H = await on({ key: x.key, hash: 'people' }); await H.click('#suBtn'); await H.click('#suOn'); await H.waitForSelector('#suU'); await H.fill('#suM-c2', '4'); await H.dispatchEvent('#suM-c2', 'change'); await wait(600); await shot(H, 'su-dialog');
    const u = await H.inputValue('#suU'); assert.match(u, /\?join=[0-9a-f]{32}$/); await H.click('#suX');
    const C = await on({ wait: false, w: 390, h: 844 }); await C.goto(u); await C.waitForSelector('#wfJn'); await shot(C, 'su-form'); await C.fill('#wfJn', 'NewBloom'); await C.click('.wfCat:nth-of-type(1) label'); await C.click('.wfCat:nth-of-type(2) label'); assert.match(await C.textContent('.wfCats'), /Full: you go on the waiting list/); await C.click('.wfPri'); await C.waitForSelector('text=Now the host answers'); await shot(C, 'su-sent');
    await H.waitForSelector('[data-suok]', { timeout: 8000 }); await shot(H, 'su-request'); await H.click('[data-suok]');
    await C.waitForSelector('text=You’re in!', { timeout: 12000 }); await shot(C, 'su-in'); await C.click('text=Open my page'); await C.waitForFunction(() => window.WF && WF.lastPull > 0 && document.body.dataset.v === 'role'); await wait(300); assert.match(await C.textContent('#roleBody'), /Waiting list: 1st in line/); await shot(C, 'su-role');
    const p = (await all()).find(d => d.c === 'people' && d.d.ign === 'NewBloom').d; assert.deepEqual(p.cats, ['c1']); assert.ok(p.wl.c2); assert.equal(p.src, 'Sign-up link');
    await H.evaluate(() => __t("(()=>{const p=people.find(x=>x.id==='p6');p.cats=[];save('people',p);render()})()")); await H.click('[data-sugive]'); await wait(700); const q = (await all()).find(d => d.i === p.id).d; assert.deepEqual(q.cats, ['c1', 'c2']); assert.ok(!q.wl);
  });
  part('sign-up under a judge\'s name asks the host first', { event: { signup: { on: true } } }, async ({ S, x, on, shot }) => {
    const j = (await S.rpc('wf_join_key', { p_key: x.key, p_ev: 'ev1', p_new: false })).key; await S.rpc('wf_join', { p_join: j, p_tok: 'a'.repeat(48), p_name: 'lady_ordis', p_cats: ['c1'] });
    const H = await on({ key: x.key, hash: 'people' }); assert.match(await H.textContent('#suBox'), /already your/); await H.click('[data-suok]'); await H.waitForSelector('#dlgok'); await shot(H, 'su-judge');
  });
  part('audience: codes everywhere, votes in the app, two winners in the reveal', { event: { aud: { on: true, min: 1 }, audPz: { fav: 'A glyph', top: '50 platinum' }, revN: 1 }, run: { order: [] } }, async ({ S, x, on, run, shot }) => {
    const l = (await S.rpc('wf_link', { p_key: x.key, p_ev: 'ev1', p_on: true })).key, H = await on({ key: x.key, hash: 'run' }); await H.click('#bCall'); await H.click('#bHere'); await wait(700); let r = await run(); assert.equal(r.vc['p1|c1'], 'A1'); assert.equal(r.vk, 'p1|c1');
    const V = await on({ show: l, w: 390, h: 844 }), C = await on({ key: CODES.p(2), m: 'p-p2', hash: 'board' }), P = await on({ key: CODES.p(1), m: 'p-p1', hash: 'board' }), J = await on({ key: CODES.j1, m: 'j-j1', hash: 'board' });
    await V.click('[data-av="8"]'); await V.click('[data-avh]'); await V.click('[data-avf]'); await C.click('[data-av="9"]'); await wait(900); await shot(V, 'aud-vote'); assert.match(await P.textContent('#audV'), /This is your look/); assert.equal(await J.$('#audV [data-av]'), null);
    await H.waitForFunction(() => __t("audK()['p1|c1']?.n") === 2, null, { timeout: 8000 }); assert.equal(await H.evaluate(() => __t("audK()['p1|c1'].a")), 8.75); assert.equal(await H.evaluate(() => __t("audK()['p1|c1'].f")), 1); await shot(H, 'aud-run');
    await H.go('overlay'); await wait(200); await shot(H, 'aud-overlay'); assert.match(await H.textContent('#ovIn'), /A1/); await H.go('run');
    await H.evaluate(() => __t("runAct(()=>{RS.st['p1|c1']='done';RS.cur=null;RS.voting=null})")); await H.go('results'); await H.click('[data-tab="aud"]'); await shot(H, 'aud-results'); assert.match(await H.textContent('#stTable'), /Audience favourite/); await H.go('run');
    await wait(700); for (const j of ['j1', 'j2']) await x.score('p1', 'c1', j, 8); await H.evaluate(() => __t("runAct(()=>{order().forEach(k=>{if(!RS.st[k])RS.st[k]='out'})})")); await wait(3600);
    await H.click('[data-wrev]'); await H.click('#dlgok'); await H.waitForSelector('#revNext'); const seen = []; while (await H.$('#revNext')) { seen.push(await H.textContent('#revNext')); await H.click('#revNext') } assert.ok(seen.some(s => /Audience top rated/.test(s)) && seen.some(s => /Audience favourite/.test(s)), seen.join('|')); await shot(H, 'aud-reveal');
    await H.click('#revEnd'); await wait(700); r = await run(); assert.ok(r.final && r.audEnd); await V.waitForFunction(() => /Audience/.test(document.querySelector('#stageIn').textContent), null, { timeout: 14000 }); await shot(V, 'aud-final');
  });
  part('criteria: the judge scores each part, the total is their average', {}, async ({ x, on, all, shot }) => {
    const H = await on({ key: x.key, hash: 'cats' }); await H.evaluate(() => __t("(()=>{editC='c1';render()})()")).catch(() => {}); await wait(200); await shot(H, 'crit-edit');
    await x.put('categories', 'c1', { ...(await all()).find(d => d.i === 'c1').d, crit: { on: 'each', l: [{ id: 'k1', n: 'Theme' }, { id: 'k2', n: 'Colours' }, { id: 'k3', n: 'Creativity' }] } }); await wait(3500);
    await H.go('run'); await H.click('#bCall'); await H.click('#bHere'); await wait(500); const J = await on({ key: CODES.j1, m: 'j-j1', hash: 'judge', w: 390, h: 844 }); await shot(J, 'crit-judge'); for (const [i, v] of [[0, 8], [1, 9], [2, 7]]) await J.locator('.jnow .pad').nth(i).locator(`[data-score="${v}"]`).click(); await wait(900); await shot(J, 'crit-judge2');
    assert.equal(await J.evaluate(() => __t("jScore('p1|c1','j1')")), 8); assert.equal((await all()).filter(d => d.c === 'scores').length, 3);
  });
  part('overall prize: three modes and the bonus', { run: { st: { ...done, 'p1|c2': 'done', 'p3|c2': 'done', 'p5|c2': 'done', 'p6|c2': 'done' } } }, async ({ x, on, shot }) => {
    for (const [p, c, v] of [['p1', 'c1', 9], ['p2', 'c1', 9.5], ['p3', 'c1', 6], ['p4', 'c1', 4], ['p1', 'c2', 8], ['p3', 'c2', 7], ['p5', 'c2', 5], ['p6', 'c2', 9]]) for (const j of ['j1', 'j2']) { await x.score(p, c, j, v); if (c === 'c2') await x.score(p, c, j, v, 'perf') }
    const H = await on({ key: x.key, hash: 'results' }), rk = o => H.evaluate(o => __t(`(()=>{curEv().ovr=${JSON.stringify(o)};return ranked('').map(r=>r.name+' '+Math.round(r.r*100)/100)})()`), o).then(l => l.join(', '));
    assert.equal(await rk({ mode: 'any' }), 'TennoTailor 9, NyxVanta 9.5, Kaelith 8.5'.split(', ').sort((a, b) => b.split(' ')[1] - a.split(' ')[1]).concat(['Zephyria 6.5', 'SarynSilk 5', 'Gaunt_Hex 4']).join(', '));
    assert.equal(await rk({ mode: 'all' }), 'Kaelith 8.5, Zephyria 6.5'); assert.equal(await rk({ mode: 'min', min: 7 }), 'NyxVanta 9.5, TennoTailor 9, Kaelith 8.5, Zephyria 7');
    assert.equal(await rk({ mode: 'all', bonus: { at: 7, add: .5, per: true } }), 'Kaelith 9.25, Zephyria 6.5'); assert.equal(await rk({ mode: 'all', bonus: { at: 7, add: .5, per: false } }), 'Kaelith 9, Zephyria 6.75');
    await H.evaluate(() => __t("(()=>{const e=curEv();e.ovr={mode:'all',bonus:{at:7,add:.5,per:true}};save('events',e);render()})()")); await wait(200); await shot(H, 'ovr-table'); await H.go('setup'); await H.evaluate(() => { document.querySelectorAll('#ovrBox,#audBox').forEach(d => d.open = true); document.querySelector('#ovrBox').scrollIntoView() }); await wait(200); await shot(H, 'ovr-setup');
  });
  part('room to change: marks fewer than three looks, spaces out and undoes', { run: { catBrk: 0 } }, async ({ x, on, run, shot }) => {
    for (const [i, c] of [[7, ['c2']], [8, ['c2']], [9, ['c2']]]) await x.put('people', 'p' + i, { id: 'p' + i, ev: 'ev1', role: 'p', ign: 'Extra' + i, cats: c, conf: true, here: true, created: i });
    const H = await on({ key: x.key, hash: 'run' }); const o0 = await H.evaluate(() => __t('order()')), g0 = await H.evaluate(() => __t('gapsOf(waiting()).size')); assert.ok(g0 > 0); await H.click('label[for=tOrder]'); await H.locator('#gapBox').scrollIntoViewIfNeeded(); await shot(H, 'gap-1'); await H.click('#gapGo'); await wait(300); const o1 = await H.evaluate(() => __t('order()')); assert.ok(await H.evaluate(() => __t('gapsOf(waiting()).size')) < g0); assert.deepEqual([...o1].sort(), [...o0].sort()); assert.deepEqual(o1.filter(k => /c1/.test(k)), o0.filter(k => /c1/.test(k))); await shot(H, 'gap-2');
    await H.evaluate(() => __t('undoRun()')); await wait(200); assert.deepEqual(await H.evaluate(() => __t('order()')), o0);
  });
  part('a one-minute break comes between categories and, in automatic, ends by itself', { run: { st: { 'p1|c1': 'done', 'p2|c1': 'done', 'p3|c1': 'done' }, lastCid: 'c1' } }, async ({ on, x, run, shot }) => {
    const H = await on({ key: x.key, hash: 'run' }); await H.click('#bCall'); await H.click('#bHere'); await wait(300); await H.click('#bDone'); await wait(200); if (await H.$('#dlgok:visible')) await H.click('#dlgok'); await H.click('#vEnd'); await wait(800);
    let r = await run(); assert.ok(r.brk && r.brk.cat, JSON.stringify([r.brk, r.st, r.voting])); assert.ok(r.brk.until - Date.now() < 61e3); await shot(H, 'catbrk');
    await H.evaluate(() => __t("runAct(()=>{RS.mode='auto';RS.running=true;RS.driver=DEV;RS.brk={...RS.brk,until:Date.now()+300}})")); await H.waitForFunction(() => __t('RS.cur') !== null, null, { timeout: 9000 }); assert.match((await run()).cur || await H.evaluate(() => __t('RS.cur')), /c2$/);
  });
  part('practice show: plays itself, stays out of everything, leaves nothing behind', {}, async ({ S, x, on, all, shot }) => {
    const before = (await all()).filter(d => d.c !== 'log').map(d => d.c + '/' + d.i).sort(); const H = await on({ key: x.key, hash: 'setup' }); await H.evaluate(() => __t('practice()')); await wait(900); assert.ok(await H.isVisible('#pracBar')); await shot(H, 'prac-run');
    await H.click('#bPlay'); await H.evaluate(() => __t("runAct(()=>{RS.min=.03;RS.walk=1;RS.vote=6;RS.catBrk=0})")); for (let i = 0; i < 40 && await H.evaluate(() => __t("Object.values(RS.st).filter(x=>x==='done').length")) < 2; i++) { await wait(700); await H.evaluate(() => __t("RS.cur&&RS.phase==='on'&&RS.timer.acc<9e4&&runAct(()=>{RS.timer.acc=1e5})")) } assert.ok(await H.evaluate(() => __t("Object.keys(scores).length")) >= 3); await shot(H, 'prac-play');
    await H.click('#pracX'); await H.click('#dlgok'); await wait(1500); assert.deepEqual((await all()).filter(d => d.c !== 'log').map(d => d.c + '/' + d.i).sort(), before); assert.equal((await all()).filter(d => d.c === 'log' && d.d.ev !== 'ev1' && /practice/i.test(JSON.stringify(d.d))).length, 0);
  });
  part('a backup comes back as a new event with the same results', { run: { st: { ...done } } }, async ({ x, on, all, shot }) => {
    for (const [p, v] of [['p1', 9], ['p2', 7.5], ['p3', 8]]) for (const j of ['j1', 'j2']) await x.score(p, 'c1', j, v);
    const H = await on({ key: x.key, hash: 'results' }), txt = await H.evaluate(() => __t('backupText()')), rk = () => H.evaluate(() => __t("ranked('c1').map(r=>r.name+r.r)")), a = await rk(); const f = path.join(os.tmpdir(), 'tr-bk.json'); fs.writeFileSync(f, txt);
    await H.setInputFiles('#bkF', f); await H.waitForSelector('#bkGo'); await shot(H, 'bk'); await H.click('#bkGo'); await wait(1200); assert.notEqual(await H.evaluate(() => __t('selEv')), 'ev1'); assert.deepEqual(await rk(), a); assert.ok(!/CNT0|JDG0/.test(JSON.stringify((await all()).filter(d => d.c === 'people' && d.d.ev !== 'ev1')).replace(/"code":"[^"]*"/g, '')));
    fs.writeFileSync(f, '{"a":1}'); await H.setInputFiles('#bkF', f); await H.waitForSelector("text=isn't a Tenno Runway backup");
  });
  part('how to get in: contestants see who invites them until they are here', { person: { here: false }, run: { inv: 'GateKeeper', sUrl: 'twitch.tv/clan' } }, async ({ x, on, shot }) => {
    const C = await on({ key: CODES.p(1), m: 'p-p1', hash: 'role', w: 390, h: 844 }); assert.match(await C.textContent('.dojoc'), /GateKeeper/); assert.equal(await C.getAttribute('.dojoc a', 'href'), 'https://twitch.tv/clan'); await shot(C, 'dojo'); await C.click('[data-selfin="1"]'); await wait(400); assert.equal(await C.$('.dojoc'), null);
    const V = await on({ key: x.key, hash: 'board' }); await shot(V, 'board-stream'); assert.ok(await V.$('a[href="https://twitch.tv/clan"]'));
  });
  for (let i = 0; i < parts.length; i += 4) await Promise.all(parts.slice(i, i + 4).map(f => f()));
};
