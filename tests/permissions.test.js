// The three-way permissions on a person's card: never / role default / always, in the app and in the database.
const assert = require('assert'); const { start } = require('./server'); const { seed, CODES } = require('./seed'); const { open } = require('./browser');
module.exports = async function (t) {
  const on = (name, opt, fn) => t(name, async () => { const S = await start(); try { const x = await seed(S, opt); await fn(S, x) } finally { await S.close() } });
  const docs = async (S, k) => (await S.rpc('wf_pull', { p_key: k, p_since: 0 })).docs, doc = async (S, k, c, i) => (await docs(S, k)).find(d => d.c === c && d.i === i)?.d;
  const put = (S, k, c, i, d) => S.rpc('wf_put', { p_key: k, p_coll: c, p_id: i, p_data: d }), shot = async (p, n) => process.env.SHOTS && p.screenshot({ path: process.env.SHOTS + '/' + n + '.png' });
  const pow = (S, x, o) => doc(S, x.key, 'events', 'ev1').then(e => put(S, x.key, 'events', 'ev1', { ...e, powers: { quen: ['cohost'], ...o } }));
  const card = async (S, x, ign, o = {}) => { const p = await open(S, { key: x.key, hash: 'people', ...o }); await p.evaluate(n => __t(`pedOpen(${JSON.stringify(n)})`), ign); await p.click('#pdPowS'); await p.waitForSelector('.pow'); return p };
  const rows = p => p.evaluate(() => Object.fromEntries([...document.querySelectorAll('.pow')].map(r => { const b = r.querySelector('[aria-pressed=true]'); return [b.dataset.pow.split('|')[0], [b.dataset.pv, r.querySelector('.pst').innerText, b.disabled]] })));

  await on('the card: grey says what the role gives, red and green are saved, grey clears', {}, async (S, x) => {
    const p = await card(S, x, 'DoorBee'); let r = await rows(p);
    assert.deepEqual(r.checkin, ['def', 'Role default: allowed', false]); assert.deepEqual(r.people, ['def', 'Role default: allowed', false]); assert.deepEqual(r.time, ['def', 'Role default: not allowed', false]);
    assert.equal(await p.locator('[data-pow="cohost|no"]').count(), 0); await p.focus('[data-pow="people|no"]'); await p.keyboard.press('Enter'); await p.click('[data-pow="time|yes"]'); await p.waitForTimeout(600);
    assert.deepEqual((await doc(S, x.key, 'events', 'ev1')).powers, { quen: ['cohost'], doorbee: ['time', '-people'] }); r = await rows(p); assert.equal(r.people[1], 'Never allowed'); assert.equal(r.time[1], 'Always allowed'); await shot(p, 'desk');
    await p.click('[data-pow="people|def"]'); await p.click('[data-pow="time|def"]'); await p.waitForTimeout(600); assert.deepEqual((await doc(S, x.key, 'events', 'ev1')).powers, { quen: ['cohost'] });
    await p.click('[data-pow="run|yes"]'); await p.focus('[data-pow="people|no"]'); await p.keyboard.press('Enter'); assert.equal(await p.evaluate(() => document.activeElement.dataset.pow), 'people|no'); assert.deepEqual(p.errs, []); await p.context().close() });
  await on('Co-host shows the others dimmed as allowed, and gives back the earlier choices', { event: { powers: { camone: ['cohost', '-people'] } } }, async (S, x) => {
    const p = await card(S, x, 'CamOne'); let r = await rows(p); for (const k of ['checkin', 'time', 'people', 'run', 'cats']) assert.deepEqual(r[k], ['yes', 'Comes with Co-host', true]); assert.deepEqual(r.cohost, ['yes', 'Always allowed', false]); await shot(p, 'co');
    await p.click('[data-pow="cohost|def"]'); r = await rows(p); assert.deepEqual(r.people, ['no', 'Never allowed', false]); assert.equal(r.cohost[1], 'Role default: not allowed'); await p.context().close() });
  await on('phone, Portuguese, light and dark: nothing runs over', { event: { powers: { doorbee: ['time', '-people'] } } }, async (S, x) => {
    for (const w of [390, 360]) for (const th of ['dark', 'light']) { const p = await card(S, x, 'DoorBee', { w, h: 1500, lang: 'pt', init: { 'tr-theme': th } }); const r = await rows(p); assert.equal(r.people[1], 'Não permitido'); assert.equal(r.checkin[1], 'Padrão da função: permitido'); assert.equal(r.time[1], 'Permitido');
      assert.ok(await p.evaluate(() => { const d = document.querySelector('#pdIn'); return d.scrollWidth <= d.clientWidth })); assert.doesNotMatch(await p.innerText('.pows'), /allowed|default|Comes/); await p.evaluate(() => document.querySelector('.pows').scrollIntoView()); await shot(p, 'pt-' + w + '-' + th); await p.context().close() } });
  await on('the person sees it: red closes what the role had', { event: { powers: { doorbee: ['-people', '-checkin'] }, perms: { cam: { setup: 'edit', run: 'edit' } } } }, async (S, x) => {
    const u = await open(S, { key: CODES.ush, m: 'c-k2', hash: 'role' }); assert.equal(await u.evaluate(() => __t("perm('people')+canHere()")), 'viewfalse'); assert.match(await u.innerText('#roleBody'), /The host turned this off for you/); assert.doesNotMatch(await u.innerText('#roleBody'), /check people in/); await shot(u, 'usher'); assert.deepEqual(u.errs, []); await u.context().close();
    await pow(S, x, { camone: ['-time', '-checkin'] }); const c = await open(S, { key: CODES.cam, m: 'c-k1', hash: 'setup' }); const pe = q => c.evaluate(q => getComputedStyle(document.querySelector(q)).pointerEvents, q);
    assert.equal(await pe('#dateBox input'), 'none'); assert.notEqual(await pe('#catsSec button'), 'none'); assert.equal(await c.evaluate(() => __t("canHere()")), false); assert.match(await c.getAttribute('#roBar', 'title'), /can't change the date/); await shot(c, 'event'); await c.context().close() });
  await on('the database refuses what is red, whatever the role or the app says', { person: { here: false }, event: { perms: { cam: { setup: 'edit', run: 'edit', cats: 'edit' } } } }, async (S, x) => {
    const err = async (k, c, i, f) => { const d = await doc(S, x.key, c, i); const n = JSON.parse(JSON.stringify(d)); f(n); return (await put(S, k, c, i, n)).error || '' }, at = (c, i) => doc(S, x.key, c, i);
    const now = Date.now(), w = (key, m) => ['ready', `ev1__${key}__${m}`, { id: `ev1__${key}__${m}`, ev: 'ev1', key, m, at: now, here: true }], np = { id: 'n1', ev: 'ev1', role: 'p', ign: 'New', cats: ['c1'], created: 9, here: true };
    // defaults first
    assert.equal(await err(CODES.ush, 'people', 'p1', d => { d.here = true; d.cats = ['c2'] }), ''); assert.deepEqual((await at('people', 'p1')).cats, ['c2']);
    // usher, People red, check-in grey: Here only
    await pow(S, x, { doorbee: ['-people'] }); assert.equal(await err(CODES.ush, 'people', 'p2', d => { d.here = true; d.cats = ['c2'] }), ''); let p = await at('people', 'p2'); assert.equal(p.here, true); assert.deepEqual(p.cats, ['c1']); assert.equal((await put(S, CODES.ush, 'people', 'n1', np)).error, 'no_access');
    // usher, check-in red, People grey: everything but Here
    await pow(S, x, { doorbee: ['-checkin'] }); assert.equal(await err(CODES.ush, 'people', 'p3', d => { d.here = true; d.cats = ['c1'] }), ''); p = await at('people', 'p3'); assert.ok(!p.here); assert.deepEqual(p.cats, ['c1']); assert.ok((await put(S, CODES.ush, 'people', 'n1', np)).rev); assert.ok(!(await at('people', 'n1')).here);
    // both red
    await pow(S, x, { doorbee: ['-people', '-checkin'] }); assert.equal(await err(CODES.ush, 'people', 'p4', d => { d.here = true }), 'no_access'); assert.equal((await put(S, CODES.ush, ...w('crew', 'c-k1'))).error, 'no_access'); assert.ok((await put(S, CODES.ush, ...w('crew', 'c-k2'))).rev);
    // a role that may change everything, minus the reds
    await pow(S, x, { camone: ['-time', '-cats', '-run', '-checkin'] }); assert.equal(await err(CODES.cam, 'events', 'ev1', d => { d.name = 'Renamed'; d.start = '01:00'; d.cats = []; d.powers = {} }), ''); let e = await at('events', 'ev1'); assert.equal(e.name, 'Renamed'); assert.equal(e.start, '20:00'); assert.deepEqual(e.cats, ['c1', 'c2']); assert.ok(e.powers.camone);
    assert.equal(await err(CODES.cam, 'categories', 'c1', d => { d.name = 'X' }), 'no_access'); assert.equal(await err(CODES.cam, 'runs', 'ev1', d => { d.min = 9 }), 'no_access'); assert.equal(await err(CODES.cam, 'people', 'p5', d => { d.here = true }), 'no_access');
    // grey again, and co-host over red
    await pow(S, x, {}); assert.equal(await err(CODES.cam, 'categories', 'c1', d => { d.name = 'X' }), ''); await pow(S, x, { camone: ['cohost', '-cats', '-time'] }); assert.equal(await err(CODES.cam, 'categories', 'c1', d => { d.name = 'Y' }), ''); assert.equal(await err(CODES.cam, 'events', 'ev1', d => { d.start = '02:00' }), ''); assert.equal((await at('events', 'ev1')).start, '02:00') });
  await t('the new script runs over a database made by the earlier one, and its choices stay', async () => {
    const fs = require('fs'), path = require('path'); if (!process.env.OLDSQL) return; const S = await start({ sql: process.env.OLDSQL }), x = await seed(S, { event: { powers: { doorbee: ['-checkin', 'time'] } } }); assert.equal((await S.rpc('wf_pull', { p_key: x.key, p_since: 0 })).v, 6);
    for (let i = 0; i < 2; i++) await S.db.exec(fs.readFileSync(path.join(__dirname, '../supabase-setup.sql'), 'utf8')); const r = await S.rpc('wf_pull', { p_key: x.key, p_since: 0 }); assert.equal(r.v, 7); assert.deepEqual((await doc(S, x.key, 'events', 'ev1')).powers.doorbee, ['-checkin', 'time']); await S.close() });
};
