/* 音。効果音は、その場で波の形から作る。音楽は music/ の曲を流す。 */
(function (g) {
  'use strict';
  const MB = g.MB = g.MB || {};
  let ac = null, out = null, noise = null, muted = false;
  try { muted = localStorage.getItem('mrbomber-mute') === '1'; } catch { /* 保存できない設定でも遊べる */ }

  function wake() {
    if (!ac) {
      const A = g.AudioContext || g.webkitAudioContext; if (!A) return;
      ac = new A(); out = ac.createGain(); out.gain.value = muted ? 0 : 0.5;
      const lim = ac.createDynamicsCompressor(); out.connect(lim); lim.connect(ac.destination);
      noise = ac.createBuffer(1, ac.sampleRate, ac.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    if (ac.state === 'suspended') ac.resume().catch(() => {});
    if (!now) start();
  }
  function tone(type, f0, f1, at, len, vol) {
    const t = ac.currentTime + at, o = ac.createOscillator(), v = ac.createGain(); o.type = type;
    o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + len);
    v.gain.setValueAtTime(0.0001, t); v.gain.linearRampToValueAtTime(vol, t + 0.006); v.gain.exponentialRampToValueAtTime(0.0001, t + len);
    o.connect(v); v.connect(out); o.start(t); o.stop(t + len + 0.02);
  }
  function hiss(f0, f1, at, len, vol) {
    const t = ac.currentTime + at, s = ac.createBufferSource(), f = ac.createBiquadFilter(), v = ac.createGain(); s.buffer = noise; s.loop = true; f.type = 'lowpass';
    f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + len); v.gain.setValueAtTime(vol, t); v.gain.exponentialRampToValueAtTime(0.0001, t + len);
    s.connect(f); f.connect(v); v.connect(out); s.start(t, Math.random() * 0.5); s.stop(t + len + 0.02);
  }
  const S = {
    place() { tone('sine', 260, 130, 0, 0.11, 0.5); hiss(1800, 500, 0, 0.05, 0.12); },
    explode() { hiss(2600, 110, 0, 0.55, 0.8); tone('sine', 130, 38, 0, 0.42, 0.9); },
    item() { tone('triangle', 660, 660, 0, 0.09, 0.32); tone('triangle', 990, 990, 0.07, 0.16, 0.32); },
    kick() { tone('square', 190, 90, 0, 0.08, 0.2); hiss(2400, 700, 0, 0.07, 0.25); },
    die() { tone('triangle', 520, 130, 0.05, 0.5, 0.4); },
    wall() { tone('sine', 95, 48, 0, 0.14, 0.5); hiss(700, 160, 0, 0.1, 0.25); },
    ready() { tone('triangle', 440, 440, 0, 0.14, 0.35); },
    go() { tone('triangle', 660, 660, 0, 0.1, 0.35); tone('triangle', 880, 880, 0.1, 0.26, 0.35); },
    hurry() { for (let i = 0; i < 3; i++) { tone('square', 740, 740, i * 0.2, 0.08, 0.13); tone('square', 590, 590, i * 0.2 + 0.1, 0.08, 0.13); } },
    fly() { hiss(500, 3200, 0, 0.45, 0.4); tone('sine', 260, 1250, 0, 0.5, 0.3); },
    warp() { tone('sine', 300, 1300, 0, 0.13, 0.28); tone('sine', 1300, 520, 0.12, 0.16, 0.2); },
    lift() { tone('sine', 240, 420, 0, 0.09, 0.3); },
    throw() { tone('sine', 320, 760, 0, 0.16, 0.25); hiss(900, 2600, 0, 0.12, 0.1); },
    punch() { hiss(1500, 300, 0, 0.09, 0.5); tone('square', 160, 70, 0, 0.09, 0.22); },
    hop() { tone('sine', 380, 240, 0, 0.07, 0.3); },
    stun() { [880, 740, 880, 740].forEach((f, i) => tone('triangle', f, f, i * 0.07, 0.07, 0.2)); },
    sick() { [392, 370, 349, 262].forEach((f, i) => tone('sawtooth', f, f * 0.97, i * 0.11, 0.12, 0.13)); },
    ui() { tone('sine', 560, 560, 0, 0.05, 0.22); }
  };
  /* 音楽。[くり返しの始まり, 終わり] の秒。前奏を1回流したあと、この間をくり返す。ない曲は1回だけ
     使う曲だけを、必要になってから読む。広げると大きいので、持っておくのは最近の3曲まで */
  const LOOP = { title: [32.4763, 96.4652], menu: [5.0187, 57.3659], basic: [6.8549, 75.4263], belt: [19.4169, 90.0052], ice: [26.348, 81.1752], warp: [20.3555, 79.4324], tunnel: [9.5118, 83.3723], duel: [16.1875, 64.1875], hurry: [20.8217, 72.0217], champion: [12.0428, 85.8888], round: null, draw: null };
  const FILE = location.protocol === 'file:', VOL = 0.55, kept = new Map(); // index.html を直接開いたときは中身を読めないので、audio 要素でそのまま流す
  let song = '', now = null;
  const url = n => `music/${n}.mp3`;
  function load(n) {
    let p = kept.get(n); kept.delete(n);
    if (!p) { p = fetch(url(n)).then(r => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); }).then(b => ac.decodeAudioData(b)); p.catch(() => { if (kept.get(n) === p) kept.delete(n); }); } // 読めなくても、音楽なしで遊べる
    kept.set(n, p); while (kept.size > 3) kept.delete(kept.keys().next().value); return p;
  }
  function stop() { if (!now) return; const q = now; now = null; if (q.el) { q.el.pause(); return; } const t = ac.currentTime; q.v.gain.setValueAtTime(VOL, t); q.v.gain.linearRampToValueAtTime(0, t + 0.12); q.s.stop(t + 0.14); }
  function start() {
    if (!song || !ac || now) return; const n = song;
    if (FILE) { const el = new Audio(url(n)); el.loop = !!LOOP[n]; el.volume = VOL * 0.5; el.muted = muted; el.play().catch(() => {}); now = { n, el }; return; }
    load(n).then(b => { if (song !== n || now) return; const s = ac.createBufferSource(), v = ac.createGain(); s.buffer = b; if (LOOP[n]) { s.loop = true; [s.loopStart, s.loopEnd] = LOOP[n]; } v.gain.value = VOL; s.connect(v); v.connect(out); s.start(); now = { n, s, v }; }).catch(() => {});
  }
  // 画面を見ていない間は、鳴らさない
  document.addEventListener('visibilitychange', () => { if (!ac) return; if (document.hidden) { ac.suspend().catch(() => {}); if (now && now.el) now.el.pause(); } else { ac.resume().catch(() => {}); if (now && now.el) now.el.play().catch(() => {}); } });
  const last = {};
  MB.sound = {
    wake,
    /** 曲を変える(空なら止める)。next: このあと使う曲。先に読んでおく */
    music(n, next) { if (n !== song) { stop(); song = n; start(); } if (next && ac && !FILE) load(next).catch(() => {}); },
    get song() { return now ? now.n : ''; },
    play(n) { if (!ac || muted || ac.state !== 'running') return; const t = ac.currentTime; if (t - (last[n] || -1) < 0.045) return; last[n] = t; S[n](); }, // 同時に重なって、うるさくならないように
    get muted() { return muted; },
    toggle() { muted = !muted; if (out) out.gain.value = muted ? 0 : 0.5; if (now && now.el) now.el.muted = muted; try { localStorage.setItem('mrbomber-mute', muted ? '1' : '0'); } catch { /* 同上 */ } return muted; }
  };
})(window);
