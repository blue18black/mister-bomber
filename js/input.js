/* 操作。キーボードと、スマホのスライドパッド。
   向きは「あとから押したもの」を先に並べる。行けない向きなら、その前から押している向きへ進む。 */
(function (g) {
  'use strict';
  const MB = g.MB = g.MB || {};
  const KEYS = { KeyD: 0, KeyA: 1, KeyS: 2, KeyW: 3, ArrowRight: 0, ArrowLeft: 1, ArrowDown: 2, ArrowUp: 3, Space: 'b', KeyF: 'b', Enter: 'b', NumpadEnter: 'b', KeyJ: 'a', KeyG: 'a', Slash: 'a', Period: 'a', Numpad0: 'a' };
  const down = new Set();
  let held = [], touch = [], drop = false, act = false;

  function key(e, on) {
    if (e.ctrlKey || e.metaKey || e.altKey) return false;
    const v = KEYS[e.code]; if (v === undefined) return false;
    if (v === 'b') { if (on && !e.repeat) { drop = true; down.add(e.code); } else if (!on) down.delete(e.code); }
    else if (v === 'a') { if (on && !e.repeat) act = true; }
    else { held = held.filter(d => d !== v); if (on) held.unshift(v); }
    return true;
  }
  function clear() { held = []; touch = []; drop = act = false; down.clear(); if (knob) slide(0, 0); }

  /* スライドパッド: 台は動かさず、つまみだけが指についてくる。倒した向きで進み、ななめなら2方向を渡して、角でなめらかに曲がれる */
  const REACH = 0.42, DEAD = 0.13; // つまみが動ける幅と、動かない遊び(台の半径に対する割合)
  let pad, knob, finger = null, base = null;
  const slide = (x, y) => { knob.style.transform = `translate(${x * 100}px, ${y * 100}px)`; }; // SVG の中の長さ(半径が100)
  function aim(e) {
    const x = (e.clientX - base.x) / base.r, y = (e.clientY - base.y) / base.r, far = Math.hypot(x, y), k = far > REACH ? REACH / far : 1; slide(x * k, y * k);
    const ax = Math.abs(x), ay = Math.abs(y), h = x > 0 ? 0 : 1, v = y > 0 ? 2 : 3;
    if (far < DEAD) touch = [];
    else if (Math.min(ax, ay) > Math.max(ax, ay) * 0.55) {
      // ななめ: 新しく加わった向きを先に。すでに2方向なら順番を変えない
      const both = [h, v]; if (!(touch.length === 2 && both.every(d => touch.includes(d)))) { const was = touch[0]; touch = was === h ? [v, h] : was === v ? [h, v] : ax > ay ? [h, v] : [v, h]; }
    } else touch = [ax > ay ? h : v];
  }
  function setup(padEl, bombEl, actEl) {
    pad = padEl; knob = pad.querySelector('.knob');
    pad.addEventListener('pointerdown', e => { if (finger !== null) return; e.preventDefault(); finger = e.pointerId; pad.setPointerCapture(e.pointerId); const r = pad.querySelector('svg').getBoundingClientRect(); base = { x: r.left + r.width / 2, y: r.top + r.height / 2, r: r.width / 2 }; aim(e); });
    pad.addEventListener('pointermove', e => { if (e.pointerId === finger) aim(e); });
    for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) pad.addEventListener(n, e => { if (e.pointerId === finger) { finger = null; touch = []; slide(0, 0); } });
    bombEl.addEventListener('pointerdown', e => { e.preventDefault(); bombEl.setPointerCapture(e.pointerId); drop = true; down.add('touch'); bombEl.classList.add('on'); });
    actEl.addEventListener('pointerdown', e => { e.preventDefault(); act = true; actEl.classList.add('on'); });
    for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) bombEl.addEventListener(n, () => { down.delete('touch'); bombEl.classList.remove('on'); });
    for (const n of ['pointerup', 'pointercancel', 'pointerleave']) actEl.addEventListener(n, () => actEl.classList.remove('on'));
    for (const el of [pad, bombEl, actEl]) el.addEventListener('contextmenu', e => e.preventDefault());
  }
  /* 1こま分の操作を、プレイヤーに渡す */
  function apply(p) {
    p.dirs = (touch.length ? touch : held).slice(0, 2);
    if (drop) { p.drop = true; drop = false; }
    if (act) { p.act = true; act = false; }
    p.hold = down.size > 0;
  }
  MB.input = { key, clear, setup, apply };
})(window);
