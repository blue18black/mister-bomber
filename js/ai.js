/* コンピューターの考え方。ルールの状態だけを見て、「行きたい向き」と「爆弾を置くか」を決める。
   人と同じ操作しかできない。新しく置かれた爆弾に気づくまでの時間も、強さごとに持たせている。 */
(function (g) {
  'use strict';
  const MB = g.MB = g.MB || {};
  const R = MB.rules || require('./rules.js');
  const { W, H, C, DIRS, idx, inside, cellOf, reach, speedOf, fuseOf, powerOf } = R, N = W * H;

  const LEVEL = {
    // think: 考え直す間隔  react: 相手の爆弾に気づくまで  attack: 攻める気持ち  trap: 逃げ道をふさぐ手を読む確率  idle: ぼんやりする確率
    // look: 候補を上からいくつ調べるか  margin: 炎からとる時間のゆとり  bombs: 同時に置く数の上限  gap: 次の爆弾までの間
    weak: { think: 0.5, react: 0.7, attack: 0.15, trap: 0, idle: 0.35, look: 6, margin: 0.22, bombs: 1, gap: 2.6 },
    normal: { think: 0.24, react: 0.32, attack: 0.7, trap: 0.3, idle: 0.08, look: 10, margin: 0.18, bombs: 2, gap: 0.8 },
    strong: { think: 0.13, react: 0.18, attack: 1.2, trap: 0.9, idle: 0, look: 24, margin: 0.14, bombs: 6, gap: 0 }
  };
  const nb = []; // となりのマス
  for (let i = 0; i < N; i++) { nb[i] = []; for (let d = 0; d < 4; d++) { const x = i % W + DIRS[d][0], y = Math.floor(i / W) + DIRS[d][1]; nb[i][d] = inside(x, y) ? idx(x, y) : -1; } }

  // けられてすべっている爆弾が、止まる(または爆発する)マス
  function restOf(s, b) {
    let i = cellOf(b);
    for (let far = b.t * C.kickSpeed; b.d >= 0 && far >= 1; far--) { if (s.pads && s.pads[i] >= 0 && i !== cellOf(b)) { const j = R.exitOf(s, i, b); if (j >= 0) i = j; } const n = nb[i][b.d]; if (n < 0 || s.tiles[n] || s.items[n] || s.bombs.some(o => o !== b && cellOf(o) === n)) break; i = n; }
    return i;
  }

  // 帯に乗った爆弾が、爆発するときにいるマス
  function carried(s, i, t) {
    if (s.belt) for (let far = t * C.beltSpeed; far >= 0.5 && s.belt[i] >= 0; far--) { const n = nb[i][s.belt[i]]; if (s.tiles[n] || s.items[n]) break; i = n; }
    return i;
  }

  /* 各マスが、今から何秒後〜何秒後に燃えるか。つられる爆発も入れる。extra は「もし置いたら」の爆弾 */
  function danger(s, extra, know) {
    const from = new Float32Array(N).fill(Infinity), to = new Float32Array(N).fill(-1);
    const list = s.bombs.filter(b => !know || know(b)).map(b => ({ i: carried(s, restOf(s, b), b.t), t: b.t, power: b.power }));
    for (const b of s.air) list.push({ i: carried(s, R.landing(b.fly), b.t), t: b.t + 0.3, power: b.power });
    if (extra) list.push(extra);
    for (const b of list) b.cells = reach(s, b.i % W, Math.floor(b.i / W), b.power, true); // アイテムや燃えかけの箱は、なくなるかもしれないので盾と考えない
    if (s.belt) for (const b of list) if (s.belt[b.i] >= 0) for (const d of [s.belt[b.i], s.belt[b.i] ^ 1]) { const n = nb[b.i][d]; if (!s.tiles[n]) b.cells = b.cells.concat(reach(s, n % W, Math.floor(n / W), b.power, true)); } // 帯の上は、1マスずれるかもしれない
    for (let again = true; again;) {
      again = false;
      for (const b of list) for (const c of b.cells) for (const o of list) if (o.i === c.i && o.t > b.t) { o.t = b.t; again = true; }
    }
    for (const b of list) for (const c of b.cells) { from[c.i] = Math.min(from[c.i], b.t); to[c.i] = Math.max(to[c.i], b.t + C.lethal); }
    for (let i = 0; i < N; i++) if (s.flames[i] > 0) { from[i] = 0; to[i] = Math.max(to[i], s.flames[i]); }
    return { from, to };
  }

  /* 時間を考えた道さがし。燃えている間にそのマスへいる道は通らない */
  function explore(s, p, start, dg, margin, extra, delay, avoid) {
    const time = new Float32Array(N).fill(Infinity), prev = new Int16Array(N).fill(-1), order = [];
    const speed = speedOf(p), solid = new Uint8Array(N), belt = s.belt, push = (i, d) => belt[i] === d ? 1 : belt[i] === (d ^ 1) ? -1 : 0;
    for (const b of s.bombs) solid[cellOf(b)] = 1;
    if (extra) solid[extra.i] = 1;
    if (avoid) for (let i = 0; i < N; i++) if (s.items[i] === 'skull') solid[i] = 1; // ドクロは、逃げるとき以外はよける
    time[start] = delay || 0; order.push(start);
    for (let q = 0; q < order.length; q++) {
      const a = order[q];
      for (let d = 0; d < 4; d++) {
        let b = nb[a][d];
        if (b < 0 || time[b] < Infinity || s.tiles[b] || solid[b]) continue;
        const step = 1 / (belt ? speed + (push(a, d) + push(b, d)) * C.beltSpeed / 2 : speed);
        const enter = time[a] + step * 0.5, leave = time[a] + step * 1.5;
        if (enter < dg.to[b] + margin && leave > dg.from[b] - margin) continue;
        if (enter < dg.to[a] && enter > dg.from[a] - margin * 0.5) continue; // 出る前に今のマスが燃える
        if (s.t + leave > s.crush[b] - 0.15) continue;
        time[b] = time[a] + step; prev[b] = a;
        if (s.pads && s.pads[b] >= 0) { // ワープ床: 歩いて乗ると、別の床に出る
          const to = R.exitOf(s, b); if (to < 0 || time[to] < Infinity || solid[to]) continue;
          if (leave + step > dg.from[to] - margin && enter < dg.to[to] + margin) { time[b] = Infinity; continue; }
          prev[to] = b; time[to] = time[b]; b = to;
        }
        order.push(b);
      }
    }
    return { time, prev, order };
  }
  const still = (s, i) => !(s.belt && s.belt[i] >= 0); // 帯の上は流されるので、とどまる所にはしない
  const calm = (s, i, dg, hold) => still(s, i) && dg.from[i] === Infinity && s.crush[i] - s.t > hold;
  function path(ex, goal) { const out = []; for (let i = goal; i >= 0; i = ex.prev[i]) out.push(i); return out.reverse(); }

  /* i に爆弾を置いても逃げ切れるか。逃げ先のマスを返す(なければ -1) */
  function escape(s, p, i, power, margin, know) {
    const extra = { i, t: fuseOf(p), power }, dg = danger(s, extra, know);
    const ex = explore(s, p, i, dg, margin + 0.2, extra, 0.12);
    let best = -1, room = 0;
    for (const c of ex.order) if (c !== i && calm(s, c, dg, 3.2)) { room++; if (best < 0) best = c; }
    return { cell: best, room };
  }

  // 近くに相手がいる(逃げ先が1つだけだと、ふさがれるおそれがある)
  const crowd = (s, p, c) => s.players.some(q => q.alive && q !== p && Math.abs(q.x - c % W) + Math.abs(q.y - Math.floor(c / W)) < 5);

  function create(level, seed) {
    return { L: LEVEL[level], rand: R.rng(seed || 7), wait: 0, route: [], goal: -1, bombHere: false, rest: 0, next: 0, toss: null, act: false };
  }

  function decide(ai, s, p) {
    const L = ai.L, here = cellOf(p);
    const know = b => b.owner === p.id || s.t - b.born > L.react;
    const dg = danger(s, null, know);
    const foes = s.players.filter(q => q.alive && q !== p);
    ai.bombHere = false;

    // 1. 今いる所があぶない: いちばん早く着ける安全なマスへ
    const closing = s.t > C.time - C.closeAt - 4;
    const hold = closing ? 3.5 : 1.5;
    const safe = calm(s, here, dg, hold);
    // マスの真ん中からずれている分だけ、遅れて着くと考える。安全な所から出るときは、時間のゆとりを多めにとる
    const ex = explore(s, p, here, dg, L.margin + (safe ? 0.4 : 0), null, (Math.abs(p.x - Math.round(p.x)) + Math.abs(p.y - Math.round(p.y))) / speedOf(p), safe);
    if (!safe) {
      let best = -1, bv = -Infinity;
      for (const c of ex.order) {
        if (dg.from[c] < Infinity || !still(s, c)) continue;
        const life = Math.min(12, s.crush[c] - s.t);
        if (life < 0.8) continue;
        let exits = 0; for (let d = 0; d < 4; d++) { const b = nb[c][d]; if (b >= 0 && ex.time[b] < Infinity) exits++; }
        // 一度きめた逃げ先は、安全なうちは変えない(迷って往復すると逃げ遅れる)
        const v = -ex.time[c] * 2 + life * 0.35 + exits * 0.15 + (c === ai.goal ? 3 : 0);
        if (v > bv) { bv = v; best = c; }
      }
      // 間に合うか微妙になっても、途中で止まるより、決めた道を走りきる
      if (best < 0 && ai.goal !== here && ai.route.includes(here) && dg.from[ai.goal] === Infinity) return;
      // 逃げ道がないときは、となりの爆弾をなぐって道をあける
      if (best < 0 && p.punch) for (let d = 0; d < 4; d++) if (nb[here][d] >= 0 && R.bombAt(s, nb[here][d])) { ai.act = d; ai.route = [here]; ai.goal = here; return; }
      if (best < 0) for (const c of ex.order) { const v = Math.min(dg.from[c], s.crush[c] - s.t) - ex.time[c] * 0.1; if (v > bv) { bv = v; best = c; } }
      ai.goal = best; ai.route = best < 0 ? [] : path(ex, best); ai.rest = 0;
      return;
    }
    if (ai.rest > 0) { ai.route = [here]; ai.goal = here; return; }

    // 2. 行けるマスに点をつけて、いちばん良い所へ
    const heat = Math.max(0, Math.min(1, (s.t - 40) / 40)); // 時間がたつほど、積極的に攻める
    const attack = L.attack + heat * (L.trap ? 1.3 : 0.9);
    const canBomb = p.sick !== 'nobomb' && !p.carry && p.active < Math.min(p.bomb, L.bombs + (heat > 0.5 ? 1 : 0) + (closing ? 1 : 0)) && (closing || s.t >= ai.next);
    const spots = [];
    const foeCells = foes.map(cellOf);
    for (const c of ex.order) {
      if (!calm(s, c, dg, hold)) continue;
      const far = ex.time[c] * speedOf(p);
      let v = 0, bomb = 0;
      const it = s.items[c];
      if (it) v += it === 'skull' ? -4 : it === 'full' ? (p.fire >= C.max.fire ? 0.2 : 8) : it === 'kick' || it === 'punch' || it === 'glove' ? (p[it] ? 0.2 : 5) : p[it] >= C.max[it] ? 0.2 : it === 'speed' ? 5.5 : 6;
      if (closing) v += Math.min(9, s.crush[c] - s.t) * 0.45;
      // 爆弾でこわせる箱と、当たる相手
      let soft = 0, hit = 0;
      for (const k of reach(s, c % W, Math.floor(c / W), powerOf(p))) { if (k.soft && !s.burning[k.i]) soft++; if (foeCells.includes(k.i)) hit++; }
      bomb = Math.min(3, soft) * 1.7 + hit * (closing ? 3 + 2 * attack : 0.9 + 2.6 * attack);
      if (s.pads && s.pads[c] >= 0) { spots.push({ c, v: v - 1, bomb: 0, far, score: (v - 1) / (1 + far * 0.16) }); continue; } // ワープ床には置けないので、長居しない
      // 終盤は、直接当たらなくても、相手のとなりをふさぐ爆弾を置く
      if (!hit && heat) for (const k of reach(s, c % W, Math.floor(c / W), powerOf(p))) if (foeCells.some(f => nb[f].includes(k.i))) { bomb += heat * 2.6; break; }
      // 箱がへってきたら、相手に近づく
      if (foeCells.length) {
        let near = 99; for (const f of foeCells) near = Math.min(near, Math.abs(f % W - c % W) + Math.abs(Math.floor(f / W) - Math.floor(c / W)));
        v += Math.max(0, 9 - near) * 0.3 * attack * (soft ? 0.4 : 1);
      }
      spots.push({ c, v, bomb, far, score: (v + (canBomb ? bomb : bomb * 0.5)) / (1 + far * 0.16) + ai.rand() * (0.25 + L.idle) + (c === ai.goal ? 0.35 : 0) });
    }
    spots.sort((a, b) => b.score - a.score);

    // 3. 相手の逃げ道をふさぐ: 自分は逃げられて、相手は逃げられない置き場所
    if (canBomb && L.trap + heat * 0.35 > ai.rand()) {
      const near = spots.filter(q => q.far <= (L.trap > 0.5 ? 3 : 1.5)).slice(0, 14);
      for (const q of near) {
        const extra = { i: q.c, t: fuseOf(p), power: powerOf(p) }, after = danger(s, extra, null);
        for (const f of foes) {
          const fc = cellOf(f);
          if (after.from[fc] === Infinity) continue;
          const fx = explore(s, f, fc, after, 0.05, extra, 0.2);
          const outs = fx.order.filter(c => after.from[c] === Infinity).length;
          if (outs <= 2) q.score += (outs ? 3 : 9) / (1 + q.far * 0.3), q.bomb += 6;
        }
      }
      spots.sort((a, b) => b.score - a.score);
    }

    // 上から順に、「そこで爆弾を置くなら逃げ切れるか」を確かめて決める
    for (const q of spots.slice(0, L.look)) {
      const wantBomb = canBomb && q.bomb > 1.2 && !s.items[q.c] && !(s.pads && s.pads[q.c] >= 0);
      if (wantBomb) {
        const e = escape(s, p, q.c, powerOf(p), L.margin, know);
        if (e.cell < 0 || (L.trap && e.room < 2 && q.bomb < 6 && crowd(s, p, q.c))) { if (q.v < 1) continue; }
        else ai.bombHere = true;
      }
      ai.goal = q.c; ai.route = path(ex, q.c);
      if (!ai.bombHere && q.c === here && ai.rand() < L.idle) ai.rest = 0.3 + ai.rand() * 0.5;
      return;
    }
    ai.goal = here; ai.route = [here];
  }

  /* 相手が、飛ばした爆弾の落ちる所の近くにいる向き */
  function aimAt(s, p, from) {
    for (let d = 0; d < 4; d++) {
      const i = R.landing({ x: from % W, y: Math.floor(from / W), d, n: C.throwFar }), x = i % W, y = Math.floor(i / W);
      if (s.tiles[i] || R.bombAt(s, i) || Math.abs(x - p.x) + Math.abs(y - p.y) < 2.5) continue;
      if (s.players.some(q => q.alive && q !== p && Math.abs(q.x - x) + Math.abs(q.y - y) < 1.6)) return d;
    }
    return -1;
  }

  function control(ai, s, p) {
    if (!p.alive) return;
    p.act = p.hold = false;
    think(ai, s, p);
    if (p.sick === 'reverse') p.dirs = p.dirs.map(d => d ^ 1); // 逆になる病気は、逆に押して打ち消す
  }

  function think(ai, s, p) {
    const here = cellOf(p);
    // グローブ: 持ち上げて、相手の方を向いて投げる
    if (p.carry) { p.drop = false; if (!ai.toss) ai.toss = { d: p.dir }; p.dirs = p.dir === ai.toss.d ? [] : [ai.toss.d]; p.hold = p.carryT < 0.2 || (p.dir !== ai.toss.d && p.carryT < 0.6); return; }
    ai.toss = null;
    const under = R.bombAt(s, here);
    if (p.glove && under && under.d < 0 && under.t > 1.2 && under.t < C.fuse - ai.L.react * 0.5 && ai.L.trap && ai.rand() < 0.1) { const d = aimAt(s, p, here); if (d >= 0) { ai.toss = { d }; p.dirs = []; p.drop = p.hold = true; return; } }
    // パンチ: 目の前の爆弾が相手の近くへ飛ぶとき
    if (p.punch && ai.L.trap && ai.rand() < 0.08) { const f = nb[here][p.dir]; if (f >= 0 && R.bombAt(s, f) && aimAt(s, p, f) === p.dir) { p.dirs = []; p.drop = false; p.act = true; ai.wait = 0; return; } }
    if (ai.act !== false) { const d = ai.act; p.drop = false; if (p.dir === d) { p.dirs = []; p.act = true; ai.act = false; ai.wait = 0; } else { p.dirs = [d]; if ((ai.turn = (ai.turn || 0) + 1) > 8) { ai.act = false; ai.turn = 0; } } return; }
    ai.wait -= R.DT; ai.rest = Math.max(0, ai.rest - R.DT);
    // 次の一歩があぶなくなったら、間隔を待たずに考え直す
    if (ai.wait <= 0 || (ai.route.length > 1 && ai.route.indexOf(here) < 0)) { decide(ai, s, p); ai.wait = ai.L.think * (0.8 + 0.4 * ai.rand()); }
    p.dirs = []; p.drop = false;
    const k = ai.route.indexOf(here);
    if (k >= 0 && k < ai.route.length - 1) {
      const next = ai.route[k + 1];
      // 進む直前の見直し。燃えている、またはもうすぐ燃えるマスへは入らない
      const dg = danger(s, null, b => b.owner === p.id || s.t - b.born > ai.L.react), st = 1 / speedOf(p);
      const bad = q => dg.from[q] < st * 1.6 + 0.05 && dg.to[q] > 0;
      if (bad(next) && !bad(here)) { ai.wait = Math.min(ai.wait, 0.05); centre(p, here); return; }
      const d = nb[here].indexOf(next); if (d < 0) { centre(p, here); return; } // ワープ床の真ん中へ
      if (s.tiles[next] || (R.bombAt(s, next) && !R.bombAt(s, next).pass[p.id])) { ai.wait = 0; centre(p, here); return; }
      p.dirs = [d];
      return;
    }
    if (centre(p, here) && ai.bombHere && here === ai.goal) {
      // 置く直前にも、もう一度逃げ道を確かめる
      const know = b => b.owner === p.id || s.t - b.born > ai.L.react;
      if (p.active < p.bomb && escape(s, p, here, powerOf(p), ai.L.margin, know).cell >= 0) { p.drop = true; ai.next = s.t + ai.L.gap * (0.7 + 0.6 * ai.rand()); }
      ai.bombHere = false; ai.wait = 0; ai.route = [];
    }
  }
  // マスの真ん中に立つ。着いていれば true
  function centre(p, here) {
    const x = here % W - p.x, y = Math.floor(here / W) - p.y, e = speedOf(p) * R.DT;
    if (Math.abs(x) > e) p.dirs = [x > 0 ? 0 : 1]; else if (Math.abs(y) > e) p.dirs = [y > 0 ? 2 : 3]; else { if (p.slip > 0) p.dirs = [p.slipD ^ 1]; return true; } // 氷では、逆を押して止まる
    return false;
  }

  MB.ai = { LEVEL, create, control, danger, escape };
  if (typeof module !== 'undefined') module.exports = MB.ai;
})(typeof window !== 'undefined' ? window : globalThis);
