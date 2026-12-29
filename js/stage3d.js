/* ステージごとの床・箱・柱と、仕掛け(帯・氷・ワープ床・屋根)の絵。使うステージの分だけ、はじめて使うときに作る。 */
(function (g) {
  'use strict';
  const MB = g.MB = g.MB || {}, R = MB.rules, { W, H, DIRS, idx } = R, N = W * H, CX = (W - 1) / 2, CZ = (H - 1) / 2;
  const PADS = ['#e0483e', '#3f7be0', '#f2bd2c', '#3fae5a', '#f7f4ff']; // ワープ床の色(R.STAGES の順)

  function picture(THREE, size, draw) { const c = document.createElement('canvas'); c.width = c.height = size; draw(c.getContext('2d'), size); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; }

  /** own: GLB に差し替えた箱や柱 { soft, pillar } */
  function create(THREE, stage, id, own, makeHot) {
    const M = MB.models, P = M.THEME[id], map = R.stageOf(id), L = R.layout(map), { Part } = MB.characters.kit(THREE), group = new THREE.Group(); stage.add(group);
    const matte = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }), quad = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    const ground = new Part(); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) ground.add(quad, P.floor[(x + y) % 2 ? 0 : 1], [x, 0, y]);
    const floor = ground.mesh(map.ice ? new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.28 }) : matte); floor.castShadow = false; floor.receiveShadow = true; group.add(floor);
    const rim = new Part(), T = 0.5, rh = 0.44, q = (w, d, x, z) => { rim.add(M.box(THREE, w, rh, d, 0.08), P.rim[0], [x, rh / 2 - 0.12, z]); rim.add(M.box(THREE, w - 0.14, 0.1, d - 0.14, 0.04), P.rim[1], [x, rh - 0.1, z]); };
    q(W + 2 * T, T, CX, -0.5 - T / 2); q(W + 2 * T, T, CX, H - 0.5 + T / 2); q(T, H + 0.1, -0.5 - T / 2, CZ); q(T, H + 0.1, W - 0.5 + T / 2, CZ);
    const tray = rim.mesh(matte); tray.receiveShadow = true; group.add(tray);
    const made = M.blocks(THREE, id), soft = own.soft || made.soft, pillar = own.pillar || made.pillar;
    const B = { soft: new M.Batch(THREE, group, soft, N, 'both'), pillar: new M.Batch(THREE, group, pillar, 40, 'both'), hot: makeHot(group, soft) };
    const moves = [];

    if (map.ice) { // 氷のつや
      const r = R.rng(4), s = new Part(), bar = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
      for (let i = 0; i < N; i++) if (r() < 0.45) { const x = i % W, z = Math.floor(i / W), a = -0.2 + r() * 0.4, b = -0.15 + r() * 0.3, l = 0.25 + r() * 0.2; for (const [o, w] of [[0, 0.05], [0.1, 0.025]]) s.add(bar, 0xffffff, [x + a + o, 0.006, z + b + o * 0.6], [0, 0.95, 0], [l * (o ? 0.6 : 1), 1, w]); }
      const shine = s.mesh(new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.75, depthWrite: false })); shine.castShadow = false; group.add(shine);
    }
    if (L.belt) {
      const tex = picture(THREE, 128, (x, n) => { x.fillStyle = '#474d57'; x.fillRect(0, 0, n, n); x.fillStyle = '#5a616d'; for (let k = 0; k < 4; k++) x.fillRect(k * 32, 0, 4, n); x.strokeStyle = '#f2bd2c'; x.lineWidth = 15; x.lineJoin = 'miter'; x.beginPath(); x.moveTo(44, 30); x.lineTo(80, 64); x.lineTo(44, 98); x.stroke(); });
      tex.wrapS = THREE.RepeatWrapping; const m = new M.Batch(THREE, group, [{ geometry: new THREE.PlaneGeometry(1, 0.9).rotateX(-Math.PI / 2), material: new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9 }) }], N, false); m.list[0].receiveShadow = true;
      m.begin(); for (let i = 0; i < N; i++) if (L.belt[i] >= 0) m.put(i % W, 0.012, Math.floor(i / W), 1, [0, Math.PI, -Math.PI / 2, Math.PI / 2][L.belt[i]]); m.end();
      moves.push(dt => { tex.offset.x = (tex.offset.x - dt * R.C.beltSpeed) % 1; });
    }
    if (L.pads) {
      const swirl = picture(THREE, 128, x => { x.translate(64, 64); x.fillStyle = '#fff'; x.beginPath(); x.arc(0, 0, 64, 0, 7); x.fill(); x.strokeStyle = 'rgba(20,14,40,.5)'; x.lineWidth = 9; for (let k = 0; k < 3; k++) { x.rotate(Math.PI * 2 / 3); x.beginPath(); for (let a = 0; a <= 1; a += 0.05) x.lineTo(Math.cos(a * 3.4) * a * 62, Math.sin(a * 3.4) * a * 62); x.stroke(); } });
      map.pads.forEach(([x, z], k) => {
        const add = (geo, color, y, tex) => { const m = new THREE.Mesh(geo.rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color, map: tex || null })); m.position.set(x, y, z); group.add(m); return m; };
        add(new THREE.CircleGeometry(0.47, 40), 0x2c2342, 0.008); add(new THREE.RingGeometry(0.33, 0.44, 40), PADS[k], 0.014); const mid = add(new THREE.CircleGeometry(0.28, 32), PADS[(k + 1) % PADS.length], 0.014, swirl); moves.push(dt => { mid.rotation.y -= dt * 2.4; });
      });
    }
    if (L.roof) { // 屋根。入口の見える所にだけ、暗いアーチを付ける
      const p = new Part(), arch = new THREE.Shape(); arch.moveTo(-0.3, 0); arch.lineTo(-0.3, 0.42); arch.absarc(0, 0.42, 0.3, Math.PI, 0, true); arch.lineTo(0.3, 0); const hole = new THREE.ShapeGeometry(arch, 10), on = (x, y) => R.inside(x, y) && L.roof[idx(x, y)];
      for (let i = 0; i < N; i++) if (L.roof[i]) {
        const x = i % W, z = Math.floor(i / W), wide = on(x - 1, z) || on(x + 1, z);
        p.add(M.box(THREE, 1.0, 0.92, 1.0, 0.03), 0x8d6a45, [x, 0.46, z]); p.add(M.box(THREE, wide ? 1.02 : 1.08, 0.16, wide ? 1.08 : 1.02, 0.05), 0x5f9a48, [x, 0.93, z]); p.add(M.box(THREE, 0.5, 0.06, 0.5, 0.03), 0x74b25a, [x, 1.0, z]);
        for (const s of [-1, 1]) if (!(wide ? on(x + s, z) : on(x, z + s))) p.add(M.box(THREE, wide ? 0.2 : 1.12, 1.1, wide ? 1.12 : 0.2, 0.05), 0xb9b4a4, wide ? [x + s * 0.44, 0.55, z] : [x, 0.55, z + s * 0.44]); // 両はしの石のふち
        for (const [dx, dz] of DIRS) if (R.inside(x + dx, z + dz) && !on(x + dx, z + dz) && !((x + dx) % 2 && (z + dz) % 2)) p.add(hole, 0x1d1a22, [x + dx * 0.565, 0, z + dz * 0.565], [0, dx ? dx * Math.PI / 2 : dz > 0 ? 0 : Math.PI, 0]);
      }
      const m = p.mesh(matte); m.receiveShadow = true; group.add(m);
    }
    return { id, group, B, back: P.back, move: dt => moves.forEach(f => f(dt)),
      /** 屋根のかぶりぐあい。0: 外  1: 中  2: すっかり隠れた */
      cover(x, z) { if (!L.roof) return 0; let k = 0; for (let y = Math.round(z) - 1; y <= Math.round(z) + 1; y++) for (let c = Math.round(x) - 1; c <= Math.round(x) + 1; c++) if (R.inside(c, y) && L.roof[idx(c, y)]) { const d = Math.max(Math.abs(x - c), Math.abs(z - y)); k = Math.max(k, d < 0.36 ? 2 : Math.min(1, Math.max(0, (0.98 - d) / 0.42))); } return k; },
      roof: i => !!(L.roof && L.roof[i]) };
  }

  /** えらぶ画面に出す、上から見た小さな絵 */
  function thumb(id) {
    const c = document.createElement('canvas'), x = c.getContext('2d'), S = 12, hex = n => typeof n === 'string' ? n : '#' + n.toString(16).padStart(6, '0'); c.width = W * S; c.height = H * S;
    const cell = (i, col, k = 0) => { x.fillStyle = hex(col); x.fillRect(i % W * S + k, Math.floor(i / W) * S + k, S - 2 * k, S - 2 * k); };
    if (id === 'random') { R.STAGES.forEach((m, k) => { const t = thumb(m.id), w = c.width / 3, h = c.height / 2; x.drawImage(t, k % 3 * w, Math.floor(k / 3) * h, w, h); }); x.fillStyle = 'rgba(23,35,63,.45)'; x.fillRect(0, 0, c.width, c.height); x.fillStyle = '#ffd23c'; x.strokeStyle = '#17233f'; x.lineWidth = 16; x.lineJoin = 'round'; x.font = '400 104px MrTitle, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.strokeText('?', c.width / 2, c.height / 2 + 6); x.fillText('?', c.width / 2, c.height / 2 + 6); return c; }
    const P = MB.models.THEME[id], m = R.stageOf(id), s = R.create({ count: 2, seed: 8, map: id });
    for (let i = 0; i < N; i++) {
      cell(i, P.floor[(i % W + Math.floor(i / W)) % 2 ? 0 : 1]); if (s.tiles[i] === R.PILLAR) cell(i, P.stone[0]); else if (s.tiles[i] === R.SOFT) cell(i, P.box[1], 1);
      if (s.belt && s.belt[i] >= 0) { cell(i, '#474d57'); const [dx, dy] = DIRS[s.belt[i]], a = i % W * S + 6, b = Math.floor(i / W) * S + 6; x.fillStyle = '#f2bd2c'; x.beginPath(); x.moveTo(a + dx * 4, b + dy * 4); x.lineTo(a - dx * 3 + dy * 4, b - dy * 3 + dx * 4); x.lineTo(a - dx * 3 - dy * 4, b - dy * 3 - dx * 4); x.fill(); }
      if (s.roof && s.roof[i]) cell(i, '#5f9a48');
    }
    (m.pads || []).forEach(([a, b], k) => { x.fillStyle = '#2c2342'; x.beginPath(); x.arc(a * S + 6, b * S + 6, 9, 0, 7); x.fill(); x.fillStyle = PADS[k]; x.beginPath(); x.arc(a * S + 6, b * S + 6, 6.5, 0, 7); x.fill(); }); return c;
  }
  MB.stage3d = { create, thumb };
})(window);
