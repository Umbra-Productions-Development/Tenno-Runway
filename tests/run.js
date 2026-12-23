// npm test          every check
// npm test -- db    only the files whose name has "db"   (ONLY=word: only the checks whose name has it)
const fs = require('fs'), path = require('path'), want = process.argv.slice(2), only = process.env.ONLY;
(async () => {
  let ok = 0; const bad = [];
  for (const f of fs.readdirSync(__dirname).filter(f => f.endsWith('.test.js') && (!want.length || want.some(w => f.includes(w))))) {
    console.log('\n' + f);
    const t = async (name, fn) => { if (only && !new RegExp(only).test(name)) return; try { await fn(); ok++; console.log('  ok    ' + name) } catch (e) { bad.push(name); console.log('  FAIL  ' + name + '\n        ' + String(e.stack || e).split('\n').slice(0, 6).join('\n        ')) } };
    try { await require(path.join(__dirname, f))(t) } catch (e) { bad.push(f); console.log('  FAIL  ' + f + ' stopped: ' + (e.stack || e)) }
  }
  console.log(`\n${ok} passed, ${bad.length} failed` + (bad.length ? ': ' + bad.join(' | ') : ''));
  process.exit(bad.length ? 1 : 0);
})();
