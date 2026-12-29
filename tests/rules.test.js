const test = require('node:test'), assert = require('node:assert/strict');
const R = require('../js/rules.js');
const { idx } = R, blank = Array(11).fill('.............');
const pillars = blank.map((r, y) => y % 2 ? '.#.#.#.#.#.#.' : r);
const make = (stage, spawn) => R.create({ count: spawn.length, seed: 1, stage, spawn });
const run = (s, sec, f) => { const ev = []; for (let i = 0; i < Math.round(sec * 60) && !s.over; i++) { if (f) f(s, i); R.step(s); ev.push(...s.events); s.events.length = 0; } return ev; };

test('ステージ: 13×11、柱は30本、四すみのまわりは空いている', () => {
  for (let seed = 0; seed < 50; seed++) {
    const s = R.create({ count: 4, seed });
    assert.equal(s.tiles.length, 143);
    assert.equal(s.tiles.filter(t => t === R.PILLAR).length, 30);
    for (const [x, y] of [[0, 0], [1, 0], [0, 1], [12, 0], [11, 0], [12, 1], [0, 10], [1, 10], [0, 9], [12, 10], [11, 10], [12, 9]]) assert.equal(s.tiles[idx(x, y)], R.EMPTY);
    assert.equal(s.hidden.filter(Boolean).length, 30);
    s.hidden.forEach((h, i) => h && assert.equal(s.tiles[i], R.SOFT));
  }
});
test('同じ種なら、同じステージ', () => assert.deepEqual(R.create({ count: 4, seed: 9 }).hidden, R.create({ count: 4, seed: 9 }).hidden));

test('爆風は十字に、火力の数だけ届く。柱の向こうへは届かない', () => {
  const s = make(pillars, [[12, 10], [0, 10]]);
  const c = (x, y, p) => R.reach(s, x, y, p).map(q => q.i).sort((a, b) => a - b);
  assert.deepEqual(c(4, 4, 2), [idx(4, 2), idx(4, 3), idx(2, 4), idx(3, 4), idx(4, 4), idx(5, 4), idx(6, 4), idx(4, 5), idx(4, 6)].sort((a, b) => a - b));
  assert.deepEqual(c(1, 0, 3), [idx(0, 0), idx(1, 0), idx(2, 0), idx(3, 0), idx(4, 0)]);
});
test('箱は1つだけこわれ、中のアイテムは炎が消えてから出る', () => {
  const st = [...blank]; st[0] = '..++.........';
  const s = make(st, [[0, 0], [12, 10]]); s.hidden[idx(2, 0)] = 'fire'; s.players[0].fire = 5;
  s.players[0].drop = true; R.step(s); s.players[0].x = 5; s.players[0].y = 5;
  run(s, R.C.fuse + 0.1);
  assert.equal(s.tiles[idx(2, 0)], R.SOFT); assert.equal(s.items[idx(2, 0)], null);
  run(s, R.C.flame);
  assert.equal(s.tiles[idx(2, 0)], R.EMPTY); assert.equal(s.items[idx(2, 0)], 'fire'); assert.equal(s.tiles[idx(3, 0)], R.SOFT);
});
test('爆風が別の爆弾に当たると、つられて爆発する', () => {
  const s = make(blank, [[0, 0], [12, 10]]), p = s.players[0]; p.bomb = 3;
  p.drop = true; R.step(s); run(s, 1);
  p.x = 2; p.drop = true; R.step(s); p.x = 4; p.drop = true; R.step(s); p.x = 8; p.y = 8;
  const ev = run(s, 1.5).filter(e => e.type === 'explode');
  assert.equal(ev.length, 3); assert.equal(s.bombs.length, 0); assert.equal(p.active, 0);
});
test('置ける数は決まっている。同じマスには重ねて置けない', () => {
  const s = make(blank, [[0, 0], [12, 10]]), p = s.players[0];
  p.drop = true; R.step(s); p.x = 1; p.drop = true; R.step(s); assert.equal(s.bombs.length, 1);
  p.bomb = 2; p.x = 0; p.drop = true; R.step(s); assert.equal(s.bombs.length, 1);
  p.x = 1; p.drop = true; R.step(s); assert.equal(s.bombs.length, 2);
});
test('炎に入るとやられ、最後の1人が勝つ。同時なら引き分け', () => {
  let s = make(blank, [[0, 0], [12, 10]]); s.players[0].drop = true; run(s, 3);
  assert.equal(s.over, true); assert.equal(s.winner, 1);
  s = make(blank, [[0, 0], [1, 0]]); s.players[0].drop = true; run(s, 3);
  assert.equal(s.over, true); assert.equal(s.winner, -1);
});
test('アイテムで強くなる。上限をこえない', () => {
  const s = make(blank, [[0, 0], [12, 10]]), p = s.players[0];
  ['bomb', 'fire', 'speed', 'kick'].forEach((k, i) => { s.items[idx(1 + i, 0)] = k; });
  run(s, 1.5, () => { p.dirs = [0]; });
  assert.deepEqual([p.bomb, p.fire, p.speed, p.kick], [2, 3, 1, true]);
  p.fire = R.C.max.fire; s.items[R.cellOf(p)] = 'fire'; R.step(s); assert.equal(p.fire, R.C.max.fire);
});
test('炎は、落ちているアイテムを燃やして、そこで止まる', () => {
  const s = make(blank, [[0, 0], [12, 10]]), p = s.players[0]; p.fire = 5; s.items[idx(2, 0)] = 'kick';
  p.drop = true; R.step(s); p.x = 6; p.y = 6; run(s, R.C.fuse + 0.05);
  assert.equal(s.items[idx(2, 0)], null); assert.ok(s.flames[idx(2, 0)] > 0); assert.equal(s.flames[idx(3, 0)], 0);
});
test('自分が置いた爆弾からは出られて、出たあとは通れない', () => {
  const s = make(blank, [[3, 0], [12, 10]]), p = s.players[0];
  p.drop = true; run(s, 0.5, () => { p.dirs = [0]; }); assert.ok(p.x > 4.2);
  run(s, 1, () => { p.dirs = [1]; }); assert.equal(p.x, 4);
});
test('キック: すべって、行き止まりの手前で止まる。持っていなければ動かない', () => {
  for (const kick of [false, true]) {
    const st = [...blank]; st[0] = '.........+...';
    const s = make(st, [[2, 0], [12, 10]]), p = s.players[0]; p.kick = kick;
    p.x = 3; p.drop = true; R.step(s); p.x = 2; R.step(s);
    run(s, 1.6, () => { p.dirs = [0]; });
    assert.equal(s.bombs[0].x, kick ? 8 : 3); assert.equal(s.bombs[0].d, -1);
  }
});
test('キックした爆弾は、相手の手前で止まる', () => {
  const s = make(blank, [[2, 0], [7, 0]]), p = s.players[0]; p.kick = true;
  p.x = 3; p.drop = true; R.step(s); p.x = 2; R.step(s); run(s, 1.5, () => { p.dirs = [0]; });
  assert.equal(s.bombs[0].x, 6);
});
test('角の補正: ずれた位置から曲がっても、引っかからずに通路へ入る', () => {
  for (const off of [-0.45, -0.3, -0.1, 0, 0.1, 0.3, 0.45]) {
    const s = make(pillars, [[2, 0], [12, 10]]), p = s.players[0]; p.x = 2 + off;
    run(s, 0.5, () => { p.dirs = [2]; });
    assert.equal(p.x, 2, 'ずれ ' + off); assert.ok(p.y > 0.9, 'ずれ ' + off + ' y=' + p.y);
  }
});
test('角の補正: 横に進みながら上下を先に押しておくと、次の角で曲がる。動きは止まらない', () => {
  const s = make(pillars, [[0, 0], [12, 10]]), p = s.players[0]; p.x = 0.6;
  let stop = 0; run(s, 1.0, () => { p.dirs = [2, 0]; if (s.t > 0.05 && !p.moving) stop++; });
  assert.ok(p.y > 1); assert.equal(p.x, 2); assert.equal(stop, 0);
});
test('でたらめに動かしても、壁や箱に入らず、いつも通路の線の上にいる', () => {
  for (let seed = 0; seed < 25; seed++) {
    const s = R.create({ count: 4, seed }), r = R.rng(seed + 99), hold = [[], [], [], []];
    run(s, 40, (_, n) => {
      s.players.forEach((p, i) => {
        if (n % 9 === 0 && r() < 0.6) hold[i] = r() < 0.5 ? [Math.floor(r() * 4)] : [Math.floor(r() * 4), Math.floor(r() * 4)];
        p.dirs = hold[i]; p.drop = r() < 0.03; p.hold = r() < 0.9; p.act = r() < 0.05; p.kick = p.punch = p.glove = true;
        if (!p.alive) return;
        assert.equal(s.tiles[R.cellOf(p)], R.EMPTY);
        assert.ok(Math.abs(p.x - Math.round(p.x)) < 1e-6 || Math.abs(p.y - Math.round(p.y)) < 1e-6, `線の外 ${p.x},${p.y}`);
        assert.ok(p.x >= 0 && p.y >= 0 && p.x <= 12 && p.y <= 10);
        assert.ok(Math.hypot(p.x - p.px, p.y - p.py) <= R.speedOf(p) / 60 + 1e-6);
      });
      for (const b of s.bombs) assert.equal(s.tiles[R.cellOf(b)], R.EMPTY);
      for (const p of s.players) assert.equal(p.active, [...s.bombs, ...s.air, ...s.players.map(q => q.carry).filter(Boolean)].filter(b => b.owner === p.id).length);
    });
  }
});
test('時間切れが近づくと、外側の3周だけ壁が落ちて止まり、時間切れは引き分け', () => {
  const s = R.create({ count: 4, seed: 3 });
  run(s, R.C.time - R.C.closeAt - 0.1); assert.equal(s.closed, 0);
  run(s, 1); assert.ok(s.closed >= 2); assert.equal(s.tiles[idx(0, 0)], R.WALL);
  s.players.forEach((p, i) => { p.x = p.px = 4 + i; p.y = p.py = 4; s.tiles[idx(4 + i, 4)] = 0; });
  run(s, 60); assert.equal(s.over, true); assert.equal(s.timeUp, true); assert.equal(s.winner, -1); assert.equal(s.closed, 90); assert.equal(s.tiles.filter(t => t === R.WALL).length, 90);
});

const near = (s, p) => { p.drop = true; p.hold = true; R.step(s); };
test('パンチ: 目の前の爆弾が3マス先へ飛ぶ。ふさがっていれば、はねて次へ', () => {
  for (const [row, want] of [['.............', 5], ['.....#.......', 6], ['.....##......', 7]]) {
    const st = [...blank]; st[0] = row; const s = make(st, [[2, 0], [12, 10]]), p = s.players[0]; near(s, p); p.x = p.px = 1; p.dir = 0; p.act = true; R.step(s); assert.equal(s.bombs.length, 1);
    p.punch = true; p.act = true; R.step(s); assert.equal(s.bombs.length, 0); assert.equal(s.air.length, 1);
    run(s, 1); assert.equal(s.bombs[0].x, want); assert.equal(p.active, 1);
  }
});
test('空中の爆弾は爆発せず、連鎖もしない。端から出ると反対がわへ', () => {
  const s = make(blank, [[11, 0], [5, 10]]), p = s.players[0]; near(s, p); s.bombs[0].t = 0.05; p.x = p.px = 10; p.dir = 0; p.punch = true; p.act = true; R.step(s);
  run(s, 0.3); assert.equal(s.air.length, 1); run(s, 0.1); assert.equal(s.bombs.length ? s.bombs[0].x : 1, 1);
});
test('グローブ: 足元の爆弾を持ち上げ、はなすと向いている方へ投げる', () => {
  const s = make(blank, [[2, 0], [12, 10]]), p = s.players[0]; p.glove = true; near(s, p); near(s, p); assert.ok(p.carry); const t = p.carry.t;
  run(s, 1, () => { p.hold = true; p.dirs = [2]; }); assert.ok(p.carry); assert.equal(p.carry.t, t); assert.ok(p.y > 2);
  const y = Math.round(p.y); p.dirs = []; run(s, 0.6, () => { p.hold = false; }); assert.equal(p.carry, null); assert.equal(s.bombs[0].y, y + 3);
});
test('飛んできた爆弾が当たると気絶して、アイテムを1つ落とす', () => {
  const s = make(blank, [[1, 0], [5, 0]]), [p, q] = s.players; p.punch = true; q.fire = 3; q.got = ['fire']; p.x = 2; near(s, p); p.x = p.px = 1; p.dir = 0; p.act = true;
  const ev = run(s, 0.45); assert.ok(ev.some(e => e.type === 'stun')); assert.ok(q.stun > 0); assert.equal(q.fire, 2); assert.equal(s.items.filter(Boolean).length, 1);
});
test('キックの停止: ボタンで途中のマスに止まる', () => {
  const s = make(blank, [[2, 0], [12, 10]]), p = s.players[0]; p.kick = true; p.x = 3; near(s, p); p.x = 2; R.step(s);
  run(s, 0.45, () => { p.dirs = [0]; }); p.dirs = []; p.act = true; run(s, 0.5); const x = s.bombs[0].x; assert.ok(Number.isInteger(x) && x > 3 && x < 11, 'x=' + x); assert.equal(s.bombs[0].d, -1);
});
test('フルファイアは最大火力。ドクロは12秒の病気で、さわるとうつる', () => {
  const s = make(blank, [[0, 0], [12, 10]]), [p, q] = s.players; s.items[0] = 'full'; R.step(s); assert.equal(p.fire, R.C.max.fire);
  s.items[0] = 'skull'; R.step(s); assert.ok(R.SICK.includes(p.sick)); p.sick = 'slow'; assert.equal(R.speedOf(p), 2);
  q.x = q.px = 0.3; q.y = q.py = 0; R.step(s); assert.equal(q.sick, 'slow'); run(s, 12.1); assert.equal(p.sick, null); assert.equal(q.sick, null);
});
test('病気: 置けない・勝手に置く・火力1・すぐ爆発・逆', () => {
  const t = (k, f) => { const s = make(blank, [[4, 4], [12, 10]]), p = s.players[0]; p.sick = k; p.sickT = 9; f(s, p); };
  t('nobomb', (s, p) => { near(s, p); assert.equal(s.bombs.length, 0); }); t('auto', (s) => { R.step(s); assert.equal(s.bombs.length, 1); });
  t('weak', (s, p) => { near(s, p); assert.equal(s.bombs[0].power, 1); }); t('short', (s, p) => { near(s, p); assert.ok(s.bombs[0].t <= R.C.shortFuse); });
  t('reverse', (s, p) => { run(s, 0.3, () => { p.dirs = [0]; }); assert.ok(p.x < 4); });
});
test('やられると、取ったアイテムがステージに散らばる', () => {
  const s = make(blank, [[0, 0], [12, 10], [12, 0]]), p = s.players[0]; p.got = ['fire', 'bomb', 'kick']; near(s, p); run(s, 2.5);
  assert.equal(p.alive, false); assert.deepEqual(s.items.filter(Boolean).sort(), ['bomb', 'fire', 'kick']);
});
