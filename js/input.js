/* 操作。キーボード(1人なら両方、2人なら左右で分ける)と、スマホの十字ボタン。
   向きは「あとから押したもの」を先に並べる。行けない向きなら、その前から押している向きへ進む。 */
(function (g) {
  'use strict';
  const MB = g.MB = g.MB || {};
  const KEYS = [
    { KeyD: 0, KeyA: 1, KeyS: 2, KeyW: 3, Space: 'b', KeyF: 'b', KeyE: 'a', KeyG: 'a' },
    { ArrowRight: 0, ArrowLeft: 1, ArrowDown: 2, ArrowUp: 3, Enter: 'b', NumpadEnter: 'b', Slash: 'a', Period: 'a', Numpad0: 'a' }
  ];
  const held = [[], []], drop = [false, false], act = [false, false], down = [new Set(), new Set()];
  let touch = [], two = false;

  function key(e, on) {
    if (e.ctrlKey || e.metaKey || e.altKey) return false;
    for (let k = 0; k < 2; k++) {
      const v = KEYS[k][e.code]; if (v === undefined) continue;
      const who = two ? k : 0;
      if (v === 'b') { if (on && !e.repeat) { drop[who] = true; down[who].add(e.code); } else if (!on) { down[0].delete(e.code); down[1].delete(e.code); } }
      else if (v === 'a') { if (on && !e.repeat) act[who] = true; }
      else { held[k] = held[k].filter(d => d !== v); if (on) held[k].unshift(v); }
      return true;
    }
    return false;
  }
  function clear() { held[0] = []; held[1] = []; touch = []; drop[0] = drop[1] = act[0] = act[1] = false; down[0].clear(); down[1].clear(); paint(); }

  /* 十字ボタン: 触れた所が中心から見てどちらかで決める。ななめなら2方向を渡し、角でなめらかに曲がれる */
  let pad, arrows = [], finger = null, base = null;
  function paint() { arrows.forEach((a, d) => a.classList.toggle('on', touch.includes(d))); }
  function aim(e) {
    const x = e.clientX - base.x, y = e.clientY - base.y, ax = Math.abs(x), ay = Math.abs(y), h = x > 0 ? 0 : 1, v = y > 0 ? 2 : 3;
    if (Math.max(ax, ay) < base.r * 0.16) touch = [];
    else if (Math.min(ax, ay) > Math.max(ax, ay) * 0.55) {
      // ななめ: 新しく加わった向きを先に。すでに2方向なら順番を変えない
      const both = [h, v]; if (!(touch.length === 2 && both.every(d => touch.includes(d)))) { const was = touch[0]; touch = was === h ? [v, h] : was === v ? [h, v] : ax > ay ? [h, v] : [v, h]; }
    } else touch = [ax > ay ? h : v];
    paint();
  }
  function setup(padEl, bombEl, actEl) {
    pad = padEl; arrows = [0, 1, 2, 3].map(d => pad.querySelector(`[data-d="${d}"]`));
    pad.addEventListener('pointerdown', e => { if (finger !== null) return; e.preventDefault(); finger = e.pointerId; pad.setPointerCapture(e.pointerId); const r = pad.querySelector('svg').getBoundingClientRect(); base = { x: r.left + r.width / 2, y: r.top + r.height / 2, r: r.width / 2 }; aim(e); });
    pad.addEventListener('pointermove', e => { if (e.pointerId === finger) aim(e); });
    for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) pad.addEventListener(n, e => { if (e.pointerId === finger) { finger = null; touch = []; paint(); } });
    bombEl.addEventListener('pointerdown', e => { e.preventDefault(); bombEl.setPointerCapture(e.pointerId); drop[0] = true; down[0].add('touch'); bombEl.classList.add('on'); });
    actEl.addEventListener('pointerdown', e => { e.preventDefault(); act[0] = true; actEl.classList.add('on'); });
    for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) bombEl.addEventListener(n, () => { down[0].delete('touch'); bombEl.classList.remove('on'); });
    for (const n of ['pointerup', 'pointercancel', 'pointerleave']) actEl.addEventListener(n, () => actEl.classList.remove('on'));
    for (const el of [pad, bombEl, actEl]) el.addEventListener('contextmenu', e => e.preventDefault());
  }
  /* 1こま分の操作を、プレイヤーに渡す */
  function apply(p, k) {
    p.dirs = two ? held[k].slice(0, 2) : (touch.length ? touch : held[0].length ? held[0] : held[1]).slice(0, 2);
    if (drop[k]) { p.drop = true; drop[k] = false; }
    if (act[k]) { p.act = true; act[k] = false; }
    p.hold = down[k].size > 0;
  }
  MB.input = { key, clear, setup, apply, set two(v) { two = v; clear(); } };
})(window);
