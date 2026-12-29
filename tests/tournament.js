/* コンピューター同士で何試合も戦わせて、止まらないか・引き分けだらけでないか・自滅しないかを数える。
   使い方: node tests/tournament.js [試合数]   組み合わせごとに、別々の処理で同時に動かす */
const R = require('../js/rules.js'), AI = require('../js/ai.js');
function play(levels, seed) {
  const s = R.create({ count: levels.length, seed }), ais = levels.map((l, i) => AI.create(l, seed * 31 + i));
  const out = { self: 0, up: 0, wall: 0, bombs: 0, still: 0 }, fires = [], quiet = levels.map(() => 0);
  let n = 0;
  while (!s.over && n < 60 * 200) {
    s.players.forEach((p, i) => { const ox = p.x, oy = p.y; AI.control(ais[i], s, p); quiet[i] = p.alive && ox === p.px && oy === p.py ? quiet[i] + 1 : 0; out.still = Math.max(out.still, quiet[i] / 60); });
    const before = s.bombs.map(b => ({ i: R.cellOf(b), o: b.owner, power: b.power }));
    R.step(s); n++;
    for (const e of s.events) {
      if (e.type === 'explode') { const b = before.find(q => q.i === R.idx(e.x, e.y)); fires.push({ t: s.t, o: b ? b.o : -1, cells: e.cells.map(c => c.i) }); }
      if (e.type === 'place') out.bombs++;
      if (e.type === 'die') {
        if (e.how === 'wall') out.wall++;
        else { const c = R.cellOf(s.players[e.player]), by = fires.filter(f => s.t - f.t < R.C.flame + 0.02 && f.cells.includes(c)); if (by.length && by.every(f => f.o === e.player)) out.self++; }
      }
    }
    s.events.length = 0;
  }
  if (s.timeUp) out.up = 1;
  return Object.assign(out, { over: s.over, winner: s.winner, t: s.t });
}
module.exports = { play };
if (require.main === module || !require('worker_threads').isMainThread) {
  const N = +process.argv[2] || 60;
  const sets = [['weak', 'weak', 'weak', 'weak'], ['normal', 'normal', 'normal', 'normal'], ['strong', 'strong', 'strong', 'strong'], ['strong', 'strong'], ['weak', 'normal'], ['normal', 'strong'], ['weak', 'strong'], ['strong', 'weak', 'weak', 'weak']];
  const { Worker, isMainThread, workerData } = require('worker_threads');
  if (isMainThread) {
    const jobs = sets.map((_, i) => i), many = Math.max(1, Math.min(6, require('os').cpus().length - 2));
    const next = () => { if (jobs.length) new Worker(__filename, { workerData: { set: jobs.shift(), N } }).on('error', e => { console.error(e); process.exitCode = 1; }).on('exit', next); };
    for (let i = 0; i < many; i++) next();
  } else run(sets[workerData.set], workerData.N);
}
function run(L, N) {
    const t0 = Date.now(), r = []; for (let i = 0; i < N; i++) { const flip = i % 2 && L.length === 2, a = flip ? [...L].reverse() : L, q = play(a, 1000 + i); if (q.winner >= 0 && flip) q.winner = 1 - q.winner; r.push(q); }
    const sum = k => r.reduce((a, q) => a + q[k], 0), win = L.map((_, i) => r.filter(q => q.winner === i).length);
    console.log(L.join('/'), '| 勝ち', win.join('-'), '| 引き分け', r.filter(q => q.winner < 0 && q.over).length + '(時間切れ' + sum('up') + ')', '| 終わらない', r.filter(q => !q.over).length,
      '| 平均', (sum('t') / N).toFixed(0) + '秒 (最長' + Math.max(...r.map(q => q.t)).toFixed(0) + ')', '| 自滅', sum('self') + '/' + N * L.length, '| 壁', sum('wall'), '| 爆弾', (sum('bombs') / N).toFixed(0), '| 最長静止', Math.max(...r.map(q => q.still)).toFixed(1), '|', Date.now() - t0, 'ms');
  }
