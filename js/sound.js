/* 効果音。音のファイルは使わず、その場で波の形から作る。 */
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
    win() { [523, 659, 784, 1047].forEach((f, i) => tone('triangle', f, f, i * 0.12, i === 3 ? 0.5 : 0.16, 0.36)); },
    draw() { tone('triangle', 392, 392, 0, 0.2, 0.3); tone('triangle', 330, 330, 0.2, 0.4, 0.3); },
    fly() { hiss(500, 3200, 0, 0.45, 0.4); tone('sine', 260, 1250, 0, 0.5, 0.3); },
    lift() { tone('sine', 240, 420, 0, 0.09, 0.3); },
    throw() { tone('sine', 320, 760, 0, 0.16, 0.25); hiss(900, 2600, 0, 0.12, 0.1); },
    punch() { hiss(1500, 300, 0, 0.09, 0.5); tone('square', 160, 70, 0, 0.09, 0.22); },
    hop() { tone('sine', 380, 240, 0, 0.07, 0.3); },
    stun() { [880, 740, 880, 740].forEach((f, i) => tone('triangle', f, f, i * 0.07, 0.07, 0.2)); },
    sick() { [392, 370, 349, 262].forEach((f, i) => tone('sawtooth', f, f * 0.97, i * 0.11, 0.12, 0.13)); },
    ui() { tone('sine', 560, 560, 0, 0.05, 0.22); }
  };
  /* 音楽。自作の短い曲を、くり返して鳴らす。数字は音の高さ(半音)、-は伸ばす、.は休み */
  const SONG = {
    title: { bpm: 104, lead: '67 - 71 - 74 - 71 - 72 - 69 - 67 - - . 64 - 67 - 72 - 71 - 69 - 66 - 62 - - .', bass: '43 . 50 . 43 . 50 . 48 . 55 . 43 . 50 . 45 . 52 . 45 . 52 . 50 . 57 . 50 . 54 .', drum: 'k . h . s . h . k . h . s . h .' },
    battle: { bpm: 138, lead: '69 . 69 72 - 71 69 . 64 . 67 69 - . . . 69 . 69 72 - 74 76 . 74 72 71 67 - . . . 77 . 77 76 - 74 72 . 76 . 74 72 - . . . 71 . 72 74 - 71 68 . 69 - - . 64 67 68 .', bass: '45 . 45 57 . 45 57 . 45 . 45 57 . 45 52 . 45 . 45 57 . 45 57 . 43 . 43 55 . 43 50 . 41 . 41 53 . 41 53 . 48 . 48 60 . 48 55 . 40 . 40 52 . 40 52 . 45 . 45 57 . 40 44 .', drum: 'k . h h s . h . k k h . s . h h' }
  };
  for (const k in SONG) for (const v of ['lead', 'bass', 'drum']) SONG[k][v] = SONG[k][v].split(' ');
  let song = null, at = 0, when = 0, rate = 1, bus = null;
  const hz = n => 440 * Math.pow(2, (n - 69) / 12);
  function note(type, n, t, len, vol) { const o = ac.createOscillator(), v = ac.createGain(); o.type = type; o.frequency.value = hz(n); v.gain.setValueAtTime(0.0001, t); v.gain.linearRampToValueAtTime(vol, t + 0.008); v.gain.setValueAtTime(vol, t + len * 0.6); v.gain.linearRampToValueAtTime(0.0001, t + len); o.connect(v); v.connect(bus); o.start(t); o.stop(t + len + 0.02); }
  function drum(k, t) { if (k === 'k') { const o = ac.createOscillator(), v = ac.createGain(); o.frequency.setValueAtTime(120, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.1); v.gain.setValueAtTime(0.5, t); v.gain.exponentialRampToValueAtTime(0.0001, t + 0.12); o.connect(v); v.connect(bus); o.start(t); o.stop(t + 0.14); return; }
    const s = ac.createBufferSource(), f = ac.createBiquadFilter(), v = ac.createGain(), len = k === 's' ? 0.1 : 0.03; s.buffer = noise; f.type = 'highpass'; f.frequency.value = k === 's' ? 1500 : 7000; v.gain.setValueAtTime(k === 's' ? 0.2 : 0.07, t); v.gain.exponentialRampToValueAtTime(0.0001, t + len); s.connect(f); f.connect(v); v.connect(bus); s.start(t, Math.random() * 0.5); s.stop(t + len + 0.02); }
  function compose() {
    if (!ac || ac.state !== 'running' || !song) return;
    if (!bus) { bus = ac.createGain(); bus.gain.value = 0.32; bus.connect(out); }
    const S0 = SONG[song]; if (when < ac.currentTime) when = ac.currentTime + 0.05;
    while (when < ac.currentTime + 0.3) {
      const step = 60 / S0.bpm / 4 / rate * (song === 'title' ? 2 : 1), a = S0.lead[at % S0.lead.length], b = S0.bass[at % S0.bass.length], d = S0.drum[at % S0.drum.length];
      if (+a) { let n = 1; while (S0.lead[(at + n) % S0.lead.length] === '-') n++; note('square', +a, when, step * n * 0.92, 0.12); }
      if (+b) note('triangle', +b, when, step * 0.95, 0.34);
      if (d !== '.') drum(d, when);
      at++; when += step;
    }
  }
  setInterval(compose, 90);
  const last = {};
  MB.sound = {
    wake,
    // 曲を変える(空なら止める)。fast: 時間切れが近いときは速くする
    music(n, fast) { if (n !== song) { song = n; at = 0; } rate = fast ? 1.25 : 1; },
    play(n) { if (!ac || muted || ac.state !== 'running') return; const t = ac.currentTime; if (t - (last[n] || -1) < 0.045) return; last[n] = t; S[n](); }, // 同時に重なって、うるさくならないように
    get muted() { return muted; },
    toggle() { muted = !muted; if (out) out.gain.value = muted ? 0 : 0.5; try { localStorage.setItem('mrbomber-mute', muted ? '1' : '0'); } catch { /* 同上 */ } return muted; }
  };
})(window);
