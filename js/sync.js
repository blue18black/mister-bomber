/* オンラインの試合の同期。画面と通信からは切りはなしてあり、node だけでも試せる。
   ルールは同じ操作を入れれば必ず同じ結果になるので、送るのは「1こまごとの全員の操作」だけ。
   主(Host): 時計どおりに進め、その時点で届いている操作で結果を決める。遅れている人を待って止まることはない。
   客(Guest): 決まった所まで(conf)を進め、そこから今までは自分の操作で先読み(pred)する。だから自分の動きは遅れない。
             やられた・決着は先読みせず、主が決めたものだけを出す。 */
(function (g) {
  'use strict';
  const MB = g.MB = g.MB || {}, R = MB.rules || require('./rules.js'), AI = MB.ai || require('./ai.js');
  const MAX = Math.ceil((R.C.time + 2) * 60), DROP = 1, HOLD = 2, ACT = 4;

  // 1人・1こま分の操作を1バイトにする: 向き2つ(0〜24) + 25 × ボタン3つ
  const encode = p => { const d = p.dirs || []; return (d.length ? d[0] + 1 : 0) + (d.length > 1 ? d[1] + 1 : 0) * 5 + 25 * ((p.drop ? DROP : 0) | (p.hold ? HOLD : 0) | (p.act ? ACT : 0)); };
  function apply(p, v) { const a = v % 25, f = v / 25 | 0, x = a % 5, y = a / 5 | 0; p.dirs = x ? y ? [x - 1, y - 1] : [x - 1] : []; p.drop = !!(f & DROP); p.hold = !!(f & HOLD); p.act = !!(f & ACT); }
  const keep = v => v % 25 + 25 * ((v / 25 | 0) & HOLD); // 押しっぱなしの分だけ残す

  const bomb = b => b && Object.assign({}, b, { pass: Object.assign({}, b.pass), fly: b.fly ? Object.assign({}, b.fly) : null });
  function clone(s) {
    return Object.assign({}, s, { rand: R.rng(s.rand.now()), tiles: s.tiles.slice(), items: s.items.slice(), flames: s.flames.slice(), burning: s.burning.slice(), events: [],
      bombs: s.bombs.map(bomb), air: s.air.map(bomb), players: s.players.map(p => Object.assign({}, p, { got: p.got.slice(), dirs: p.dirs.slice(), carry: bomb(p.carry) })) });
  }
  // 食いちがっていないかを確かめるための、状態の要約
  function hash(s) {
    let h = s.rand.now() | 0; const add = v => { h = Math.imul(h ^ (v | 0), 16777619); };
    for (const p of s.players) { add(p.x * 4096); add(p.y * 4096); add(p.alive + p.bomb * 2 + p.fire * 16 + p.speed * 128 + p.active * 1024 + (p.sick ? 8192 : 0)); }
    for (const b of s.bombs) { add(b.x * 4096); add(b.y * 4096); add(b.t * 4096); }
    for (let i = 0; i < s.tiles.length; i++) add(s.tiles[i] + (s.items[i] ? R.ITEMS.indexOf(s.items[i]) + 5 : 0));
    return h >>> 0;
  }
  const FIELDS = ['t', 'nextId', 'over', 'timeUp', 'winner', 'closed', 'hidden', 'items', 'bombs', 'air', 'players'];
  function pack(s) { const o = { seed: s.rand.now() }; for (const k of FIELDS) o[k] = s[k]; for (const k of ['tiles', 'flames', 'burning']) o[k] = [...s[k]]; return JSON.parse(JSON.stringify(o)); }
  function unpack(o, like) {
    const s = clone(like); for (const k of FIELDS) s[k] = o[k]; s.rand = R.rng(o.seed); s.tiles = Uint8Array.from(o.tiles); s.flames = Float32Array.from(o.flames); s.burning = Float32Array.from(o.burning); return s;
  }

  const u16 = (b, i) => b[i] | b[i + 1] << 8, put16 = (b, i, v) => { b[i] = v & 255; b[i + 1] = v >> 8 & 255; };

  class Host {
    /** seats: [{ id: 通信の番号 | null, me: 自分か, ai: コンピューター | null }] */
    constructor(s, round, seats) { this.s = s; this.round = round & 255; this.n = seats.length; this.tick = 0; this.hashes = new Map(); this.log = new Uint8Array(MAX * this.n); this.seats = seats.map(q => Object.assign({ inbox: new Map(), last: 0, got: 0, ack: 0, late: 0 }, q)); }
    step(mine) {
      const { s, n, tick } = this; if (s.over || tick >= MAX) return;
      s.players.forEach((p, i) => {
        const q = this.seats[i]; let v = 0;
        if (!p.alive) { q.inbox.clear(); q.late = 0; }
        else if (q.ai) { AI.control(q.ai, s, p); v = encode(p); }
        else if (q.me) v = mine;
        else {
          if (q.inbox.has(tick)) { v = q.inbox.get(tick); q.last = v; q.inbox.delete(tick); } else v = tick - q.got > 30 ? 0 : keep(q.last); // 届いていなければ、向きだけ続ける
          if (q.late) { v = v % 25 + 25 * ((v / 25 | 0) | q.late); q.late = 0; } // 遅れて届いたボタンは、今押したことにする
        }
        this.log[tick * n + i] = v; apply(p, v);
      });
      R.step(s); this.tick++; if (this.tick % 60 === 0) this.hashes.set(this.tick, hash(s));
    }
    receive(id, buf) {
      const b = new Uint8Array(buf), q = this.seats.find(k => k.id === id); if (!q || q.ai || q.me || b.length < 7 || b[0] !== 1 || b[1] !== this.round) return;
      const ack = u16(b, 2), from = u16(b, 4), count = b[6]; if (b.length !== 7 + count || ack > this.tick) return;
      q.ack = Math.max(q.ack, ack);
      for (let k = 0; k < count; k++) {
        const t = from + k, v = b[7 + k]; if (t < q.got || t > this.tick + 120 || v > 199) continue; // もう受け取ったもの、先すぎるもの
        q.got = t + 1; if (t >= this.tick) q.inbox.set(t, v); else { q.late |= (v / 25 | 0) & (DROP | ACT); q.last = v; }
      }
    }
    /** その人に送る分。まだ届いたと言ってこないこまから、まとめて送る(途中が抜けても、次で追いつく) */
    packet(q) {
      const count = Math.min(200, this.tick - q.ack), b = new Uint8Array(7 + count * this.n); b[0] = 2; b[1] = this.round; put16(b, 2, q.got); put16(b, 4, q.ack); b[6] = count;
      b.set(this.log.subarray(q.ack * this.n, (q.ack + count) * this.n), 7); return b.buffer;
    }
    /** 抜けた人の分は、コンピューターが引きつぐ */
    replace(i, ai) { const q = this.seats[i]; q.ai = ai; q.id = null; }
    get remotes() { return this.seats.filter(q => q.id !== null && !q.me && !q.ai); }
  }

  // 先読みの時点で出してよいもの。ほかは、主が決めてから出す
  const EARLY = new Set(['place', 'swing', 'kick', 'lift', 'throw', 'punch', 'hop', 'land', 'explode', 'break', 'burn', 'item', 'wall', 'warp']);
  class Guest {
    constructor(s, round, my) {
      this.conf = s; this.round = round & 255; this.my = my; this.n = s.players.length; this.at = 0; this.tick = 0; this.got = 0; this.lead = 6; this.margin = null;
      this.mine = new Uint8Array(MAX + 400); this.last = new Uint8Array(this.n); this.off = s.players.map(() => [0, 0]); this.seen = new Map(); this.out = []; this.hashes = new Map(); this.guessAgain();
    }
    guessAgain() { this.pred = clone(this.conf); this.pred.guess = true; for (let t = this.at; t < this.tick; t++) this.guess(t); }
    guess(t) { const s = this.pred; s.players.forEach((p, i) => apply(p, i === this.my ? this.mine[t] : keep(this.last[i]))); R.step(s); this.emit(s.events, t, false); s.events.length = 0; }
    /** 同じできごとを、先読みと本番とで2回出さない */
    emit(events, t, sure) {
      for (const e of events) {
        if (!sure && !EARLY.has(e.type)) continue;
        const key = [e.type, e.player, e.i, e.type === 'spill' ? '' : e.x, e.type === 'spill' ? '' : e.y].join(), was = this.seen.get(key);
        if (EARLY.has(e.type)) { if (was !== undefined && Math.abs(was - t) <= 8) continue; this.seen.set(key, t); }
        this.out.push(e);
      }
    }
    /** 時計が指すこま(target)まで、自分の操作で進める */
    advance(target, read) { while (this.tick < target && this.tick - this.at < 60 && !this.conf.over && this.tick < MAX) { this.mine[this.tick] = read(); this.guess(this.tick++); } }
    receive(buf) {
      const b = new Uint8Array(buf), n = this.n; if (b.length < 7 || b[0] !== 2 || b[1] !== this.round || b.length !== 7 + b[6] * n) return;
      const got = u16(b, 2), from = u16(b, 4), count = b[6], was = this.at; this.got = Math.max(this.got, got);
      if (from > this.at) return;
      for (let k = this.at - from; k < count && !this.conf.over; k++) {
        const s = this.conf; s.players.forEach((p, i) => { this.last[i] = b[7 + k * n + i]; apply(p, this.last[i]); });
        R.step(s); this.emit(s.events, this.at, true); s.events.length = 0; this.at++; if (this.at % 60 === 0) this.hashes.set(this.at, hash(s));
      }
      if (this.at === was) return;
      // 自分の操作が主に届くのが、ぎりぎりにも早すぎにもならないように、先に進む量を合わせる
      this.margin = got - (from + count); if (got) this.lead = Math.max(1, Math.min(45, this.lead + (this.margin < 1 ? 0.5 : this.margin < 2 ? 0.1 : this.margin > 5 ? -0.05 : 0)));
      this.redo();
    }
    redo() {
      const old = this.pred.players.map(p => [p.x, p.y]); this.tick = Math.max(this.tick, this.at); this.guessAgain();
      // 先読みが外れた分は、とばずに、なめらかに寄せる
      this.pred.players.forEach((p, i) => { const o = this.off[i], x = o[0] + old[i][0] - p.x, y = o[1] + old[i][1] - p.y; this.off[i] = Math.abs(x) + Math.abs(y) > 2.5 ? [0, 0] : [x, y]; });
    }
    packet() {
      const from = Math.max(this.got, this.tick - 40), count = this.tick - from, b = new Uint8Array(7 + count); b[0] = 1; b[1] = this.round; put16(b, 2, this.at); put16(b, 4, from); b[6] = count; b.set(this.mine.subarray(from, this.tick), 7); return b.buffer;
    }
    restore(at, o) { if (at < this.at) return; this.conf = unpack(o, this.conf); this.at = at; this.hashes.clear(); this.redo(); }
    /** 画面に出す状態。決着したら、決まったものをそのまま出す */
    view(dt) {
      const s = this.conf.over ? this.conf : this.pred, k = Math.exp(-dt * 14); for (const o of this.off) { o[0] *= k; o[1] *= k; }
      return Object.assign({}, s, { players: s.players.map((p, i) => { const [x, y] = this.off[i]; return Object.assign({}, p, { x: p.x + x, px: p.px + x, y: p.y + y, py: p.py + y }); }) });
    }
  }
  MB.sync = { Host, Guest, encode, apply, clone, hash, pack, unpack };
  if (typeof module !== 'undefined') module.exports = MB.sync;
})(typeof window !== 'undefined' ? window : globalThis);
