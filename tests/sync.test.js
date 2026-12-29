/* オンラインの同期。遅れ・ばらつき・途切れのある通信をまねて、全員が同じ試合になるかを確かめる */
const test = require('node:test'), assert = require('node:assert/strict');
const R = require('../js/rules.js'), AI = require('../js/ai.js'), S = require('../js/sync.js');

/* delay・jitter は片道(こま)、loss は届かない割合 */
function match({ seed, delay, jitter, loss, stall, map }) {
  const r = R.rng(seed + 99), make = () => R.create({ count: 4, seed, map }), wire = [];
  const host = new S.Host(make(), 1, [{ id: 0, me: true, ai: null }, { id: 1, ai: null }, { id: 2, ai: null }, { id: null, ai: AI.create('normal', seed) }]);
  const guests = [1, 2].map(i => new S.Guest(make(), 1, i)), bots = [0, 1, 2].map(i => AI.create('strong', seed * 7 + i)), events = [[], []];
  const send = (now, to, buf) => { if (r() >= loss) wire.push({ at: now + delay + Math.floor(r() * jitter), to, buf }); };
  const think = (s, i) => { const p = S.clone(s).players[i], q = Object.assign({}, p); if (!p.alive) return 0; AI.control(bots[i], s, q); return S.encode(q); };
  let gap = 0;
  for (let now = 0; now < 60 * 130; now++) {
    host.step(think(host.s, 0)); host.s.events.length = 0;
    guests.forEach((q, k) => {
      if (stall && k === 0 && now > 600 && now < 780) return; // 3秒間、画面が止まった人
      q.advance(now + Math.round(q.lead), () => think(q.pred, k + 1)); if (now % 2 === 0) send(now, 'h' + (k + 1), q.packet()); events[k].push(...q.out.splice(0)); gap = Math.max(gap, q.tick - q.at);
    });
    if (now % 2 === 0) host.remotes.forEach(q => send(now, 'g' + q.id, host.packet(q)));
    for (let i = wire.length - 1; i >= 0; i--) if (wire[i].at <= now) { const [m] = wire.splice(i, 1), id = +m.to[1]; if (m.to[0] === 'h') host.receive(id, m.buf); else guests[id - 1].receive(m.buf); }
    if (host.s.over && guests.every(q => q.conf.over)) break;
  }
  guests.forEach((q, k) => events[k].push(...q.out.splice(0))); // 最後に届いた分
  return { host, guests, events, gap };
}
for (const [name, o] of Object.entries({ 近い: { delay: 1, jitter: 1, loss: 0 }, ふつう: { delay: 3, jitter: 3, loss: 0.02 }, 遠くて不安定: { delay: 9, jitter: 8, loss: 0.15 }, '3秒止まる': { delay: 3, jitter: 3, loss: 0.02, stall: true }, ...Object.fromEntries(R.STAGES.slice(1).map(m => ['ふつう・' + m.name, { delay: 4, jitter: 4, loss: 0.05, map: m.id, some: 2 }])) })) {
  test(`通信が「${name}」でも、全員が同じ結果になる`, () => {
    for (let seed = 1; seed <= (o.some || 4); seed++) {
      const { host, guests, events } = match(Object.assign({ seed }, o));
      assert.ok(host.s.over);
      guests.forEach((q, k) => {
        assert.ok(q.conf.over); assert.equal(q.at, host.tick); assert.equal(q.conf.winner, host.s.winner); assert.equal(S.hash(q.conf), S.hash(host.s));
        const dead = events[k].filter(e => e.type === 'die').map(e => e.player); assert.equal(new Set(dead).size, dead.length); // 同じ人のやられた知らせは1回だけ
        assert.equal(dead.length, host.s.players.filter(p => !p.alive).length); assert.equal(events[k].filter(e => e.type === 'over').length, 1);
      });
    }
  });
}
test('操作は1バイトにしても元にもどる', () => {
  for (const dirs of [[], [0], [3], [1, 2], [3, 0]]) for (let f = 0; f < 8; f++) { const p = { dirs, drop: !!(f & 1), hold: !!(f & 2), act: !!(f & 4) }, q = {}; S.apply(q, S.encode(p)); assert.deepEqual(q, p); }
});
test('状態を送って作り直すと、続きも同じになる', () => {
  const a = R.create({ count: 4, seed: 5 }), ai = a.players.map((_, i) => AI.create('strong', i + 1)); const log = [];
  const go = s => { s.players.forEach((p, i) => { if (p.alive) AI.control(ai[i], s, p); }); const v = s.players.map(S.encode); s.players.forEach((p, i) => S.apply(p, v[i])); R.step(s); s.events.length = 0; return v; };
  for (let k = 0; k < 900; k++) go(a);
  const b = S.unpack(JSON.parse(JSON.stringify(S.pack(a))), R.create({ count: 4, seed: 5 }));
  assert.equal(S.hash(a), S.hash(b));
  for (let k = 0; k < 900 && !a.over; k++) { const v = go(a); b.players.forEach((p, i) => S.apply(p, v[i])); R.step(b); b.events.length = 0; } assert.equal(S.hash(a), S.hash(b));
});
test('うその操作や、別の試合の操作は受け取らない', () => {
  const h = new S.Host(R.create({ count: 2, seed: 1 }), 3, [{ id: 0, me: true, ai: null }, { id: 1, ai: null }]);
  h.receive(1, new Uint8Array([1, 4, 0, 0, 0, 0, 1, 5]).buffer); h.receive(9, new Uint8Array([1, 3, 0, 0, 0, 0, 1, 5]).buffer); h.receive(1, new Uint8Array([1, 3, 255, 255, 0, 0, 1, 5]).buffer); h.receive(1, new Uint8Array([1, 3, 0, 0, 0, 0, 9, 5]).buffer); h.receive(1, new Uint8Array([1, 3, 0, 0, 0, 0, 1, 250]).buffer); h.receive(1, new Uint8Array(0).buffer);
  assert.equal(h.seats[1].got, 0); assert.equal(h.seats[1].inbox.size, 0);
});
