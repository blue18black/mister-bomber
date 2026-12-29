/* 爆弾・ブロック・アイテム・床の形。どれも「形と材料の組」の並びで返し、同じ物はまとめて描く。GLB も同じ並びに直す。 */
(function (g) {
  'use strict';
  const MB = g.MB = g.MB || {};

  // 角を丸めた箱。面の数を少なくして、まるみは法線で見せる
  function box(THREE, w, h, d, r) {
    const geo = new THREE.BoxGeometry(w, h, d, 3, 3, 3), P = geo.attributes.position, N = geo.attributes.normal, half = [w / 2, h / 2, d / 2];
    for (let k = 0; k < P.count; k++) {
      const p = [P.getX(k), P.getY(k), P.getZ(k)], q = p.map((v, a) => { const u = Math.round((v / half[a] + 1) * 1.5); return [-half[a], -half[a] + r, half[a] - r, half[a]][u]; });
      const core = q.map((v, a) => Math.max(-half[a] + r, Math.min(half[a] - r, v))), n = new THREE.Vector3(q[0] - core[0], q[1] - core[1], q[2] - core[2]).normalize();
      P.setXYZ(k, core[0] + n.x * r, core[1] + n.y * r, core[2] + n.z * r); N.setXYZ(k, n.x, n.y, n.z);
    }
    return geo;
  }

  function shapes(THREE) {
    const S = (f) => { const s = new THREE.Shape(); f(s); return s; };
    return {
      flame: S(s => { s.moveTo(0, -0.2); s.bezierCurveTo(0.2, -0.2, 0.24, 0.0, 0.13, 0.1); s.bezierCurveTo(0.12, 0.05, 0.09, 0.03, 0.07, 0.05); s.bezierCurveTo(0.1, 0.16, 0.02, 0.22, -0.03, 0.25); s.bezierCurveTo(-0.01, 0.14, -0.07, 0.1, -0.12, 0.04); s.bezierCurveTo(-0.24, -0.08, -0.17, -0.2, 0, -0.2); }),
      core: S(s => { s.moveTo(0, -0.17); s.bezierCurveTo(0.1, -0.17, 0.1, -0.04, 0.01, 0.05); s.bezierCurveTo(-0.01, 0, -0.09, -0.02, -0.09, -0.09); s.bezierCurveTo(-0.09, -0.15, -0.05, -0.17, 0, -0.17); }),
      shoe: S(s => { s.moveTo(-0.16, 0.17); s.lineTo(0.0, 0.17); s.bezierCurveTo(0.01, 0.06, 0.06, 0.03, 0.14, 0.01); s.bezierCurveTo(0.23, -0.01, 0.24, -0.07, 0.23, -0.1); s.lineTo(-0.17, -0.1); s.bezierCurveTo(-0.19, 0, -0.18, 0.08, -0.16, 0.17); })
    };
  }

  /* ステージごとの色。floor: 床の2色  rim: まわりのわく  box: 箱  stone: 柱  back: 画面の背景 */
  const THEME = {
    basic: { floor: [0xc9c4a8, 0xd6d1b7], rim: [0x8a5a3a, 0xa87349], box: [0xa9713f, 0xc98f55, 0xb98049], stone: [0x6f7f94, 0x8e9db0], back: '#7f9c9b' },
    belt: { floor: [0xa3a9ae, 0xb1b7bc], rim: [0x4a5260, 0x6b7584], box: [0xc06a28, 0xe39a45, 0xd08334], stone: [0x4f6a86, 0x7391ad], back: '#6d7a88' },
    ice: { floor: [0xc2e2f0, 0xd8eff8], rim: [0x5c93b8, 0x93c6e0], box: [0x8a6a58, 0xf2f8fb, 0xcfe3ec], stone: [0x68a6cc, 0xa8d9ef], back: '#6fa3bf' },
    warp: { floor: [0xaea3c4, 0xbcb2d0], rim: [0x46385f, 0x68568a], box: [0x9a6d45, 0xc4966a, 0xae7f55], stone: [0x64558a, 0x8b7ab2], back: '#5f5679' },
    tunnel: { floor: [0x9dc277, 0xacce87], rim: [0x6b4f33, 0x8f6c47], box: [0xa9713f, 0xd19a5e, 0xb98049], stone: [0x7c8578, 0xa0a99a], back: '#6d9267' },
    duel: { floor: [0xdcb67f, 0xe6c492], rim: [0x74302a, 0x9c4a3c], box: [0xa9713f, 0xc98f55, 0xb98049], stone: [0xa24f3d, 0xc9745b], back: '#a4705a' }
  };
  /* 箱と柱。形は同じで、色だけがステージごとに違う */
  function blocks(THREE, id) {
    const { Part } = MB.characters.kit(THREE), P = THEME[id], B = (w, h, d, r) => box(THREE, w, h, d, r), mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75 }), done = p => [{ geometry: p.mesh(mat).geometry, material: mat }];
    const soft = new Part(); // 木の箱
    soft.add(B(0.88, 0.78, 0.88, 0.05), P.box[0], [0, 0.39, 0]);
    for (const s of [-1, 1]) {
      soft.add(B(0.94, 0.12, 0.15, 0.03), P.box[1], [0, 0.76, s * 0.39]);
      soft.add(B(0.15, 0.12, 0.66, 0.03), P.box[1], [s * 0.39, 0.757, 0]);
      soft.add(B(0.14, 0.66, 0.07, 0.025), P.box[1], [s * 0.39, 0.37, 0.44]);
    }
    soft.add(B(0.68, 0.12, 0.05, 0.02), P.box[1], [0, 0.38, 0.445], [0, 0, 0.62]);
    soft.add(B(0.94, 0.12, 0.07, 0.025), P.box[2], [0, 0.07, 0.44]);

    const pillar = new Part(); // 石の柱
    pillar.add(B(0.96, 0.7, 0.96, 0.07), P.stone[0], [0, 0.35, 0]);
    pillar.add(B(0.84, 0.22, 0.84, 0.07), P.stone[1], [0, 0.76, 0]);
    return { soft: done(soft), pillar: done(pillar) };
  }

  function build(THREE) {
    const { Part } = MB.characters.kit(THREE), sh = shapes(THREE);
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75 });
    const done = p => [{ geometry: p.mesh(mat).geometry, material: mat }];
    const B = (w, h, d, r) => box(THREE, w, h, d, r);
    const flat = (shape, depth) => new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelSize: 0.008, bevelThickness: 0.012, bevelSegments: 2, curveSegments: 8 });

    const bomb = new Part();
    bomb.ball(0.37, 0x2a2d38, [0, 0.39, 0]);
    bomb.lathe([[0, 0], [0.12, 0], [0.125, 0.02], [0.125, 0.08], [0.105, 0.1], [0, 0.1]], 0xd9b45a, [0.09, 0.71, 0], [0, 0, -0.26], null, 18);
    const fuse = new THREE.CatmullRomCurve3([[0.11, 0.78, 0], [0.14, 0.87, 0], [0.21, 0.93, 0.01], [0.29, 0.93, 0.02]].map(p => new THREE.Vector3(...p)));
    bomb.add(new THREE.TubeGeometry(fuse, 10, 0.026, 7), 0xe9dcc0);

    const wall = new Part(); // 落ちてくる鉄の壁
    wall.add(B(0.98, 0.92, 0.98, 0.05), 0x4a4f5e, [0, 0.46, 0]);
    wall.add(B(0.7, 0.08, 0.7, 0.04), 0x5f6576, [0, 0.94, 0]);
    for (const x of [-1, 1]) for (const z of [-1, 1]) wall.add(new THREE.CylinderGeometry(0.035, 0.05, 0.04, 8), 0x8b91a1, [x * 0.41, 0.93, z * 0.41]);

    const item = (color, draw) => {
      const p = new Part(), tilt = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2 + 0.62, 0, 0));
      const at = (x, y, z) => { const v = new THREE.Vector3(x, y, z).applyQuaternion(tilt); return [v.x, v.y + 0.34, v.z]; };
      p.add(B(0.78, 0.78, 0.12, 0.05), 0xf7f1e3, at(0, 0, 0), tilt);
      p.add(B(0.68, 0.68, 0.06, 0.03), color, at(0, 0, 0.05), tilt);
      draw(p, at, tilt); return done(p);
    };
    const shoe = (p, at, q, x, y, k) => {
      p.add(flat(sh.shoe, 0.05), 0xffffff, at(x, y, 0.08), q, [k, k, 1]);
      p.add(B(0.42, 0.05, 0.07, 0.02), 0x2a2d38, at(x + 0.03 * k, y - 0.125 * k, 0.11), q, [k, k, 1]);
    };
    const items = {
      itemBomb: item(0x3b6fc0, (p, at, q) => { p.ball([0.185, 0.185, 0.09], 0x23262f, at(-0.02, -0.04, 0.1), q); p.add(B(0.1, 0.07, 0.07, 0.015), 0xd9b45a, at(0.105, 0.125, 0.11), new THREE.Quaternion().copy(q).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, -0.7)))); p.ball([0.05, 0.05, 0.03], 0xffc93c, at(0.2, 0.22, 0.12), q); p.ball([0.035, 0.05, 0.01], 0xffffff, at(-0.09, 0.03, 0.18), q); }),
      itemFire: item(0xf3d9a4, (p, at, q) => { p.add(flat(sh.flame, 0.05), 0xd8432f, at(0, -0.03, 0.08), q, [1.15, 1.15, 1]); p.add(flat(sh.core, 0.05), 0xffc93c, at(0, -0.05, 0.12), q, [1.15, 1.15, 1]); }),
      itemSpeed: item(0x2f9b8a, (p, at, q) => { shoe(p, at, q, 0.07, 0.0, 1); for (const [y, w] of [[0.12, 0.13], [0.02, 0.17], [-0.08, 0.12]]) p.add(B(w, 0.035, 0.05, 0.012), 0xffffff, at(-0.22, y, 0.1), q); }),
      itemKick: item(0xc95a86, (p, at, q) => { shoe(p, at, q, -0.1, 0.05, 0.8); p.ball([0.105, 0.105, 0.07], 0x23262f, at(0.18, -0.16, 0.11), q); p.ball([0.02, 0.028, 0.01], 0xffffff, at(0.145, -0.12, 0.175), q); }),
      // パンチ: 赤いグローブ  グローブ: 白い手袋  フルファイア: 金色の炎  ドクロ
      itemPunch: item(0xe0a83a, (p, at, q) => { p.ball([0.17, 0.155, 0.09], 0xd23c34, at(0.02, 0.07, 0.11), q); p.ball([0.065, 0.1, 0.07], 0xb52f2a, at(-0.12, 0.0, 0.15), q); p.add(B(0.2, 0.14, 0.12, 0.03), 0xd23c34, at(0.03, -0.09, 0.1), q); p.add(B(0.24, 0.09, 0.14, 0.03), 0xffffff, at(0.03, -0.19, 0.1), q); }),
      itemGlove: item(0x3f7fae, (p, at, q) => { p.ball([0.125, 0.125, 0.06], 0xffffff, at(0.02, -0.04, 0.11), q); [[-0.075, 0.13], [-0.01, 0.17], [0.055, 0.165], [0.115, 0.12]].forEach(([x, y]) => p.ball([0.036, 0.1, 0.045], 0xffffff, at(x + 0.01, y, 0.11), q)); p.ball([0.1, 0.04, 0.045], 0xffffff, at(-0.12, -0.02, 0.12), q); p.add(B(0.2, 0.08, 0.11, 0.03), 0xd9b45a, at(0.02, -0.19, 0.1), q); }),
      itemFull: item(0xc23b3b, (p, at, q) => { p.add(flat(sh.flame, 0.05), 0xffc93c, at(0, -0.03, 0.08), q, [1.35, 1.3, 1]); p.add(flat(sh.core, 0.05), 0xfff3c4, at(0, -0.06, 0.12), q, [1.35, 1.3, 1]); }),
      itemSkull: item(0x5a4a78, (p, at, q) => { p.ball([0.2, 0.175, 0.08], 0xffffff, at(0, 0.05, 0.1), q); p.add(B(0.2, 0.14, 0.11, 0.03), 0xffffff, at(0, -0.12, 0.1), q); for (const s of [-1, 1]) { p.ball([0.055, 0.06, 0.03], 0x2a2340, at(s * 0.08, 0.03, 0.17), q); p.add(B(0.018, 0.09, 0.03, 0.006), 0x2a2340, at(s * 0.035, -0.15, 0.15), q); } p.ball([0.022, 0.03, 0.02], 0x2a2340, at(0, -0.055, 0.175), q); })
    };
    return Object.assign({ bomb: done(bomb), wall: done(wall) }, blocks(THREE, 'basic'), items);
  }

  /* 同じ物をまとめて描く入れ物。begin → put を何回か → end */
  class Batch {
    constructor(THREE, scene, parts, max, shadow) {
      this.list = parts.map(p => {
        const m = new THREE.InstancedMesh(p.geometry, p.material, max);
        m.castShadow = shadow !== false; m.receiveShadow = shadow === 'both'; m.frustumCulled = false; m.count = 0; scene.add(m); return m;
      });
      this.max = max; this.n = 0; this.o = new THREE.Object3D(); this.col = new THREE.Color();
    }
    begin() { this.n = 0; }
    put(x, y, z, s, ry, color) {
      if (this.n >= this.max) return;
      const o = this.o; o.position.set(x, y, z);
      if (Array.isArray(s)) o.scale.set(...s); else o.scale.setScalar(s == null ? 1 : s);
      if (Array.isArray(ry)) o.rotation.set(...ry); else o.rotation.set(0, ry || 0, 0);
      o.updateMatrix();
      for (const m of this.list) { m.setMatrixAt(this.n, o.matrix); if (color) m.setColorAt(this.n, color.isColor ? color : this.col.set(color)); }
      this.n++;
    }
    end() { for (const m of this.list) { m.count = this.n; m.visible = this.n > 0; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; } }
  }

  /* ---- GLB への差し替え ---- */
  async function loader() { const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js'); return new GLTFLoader(); }
  async function loadProp(url) {
    const gltf = await (await loader()).loadAsync(url), out = [];
    gltf.scene.updateMatrixWorld(true);
    gltf.scene.traverse(o => { if (o.isMesh) out.push({ geometry: o.geometry.clone().applyMatrix4(o.matrixWorld), material: o.material }); });
    return out;
  }
  const NAMES = { idle: /idle|stand|wait/i, walk: /walk|run/i, place: /place|put|drop/i, lose: /lose|die|death|down/i, win: /win|cheer|victory|dance/i };
  async function loadCharacter(THREE, id, url) {
    const gltf = await (await loader()).loadAsync(url), model = gltf.scene, root = new THREE.Group();
    model.updateMatrixWorld(true);
    const bb = new THREE.Box3().setFromObject(model), size = bb.getSize(new THREE.Vector3()), k = Math.min(1.5 / size.y, 1.1 / Math.max(size.x, size.z));
    model.scale.multiplyScalar(k); model.position.set(-(bb.min.x + bb.max.x) / 2 * k, -bb.min.y * k, -(bb.min.z + bb.max.z) / 2 * k);
    root.add(model); model.traverse(o => { if (o.isMesh) o.castShadow = true; });
    const mixer = new THREE.AnimationMixer(model), act = {};
    for (const n in NAMES) { const c = gltf.animations.find(a => NAMES[n].test(a.name)); if (c) { act[n] = mixer.clipAction(c); if (n === 'lose' || n === 'place') { act[n].setLoop(THREE.LoopOnce); act[n].clampWhenFinished = true; } } }
    let name = '', now = null;
    const go = n => { const a = act[n] || act.idle; if (a === now) return; if (a) a.reset().fadeIn(0.1).play(); if (now) now.fadeOut(0.1); now = a || null; };
    const ch = { id, root, glb: true, set(n) { if (n !== name) { name = n; go(n); } }, place() { if (act.place) act.place.reset().fadeIn(0.05).play(), setTimeout(() => act.place.fadeOut(0.1), 280); }, update(dt) { mixer.update(dt); } };
    ch.set('idle'); return ch;
  }

  MB.models = { box, build, blocks, THEME, Batch, loadProp, loadCharacter };
})(typeof window !== 'undefined' ? window : globalThis);
