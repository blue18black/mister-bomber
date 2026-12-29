/* 音。効果音は js/sounds.js(sounds/ の mp3 をまとめたもの)、音楽は music/ の曲を流す。 */
(function (g) {
  'use strict';
  const MB = g.MB = g.MB || {};
  let ac = null, out = null, bgm = null, quiet = false;
  /* 音量。音楽と効果音を別々に、0〜10。was は、消す前の大きさ。最初は7 */
  const vol = { bgm: 7, sfx: 7, was: [7, 7] }, step = v => (Number.isFinite(v) ? Math.max(0, Math.min(10, Math.round(v))) : 7);
  try {
    const o = JSON.parse(localStorage.getItem('mrbomber-sound') || 'null');
    if (o) { vol.bgm = step(o.bgm); vol.sfx = step(o.sfx); if (Array.isArray(o.was)) vol.was = [step(o.was[0]), step(o.was[1])]; } else if (localStorage.getItem('mrbomber-mute') === '1') vol.bgm = vol.sfx = 0; // 前の版で音を消していた人
  } catch { /* 保存できない設定でも遊べる */ }
  const silent = () => !vol.bgm && !vol.sfx;
  const gain = v => (v / 7) ** 1.6; // 7 で元の大きさ。耳に合わせて、小さい側を細かく
  const songGain = () => gain(vol.bgm) * (quiet ? 0.35 : 1);
  function level() {
    if (ac) { out.gain.setTargetAtTime(0.3 * gain(vol.sfx), ac.currentTime, 0.03); bgm.gain.setTargetAtTime(0.5 * songGain(), ac.currentTime, 0.05); }
    if (now && now.el) { now.el.volume = Math.min(1, power(now.n) * 0.5 * songGain()); now.el.muted = !vol.bgm; }
    if (ac && !now) start(); // 0 のうちは、曲を読まない
  }

  function wake() {
    if (!ac) {
      const A = g.AudioContext || g.webkitAudioContext; if (!A) return;
      ac = new A(); out = ac.createGain(); out.gain.value = 0.3 * gain(vol.sfx); bgm = ac.createGain(); bgm.gain.value = 0.5 * songGain();
      const lim = ac.createDynamicsCompressor(); out.connect(lim); bgm.connect(lim); lim.connect(ac.destination);
    }
    if (ac.state === 'suspended') ac.resume().catch(() => {});
    if (!now) start();
  }
  /* 効果音。押した瞬間に鳴るように、はじめに全部広げておく */
  const Off = g.OfflineAudioContext || g.webkitOfflineAudioContext, fx = {};
  if (Off) { const c = new Off(1, 1, 44100); for (const n in MB.sfx) { const t = atob(MB.sfx[n]), d = new Uint8Array(t.length); for (let i = 0; i < d.length; i++) d[i] = t.charCodeAt(i); c.decodeAudioData(d.buffer, b => { fx[n] = b; }, () => console.warn(`効果音を読めませんでした(${n})`)); } }
  // LEVEL: 音ごとの大きさ(ないものは1)。VARY: 何度も続けて鳴る音は、毎回高さを少し変えて、機械っぽくならないようにする
  const LEVEL = { explode: 0.7, crack: 0.5, crack2: 0.55, place: 0.7, item: 0.8, kick: 0.8, punch: 0.7, throw: 0.7, sick: 0.55, wall: 0.7, die: 0.75, fly: 0.65, go: 0.7, hurry: 0.6, spill: 0.6, ready: 1.2, ui: 2, back: 1.8 }, VARY = { crack: 0.1, crack2: 0.1, explode: 0.05, place: 0.05, hop: 0.08 };
  function hit(n) {
    if (n === 'crack' && Math.random() < 0.5) n = 'crack2'; if (!fx[n]) return;
    const s = ac.createBufferSource(), v = ac.createGain(); s.buffer = fx[n]; s.playbackRate.value = 1 + (Math.random() * 2 - 1) * (VARY[n] || 0); v.gain.value = LEVEL[n] || 1; s.connect(v); v.connect(out); s.start();
  }
  /* 音楽。[くり返しの始まり, 終わり] の秒。前奏を1回流したあと、この間をくり返す。ない曲は1回だけ
     使う曲だけを、必要になってから読む。広げると大きいので、持っておくのは最近の3曲まで */
  const LOOP = { title: [32.4763, 96.4652], menu: [5.0187, 57.3659], basic: [6.8549, 75.4263], belt: [19.4169, 90.0052], ice: [26.348, 81.1752], warp: [20.3555, 79.4324], tunnel: [9.5118, 83.3723], duel: [16.1875, 64.1875], hurry: [20.8217, 72.0217], champion: [12.0428, 85.8888], round: null, draw: null };
  const HEAD = { title: 1.66, menu: 1.65, tunnel: 1.44, duel: 0.4 }; // 曲の頭の、音がないところを飛ばす秒。タイトルとキャラ選択は、小さい音のところも飛ばして、すぐ盛り上がりから鳴らす
  // 試合中の曲は、効果音に埋もれないよう、ほかの画面の曲より大きく流す
  const SCREEN = new Set(['title', 'menu', 'round', 'champion', 'draw']), power = n => (SCREEN.has(n) ? 1 : 1.4);
  const FILE = location.protocol === 'file:', kept = new Map(); // index.html を直接開いたときは中身を読めないので、audio 要素でそのまま流す
  let song = '', now = null;
  const url = n => `music/${n}.mp3`;
  const bytes = n => fetch(url(n)).then(r => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); });
  // タイトルとキャラ選択の曲は、押したらすぐ鳴るように、すぐ流せる形まで先に用意しておく(音を出す許可がなくても、ここまではできる)
  const early = {};
  const fetchEarly = n => { if (kept.has(n)) return null; const p = early[n] = bytes(n).then(b => new Off(2, 1, 44100).decodeAudioData(b)); return p.catch(() => { delete early[n]; }); };
  function load(n) {
    let p = kept.get(n); kept.delete(n);
    if (!p) { p = early[n] || bytes(n).then(b => ac.decodeAudioData(b)); delete early[n]; p.catch(() => { if (kept.get(n) === p) kept.delete(n); }); } // 読めなくても、音楽なしで遊べる
    kept.set(n, p); while (kept.size > 3) kept.delete(kept.keys().next().value); return p;
  }
  function stop() { if (!now) return; const q = now; now = null; if (q.el) { q.el.pause(); return; } const t = ac.currentTime; q.v.gain.setValueAtTime(power(q.n), t); q.v.gain.linearRampToValueAtTime(0, t + 0.12); q.s.stop(t + 0.14); }
  function start() {
    if (!song || !ac || now || !vol.bgm) return; const n = song;
    if (FILE) { const el = new Audio(url(n)); el.currentTime = HEAD[n] || 0; if (LOOP[n]) el.onended = () => { el.currentTime = HEAD[n] || 0; el.play().catch(() => {}); }; el.volume = Math.min(1, power(n) * 0.5 * songGain()); el.play().catch(() => {}); now = { n, el }; return; }
    load(n).then(b => { if (song !== n || now) return; const s = ac.createBufferSource(), v = ac.createGain(); s.buffer = b; if (LOOP[n]) { s.loop = true; [s.loopStart, s.loopEnd] = LOOP[n]; } v.gain.setValueAtTime(0, ac.currentTime); v.gain.linearRampToValueAtTime(power(n), ac.currentTime + 0.02); s.connect(v); v.connect(bgm); s.start(0, HEAD[n] || 0); now = { n, s, v }; }).catch(() => {});
  }
  // 画面を見ていない間は、鳴らさない
  document.addEventListener('visibilitychange', () => { if (!ac) return; if (document.hidden) { ac.suspend().catch(() => {}); if (now && now.el) now.el.pause(); } else { ac.resume().catch(() => {}); if (now && now.el) now.el.play().catch(() => {}); } });
  function save() { level(); try { localStorage.setItem('mrbomber-sound', JSON.stringify(vol)); } catch { /* 同上 */ } document.dispatchEvent(new Event('volume')); }
  const last = {};
  MB.sound = {
    wake,
    /** 曲を先に用意する。読みこみ画面で使う */
    ahead: n => !FILE && Off && vol.bgm ? fetchEarly(n) : null,
    /** 曲を変える(空なら止める)。next: このあと使う曲。先に読んでおく */
    music(n, next) { if (n !== song) { stop(); song = n; start(); } if (next && ac && !FILE && vol.bgm) load(next).catch(() => {}); },
    get song() { return now ? now.n : ''; },
    play(n) { if (!ac || !vol.sfx || ac.state !== 'running') return; const t = ac.currentTime; if (t - (last[n] || -1) < 0.045) return; last[n] = t; hit(n); }, // 同時に重なって、うるさくならないように
    /** kind は bgm か sfx。大きさは 0〜10 */
    volume: kind => vol[kind],
    setVolume(kind, v) { vol[kind] = step(v); save(); },
    /** 一時停止の間は、曲を小さくする */
    quiet(on) { quiet = on; level(); },
    get muted() { return silent(); },
    /** 両方消す。もう一度で、消す前の大きさにもどす */
    toggle() { if (silent()) [vol.bgm, vol.sfx] = vol.was.some(Boolean) ? vol.was : [7, 7]; else { vol.was = [vol.bgm, vol.sfx]; vol.bgm = vol.sfx = 0; } save(); }
  };
})(window);
