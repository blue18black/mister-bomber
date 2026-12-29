/* オンライン対戦の進行。部屋を作る、入る、待合室、試合。画面は main.js、通信は net.js、試合中の同期は sync.js。 */
(function (g) {
  'use strict';
  const MB = g.MB, R = MB.rules, S = MB.sync, INFO = MB.characters.INFO;
  const VERSION = 3, MAX = 4, MAPS = ['random', ...R.STAGES.map(m => m.id)], GOALS = ['1', '2', '3', '5'], LEVELS = ['weak', 'normal', 'strong'];
  const ERRORS = {
    offline: 'つながりませんでした。インターネットの接続を確かめて、もう一度お試しください',
    nobody: 'その番号の部屋は見つかりませんでした。番号を確かめてください',
    blocked: '部屋は見つかりましたが、直接つなげませんでした。別の Wi-Fi やスマホ回線でお試しください',
    full: 'この部屋はいっぱいです',
    version: 'ゲームの版が違います。全員、ページを再読み込みしてください',
    closed: '部屋を作った人との接続が切れました'
  };
  const errorText = e => ERRORS[Object.hasOwn(ERRORS, e && e.message) ? e.message : 'offline'];
  const cleanName = v => Array.from(String(v ?? '').replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e]/g, '').trim()).slice(0, 8).join('') || 'プレイヤー';
  const charOf = id => INFO.find(c => c.id === id), seed = () => Math.floor(Math.random() * 2 ** 31), int = (v, a, b) => Number.isInteger(v) && v >= a && v <= b;

  /* 1回の対戦(先取がつくまで)。主も客も、毎こま step を呼ぶだけでよい */
  class Match {
    constructor(room, plan) { this.room = room; this.link = room.link; Object.assign(this, plan); this.my = plan.slots.findIndex(p => p.id === room.my); this.q = null; this.r = 0; this.sent = 0; this.asked = new Map(); this.wins = plan.slots.map(() => 0); }
    begin(m) {
      const s = R.create({ count: this.slots.length, seed: m.seed, map: m.map }); this.r = m.r; this.at = m.at; this.wins = m.wins.slice(); this.done = false;
      this.q = this.link.isHost ? new S.Host(s, m.r, this.slots.map((p, i) => ({ id: p.id, me: i === this.my, ai: p.id === null ? MB.ai.create(this.level, seed()) : null }))) : new S.Guest(s, m.r, this.my);
      this.s = s; this.room.app.round(this);
    }
    next() { // 主だけ
      if (this.over) return; const m = { k: 'round', r: this.room.count = (this.room.count || 0) + 1, seed: seed(), map: R.pickStage(this.stage, this.s && this.s.map, Math.random), at: this.link.now() + 1700, wins: this.wins };
      this.link.send(m); this.begin(m);
    }
    /** 今の時刻まで進める。{ s: 出す状態, a: こまの間の割合, go: 始まったか, events } */
    step(dt, read) {
      const q = this.q, host = this.link.isHost, now = performance.now(); let x = (this.link.now() - this.at) * 0.06, out; const go = x >= 0;
      if (host) {
        if (x - q.tick > 90 && !q.s.over) { this.at += (x - q.tick) / 0.06; x = q.tick; this.link.send({ k: 'at', r: this.r, at: this.at }); } // 自分の画面が止まっていた間は、試合も止めていたことにする
        out = []; for (const to = Math.floor(x); q.tick < to && !q.s.over;) { const was = q.tick; q.step(read()); out.push(...q.s.events.splice(0)); if (q.tick === was) break; }
        this.s = q.s; if (q.s.over && !this.done) this._over(q.s.winner);
      } else { x += q.lead; q.advance(Math.floor(x), read); out = q.out.splice(0); this.s = q.view(dt); }
      if (now - this.sent > 30) {
        this.sent = now;
        if (host) for (const p of q.remotes) { const o = this.link.others.get(p.id); if (o && q.tick) this.link._raw(o, q.packet(p)); } else { const o = this.link.others.get(0); if (o) this.link._raw(o, q.packet()); }
      }
      return { s: this.s, a: this.s.over ? 1 : Math.max(0, Math.min(1, x - q.tick)), go, events: out };
    }
    _over(w) {
      this.done = true; if (w >= 0) this.wins[w]++;
      if (w >= 0 && this.wins[w] >= this.goal) { this.over = true; this.room.ended(this.slots[w].id); } else this.timer = setTimeout(() => this.next(), 5000); // 決着の演出と、結果の表示が終わるころ
    }
    fast(id, buf) {
      const q = this.q; if (!q) return;
      if (this.link.isHost) { q.receive(id, buf); return; }
      q.receive(buf); for (const [t, h] of q.hashes) this.link.send({ k: 'h', r: this.r, t, h }); q.hashes.clear();
    }
    /** 食いちがいが見つかったら、今の状態を丸ごと送って直す */
    check(id, m) {
      const q = this.q, h = q && m.r === this.r && q.hashes.get(m.t), now = performance.now(); if (h === undefined || h === false || h === m.h || now - (this.asked.get(id) ?? -9e9) < 1000) return;
      this.asked.set(id, now); console.warn('食いちがいを直します', m.t); this.link.send({ k: 'full', r: this.r, t: q.tick, o: S.pack(q.s) }, id);
    }
    /** 抜けた人の分は、コンピューターが引きつぐ */
    leave(i) { this.slots[i].id = null; if (this.link.isHost && this.q) this.q.replace(i, MB.ai.create(this.level, seed())); this.room.app.gone(i); }
    stop() { this.over = true; clearTimeout(this.timer); }
  }

  class Room {
    /** app = { set, page(名前, 知らせ), draw(), match(m), round(m), gone(席) } */
    constructor(app) { this.app = app; this.link = null; this.match = null; this.players = []; this.turn = 0; }
    get isHost() { return !!(this.link && this.link.isHost); }
    get me() { return this.players.find(p => p.id === this.my); }
    _handlers() { return { message: (id, m) => (this.isHost ? this._fromPlayer(id, m) : this._fromHost(m)), fast: (id, b) => this.match && this.match.fast(id, b), left: id => this._left(id), closed: () => this._lost('closed') }; }
    _me() { return { name: cleanName(this.app.set.name), char: this.app.set.p1 }; }

    /* ---- 作る・入る。途中で画面を離れたら(turn が進んだら)、つながっても使わない ---- */
    async create() {
      const turn = ++this.turn, link = await MB.Link.host(this._handlers()); if (turn !== this.turn) { link.close(); return false; }
      const { fill, level, goal, stage } = this.app.set; this.link = link; this.code = link.code; this.my = 0; this.racing = false; this.players = [Object.assign({ id: 0, wins: 0 }, this._me())]; this.set = { fill, level, goal, stage }; return true;
    }
    async join(code) {
      const turn = ++this.turn, link = await MB.Link.join(code, this._handlers()); if (turn !== this.turn) { link.close(); return false; }
      this.link = link; this.code = code; this.players = []; this.set = null; this.racing = false; let timer;
      const reply = new Promise((ok, ng) => { this.welcome = ok; this.refuse = ng; timer = setTimeout(() => ng(new Error('blocked')), 10000); });
      link.send(Object.assign({ k: 'hi', v: VERSION }, this._me()));
      try { await reply; } catch (e) { link.close(); if (this.link === link) this.link = null; if (turn !== this.turn) return false; throw e; } finally { clearTimeout(timer); }
      return turn === this.turn;
    }
    /** 部屋から出る。つないでいる途中でやめるときも、これ */
    leave() { this.turn++; this.quit(); if (this.link) this.link.close(); this.link = null; this.racing = false; this.players = []; }
    /** 試合の画面から離れる(部屋には残る) */
    quit() { if (this.match) this.match.stop(); this.match = null; }
    _lost(why) { if (!this.link) return; if (this.players.length) { this.leave(); this.app.page('online', ERRORS[why]); } else { this.link = null; if (this.refuse) this.refuse(new Error(why)); } }

    /* ---- 待合室 ---- */
    _free(char, id) { const used = this.players.filter(p => p.id !== id).map(p => p.char); return charOf(char) && !used.includes(char) ? char : INFO.map(c => c.id).find(c => !used.includes(c)); }
    pick(char) { if (this.isHost) { this.me.char = this._free(char, 0); this._changed(); } else this.link.send(Object.assign({ k: 'me' }, this._me(), { char })); }
    change(k, v) { if (this.isHost) { this.set[k] = v; this._changed(); } }
    /** 空いた席に入るコンピューターの順番。全員の画面で同じになり、1回戦うごとに変わる */
    get spare() { const r = R.rng(+this.code + this.players.reduce((a, p) => a + p.wins, 0) * 7919), list = INFO.map(c => c.id); for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; } return list.filter(id => !this.players.some(p => p.char === id)); }
    _changed() { for (const p of this.players) if (p.id) this.link.send({ k: 'room', you: p.id, players: this.players, set: this.set, racing: this.racing }, p.id); this.app.draw(); }
    get url() { const base = location.protocol === 'file:' ? MB.CONFIG.site : location.origin + location.pathname; return `${new URL('join/', base)}?${this.code}`; }
    /** さそう文とリンクを送る。返すのは、ボタンに少しの間だけ出す言葉 */
    async invite(touch) {
      const text = `ミスターボンバーで一緒に遊ばない?\n${this.url}\n↑このURLをタップすると、同じ部屋に入って一緒に対戦できるよ!`;
      try { if (navigator.share && touch) { await navigator.share({ text }); return ''; } await navigator.clipboard.writeText(text); return 'リンクをコピーしました'; } catch (e) { return e.name === 'AbortError' ? '' : `番号 ${this.code} を伝えてください`; }
    }

    /* ---- 主の側 ---- */
    get ready() { return this.isHost && !this.racing && (this.players.length > 1 || this.set.fill === '1'); }
    start() {
      if (!this.ready) return;
      const slots = this.players.map(p => ({ id: p.id, name: p.name, char: p.char }));
      if (this.set.fill === '1') for (const id of this.spare.slice(0, MAX - slots.length)) slots.push({ id: null, name: charOf(id).name, char: id });
      this.racing = true; this._changed(); const plan = { slots, goal: +this.set.goal, level: this.set.level, stage: this.set.stage }; this.link.send(Object.assign({ k: 'match' }, plan)); this._match(plan); this.match.next();
    }
    ended(id) { const p = this.players.find(q => q.id === id); if (p) p.wins++; this.racing = false; this._changed(); }
    _fromPlayer(id, m) {
      const p = this.players.find(q => q.id === id);
      if (m.k === 'hi' && !p) {
        const no = m.v !== VERSION ? 'version' : this.players.length >= MAX ? 'full' : ''; if (no) { this.link.send({ k: 'no', why: no }, id); setTimeout(() => this.link && this.link.drop(id), 1500); return; }
        this.link.admit(id); this.players.push({ id, name: cleanName(m.name), char: this._free(m.char, id), wins: 0 }); this._changed(); return;
      }
      if (!p) return;
      if (m.k === 'me') { const char = this._free(m.char, id), name = cleanName(m.name); if (m.char === char && (char !== p.char || name !== p.name)) { p.char = char; p.name = name; this._changed(); } } else if (m.k === 'h' && this.match) this.match.check(id, m);
    }
    _left(id) {
      if (!this.players.some(p => p.id === id)) return; this.players = this.players.filter(p => p.id !== id);
      const i = this.match ? this.match.slots.findIndex(p => p.id === id) : -1; if (i >= 0) { this.match.leave(i); this.link.send({ k: 'cpu', i }); } this._changed();
    }

    /* ---- 参加した側。届いた物は、形を確かめてから使う ---- */
    _fromHost(m) {
      const q = this.match;
      if (m.k === 'no') { if (this.refuse) this.refuse(new Error(Object.hasOwn(ERRORS, m.why) ? m.why : 'full')); }
      else if (m.k === 'room') {
        if (!Array.isArray(m.players) || m.players.length > MAX || !m.players.every(p => p && Number.isInteger(p.id) && charOf(p.char)) || !m.players.some(p => p.id === m.you) || !m.set || !GOALS.includes(m.set.goal) || !LEVELS.includes(m.set.level) || !MAPS.includes(m.set.stage)) return;
        this.my = m.you; this.set = { fill: m.set.fill === '1' ? '1' : '0', level: m.set.level, goal: m.set.goal, stage: m.set.stage }; this.racing = m.racing === true; this.players = m.players.map(p => ({ id: p.id, name: cleanName(p.name), char: p.char, wins: int(p.wins, 0, 9999) ? p.wins : 0 }));
        if (this.welcome) this.welcome(); this.app.draw();
      } else if (m.k === 'match') {
        const s = m.slots; if (!Array.isArray(s) || s.length < 2 || s.length > MAX || !s.every(p => p && (p.id === null || Number.isInteger(p.id)) && charOf(p.char)) || new Set(s.map(p => p.char)).size !== s.length || !s.some(p => p.id === this.my) || !GOALS.includes('' + m.goal)) return;
        this._match({ slots: s.map(p => ({ id: p.id, name: cleanName(p.name), char: p.char })), goal: +m.goal, level: 'normal' });
      } else if (!q) return;
      else if (m.k === 'round') { if (int(m.r, 1, 1e9) && int(m.seed, 0, 2 ** 31) && m.map !== 'random' && MAPS.includes(m.map) && this._soon(m.at) && Array.isArray(m.wins) && m.wins.length === q.slots.length && m.wins.every(w => int(w, 0, 9))) q.begin(m); }
      else if (m.k === 'at') { if (m.r === q.r && this._soon(m.at)) q.at = m.at; }
      else if (m.k === 'cpu') { if (int(m.i, 0, q.slots.length - 1) && m.i !== q.my) q.leave(m.i); }
      else if (m.k === 'full') { const o = m.o; if (q.q && m.r === q.r && int(m.t, 0, 1e5) && o && Array.isArray(o.players) && o.players.length === q.slots.length && o.tiles && o.tiles.length === q.q.conf.tiles.length) q.q.restore(m.t, o); }
    }
    _soon(at) { return Number.isFinite(at) && Math.abs(at - this.link.now()) < 6e5; }
    _match(plan) { this.quit(); this.match = new Match(this, plan); this.app.match(this.match); }
  }

  /* 画面が裏に回ると、ブラウザは絵の更新を止める。主が裏に回っても試合が続くように、別の時計で進める */
  function pump(work) {
    let w = null; const go = () => { if (document.hidden) work(); };
    try { w = new Worker(URL.createObjectURL(new Blob(['setInterval(()=>postMessage(0),33)']))); w.onmessage = go; w.onerror = () => { w.terminate(); setInterval(go, 33); }; } catch { setInterval(go, 33); }
  }
  MB.online = { Room, MAX, errorText, cleanName, pump };
})(window);
