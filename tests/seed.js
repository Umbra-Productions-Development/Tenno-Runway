// A whole small event: 6 contestants, 2 judges, camera, usher, co-host, 2 categories (the second is a showcase).
// Every write goes through the same functions the website uses.
const code = (p, n) => p + String(n).padStart(8, '0');
const CODES = { j1: code('JDG', 1), j2: code('JDG', 2), cam: code('STF', 1), ush: code('STF', 2), co: code('STF', 3), p: i => code('CNT', i) };
const NAMES = ['Kaelith', 'NyxVanta', 'Zephyria', 'Gaunt_Hex', 'SarynSilk', 'TennoTailor'];
async function seed(srv, opt = {}) {
  const o = await srv.rpc('wf_new_org', { p_name: 'Test clan', p_password: 'password1' });
  const put = (c, i, d) => srv.rpc('wf_put', { p_key: o.key, p_coll: c, p_id: i, p_data: d });
  const now = Date.now();
  await put('categories', 'c1', { id: 'c1', name: 'Halloween', tier: 'free', theme: 'Costume night', base: 'all', pr: 1, rules: {}, items: [], created: 1 });
  await put('categories', 'c2', { id: 'c2', name: 'Neon cyberpunk', tier: 'paid', theme: 'Bright lights', base: 'all', rules: {}, items: [], created: 2, show: true });
  const d = new Date(now), p2 = x => String(x).padStart(2, '0');
  await put('events', 'ev1', { id: 'ev1', name: 'Winter runway', cats: ['c1', 'c2'], date: `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`, start: '20:00', end: '23:00',
    startAt: now - 40 * 6e4, endAt: now + 140 * 6e4, created: 1, guideOff: true, orgCode: 'ORG00000001', powers: { quen: ['cohost'] },
    prizes: [{ from: 1, to: 1, what: '1000 platinum', scope: '' }, { from: 2, to: 2, what: '500 platinum', scope: '' }, { from: 3, to: 3, what: 'Syandana', scope: '' }], ...opt.event });
  const cats = [['c1', 'c2'], ['c1'], ['c1', 'c2'], ['c1'], ['c2'], ['c2']];
  for (const [i, n] of NAMES.entries()) await put('people', 'p' + (i + 1), { id: 'p' + (i + 1), ev: 'ev1', role: 'p', ign: n, cats: cats[i], conf: true, here: true, created: i, code: CODES.p(i + 1), ...(opt.person || {}) });
  await put('people', 'j1', { id: 'j1', ev: 'ev1', role: 'j', ign: 'Lady_Ordis', cats: [], created: 20, code: CODES.j1 });
  await put('people', 'j2', { id: 'j2', ev: 'ev1', role: 'j', ign: 'Cephalon_K', cats: [], created: 21, code: CODES.j2 });
  await put('runs', 'ev1', { id: 'ev1', rev: 1, order: [], st: {}, calls: {}, later: {}, time: {}, redo: {}, fok: {}, dq: {}, cur: null, phase: 'on', timer: { start: null, acc: 0, run: false }, where: 'Clan dojo, Grand hall',
    min: 3, callLimit: 3, max: 10, walk: 30, vote: 30, mode: 'manual', chatCopy: false, beep: false, ready: { key: 'start-c1', label: 'Start', go: true }, lastCid: 'c1',
    crew: [{ id: 'k1', ign: 'CamOne', kind: 'cam', role: 'Camera', code: CODES.cam }, { id: 'k2', ign: 'DoorBee', kind: 'ush', role: 'Usher', code: CODES.ush }, { id: 'k3', ign: 'Quen', kind: 'c', role: 'Host desk', code: CODES.co }], ...opt.run });
  const score = (p, c, j, v, cr = 'look', x = {}) => { const id = `ev1__${p}__${c}__${j}` + (cr === 'look' ? '' : '__' + cr); return put('scores', id, { id, ev: 'ev1', p, c, j, cr, v, ...x }) };
  return { key: o.key, rec: o.rec, put, score, CODES, NAMES };
}
module.exports = { seed, CODES, NAMES };
