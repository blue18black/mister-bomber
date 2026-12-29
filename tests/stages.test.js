/* ステージの仕掛け。どのステージでも、ルールが壊れず、コンピューターが自滅しないことも確かめる */
const test = require('node:test'), assert = require('node:assert/strict');
const R = require('../js/rules.js'), AI = require('../js/ai.js');
const { W, H, C, idx, cellOf } = R, OPEN = Array.from({ length: H }, (_, y) => [...Array(W)].map((_, x) => x % 2 && y % 2 ? '#' : '.').join(''));
const make = (map, spawn, more) => { const s = R.create(Object.assign({ count: 2, seed: 3, map, stage: OPEN, spawn }, more)); s.crush.fill(Infinity); return s; };
const run = (s, sec, f) => { for (let k = 0; k < Math.round(sec * 60); k++) { if (f) f(s); R.step(s); } };

test('どのステージも、四すみのまわりと仕掛けの上に箱がなく、アイテムが全部入っている', () => {
  const total = Object.values(C.drops).reduce((a, b) => a + b);
  for (const m of R.STAGES) for (let seed = 1; seed < 30; seed++) {
    const s = R.create({ count: 4, seed, map: m.id }), boxes = [...s.tiles].filter(t => t === R.SOFT).length;
    assert.equal(s.hidden.filter(Boolean).length, m.bare ? 0 : total); assert.equal(boxes > 0, !m.bare);
    for (let i = 0; i < W * H; i++) if (s.belt?.[i] >= 0 || s.pads?.[i] >= 0 || s.roof?.[i]) assert.equal(s.tiles[i], 0, m.id + i);
    if (m.pads) for (const [x, y] of [[2, 0], [0, 2], [10, 0], [12, 2], [2, 10], [0, 8], [10, 10], [12, 8]]) assert.equal(s.tiles[idx(x, y)], R.SOFT);
    if (m.pads) for (const [x, y] of m.pads) assert.ok(!s.tiles[idx(x, y - 1)] && !s.tiles[idx(x, y + 1)]);
    for (const i of [0, 1, W, 12, 11, 12 + W]) assert.equal(s.tiles[i], 0);
  }
});
test('ベルト: 立っている人と爆弾を、時計回りに1周運ぶ', () => {
  const s = make('belt', [[2, 2], [0, 10]]), p = s.players[0], seen = new Set(); run(s, 28 / C.beltSpeed + 2, () => seen.add(cellOf(p)));
  assert.equal(seen.size, 28); assert.ok([...seen].every(i => s.belt[i] >= 0));
  const u = make('belt', [[6, 2], [0, 10]]), q = u.players[0]; q.drop = true; R.step(u); q.x = q.px = 0; q.y = q.py = 0; run(u, 1.9); assert.ok(u.bombs[0].x > 8.5, '爆弾 ' + u.bombs[0].x);
});
test('ベルト: 逆らって歩くと遅く、乗って歩くと速い。横切るときは流されない', () => {
  const go = (d, x, y) => { const s = make('belt', [[x, y], [0, 10]]), p = s.players[0]; run(s, 0.5, () => { p.dirs = [d]; }); return p; };
  assert.ok(Math.abs(go(0, 4, 2).x - 4 - (C.speed + C.beltSpeed) / 2) < 0.05); assert.ok(Math.abs(6 - go(1, 6, 2).x - (C.speed - C.beltSpeed) / 2) < 0.05);
  const p = go(2, 4, 1); assert.equal(p.x, 4); assert.ok(p.y > 2.6);
});
test('こおり: はなしてもすべり、逆を押すと早く止まる。ちょん押しではほとんどすべらない', () => {
  const slide = (hold, after) => { const s = make('ice', [[0, 0], [12, 10]]), p = s.players[0]; run(s, hold, () => { p.dirs = [0]; }); const x = p.x; let far = x; run(s, 1, () => { p.dirs = p.slip > 0 ? after : []; far = Math.max(far, p.x); }); assert.equal(p.slip < 0.3, true); return far - x; };
  assert.ok(slide(0.6, []) > 0.6 && slide(0.6, []) < 1.1); assert.ok(slide(0.6, [1]) < 0.35); assert.ok(slide(0.05, []) < 0.1);
});
test('ワープ: 床に乗ると次の床へ。出た所では、降りるまで動かない。ふさがっていればその次へ', () => {
  const s = make('warp', [[1, 2], [0, 10]]), p = s.players[0]; run(s, 0.35, () => { p.dirs = [0]; }); assert.ok(p.x > 9.9 && Math.round(p.y) === 2);
  p.dirs = []; run(s, 1); assert.ok(p.x > 9.9 && p.x < 11);
  const u = make('warp', [[1, 2], [0, 10]]), q = u.players[0]; u.tiles[idx(10, 2)] = R.WALL; run(u, 0.35, () => { q.dirs = [0]; }); assert.ok(q.x > 9.9 && Math.round(q.y) === 8);
  const v = make('warp', [[2, 2], [0, 10]]); v.players[0].pad = idx(2, 2); v.players[0].drop = true; R.step(v); assert.equal(v.bombs.length, 0, '上には置けない');
});
test('ワープ: けった爆弾も通る', () => {
  const s = make('warp', [[0, 2], [0, 10]]), p = s.players[0]; p.kick = true; s.bombs.push({ id: 9, owner: 0, x: 1, y: 2, px: 1, py: 2, d: -1, t: 9, born: 0, power: 2, pass: {} }); run(s, 0.5, () => { p.dirs = [0]; }); assert.ok(s.bombs[0].x > 10, s.bombs[0].x + '');
});
test('どのステージで、でたらめに動かしても、壁に入らず通路の線の上にいる', () => {
  for (const m of R.STAGES) for (let seed = 1; seed <= 12; seed++) {
    const s = R.create({ count: 4, seed, map: m.id }), r = R.rng(seed); s.players.forEach(p => { p.kick = p.punch = p.glove = true; });
    for (let k = 0; k < 2400; k++) {
      s.over = false; for (const p of s.players) { p.alive = true; if (r() < 0.06) p.want = r() < 0.2 ? [] : r() < 0.6 ? [Math.floor(r() * 4)] : [Math.floor(r() * 2), 2 + Math.floor(r() * 2)]; p.dirs = p.want || []; p.drop = r() < 0.02; p.act = r() < 0.02; p.hold = r() < 0.5; }
      R.step(s); s.events.length = 0;
      for (const p of s.players) { const near = Math.min(Math.abs(p.x - Math.round(p.x)), Math.abs(p.y - Math.round(p.y))); assert.ok(near < 1e-4, `${m.id} ${p.x} ${p.y}`); assert.notEqual(s.tiles[cellOf(p)], R.PILLAR); assert.notEqual(s.tiles[cellOf(p)], R.SOFT); }
      for (const b of s.bombs) assert.ok(!s.tiles[cellOf(b)], m.id + ' 爆弾が壁の中');
    }
  }
});
for (const m of R.STAGES.slice(1)) test(`${m.name}: コンピューターが自滅せず、4人の試合が決着する`, () => {
  let bombs = 0, dead = 0;
  for (let seed = 0; seed < 24; seed++) {
    const s = R.create({ count: 2, seed, map: m.id }), ai = AI.create(['weak', 'normal', 'strong'][seed % 3], seed), p = s.players[0];
    while (s.t < 69 && p.alive) { s.players[1].alive = true; s.over = false; p.sick = null; AI.control(ai, s, p); R.step(s); bombs += s.events.filter(e => e.type === 'place').length; s.events.length = 0; }
    if (!p.alive) dead++;
  }
  let draw = 0; const n = 40;
  for (let seed = 0; seed < n; seed++) {
    const s = R.create({ count: 4, seed: seed + 50, map: m.id }), ai = s.players.map((_, i) => AI.create(['normal', 'strong', 'normal', 'weak'][i], seed * 4 + i));
    while (!s.over) { s.players.forEach((p, i) => AI.control(ai[i], s, p)); R.step(s); s.events.length = 0; } if (s.winner < 0) draw++;
  }
  console.log(m.name, '置いた', bombs, '自滅', dead, '/24 引き分け', draw, '/' + n);
  assert.equal(dead, 0); assert.ok(bombs > 24 * 5); assert.ok(draw < n * 0.3);
});
