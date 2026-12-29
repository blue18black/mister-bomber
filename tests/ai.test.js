const test = require('node:test'), assert = require('node:assert/strict');
const R = require('../js/rules.js'), AI = require('../js/ai.js'), { play } = require('./tournament.js');

for (const level of ['weak', 'normal', 'strong']) test(`${level}: じゃまが入らなければ、自分の爆弾では絶対に死なない`, () => {
  let bombs = 0;
  for (let seed = 0; seed < 40; seed++) {
    const s = R.create({ count: 2, seed }), ai = AI.create(level, seed), p = s.players[0];
    p.kick = p.punch = p.glove = seed % 2 === 1;
    while (s.t < 69) {
      s.players[1].alive = true; s.over = false; // 相手は立っているだけで、やられない
      p.sick = null; // 病気(勝手に置くなど)は運なので、ここでは外す
      AI.control(ai, s, p); R.step(s);
      for (const e of s.events) if (e.type === 'place') bombs++;
      s.events.length = 0;
      assert.ok(p.alive, `種${seed} ${s.t.toFixed(2)}秒で自滅`);
    }
  }
  assert.ok(bombs > 40 * 8, '爆弾をちゃんと使う ' + bombs);
});
test('逃げ道がない所には置かない', () => {
  const st = Array(11).fill('.............'); st[0] = '..+..........'; st[1] = '++...........';
  const s = R.create({ count: 2, seed: 1, stage: st, spawn: [[0, 0], [12, 10]] });
  assert.equal(AI.escape(s, s.players[0], 0, 2, 0.15).cell, -1);
  st[1] = '+............'; const u = R.create({ count: 2, seed: 1, stage: st, spawn: [[0, 0], [12, 10]] });
  assert.ok(AI.escape(u, u.players[0], 0, 2, 0.15).cell >= 0);
});
test('4人の試合: 必ず終わり、引き分け(時間切れと相打ち)は4回に1回より少ない', () => {
  let draw = 0; for (let i = 0; i < 80; i++) { const r = play(['normal', 'strong', 'normal', 'weak'], i); assert.ok(r.over); if (r.winner < 0) draw++; }
  assert.ok(draw < 20, '引き分け ' + draw);
});
test('強さの順に勝つ', () => {
  const rate = (a, b) => { let w = 0, l = 0; for (let i = 0; i < 40; i++) { const r = play(i % 2 ? [a, b] : [b, a], 500 + i); if (r.winner >= 0) (r.winner === (i % 2 ? 0 : 1)) ? w++ : l++; } return w / (w + l); };
  const sn = rate('strong', 'normal'), nw = rate('normal', 'weak'), sw = rate('strong', 'weak');
  assert.ok(sn > 0.5 && nw > 0.55 && sw > 0.7, `強-普 ${sn} 普-弱 ${nw} 強-弱 ${sw}`);
});
