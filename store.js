/* Fashion contest wardrobe: hosted event store.
   Stands in for the Claude artifact runtime (window.claude.use('db' | 'downloads')) so the same app page
   runs on any static host. Data lives in Supabase, one "event space" per event link (?e=KEY).
   No accounts: the event key in the link is the only way in. Screens poll every few seconds.
   The app itself is unchanged; only this file and config.js are added to the page. */
(() => {
  'use strict';
  const CFG = window.WARDROBE_CONFIG || {};
  const POLL = 3000, POLL_HIDDEN = 15000, FULL_EVERY = 10; // full resync every 10th poll (~30 s)
  const TTL_DAYS = 7;
  const configured = !!(CFG.url && CFG.key) && !/YOUR[-_]/i.test(CFG.url + CFG.key);

  // ---------- small helpers
  const LS = {
    get(k, d) { try { const v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v } catch (e) { return d } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)) } catch (e) {} }
  };
  const clone = o => o == null ? o : JSON.parse(JSON.stringify(o));
  const el = (tag, attrs = {}, ...kids) => {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (k === 'text') n.textContent = v; else if (k === 'on') Object.entries(v).forEach(([e, f]) => n.addEventListener(e, f));
      else if (v !== false && v != null) n.setAttribute(k, v === true ? '' : v);
    }
    kids.flat().forEach(c => c != null && n.append(c));
    return n;
  };
  const fmtDay = iso => { try { return new Date(iso).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' }) } catch (e) { return '' } };
  const keyFrom = s => { s = (s || '').trim(); const m = s.match(/[?&#]e=([a-f0-9]{20,64})/i) || s.match(/^([a-f0-9]{20,64})$/i); return m ? m[1].toLowerCase() : '' };
  const linkFor = k => location.origin + location.pathname + '?e=' + k;

  const room = keyFrom(location.search);
  const owners = () => LS.get('wf-owner', {});
  const recent = () => LS.get('wf-recent', []);
  function remember(k, patch) {
    const list = recent().filter(x => x.k !== k);
    const old = recent().find(x => x.k === k) || { k, at: Date.now() };
    list.unshift({ ...old, ...patch, seen: Date.now() });
    LS.set('wf-recent', list.slice(0, 8));
  }
  function forget(k) { LS.set('wf-recent', recent().filter(x => x.k !== k)); const o = owners(); delete o[k]; LS.set('wf-owner', o) }

  // ---------- Supabase calls (plain fetch, no library)
  async function rpc(fn, args) {
    const h = { 'Content-Type': 'application/json', apikey: CFG.key };
    if (/^eyJ/.test(CFG.key)) h.Authorization = 'Bearer ' + CFG.key; // legacy anon keys are JWTs
    let r;
    try { r = await fetch(CFG.url.replace(/\/+$/, '') + '/rest/v1/rpc/' + fn, { method: 'POST', headers: h, body: JSON.stringify(args) }) }
    catch (e) { throw Object.assign(new Error('No connection'), { retry: true }) }
    const t = await r.text(); let j = null; try { j = t ? JSON.parse(t) : null } catch (e) {}
    if (!r.ok) {
      const code = j && j.message || 'HTTP ' + r.status;
      throw Object.assign(new Error(MSG[code] || code), { code, retry: r.status >= 500 || r.status === 429 });
    }
    return j;
  }
  const MSG = {
    wrong_host_password: 'That host password is not right.',
    host_password_not_set: 'The host password was never set. Change CHANGE-ME in the setup SQL and run it again.',
    too_many_events: 'There are already 100 open events. End an old one first.',
    event_gone: 'This event has ended.',
    too_big: 'This change is too large to save.',
    event_full: 'This event is full (30,000 records).',
    bad_collection: 'The app tried to save something unknown.',
    bad_id: 'The app tried to save something without a name.'
  };

  // ---------- the store
  const cache = {};            // collection -> Map(id -> data)
  const revOf = {};            // "coll/id" -> last revision applied
  const pending = new Map();   // "coll/id" -> {coll,id,data} not yet confirmed by the server
  const inflight = new Map();  // "coll/id" -> promise of the running send
  const subs = {};             // collection -> Set({cb,err})
  let since = 0, loaded = false, polls = 0, timer = 0, gone = false, offline = false, expires = '';
  let resolveDb;
  const dbReady = new Promise(r => { resolveDb = r });

  const coll = c => cache[c] || (cache[c] = new Map());
  const snap = c => { const docs = [...coll(c)].map(([id, d]) => ({ id, exists: true, data: () => clone(d) })); return { docs, size: docs.length, empty: !docs.length, forEach: f => docs.forEach(f) } };
  function emit(c) { (subs[c] || []).forEach(s => { try { s.cb(snap(c)) } catch (e) { console.error(e) } }) }

  function apply(c, id, d, r) {
    const k = c + '/' + id;
    if (pending.has(k) || (revOf[k] || 0) > r) return false;
    revOf[k] = r;
    const m = coll(c);
    if (d == null) return m.delete(id);
    if (m.has(id) && JSON.stringify(m.get(id)) === JSON.stringify(d)) return false;
    m.set(id, d); return true;
  }

  async function pull(full) {
    const res = await rpc('wf_pull', { p_room: room, p_since: full ? 0 : since });
    const changed = new Set();
    if (full) {
      const there = new Set(res.docs.map(x => x.c + '/' + x.i));
      for (const c in cache) for (const id of [...cache[c].keys()]) {
        const k = c + '/' + id;
        if (!there.has(k) && !pending.has(k)) { cache[c].delete(id); changed.add(c) }
      }
    }
    res.docs.forEach(x => { if (apply(x.c, x.i, x.d, x.r)) changed.add(x.c) });
    since = Math.max(since, res.rev || 0); expires = res.expires;
    if (changed.has('events') || !loaded) remember(room, { name: [...coll('events').values()].map(e => e.name).filter(Boolean).join(', '), exp: expires });
    if (!loaded) { loaded = true; resolveDb(db) } else changed.forEach(emit);
    if (shareBox) shareBox.update();
  }

  function setOffline(on) {
    if (offline === on) return; offline = on;
    const s = document.getElementById('status');
    if (s) s.textContent = on ? 'Offline: your changes stay on this screen and are sent when the connection is back' : 'Saved automatically';
  }

  async function send(k) {
    while (pending.has(k)) {
      const op = pending.get(k);
      const rev = await rpc('wf_put', { p_room: room, p_coll: op.coll, p_id: op.id, p_data: op.data });
      if (pending.get(k) === op) { pending.delete(k); revOf[k] = Math.max(revOf[k] || 0, rev) }
    }
  }
  function start(k) {
    if (inflight.has(k)) return inflight.get(k);
    const p = send(k).then(() => setOffline(false), e => {
      if (e.code === 'event_gone') { endScreen(); return }
      if (e.retry) { setOffline(true); return } // stays pending, retried on the next poll
      pending.delete(k); throw e;               // refused: the next full resync puts the server copy back
    }).finally(() => inflight.delete(k));
    inflight.set(k, p); return p;
  }
  function write(c, id, data) {
    if (gone) return Promise.reject(new Error(MSG.event_gone));
    const k = c + '/' + id, m = coll(c);
    if (data == null) m.delete(id); else m.set(id, clone(data));
    pending.set(k, { coll: c, id, data: data == null ? null : m.get(id) });
    emit(c);
    return inflight.has(k) ? Promise.resolve() : start(k);
  }

  async function loop() {
    clearTimeout(timer);
    if (gone) return;
    for (const k of pending.keys()) if (!inflight.has(k)) start(k);
    try { polls++; await pull(polls % FULL_EVERY === 1); if (!pending.size) setOffline(false) }
    catch (e) {
      if (e.code === 'event_gone') { endScreen(); return }
      if (!loaded && !e.retry) { gate('error', e.message); return }
      setOffline(true);
    }
    timer = setTimeout(loop, document.hidden ? POLL_HIDDEN : POLL);
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden && room && !gone) loop() });
  addEventListener('beforeunload', e => { if (pending.size) { e.preventDefault(); e.returnValue = '' } });

  const db = {
    collection: c => ({
      onSnapshot(cb, err) {
        const s = { cb, err }; (subs[c] || (subs[c] = new Set())).add(s);
        if (loaded) setTimeout(() => subs[c].has(s) && cb(snap(c)));
        return () => subs[c].delete(s);
      },
      doc: id => db.doc(c + '/' + id)
    }),
    doc: path => {
      const i = path.indexOf('/'), c = path.slice(0, i), id = path.slice(i + 1);
      return {
        set: d => write(c, id, d),
        delete: () => write(c, id, null),
        get: async () => { const d = coll(c).get(id); return { id, exists: !!d, data: () => clone(d) } }
      };
    }
  };

  const downloads = {
    async save({ filename, data, mimeType }) {
      const type = mimeType || (/\.csv$/i.test(filename) ? 'text/csv' : /\.json$/i.test(filename) ? 'application/json' : 'text/plain');
      const url = URL.createObjectURL(data instanceof Blob ? data : new Blob([data], { type: type + ';charset=utf-8' }));
      const a = el('a', { href: url, download: filename || 'download.txt' });
      document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
    }
  };

  // The app asks for these exactly like it does inside Claude.
  window.claude = {
    hosted: true,
    use(cap) {
      if (cap === 'db') return configured && room ? dbReady : new Promise(() => {});
      if (cap === 'downloads') return Promise.resolve(downloads);
      return Promise.reject(Object.assign(new Error('Not available on this site'), { code: 'unavailable' }));
    }
  };

  // ---------- screens and the event link control (styled with the app's own tokens, see DESIGN.md)
  const ICON = {
    link: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/></svg>',
    copy: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/></svg>'
  };
  const css = `
#wfGate{position:fixed;inset:0;z-index:50;background:var(--bg);overflow:auto;display:grid;place-items:start center;padding:var(--sp6) var(--sp4)}
#wfGate .in{width:min(560px,100%);display:grid;gap:var(--sp4)}
#wfGate h1{font:700 36px/1.1 Rajdhani,sans-serif;margin:0;color:var(--ink)}
#wfGate h2{font:700 20px/1.2 Rajdhani,sans-serif;margin:0;color:var(--ink)}
#wfGate p{margin:0;color:var(--dim);font-size:15px;max-width:90ch}
#wfGate .box{background:var(--panel);border:1px solid var(--line);border-radius:var(--r3);padding:var(--sp4);display:grid;gap:var(--sp3)}
#wfGate label{font-size:13px;color:var(--dim);font-weight:600}
#wfGate .row{display:flex;gap:var(--sp2)}
#wfGate input{flex:1;min-width:0;height:var(--h)}
#wfGate button{height:var(--h);padding:0 var(--sp4);white-space:nowrap}
#wfGate button.wfPri{background:var(--pri);color:var(--onpri);border-color:var(--pri);font-weight:600}
#wfGate .err{color:var(--bad);font-size:13px;min-height:0}
#wfGate .err:empty{display:none}
#wfGate ul{list-style:none;margin:0;padding:0;display:grid;gap:var(--sp2)}
#wfGate li a{display:flex;justify-content:space-between;gap:var(--sp3);padding:var(--sp2) var(--sp3);border:1px solid var(--line);border-radius:var(--r1);color:var(--ink);text-decoration:none}
#wfGate li a:hover,#wfGate li a:focus-visible{border-color:var(--cyan)}
#wfGate li small{color:var(--dim);font-size:13px;white-space:nowrap}
#wfGate code{font-size:13px;color:var(--ink2)}
.wfShareW{position:relative;order:3}
#wfShare{width:var(--h);height:var(--h);padding:0;display:inline-flex;align-items:center;justify-content:center}
#wfPop{position:absolute;right:0;top:calc(100% + var(--sp2));z-index:30;width:min(380px,92vw);background:var(--panel);border:1px solid var(--line2);border-radius:var(--r3);padding:var(--sp4);display:grid;gap:var(--sp3);box-shadow:0 10px 30px #0007}
#wfPop[hidden]{display:none}
#wfPop .lbl2{font-size:13px;color:var(--dim);font-weight:600}
#wfPop .row{display:flex;gap:var(--sp2)}
#wfPop input{flex:1;min-width:0;height:var(--h);font-size:13px}
#wfPop .cp{width:var(--h);height:var(--h);padding:0;display:inline-flex;align-items:center;justify-content:center;background:var(--pri);color:var(--onpri);border-color:var(--pri)}
#wfPop p{margin:0;font-size:13px;color:var(--dim)}
#wfPop .end{justify-self:start;height:var(--hs);padding:0 var(--sp3);color:var(--bad);border-color:var(--line2);background:transparent}
body.inframe .wfShareW,body[data-v^=overlay] .wfShareW{display:none}
`;
  const addCss = () => { if (!document.getElementById('wfCss')) document.head.append(el('style', { id: 'wfCss', text: css })) };

  function startCard(errBox) {
    const pw = el('input', { type: 'password', id: 'wfPw', autocomplete: 'current-password', placeholder: 'Host password' });
    const err = el('p', { class: 'err', role: 'alert' });
    const go = el('button', { type: 'submit', class: 'wfPri', text: 'Start event' });
    const f = el('form', { class: 'box', on: { submit: async e => {
      e.preventDefault(); err.textContent = ''; go.disabled = true;
      try {
        const r = await rpc('wf_new_room', { p_code: pw.value });
        const o = owners(); o[r.room] = r.owner; LS.set('wf-owner', o);
        remember(r.room, { mine: true, exp: r.expires });
        location.assign(linkFor(r.room) + '#setup');
      } catch (x) { err.textContent = x.retry ? 'Could not reach the event store. Check your connection and try again.' : x.message; go.disabled = false }
    } } },
      el('h2', { text: 'Start a new event' }),
      el('p', { text: 'You get a private link for this event. Share it with your judges and crew on Discord, with their access codes.' }),
      el('label', { for: 'wfPw', text: 'Host password' }),
      el('div', { class: 'row' }, pw, go), err);
    return f;
  }
  function joinCard() {
    const inp = el('input', { id: 'wfJoin', autocomplete: 'off', placeholder: 'Paste the event link' });
    const err = el('p', { class: 'err', role: 'alert' });
    return el('form', { class: 'box', on: { submit: e => {
      e.preventDefault(); const k = keyFrom(inp.value);
      if (!k) { err.textContent = 'That doesn\u2019t look like an event link. It ends with ?e= and a long code.'; return }
      location.assign(linkFor(k));
    } } },
      el('h2', { text: 'Join an event' }),
      el('label', { for: 'wfJoin', text: 'Event link' }),
      el('div', { class: 'row' }, inp, el('button', { type: 'submit', text: 'Open' })), err);
  }
  function recentCard() {
    const list = recent().filter(x => !x.exp || new Date(x.exp) > new Date());
    if (!list.length) return null;
    return el('div', { class: 'box' }, el('h2', { text: 'On this device' }),
      el('ul', {}, list.map(x => el('li', {}, el('a', { href: linkFor(x.k) },
        el('span', { text: x.name || 'Unnamed event' }),
        el('small', { text: (owners()[x.k] ? 'You started it' : 'Joined') + (x.exp ? ' \u00b7 until ' + fmtDay(x.exp) : '') }))))));
  }

  function gate(kind, detail) {
    addCss();
    document.getElementById('wfGate')?.remove();
    const head = {
      start: ['Fashion contest wardrobe', 'Run a fashion contest for one event. No accounts: each event has its own private link, and everything is deleted ' + TTL_DAYS + ' days after the last change.'],
      ended: ['This event isn\u2019t available', 'Either it has ended (the organizer ended it, or ' + TTL_DAYS + ' days passed since the last change and its data was deleted) or the link is incomplete. Ask the organizer for the link again.'],
      closed: ['Event ended', 'Everything in it was deleted. Thanks for running the show!'],
      error: ['Can\u2019t open this event', detail || 'Something went wrong.'],
      setup: ['Almost ready', 'This copy of the app isn\u2019t connected to an event store yet.']
    }[kind];
    const body = kind === 'setup'
      ? [el('div', { class: 'box' }, el('p', { text: 'Open config.js and paste your Supabase project URL and publishable key, then reload. SETUP.md walks you through it step by step.' }), el('code', { text: "window.WARDROBE_CONFIG = { url: 'https://\u2026.supabase.co', key: 'sb_publishable_\u2026' };" }))]
      : [startCard(), joinCard(), recentCard()];
    const g = el('div', { id: 'wfGate', role: 'dialog', 'aria-modal': 'true', 'aria-label': head[0] }, el('div', { class: 'in' }, el('h1', { text: head[0] }), el('p', { text: head[1] }), body));
    document.body.append(g);
    (g.querySelector('#wfJoin') && kind !== 'start' ? g.querySelector('#wfJoin') : g.querySelector('input'))?.focus();
  }

  function endScreen(kind) {
    if (gone) return; gone = true; clearTimeout(timer); forget(room); gate(kind || 'ended');
  }

  let shareBox = null;
  function addShare() {
    const header = document.querySelector('header');
    if (!header || document.getElementById('wfShare')) return;
    addCss();
    const btn = el('button', { type: 'button', id: 'wfShare', title: 'Event link', 'aria-label': 'Event link', 'aria-expanded': 'false', 'aria-controls': 'wfPop' });
    btn.innerHTML = ICON.link;
    const inp = el('input', { readonly: true, value: linkFor(room), 'aria-label': 'Event link', on: { focus: e => e.target.select() } });
    const cp = el('button', { type: 'button', class: 'cp', title: 'Copy link', 'aria-label': 'Copy link' }); cp.innerHTML = ICON.copy;
    const when = el('p');
    const end = el('button', { type: 'button', class: 'end', text: 'End event and delete everything' });
    const pop = el('div', { id: 'wfPop', hidden: true, role: 'dialog', 'aria-label': 'Event link' },
      el('span', { class: 'lbl2', text: 'Event link' }), el('div', { class: 'row' }, inp, cp),
      el('p', { text: 'Anyone with this link can open this event, so share it only with your judges and crew. Their access codes still decide what they see.' }),
      when, end);
    const show = on => { pop.hidden = !on; btn.setAttribute('aria-expanded', on); if (on) { shareBox.update(); inp.focus() } };
    btn.addEventListener('click', () => show(pop.hidden));
    document.addEventListener('mousedown', e => { if (!pop.hidden && !pop.contains(e.target) && !btn.contains(e.target)) show(false) }, true);
    pop.addEventListener('keydown', e => { if (e.key === 'Escape') { show(false); btn.focus() } });
    cp.addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(inp.value) } catch (e) { inp.select(); document.execCommand && document.execCommand('copy') }
      typeof window.toast === 'function' ? window.toast('Event link copied') : (cp.title = 'Copied');
    });
    end.addEventListener('click', () => {
      const doIt = async () => {
        try {
          const ok = await rpc('wf_end_room', { p_room: room, p_owner: owners()[room] || '' });
          if (!ok) { typeof window.toast === 'function' && window.toast('Only the device that started this event can end it'); return }
          endScreen('closed');
        } catch (e) { typeof window.toast === 'function' ? window.toast(e.message) : alert(e.message) }
      };
      const msg = 'Everyone loses access and all participants, scores and settings are deleted for good. Download the CSV on Results first if you want a record.';
      if (typeof window.ask === 'function') window.ask('End this event?', msg, '', doIt, false); else if (confirm(msg)) doIt();
    });
    const wrap = el('span', { class: 'wfShareW' }, btn, pop);
    const st = document.getElementById('status');
    st ? st.before(wrap) : header.append(wrap);
    shareBox = { update() {
      end.hidden = !owners()[room];
      when.textContent = expires ? 'Deleted automatically on ' + fmtDay(expires) + ' unless something changes before then (' + TTL_DAYS + ' days after the last change).' : '';
    } };
    shareBox.update();
  }

  function boot() {
    if (!configured) return gate('setup');
    if (!room) return gate('start');
    addShare();
    loop();
  }
  document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', boot) : boot();
})();
