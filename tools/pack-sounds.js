/* 効果音 sounds/*.mp3 を、index.html を直接開いたときも読める1つのファイル(js/sounds.js)にまとめる。
   使い方: node tools/pack-sounds.js(音を差し替えたら、もう一度動かす) */
const fs = require('fs'), path = require('path'), from = path.join(__dirname, '..', 'sounds');
const all = fs.readdirSync(from).filter(f => f.endsWith('.mp3')).map(f => `  ${path.basename(f, '.mp3')}: '${fs.readFileSync(path.join(from, f)).toString('base64')}'`);
fs.writeFileSync(path.join(__dirname, '..', 'js', 'sounds.js'), `/* tools/pack-sounds.js が sounds/ から作る。手で書きかえない */\n(window.MB = window.MB || {}).sfx = {\n${all.join(',\n')}\n};\n`); console.log(all.length + '個');
