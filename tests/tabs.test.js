// Several browser tabs, each with its own access: the "Tenno Runway" name opens the start page in a new tab and the first tab keeps working.
const assert = require('assert'); const { start } = require('./server'); const { seed, CODES } = require('./seed'); const { open } = require('./browser');
const wait = ms => new Promise(r => setTimeout(r, ms));
const ready = p => p.waitForFunction(() => window.WF && WF.lastPull > 0 && document.body.dataset.v, null, { timeout: 15000 });
const role = p => p.evaluate(() => sessionStorage.getItem('fcw-role'));
module.exports = async function (t) {
  const S = await start(), x = await seed(S);
  const d2 = (await S.rpc('wf_pull', { p_key: x.key, p_since: 0 })).docs.find(d => d.c === 'events').d; await x.put('events', 'ev2', { ...d2, id: 'ev2', name: 'Spring runway', created: 2, orgCode: 'ORG00000002' });
  const newTab = async (p, act) => { const [n] = await Promise.all([p.context().waitForEvent('page'), act()]); n.errs = []; n.on('pageerror', e => { if (!/Access is denied for this document/.test(e)) n.errs.push(String(e)) });   // that one is the browser helper on the empty page before the address loads
    await n.waitForLoadState(); return n };
  const enter = async (n, code) => { await n.waitForSelector('#wfGate[data-kind=start]'); await n.fill('#wfCode', code); await Promise.all([n.waitForNavigation(), n.click('#wfGate button:text-is("Join")')]); await ready(n) };
  const all = p => p.context().pages();
  const end = async (p, ...m) => { for (const q of [p, ...m]) assert.deepEqual(q.errs, []); await p.context().close() };

  for (const [how, opt] of [['Ctrl + click', { modifiers: ['Control'] }], ['the middle button', { button: 'middle' }]])
    await t(`${how} on the name: host in one tab, judge in the other, also after a reload`, async () => {
      const A = await open(S, { key: x.key, hash: 'run' }), B = await newTab(A, () => A.click('header .brand', opt));
      assert.equal(await A.evaluate(() => location.hash), '#run'); assert.equal(await A.locator('#wfGate').count(), 0);
      await B.waitForSelector('#wfGate[data-kind=start]'); assert.equal(await B.locator('#wfGate .back').count(), 0); assert.equal(await B.locator('#wfGate .go').count(), 1);   // nothing chosen yet, the host access is offered
      await enter(B, CODES.j1); assert.equal(await role(B), 'j-j1'); assert.equal(await B.evaluate(() => location.hash), '#judge');
      await wait(3500); assert.equal(await role(A), 'org'); await A.reload(); await ready(A); assert.equal(await role(A), 'org'); assert.equal(await A.evaluate(() => location.hash), '#run'); await B.reload(); await ready(B); assert.equal(await role(B), 'j-j1');
      if (!opt.button) { await A.click('#bCall'); await wait(300); await A.click('#bHere'); await B.click('.jnow [data-score="9"]', { timeout: 9000 }) }                                           // both work at the same time
      const C = await A.context().newPage(); await C.goto(S.url + '/'); await ready(C); assert.equal(await role(C), 'j-j1');                                                     // a plain new tab: the access picked last
      await end(A, B);
    });

  await t('a plain click stays in the tab, and Back returns to the page', async () => {
    const A = await open(S, { key: x.key, hash: 'people' }); await A.click('header .brand'); await A.waitForSelector('#wfGate .back'); assert.equal(all(A).length, 1);
    await A.click('#wfGate .go'); await A.waitForSelector('#wfGate', { state: 'detached' }); assert.equal(await A.evaluate(() => location.hash), '#people');
    await A.focus('header .brand'); await A.keyboard.press('Enter'); await A.waitForSelector('#wfGate .back'); await A.goBack(); await A.waitForSelector('#wfGate', { state: 'detached' }); await end(A);
  });

  await t('phone: Start page in the menu is a link too', async () => {
    const A = await open(S, { key: x.key, hash: 'role', w: 390 }); await A.click('#hMore summary'); const B = await newTab(A, () => A.click('#hmStart', { button: 'middle' })); await enter(B, CODES.j1); assert.equal(await role(A), 'org');
    if (!(await A.isVisible('#hmStart'))) await A.click('#hMore summary'); await A.click('#hmStart'); await A.waitForSelector('#wfGate .back'); assert.equal(all(A).length, 2); await A.goBack(); await A.waitForSelector('#wfGate', { state: 'detached' }); await end(A, B);
  });

  await t('a page link opened in a new tab keeps this tab\'s access; a duplicated tab does too, with its own id', async () => {
    const A = await open(S, { key: x.key, hash: 'run' }), B = await newTab(A, () => A.click('header .brand', { modifiers: ['Control'] })); await enter(B, CODES.j1);
    const C = await newTab(A, () => A.click('.shell>nav a[data-nav=results]', { modifiers: ['Control'] })); await ready(C); assert.equal(await role(C), 'org'); assert.equal(await C.evaluate(() => location.hash), '#results'); assert.equal(await A.evaluate(() => location.hash), '#run');
    const D = await newTab(A, () => A.evaluate(() => { window.open(location.href) })); await ready(D); assert.equal(await role(D), 'org'); const id = p => p.evaluate(() => sessionStorage.getItem('fcw-dev')); assert.ok(await id(D)); assert.notEqual(await id(D), await id(A));
    const was = await id(A); await A.reload(); await ready(A); assert.equal(await id(A), was); await end(A, B, C, D);
  });

  await t('each tab keeps its own event', async () => {
    const A = await open(S, { key: x.key, hash: 'setup' }), B = await newTab(A, () => A.click('.shell>nav a[data-nav=people]', { button: 'middle' })); await ready(B);
    const ev = p => p.evaluate(() => document.getElementById('evpick').value), pick = (p, v) => p.evaluate(v => { const s = document.getElementById('evpick'); s.value = v; s.dispatchEvent(new Event('change', { bubbles: true })) }, v);
    await pick(A, 'ev1'); await pick(B, 'ev2'); await A.reload(); await ready(A); assert.equal(await ev(A), 'ev1'); await B.reload(); await ready(B); assert.equal(await ev(B), 'ev2'); await end(A, B);
  });

  await t('removing an access in one tab: the tab that uses it says so, the others go on', async () => {
    const A = await open(S, { key: x.key, hash: 'role' }), B = await newTab(A, () => A.click('header .brand', { modifiers: ['Control'] })); await enter(B, CODES.j1);
    const C = await newTab(A, () => A.click('header .brand', { modifiers: ['Control'] })); await enter(C, CODES.p(1));
    await C.click('header .brand'); C.on('dialog', d => d.accept()); await C.locator('#wfGate li', { hasText: 'Lady_Ordis' }).locator('.rm').click();
    await B.waitForSelector('#wfGate[data-kind=off]'); assert.match(await B.textContent('#wfGate h1'), /This access was removed/); assert.equal(await B.locator('#wfGate .go').count(), 2);
    await wait(3500); assert.equal(await A.locator('#wfGate').count(), 0); assert.equal(await role(A), 'org'); assert.ok(!(await A.evaluate(() => localStorage.getItem('wf-keys'))).includes('JDG00000001'));
    await B.reload(); await B.waitForSelector('#wfGate[data-kind=start]'); await end(A, B, C);
  });

  await t('the host removes a person: that tab says the role was removed, the host tab goes on', async () => {
    const A = await open(S, { key: x.key, hash: 'role' }), B = await newTab(A, () => A.click('header .brand', { modifiers: ['Control'] })); await enter(B, CODES.p(6));
    await x.put('people', 'p6', null); await B.waitForSelector('#wfGate[data-kind=lost]', { timeout: 20000 }); assert.match(await B.textContent('#wfGate h1'), /Your role was removed/); assert.match(await B.textContent('#wfGate'), /TennoTailor/);
    await wait(3500); assert.equal(await A.locator('#wfGate').count(), 0); await A.reload(); await ready(A); assert.equal(await role(A), 'org'); await end(A, B);
  });

  await t('Portuguese: the new message is translated', async () => {
    const A = await open(S, { key: CODES.j2, m: 'j-j2', lang: 'pt', hash: 'role' }), B = await newTab(A, () => A.evaluate(() => { window.open(location.href) })); await ready(B);
    await A.evaluate(() => localStorage.setItem('wf-keys', '[]')); await B.waitForSelector('#wfGate[data-kind=off]'); assert.match(await B.textContent('#wfGate'), /Este acesso foi removido.*Ele foi removido deste aparelho em outra guia/s); await end(A, B);
  });

  await t('a new password that signs out other devices keeps this browser\'s tabs in', async () => {
    const A = await open(S, { key: x.key, hash: 'role' }), B = await newTab(A, () => A.click('.shell>nav a[data-nav=people]', { button: 'middle' })); await ready(B);
    await A.click('#wfMine button:text-is("Change password")'); await A.fill('#wfPw2', 'password2'); await A.check('#wfMine .ck input', { force: true }); await A.click('#wfMine button:text-is("Save")'); await A.waitForSelector('text=I saved it, continue');
    await B.waitForFunction(k => sessionStorage.getItem('wf-tab') !== k && window.WF && WF.lastPull > 0, x.key, { timeout: 15000 }); assert.equal(await B.locator('#wfGate').count(), 0); assert.equal(await role(B), 'org');
    await A.reload(); await ready(A); assert.equal(await role(A), 'org'); await end(A, B);
  });
  await S.close();
};
