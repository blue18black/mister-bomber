/* GLB を、index.html を直接開いたときも読める形(models/名前.js)に変える。
   使い方: node tools/pack.js GLBのあるフォルダー */
const fs = require('fs'), path = require('path'), from = process.argv[2], to = path.join(__dirname, '..', 'models');
if (!from) { console.log('使い方: node tools/pack.js GLBのあるフォルダー'); process.exit(1); }
fs.mkdirSync(to, { recursive: true });
for (const f of fs.readdirSync(from).filter(f => f.endsWith('.glb'))) {
  const id = path.basename(f, '.glb'), data = fs.readFileSync(path.join(from, f)).toString('base64');
  fs.writeFileSync(path.join(to, id + '.js'), `((window.MB = window.MB || {}).glb = MB.glb || {})[${JSON.stringify(id)}] = '${data}';\n`); console.log(id);
}
