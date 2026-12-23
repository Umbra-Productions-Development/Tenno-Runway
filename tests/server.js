// Stand-in for Supabase: the real supabase-setup.sql in an in-memory Postgres (PGlite), plus the app files, on one local address.
// Nothing here touches the live database. options: { sql: path, app: folder, port }
const http = require('http'), fs = require('fs'), path = require('path');
const { PGlite } = require('@electric-sql/pglite');
const { pgcrypto } = require('@electric-sql/pglite/contrib/pgcrypto');
const ROOT = path.join(__dirname, '..');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.md': 'text/plain', '.webmanifest': 'application/manifest+json', '.png': 'image/png' };

async function start({ sql = path.join(ROOT, 'supabase-setup.sql'), app = ROOT, port = 0 } = {}) {
  const db = await PGlite.create({ extensions: { pgcrypto } });
  await db.exec('create role anon; create role authenticated;');
  await db.exec(fs.readFileSync(sql, 'utf8'));
  const srv = { db, down: false, calls: [], delay: 0 };
  srv.rpc = async (fn, args) => {
    if (!/^wf_[a-z_]+$/.test(fn)) throw new Error('bad function');
    const ks = Object.keys(args || {}), vals = ks.map(k => args[k] !== null && typeof args[k] === 'object' ? JSON.stringify(args[k]) : args[k]);
    // like the website: the public role, so only the functions that are open to it work
    const r = await db.transaction(async t => {
      await t.exec('set local role anon');
      return t.query(`select ${fn}(${ks.map((k, i) => `${k} => $${i + 1}`).join(', ')}) as r`, vals);
    });
    return r.rows[0].r;
  };
  const server = http.createServer((q, r) => {
    const u = q.url.split('?')[0];
    if (u === '/config.js') { r.setHeader('content-type', 'text/javascript'); return r.end(`window.TENNO_RUNWAY_CONFIG={url:location.origin+'/sb',key:'sb_test'}`) }
    if (u.startsWith('/sb/')) {
      let b = ''; q.on('data', x => { b += x }).on('end', async () => {
        const fn = u.split('/').pop();
        if (srv.down) { r.statusCode = 503; return r.end('{}') }
        if (srv.delay) await new Promise(k => setTimeout(k, srv.delay));
        r.setHeader('content-type', 'application/json');
        try { const o = await srv.rpc(fn, JSON.parse(b || '{}')), t = JSON.stringify(o); srv.calls.push([fn, t.length]); r.end(t) }
        catch (e) { r.statusCode = /does not exist/.test(e.message) ? 404 : 400; r.end(JSON.stringify({ message: /does not exist/.test(e.message) ? 'Could not find the function ' + fn : e.message })) }
      });
      return;
    }
    const f = path.join(app, u === '/' ? 'index.html' : path.normalize(u).replace(/^([.][.][\\/])+/, ''));
    fs.readFile(f, (e, d) => { if (e) { r.statusCode = 404; return r.end() } r.setHeader('content-type', TYPES[path.extname(f)] || 'application/octet-stream');
      // lets a test read and change the app's own state: page.evaluate(() => __t('RS.cur'))
      r.end(f.endsWith('index.html') ? d.toString().replace('window.TR.t=s=>', 'window.__m=new Set();window.TR.miss=t=>window.__m.add(t);window.TR.t=s=>').replace('setInterval(tick,250);', 'setInterval(tick,250);window.__t=c=>eval(c);') : d) });
  });
  await new Promise(k => server.listen(port, '127.0.0.1', k));
  srv.url = `http://127.0.0.1:${server.address().port}`;
  srv.close = async () => { server.closeAllConnections?.(); await new Promise(k => server.close(k)); await db.close() };
  return srv;
}
module.exports = { start };
