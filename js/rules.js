/* ルールの計算だけ。画面のことは何も知らない(Node のテストでもそのまま動く)。
   位置はマス単位の小数。x は右、y は手前が正。1回の step で 1/60 秒すすむ。 */
(function (g) {
  'use strict';
  const MB = g.MB = g.MB || {};
  const W = 13, H = 11, DT = 1 / 60;
  const EMPTY = 0, PILLAR = 1, SOFT = 2, WALL = 3; // WALL: 上から落ちてきた壁
  const ITEMS = ['bomb', 'fire', 'speed', 'kick', 'punch', 'glove', 'full', 'skull'];
  // ドクロの病気: 遅い / 速すぎる / 置けない / 勝手に置く / 火力1 / すぐ爆発 / 左右上下が逆
  const SICK = ['slow', 'fast', 'nobomb', 'auto', 'weak', 'short', 'reverse'];
  const C = {
    fuse: 2.4, flame: 0.5, lethal: 0.42, // 炎は消えぎわの少しの間は当たらない
    speed: 3.5, speedUp: 0.42, kickSpeed: 7.5,
    max: { bomb: 6, fire: 8, speed: 5 },
    start: { bomb: 1, fire: 2 },
    sick: 12, shortFuse: 1.3, stun: 0.8,
    throwTime: 0.36, throwFar: 3, hopTime: 0.15, // 投げた・なぐった爆弾は3マス先へ。ふさがっていれば1マスずつはねる
    softRate: 0.78, drops: { bomb: 7, fire: 7, speed: 6, kick: 2, punch: 2, glove: 2, full: 1, skull: 3 },
    time: 120, closeAt: 50, closeEvery: 0.4, closeRings: 3, warn: 1.1
  };
  const SPAWN = [[0, 0], [12, 10], [12, 0], [0, 10]];
  const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  const idx = (x, y) => y * W + x;
  const inside = (x, y) => x >= 0 && y >= 0 && x < W && y < H;
  const cellOf = o => idx(Math.round(o.x), Math.round(o.y));

  // 種をきめれば毎回同じになる乱数
  function rng(seed) {
    let a = seed >>> 0;
    const next = () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
    next.now = () => a >>> 0; // 途中の状態。rng(next.now()) で、続きから同じ数が出る
    return next;
  }
  function shuffle(a, r) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

  // 外側から内側へ、うずまきの順番
  function spiral(rings) {
    const out = []; let l = 0, t = 0, r = W - 1, b = H - 1;
    while (l <= r && t <= b && l < (rings || 99)) {
      for (let x = l; x <= r; x++) out.push(idx(x, t));
      for (let y = t + 1; y <= b; y++) out.push(idx(r, y));
      if (b > t) for (let x = r - 1; x >= l; x--) out.push(idx(x, b));
      if (r > l) for (let y = b - 1; y > t; y--) out.push(idx(l, y));
      l++; t++; r--; b--;
    }
    return out;
  }

  /* count: 人数(2〜4)。stage を渡すと、テスト用に決まった形で始められる('#'柱 '+'箱 '.'床) */
  function create(opt) {
    const r = rng(opt.seed == null ? 1 : opt.seed), n = opt.count;
    const s = {
      rand: r, t: 0, tiles: new Uint8Array(W * H), hidden: new Array(W * H).fill(null), items: new Array(W * H).fill(null),
      flames: new Float32Array(W * H), burning: new Float32Array(W * H), crush: new Float32Array(W * H).fill(Infinity),
      bombs: [], air: [], players: [], events: [], nextId: 1, over: false, winner: -1, closed: 0, order: []
    };
    for (let y = 1; y < H; y += 2) for (let x = 1; x < W; x += 2) s.tiles[idx(x, y)] = PILLAR;
    const spawn = opt.spawn || SPAWN;
    if (opt.stage) opt.stage.forEach((row, y) => [...row].forEach((c, x) => { s.tiles[idx(x, y)] = c === '#' ? PILLAR : c === '+' ? SOFT : EMPTY; }));
    else {
      const near = (x, y) => SPAWN.some(([a, b]) => Math.abs(a - x) + Math.abs(b - y) <= 1);
      const free = [];
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (!s.tiles[idx(x, y)] && !near(x, y)) free.push(idx(x, y));
      const soft = shuffle(free, r).slice(0, Math.round(free.length * C.softRate));
      soft.forEach(i => { s.tiles[i] = SOFT; });
      let k = 0;
      for (const type of ITEMS) for (let j = 0; j < C.drops[type]; j++) s.hidden[soft[k++]] = type;
    }
    s.order = spiral(C.closeRings).filter(i => s.tiles[i] !== PILLAR);
    s.order.forEach((i, k) => { s.crush[i] = C.time - C.closeAt + k * C.closeEvery; });
    for (let i = 0; i < n; i++) {
      const [x, y] = spawn[i];
      s.players.push({ id: i, x, y, px: x, py: y, dir: y < H / 2 ? 2 : 3, moving: false, alive: true, active: 0, bomb: C.start.bomb, fire: C.start.fire, speed: 0, kick: false, punch: false, glove: false, got: [], sick: null, sickT: 0, stun: 0, carry: null, carryT: 0, dirs: [], drop: false, hold: false, act: false, diedAt: 0 });
    }
    return s;
  }

  const speedOf = p => p.sick === 'slow' ? 2 : p.sick === 'fast' ? 8 : C.speed + C.speedUp * p.speed;
  const fuseOf = p => p.sick === 'short' ? C.shortFuse : C.fuse, powerOf = p => p.sick === 'weak' ? 1 : p.fire;
  const bombAt = (s, i) => s.bombs.find(b => cellOf(b) === i);
  const timeLeft = s => Math.max(0, C.time - s.t);

  function blockedFor(s, p, x, y) {
    if (!inside(x, y) || s.tiles[idx(x, y)]) return true;
    const b = bombAt(s, idx(x, y));
    return !!b && !b.pass[p.id];
  }

  /* 1方向への移動。いつも、マスの真ん中を通る線の上だけを動く。
     線からずれているときは、曲がりたい方の通路へ先に寄せるので、角で引っかからない。 */
  function tryMove(s, p, d, dist, held) {
    const [dx, dy] = DIRS[d], alongX = dx !== 0;
    const cx = Math.round(p.x), cy = Math.round(p.y);
    const off = alongX ? p.y - cy : p.x - cx, fwd = alongX ? (p.x - cx) * dx : (p.y - cy) * dy;
    const E = 1e-6;
    let lane = 0; // となりの通路へ寄せるときの向き
    const open = !blockedFor(s, p, cx + dx, cy + dy);
    if (!open && fwd > -E) {
      const side = Math.sign(off);
      if (Math.abs(off) > 0.04 && !blockedFor(s, p, cx + (alongX ? 0 : side), cy + (alongX ? side : 0)) &&
        !blockedFor(s, p, cx + dx + (alongX ? 0 : side), cy + dy + (alongX ? side : 0))) {
        // 押しつづけている進行方向と逆へは戻さない(次の角まで進んでから曲がる)
        const back = alongX ? (side > 0 ? 3 : 2) : (side > 0 ? 1 : 0);
        if (held && held.length > 1 && held.includes(back)) return false;
        lane = side;
      } else {
        if (Math.abs(off) < 0.3) kick(s, p, cx + dx, cy + dy, d);
        return false;
      }
    }
    const goal = (alongX ? cy : cx) + lane, now = alongX ? p.y : p.x, gap = goal - now;
    if (Math.abs(gap) > E) {
      const m = Math.min(Math.abs(gap), dist);
      if (alongX) p.y = m === Math.abs(gap) ? goal : p.y + Math.sign(gap) * m;
      else p.x = m === Math.abs(gap) ? goal : p.x + Math.sign(gap) * m;
      dist -= m;
      if (lane || dist <= E) return true;
    }
    let m = dist;
    if (!open) m = Math.min(m, -fwd); // 行き止まりなら、マスの真ん中で止まる
    if (m <= E) return false;
    if (alongX) { p.x += dx * m; if (!open && Math.abs(p.x - cx) < E) p.x = cx; }
    else { p.y += dy * m; if (!open && Math.abs(p.y - cy) < E) p.y = cy; }
    return true;
  }

  function bombBlocked(s, b, x, y) {
    if (!inside(x, y)) return true;
    const i = idx(x, y);
    return !!s.tiles[i] || !!s.items[i] || s.bombs.some(o => o !== b && cellOf(o) === i) || s.players.some(p => p.alive && cellOf(p) === i);
  }
  function kick(s, p, x, y, d) {
    if (!p.kick || !inside(x, y)) return;
    const b = bombAt(s, idx(x, y));
    if (!b || b.d >= 0 || bombBlocked(s, b, x + DIRS[d][0], y + DIRS[d][1])) return;
    b.d = d; b.kicker = p.id; b.halt = false; s.events.push({ type: 'kick', x, y, player: p.id });
  }

  function place(s, p) {
    const x = Math.round(p.x), y = Math.round(p.y), i = idx(x, y);
    if (!p.alive || p.carry || p.sick === 'nobomb' || p.active >= p.bomb || s.tiles[i] || bombAt(s, i)) return false;
    const b = { id: s.nextId++, owner: p.id, x, y, px: x, py: y, d: -1, t: fuseOf(p), born: s.t, power: powerOf(p), pass: {} };
    for (const q of s.players) if (q.alive && Math.abs(q.x - x) < 0.75 && Math.abs(q.y - y) < 0.75) b.pass[q.id] = true;
    s.bombs.push(b); p.active++;
    s.items[i] = null;
    s.events.push({ type: 'place', x, y, player: p.id });
    return true;
  }

  /* ---- 投げる・なぐる。空中の爆弾は s.air に移り、着地するまで爆発も連鎖もしない ---- */
  const wrap = (v, n) => ((v % n) + n) % n;
  function fly(s, b, x, y, d) { b.fly = { x, y, d, n: C.throwFar, t: 0, len: C.throwTime }; b.x = b.px = x; b.y = b.py = y; b.h = b.ph = 0.5; b.d = -1; s.air.push(b); }
  const landing = f => idx(wrap(f.x + DIRS[f.d][0] * f.n, W), wrap(f.y + DIRS[f.d][1] * f.n, H));
  function lift(s, p) {
    const b = bombAt(s, cellOf(p)); if (!p.glove || p.carry || !b || b.d >= 0) return false;
    s.bombs.splice(s.bombs.indexOf(b), 1); p.carry = b; p.carryT = 0; s.events.push({ type: 'lift', player: p.id }); return true;
  }
  function toss(s, p) { const b = p.carry; p.carry = null; fly(s, b, Math.round(p.x), Math.round(p.y), p.dir); s.events.push({ type: 'throw', player: p.id }); }
  // 2つめのボタン: けってすべっている爆弾を止める。なければ、目の前の爆弾をなぐる
  function act(s, p) {
    const rolling = s.bombs.filter(b => b.d >= 0 && b.kicker === p.id && !b.halt);
    if (rolling.length) { rolling.forEach(b => { b.halt = true; }); return true; }
    if (!p.punch || p.carry) return false;
    const x = Math.round(p.x) + DIRS[p.dir][0], y = Math.round(p.y) + DIRS[p.dir][1], b = inside(x, y) && bombAt(s, idx(x, y));
    s.events.push({ type: 'swing', player: p.id });
    if (!b) return false;
    s.bombs.splice(s.bombs.indexOf(b), 1); fly(s, b, x, y, p.dir); s.events.push({ type: 'punch', x, y, player: p.id }); return true;
  }
  function stepAir(s, b) {
    const f = b.fly; f.t += DT; b.px = b.x; b.py = b.y; b.ph = b.h;
    const k = Math.min(1, f.t / f.len), ox = b.x, oy = b.y;
    b.x = wrap(f.x + DIRS[f.d][0] * f.n * k + 0.5, W) - 0.5; b.y = wrap(f.y + DIRS[f.d][1] * f.n * k + 0.5, H) - 0.5; // 端から出ると、反対の端から入る
    if (Math.abs(b.x - ox) > 2) b.px = b.x; if (Math.abs(b.y - oy) > 2) b.py = b.y;
    b.h = Math.sin(Math.PI * k) * (f.n > 1 ? 1.5 : 0.7) + (f.n > 1 ? 0.5 * (1 - k) : 0) + (k < 1 && s.tiles[idx(Math.round(b.x), Math.round(b.y))] ? 0.8 : 0);
    if (k < 1) return true;
    const i = landing(f), x = i % W, y = Math.floor(i / W), hit = s.players.filter(p => p.alive && cellOf(p) === i);
    for (const p of hit) { p.stun = C.stun; if (p.carry) toss(s, p); scatter(s, p, 1); s.events.push({ type: 'stun', player: p.id }); }
    if (s.tiles[i] || bombAt(s, i) || hit.length) {
      f.hops = (f.hops || 0) + 1;
      if (f.hops > 40) { s.players[b.owner].active--; return false; } // 降りる所がどこにもない
      f.x = x; f.y = y; f.n = 1; f.t = 0; f.len = C.hopTime; s.events.push({ type: 'hop' }); return true;
    }
    b.x = b.px = x; b.y = b.py = y; b.fly = null; b.pass = {}; s.items[i] = null; s.bombs.push(b); s.events.push({ type: 'land', x, y });
    return false;
  }

  // 取ったアイテムを、空いているマスにばらまく
  function scatter(s, p, max) {
    if (s.guess) return; // オンラインの先読みでは、やられた・ばらまいたを決めない
    const free = [];
    for (let i = 0; i < W * H; i++) if (!s.tiles[i] && !s.items[i] && !s.flames[i] && !bombAt(s, i) && s.crush[i] - s.t > 1 && !s.players.some(q => q.alive && cellOf(q) === i)) free.push(i);
    shuffle(free, s.rand); shuffle(p.got, s.rand);
    for (let n = 0; n < max && p.got.length && free.length; n++) {
      const it = p.got.pop(), to = free.pop(); s.items[to] = it; s.events.push({ type: 'spill', i: to, x: p.x, y: p.y });
      if (p.alive) { if (it === 'bomb' || it === 'fire' || it === 'speed') p[it] = Math.max(C.start[it] || 0, p[it] - 1); else if (it === 'full') p.fire = Math.min(p.fire, C.start.fire + p.got.filter(q => q === 'fire').length); else if (!p.got.includes(it)) p[it] = false; }
    }
  }
  function infect(s, p, kind, t) { p.sick = kind; p.sickT = t; s.events.push({ type: 'sick', player: p.id, kind }); }

  /* 爆風が届くマス。コンピューターの読みと、本番の爆発の両方でこれを使う。
     wary: コンピューターが用心して読むとき用(なくなるかもしれない盾を数えない) */
  function reach(s, x, y, power, wary) {
    const out = [{ i: idx(x, y), arm: -1, end: false }];
    for (let d = 0; d < 4; d++) for (let k = 1; k <= power; k++) {
      const a = x + DIRS[d][0] * k, b = y + DIRS[d][1] * k, i = idx(a, b);
      if (!inside(a, b) || s.tiles[i] === PILLAR || s.tiles[i] === WALL) break;
      const stop = wary ? s.tiles[i] === SOFT && !s.burning[i] : s.tiles[i] === SOFT || !!s.items[i] || !!bombAt(s, i);
      out.push({ i, arm: d, end: stop || k === power, soft: s.tiles[i] === SOFT });
      if (stop) break;
    }
    return out;
  }

  function explode(s, first) {
    const queue = [first], done = new Set([first]), all = [];
    // つられて爆発する爆弾を全部見つけてから、まとめて火をつける(順番で結果が変わらない)
    while (queue.length) {
      const b = queue.shift(), cells = reach(s, Math.round(b.x), Math.round(b.y), b.power);
      all.push([b, cells]);
      for (const c of cells) for (const o of s.bombs) if (!done.has(o) && cellOf(o) === c.i) { done.add(o); queue.push(o); }
    }
    for (const [b, cells] of all) {
      s.players[b.owner].active--;
      s.events.push({ type: 'explode', x: Math.round(b.x), y: Math.round(b.y), cells });
      for (const c of cells) {
        if (c.soft) { if (!s.burning[c.i]) { s.burning[c.i] = C.flame; s.events.push({ type: 'break', i: c.i }); } }
        else {
          if (s.items[c.i]) { s.items[c.i] = null; s.events.push({ type: 'burn', i: c.i }); }
          s.flames[c.i] = C.flame;
        }
      }
    }
    s.bombs = s.bombs.filter(b => !done.has(b));
  }

  function die(s, p, how) { if (!p.alive || s.guess) return; p.alive = false; p.moving = false; p.diedAt = s.t; p.sick = null;
    if (p.carry) { const b = p.carry; p.carry = null; fly(s, b, Math.round(p.x), Math.round(p.y), p.dir); }
    scatter(s, p, 99); s.events.push({ type: 'die', player: p.id, how }); }

  function stepBomb(s, b) {
    b.px = b.x; b.py = b.y; b.t -= DT;
    if (b.d >= 0) {
      const [dx, dy] = DIRS[b.d]; let left = C.kickSpeed * DT;
      const cx = Math.round(b.x), cy = Math.round(b.y), f = (b.x - cx) * dx + (b.y - cy) * dy;
      if (f <= 0 && (b.halt || bombBlocked(s, b, cx + dx, cy + dy))) { // 次へ行けないなら、真ん中で止まる
        left = Math.min(left, -f);
        if (-f <= C.kickSpeed * DT) { b.x = cx; b.y = cy; b.d = -1; left = 0; }
      }
      b.x += dx * left; b.y += dy * left;
    }
    for (const p of s.players) {
      if (cellOf(p) === cellOf(b)) b.pass[p.id] = true;
      else if (b.pass[p.id] && (Math.abs(p.x - b.x) >= 0.98 || Math.abs(p.y - b.y) >= 0.98)) b.pass[p.id] = false;
    }
  }

  /* p.dirs: 行きたい向き(先にあるものを優先し、行けなければ次)
     p.drop: 爆弾ボタンを押した(足元に爆弾があれば、グローブで持ち上げる)  p.hold: 押しつづけている(はなすと投げる)
     p.act: 2つめのボタンを押した(パンチ・キックの停止) */
  function step(s) {
    if (s.over) return;
    s.t += DT;
    for (const p of s.players) {
      p.px = p.x; p.py = p.y;
      if (!p.alive) continue;
      if (p.sick && (p.sickT -= DT) <= 0) p.sick = null;
      if (p.stun > 0) { p.stun -= DT; p.drop = p.act = false; p.moving = false; continue; }
      if (p.carry && (p.carryT += DT) > 0.15 && !p.hold) toss(s, p);
      if (p.drop && !lift(s, p) || p.sick === 'auto') place(s, p);
      if (p.act) act(s, p);
      p.drop = p.act = false; p.moving = false;
      if (p.sick === 'reverse') p.dirs = p.dirs.map(d => d ^ 1);
      for (const d of p.dirs) {
        const ox = p.x, oy = p.y;
        if (tryMove(s, p, d, speedOf(p) * DT, p.dirs)) {
          const mx = p.x - ox, my = p.y - oy;
          p.dir = Math.abs(mx) > Math.abs(my) ? (mx > 0 ? 0 : 1) : (my > 0 ? 2 : 3);
          p.moving = true; break;
        }
      }
      if (!p.moving && p.dirs.length) p.dir = p.dirs[0]; // 壁に向かって押しているときは、そちらを向く
    }
    for (const b of s.bombs) stepBomb(s, b);
    for (const b of s.air.splice(0)) if (stepAir(s, b)) s.air.push(b);
    for (let i = 0; i < W * H; i++) {
      if (s.flames[i] > 0) s.flames[i] = Math.max(0, s.flames[i] - DT);
      if (s.burning[i] > 0) {
        s.burning[i] -= DT;
        if (s.burning[i] <= 0) { s.burning[i] = 0; if (s.tiles[i] === SOFT) { s.tiles[i] = EMPTY; s.items[i] = s.hidden[i]; } }
      }
    }
    for (;;) { const b = s.bombs.find(q => q.t <= 0 || s.flames[cellOf(q)] > 0); if (!b) break; explode(s, b); }

    // 時間切れが近づくと、外側から壁が落ちてくる
    while (s.closed < s.order.length && s.t >= s.crush[s.order[s.closed]]) {
      const i = s.order[s.closed++], b = bombAt(s, i);
      if (b) { s.players[b.owner].active--; s.bombs.splice(s.bombs.indexOf(b), 1); }
      s.tiles[i] = WALL; s.items[i] = null; s.flames[i] = 0; s.burning[i] = 0;
      s.events.push({ type: 'wall', i });
      for (const p of s.players) if (p.alive && cellOf(p) === i) die(s, p, 'wall');
    }
    for (const p of s.players) {
      if (!p.alive) continue;
      const i = cellOf(p);
      if (s.flames[i] > C.flame - C.lethal) { die(s, p, 'fire'); continue; }
      const it = s.items[i];
      if (it) {
        s.items[i] = null;
        if (it === 'skull') infect(s, p, SICK[Math.floor(s.rand() * SICK.length)], C.sick);
        else p.got.push(it);
        if (it === 'kick' || it === 'punch' || it === 'glove') p[it] = true; else if (it === 'full') p.fire = C.max.fire; else if (it !== 'skull') p[it] = Math.min(C.max[it], p[it] + 1);
        s.events.push({ type: 'item', item: it, i, player: p.id });
      }
    }
    // 病気は、さわった相手にもうつる
    for (const p of s.players) if (p.alive && p.sick) for (const q of s.players) if (q.alive && !q.sick && Math.abs(p.x - q.x) + Math.abs(p.y - q.y) < 0.6) infect(s, q, p.sick, p.sickT);
    // 決着。同時に全員やられたときと、時間切れは引き分け
    const alive = s.players.filter(p => p.alive);
    if (alive.length <= 1) { s.over = true; s.winner = alive.length ? alive[0].id : -1; s.events.push({ type: 'over', winner: s.winner }); }
    else if (s.t >= C.time) { s.over = s.timeUp = true; s.events.push({ type: 'over', winner: -1 }); }
  }

  MB.rules = { W, H, DT, C, DIRS, ITEMS, SICK, EMPTY, PILLAR, SOFT, WALL, idx, inside, cellOf, rng, create, step, reach, bombAt, speedOf, fuseOf, powerOf, landing, timeLeft, spiral };
  if (typeof module !== 'undefined') module.exports = MB.rules;
})(typeof window !== 'undefined' ? window : globalThis);
