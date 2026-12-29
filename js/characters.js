/* キャラクターの形と動き。three.js の部品をコードで組み立てる(外部モデルなし)。
   単位: 1マス = 1。足の裏が y=0、正面は +z。
   骨組み: root > pelvis > (legL, legR, torso > (head > eyes, armL, armR)) */
(function (g) {
  'use strict';
  const MB = g.MB = g.MB || {};

  // 体の寸法。動きの計算と、めりこみの検査でも同じ数字を使う
  const D = {
    hipY: 0.30, hipX: 0.125, legLen: 0.215, legR: 0.078,
    shoulderX: 0.20, shoulderY: 0.27, armLen: 0.315, armR: 0.062, handR: 0.088, armRest: 0.62,
    headY: 0.70, head: [0.475, 0.425, 0.44],
    // 胴の輪郭 [半径, 腰からの高さ]
    body: [[0, -0.075], [0.13, -0.07], [0.215, -0.03], [0.247, 0.04], [0.24, 0.12], [0.212, 0.20], [0.17, 0.28], [0.12, 0.34], [0, 0.36]]
  };

  const INFO = [
    { id: 'mister', name: 'ミスター', color: 0x2f62b8 },
    { id: 'mimi', name: 'ミミ', color: 0xe0607e },
    { id: 'gantetsu', name: 'ガンテツ', color: 0xf0ae22 },
    { id: 'zaur', name: 'ザウル', color: 0x3f9a55 }
  ];

  function kit(THREE) {
    const V = (x, y, z) => new THREE.Vector3(x, y, z);
    /* いくつもの形を、頂点の色つきで1つにまとめる(描く回数を減らすため) */
    class Part {
      constructor() { this.p = []; this.n = []; this.c = []; this.i = []; }
      add(geo, color, pos, rot, scale) {
        const m = new THREE.Matrix4().compose(
          V(...(pos || [0, 0, 0])),
          rot && rot.isQuaternion ? rot : new THREE.Quaternion().setFromEuler(new THREE.Euler(...(rot || [0, 0, 0]))),
          V(...(scale || [1, 1, 1])));
        geo = geo.clone().applyMatrix4(m);
        const col = new THREE.Color(color), base = this.p.length / 3;
        const P = geo.attributes.position, N = geo.attributes.normal;
        for (let k = 0; k < P.count; k++) {
          this.p.push(P.getX(k), P.getY(k), P.getZ(k));
          this.n.push(N.getX(k), N.getY(k), N.getZ(k));
          this.c.push(col.r, col.g, col.b);
        }
        if (geo.index) for (const v of geo.index.array) this.i.push(base + v);
        else for (let k = 0; k < P.count; k++) this.i.push(base + k);
        geo.dispose();
        return this;
      }
      ball(r, color, pos, rot) { const s = Array.isArray(r) ? r : [r, r, r]; return this.add(SPH, color, pos, rot, s); }
      lathe(pts, color, pos, rot, scale, seg) {
        return this.add(new THREE.LatheGeometry(pts.map(a => new THREE.Vector2(a[0], a[1])), seg || 28), color, pos, rot, scale);
      }
      mesh(mat) {
        const b = new THREE.BufferGeometry();
        b.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
        b.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
        b.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
        b.setIndex(this.i);
        const m = new THREE.Mesh(b, mat);
        m.castShadow = true;
        return m;
      }
    }
    const SPH = new THREE.SphereGeometry(1, 28, 20);
    return { Part, V };
  }

  // 折れ線の輪郭をなめらかにする
  function smooth(THREE, pts, n) {
    return new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(Math.max(0, p[0]), p[1], 0)), false, 'centripetal')
      .getPoints(n || 28).map(v => [Math.max(0, v.x), v.y]);
  }

  /* 頭の表面に部品をのせる位置と向き。yaw: 右が正、pitch: 上が正 */
  function onHead(THREE, yaw, pitch, out) {
    const [a, b, c] = D.head;
    const d = new THREE.Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
    const t = 1 / Math.hypot(d.x / a, d.y / b, d.z / c);
    const p = d.multiplyScalar(t);
    const n = new THREE.Vector3(p.x / (a * a), p.y / (b * b), p.z / (c * c)).normalize();
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), n);
    p.addScaledVector(n, out || 0);
    return { pos: [p.x, p.y, p.z], q };
  }

  /* ---- 4人それぞれの見た目 ---- */
  const LOOK = {
    mister: {
      skin: 0xf3cfa8, cloth: 0x2f62b8, arm: 0x2f62b8, hand: 0xf6f2ea, leg: 0x26324d, shoe: 0x2b221d,
      head(T, h) {
        const navy = 0x243a68;
        // 後ろ髪
        hair(T, h, 0x5b3a26, 1.5);
        // シルクハット
        const hat = [[0, 0.02], [0.44, 0.015], [0.475, 0.045], [0.465, 0.07], [0.30, 0.062], [0.285, 0.09], [0.277, 0.20], [0.30, 0.375], [0.292, 0.40], [0, 0.405]];
        h.lathe(hat, navy, [0, 0.265, -0.03], [-0.1, 0, 0]);
        h.lathe([[0.294, 0.068], [0.296, 0.075], [0.288, 0.15], [0.276, 0.155]], 0xd9b45a, [0, 0.265, -0.03], [-0.1, 0, 0]);
        smile(T, h, -0.3, 0.075, 0x7a3b2a);
        nose(T, h, 0xe8b58c, -0.12, 0.05);
      },
      body(T, b) {
        // シャツの胸もと、ちょうネクタイ、ボタン
        b.ball([0.10, 0.13, 0.05], 0xf6f2ea, [0, 0.15, 0.193], [-0.18, 0, 0]);
        for (const s of [-1, 1]) b.ball([0.052, 0.036, 0.024], 0xc23b3b, [s * 0.047, 0.232, 0.222], [0, 0, s * 0.25]);
        b.ball(0.022, 0xa82f2f, [0, 0.232, 0.232]);
        b.ball([0.016, 0.016, 0.01], 0xd9b45a, [0, 0.14, 0.243]);
        b.ball([0.016, 0.016, 0.01], 0xd9b45a, [0, 0.08, 0.243]);
      }
    },
    mimi: {
      skin: 0xfaf3ec, cloth: 0xe0607e, arm: 0xfaf3ec, hand: 0xfaf3ec, leg: 0xfaf3ec, shoe: 0xe0607e,
      head(T, h) {
        // 長い耳(根もとは頭の中)。片方だけ少し外へ
        for (const [s, tilt] of [[-1, 0.16], [1, 0.34]]) {
          const q = new T.Euler(-0.1, 0, -s * tilt);
          const dir = new T.Vector3(0, 1, 0).applyEuler(q), nz = new T.Vector3(0, 0, 1).applyEuler(q);
          const at = (d, f) => [s * 0.17 + dir.x * d + nz.x * f, 0.30 + dir.y * d + nz.y * f, -0.02 + dir.z * d + nz.z * f];
          h.ball([0.105, 0.33, 0.062], 0xfaf3ec, at(0.25, 0), [q.x, q.y, q.z]);
          h.ball([0.062, 0.25, 0.03], 0xf0a3b2, at(0.27, 0.042), [q.x, q.y, q.z]);
        }
        // 口もと、鼻、ほお
        for (const s of [-1, 1]) {
          const m = onHead(T, s * 0.11, -0.24, -0.012); h.ball([0.068, 0.055, 0.05], 0xffffff, m.pos, m.q);
          const c = onHead(T, s * 0.62, -0.2, -0.004); h.ball([0.062, 0.042, 0.012], 0xf6b3bd, c.pos, c.q);
        }
        nose(T, h, 0xe0607e, -0.13, 0.032);
      },
      body(T, b) {
        // えり、胸のボタン、まるいしっぽ
        b.lathe([[0.20, 0.19], [0.226, 0.195], [0.222, 0.225], [0.185, 0.25]], 0xfff6ee);
        b.ball([0.02, 0.02, 0.012], 0xfff6ee, [0, 0.12, 0.24]);
        b.ball([0.02, 0.02, 0.012], 0xfff6ee, [0, 0.05, 0.247]);
        b.ball(0.085, 0xffffff, [0, 0.02, -0.285]);
      }
    },
    gantetsu: {
      skin: 0xd99a68, cloth: 0xf0ae22, arm: 0x5a6470, hand: 0xd99a68, leg: 0xf0ae22, shoe: 0x6b4327,
      head(T, h) {
        // 後ろ髪、ヘルメット(つば・真ん中のすじ・ライト)
        hair(T, h, 0x33291f, 1.42);
        h.lathe(smooth(T, [[0.40, 0.0], [0.535, 0.012], [0.54, 0.035], [0.502, 0.06], [0.47, 0.17], [0.36, 0.30], [0.2, 0.365], [0, 0.385]]), 0xf0ae22, [0, 0.115, -0.01], [-0.12, 0, 0]);
        h.add(new T.TorusGeometry(0.375, 0.05, 10, 24, Math.PI), 0xd8921a, [0, 0.145, -0.015], new T.Quaternion().setFromEuler(new T.Euler(-0.12, 0, 0)).multiply(new T.Quaternion().setFromEuler(new T.Euler(0, Math.PI / 2, 0))), [1.17, 0.985, 1]);
        h.lathe([[0, 0], [0.095, 0], [0.095, 0.075], [0.075, 0.09], [0, 0.09]], 0x4a525c, [0, 0.325, 0.375], [Math.PI / 2 - 0.3, 0, 0], null, 20);
        h.ball([0.074, 0.074, 0.03], 0xfff3c4, [0, 0.352, 0.461], [-0.3, 0, 0]);
        // 太いまゆ、だんご鼻、口
        for (const s of [-1, 1]) { const e = onHead(T, s * 0.34, 0.225, 0.006); h.ball([0.082, 0.026, 0.024], 0x33291f, e.pos, e.q.clone().multiply(new T.Quaternion().setFromEuler(new T.Euler(0, 0, -s * 0.12)))); }
        smile(T, h, -0.32, 0.085, 0x5a2a1c);
        nose(T, h, 0xc07f50, -0.12, 0.066);
      },
      body(T, b) {
        // 作業着の肩ひもと、胸のポケット
        b.lathe([[0.222, 0.185], [0.216, 0.205], [0.176, 0.285], [0.125, 0.345], [0, 0.365]], 0x5a6470);
        for (const s of [-1, 1]) {
          b.ball([0.032, 0.10, 0.03], 0xf0ae22, [s * 0.105, 0.225, 0.165], [-0.42, 0, 0]);
          b.ball([0.032, 0.10, 0.03], 0xf0ae22, [s * 0.105, 0.225, -0.165], [0.42, 0, 0]);
          b.ball([0.022, 0.022, 0.014], 0x4a525c, [s * 0.105, 0.17, 0.207]);
        }
        b.ball([0.085, 0.052, 0.022], 0xd8921a, [0, 0.085, 0.233]);
      }
    },
    zaur: {
      skin: 0x5cb56a, cloth: 0x3f9a55, arm: 0x5cb56a, hand: 0x5cb56a, leg: 0x5cb56a, shoe: 0x2f7a43,
      head(T, h) {
        // つき出た口もと、鼻のあな、口の線
        h.ball([0.265, 0.165, 0.20], 0xd6e8a8, [0, -0.135, 0.355]);
        for (const s of [-1, 1]) h.ball([0.018, 0.024, 0.014], 0x2c5a38, [s * 0.075, -0.045, 0.526], [-0.5, 0, 0]);
        const lip = [];
        for (let k = 0; k <= 14; k++) {
          const a = (k / 7 - 1) * 0.95, e = -0.42 + 0.3 * a * a; // 口もとの丸みにそった線
          lip.push(new T.Vector3(0.267 * Math.sin(a) * Math.cos(e), -0.135 + 0.166 * Math.sin(e), 0.355 + 0.201 * Math.cos(a) * Math.cos(e)));
        }
        h.add(new T.TubeGeometry(new T.CatmullRomCurve3(lip), 28, 0.0095, 8), 0x4f7a45);
        // 目の上のふくらみ
        for (const s of [-1, 1]) h.ball([0.12, 0.105, 0.11], 0x5cb56a, [s * 0.2, 0.25, 0.27]);
        // 頭のてっぺんから後ろへ続くトゲ
        for (const [a, r] of [[1.25, 0.105], [1.85, 0.125], [2.45, 0.115], [3.0, 0.09]]) spike(T, h, a, r);
      },
      body(T, b) {
        // おなかと、しっぽ(背中から、だんだん細く)
        b.ball([0.165, 0.17, 0.06], 0xd6e8a8, [0, 0.085, 0.198], [-0.06, 0, 0]);
        taper(T, b, [[0, 0.07, -0.12], [0, 0.06, -0.24], [0, 0.08, -0.36], [0, 0.15, -0.47]], 0.15, 0.04, 0x5cb56a);
        for (const [z, y, r] of [[-0.285, 0.165, 0.06], [-0.385, 0.158, 0.046]]) b.add(new T.ConeGeometry(r, r * 1.7, 12), 0xef8a3c, [0, y + r * 0.45, z], [-0.35, 0, 0], [0.55, 1, 1]);
      }
    }
  };

  function nose(T, h, color, pitch, r) { const n = onHead(T, 0, pitch, 0); h.ball([r * 1.1, r * 0.9, r], color, n.pos, n.q); }
  // にっこりした口。頭の表面にそって曲げる
  function smile(T, h, pitch, w, color) {
    const pts = [];
    for (let k = 0; k <= 12; k++) { const u = k / 6 - 1; pts.push(new T.Vector3(...onHead(T, u * w * 2.1, pitch + 0.085 * u * u, 0.001).pos)); }
    h.add(new T.TubeGeometry(new T.CatmullRomCurve3(pts), 20, 0.0095, 8), color);
    for (const p of [pts[0], pts[12]]) h.ball(0.0095, color, [p.x, p.y, p.z]);
  }
  // 後ろ髪。頭より少しだけ大きい、おわん形。ふちに向かって薄くする
  function hair(T, h, color, spread) {
    const g = new T.SphereGeometry(1, 40, 24, 0, Math.PI * 2, 0, spread), P = g.attributes.position;
    g.rotateX(-Math.PI / 2 - 0.12);
    for (let k = 0; k < P.count; k++) {
      const edge = Math.floor(k / 41) / 24, s = 1.006 + 0.026 * Math.min(1, (1 - edge) * 6);
      P.setXYZ(k, P.getX(k) * D.head[0] * s, P.getY(k) * D.head[1] * s, P.getZ(k) * D.head[2] * s);
    }
    g.computeVertexNormals();
    h.add(g, color);
  }
  // だんだん細くなる、なめらかな管(しっぽ)
  function taper(T, part, pts, r0, r1, color) {
    const curve = new T.CatmullRomCurve3(pts.map(p => new T.Vector3(...p))), N = 24, M = 18;
    const g = new T.TubeGeometry(curve, N, 1, M), P = g.attributes.position;
    for (let i = 0; i <= N; i++) {
      const c = curve.getPointAt(i / N), r = r0 + (r1 - r0) * i / N;
      for (let j = 0; j <= M; j++) { const k = i * (M + 1) + j; P.setXYZ(k, c.x + (P.getX(k) - c.x) * r, c.y + (P.getY(k) - c.y) * r, c.z + (P.getZ(k) - c.z) * r); }
    }
    g.computeVertexNormals();
    part.add(g, color).ball(r1, color, pts[pts.length - 1]);
  }
  function spike(T, h, a, r) {
    const [, b, c] = D.head, y = Math.sin(a) * b, z = Math.cos(a) * c;
    const n = new T.Vector3(0, y / (b * b), z / (c * c)).normalize();
    const q = new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), n);
    h.add(new T.ConeGeometry(r, r * 1.9, 14), 0xef8a3c, [0, y + n.y * r * 0.6, z + n.z * r * 0.6], q, [0.5, 1, 1]);
  }

  function build(THREE, id) {
    const L = LOOK[id], { Part } = kit(THREE);
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.62, metalness: 0 });
    const G = () => new THREE.Group();
    const root = G(), pelvis = G(), torso = G(), head = G(), eyes = G(), armL = G(), armR = G(), legL = G(), legR = G(), footL = G(), footR = G();
    pelvis.position.y = D.hipY;
    legL.rotation.order = legR.rotation.order = 'YXZ';
    root.add(pelvis); pelvis.add(torso, legL, legR);

    const body = new Part();
    body.lathe(smooth(THREE, D.body), L.cloth);
    L.body(THREE, body);
    torso.add(body.mesh(mat), head, armL, armR);

    head.position.y = D.headY;
    const h = new Part();
    h.ball(D.head, L.skin);
    L.head(THREE, h);
    head.add(h.mesh(mat), eyes);

    // 目。まばたき・目をつぶる動きのため、頭とは別にする
    const zaur = id === 'zaur';
    for (const s of [-1, 1]) {
      const e = new Part(), at = onHead(THREE, s * 0.34, 0.03, 0.0);
      e.ball([0.05, 0.078, 0.022], 0x1f1a1c);
      e.ball([0.016, 0.02, 0.008], 0xffffff, [0.014, 0.032, 0.019]);
      const m = G(), open = e.mesh(mat), c = new Part();
      c.add(new THREE.TorusGeometry(0.048, 0.0115, 8, 18, 2.5), 0x1f1a1c, [0, -0.022, 0.006], [0, 0, (Math.PI - 2.5) / 2]);
      const shut = c.mesh(mat);
      open.castShadow = shut.castShadow = false;
      m.add(open, shut);
      m.position.set(...at.pos); m.quaternion.copy(at.q);
      if (zaur) { m.position.set(s * 0.212, 0.262, 0.366); m.rotation.set(-0.1, s * 0.15, 0); }
      eyes.add(m);
    }

    for (const [arm, s] of [[armL, 1], [armR, -1]]) {
      arm.position.set(s * D.shoulderX, D.shoulderY, 0);
      const a = new Part();
      a.lathe(smooth(THREE, [[0, 0.075], [0.06, 0.05], [0.078, 0], [0.066, -0.12], [D.armR, -0.24], [0.05, -0.29], [0, -0.30]], 20), L.arm, null, null, null, 18);
      a.ball(D.handR, L.hand, [0, -D.armLen, 0]);
      a.ball([0.034, 0.045, 0.034], L.hand, [-s * 0.012, -D.armLen + 0.012, 0.078], [0.5, 0, 0]);
      arm.add(a.mesh(mat));
    }
    for (const [leg, foot, s] of [[legL, footL, 1], [legR, footR, -1]]) {
      leg.position.set(s * D.hipX, 0, 0);
      const l = new Part();
      l.lathe(smooth(THREE, [[0, 0.09], [0.07, 0.06], [0.088, 0], [D.legR, -0.12], [0.072, -0.215], [0, -0.24]], 18), L.leg, null, null, null, 18);
      leg.add(l.mesh(mat), foot);
      foot.position.y = -D.legLen;
      const f = new Part();
      // くつ: 下が平らな、まるい形
      const shoe = new THREE.SphereGeometry(1, 22, 16), P = shoe.attributes.position;
      for (let k = 0; k < P.count; k++) if (P.getY(k) < -0.5) P.setY(k, -0.5);
      shoe.computeVertexNormals();
      f.add(shoe, L.shoe, [0, -0.030, 0.035], null, [0.102, 0.11, 0.148]);
      foot.add(f.mesh(mat));
    }
    return { id, root, mat, bones: { pelvis, torso, head, eyes, armL, armR, legL, legR, footL, footR } };
  }

  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
  const ease = x => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };

  /* 姿勢: すべて「数字の組」で持ち、混ぜてから骨に入れる。だから動きの切りかわりで飛ばない。
     arm: [前後, 外への開き] (前が正)   leg: 前後   lift: 足を持ち上げる量 */
  function pose(name, t, phase) {
    const o = { y: 0, lean: 0, sway: 0, nod: 0, tilt: 0, turn: 0, aLf: 0, aLo: D.armRest, aRf: 0, aRo: D.armRest, lL: 0, lR: 0, upL: 0, upR: 0, sit: 0, eye: 1, smile: 1 };
    if (name === 'idle') {
      const b = Math.sin(t * 2.2);
      o.lean = 0.012 * b; o.aLo += 0.03 * b; o.aRo += 0.03 * b;
      const bl = t % 3.4; if (bl < 0.14) { o.eye = 0; o.smile = -1; }
    } else if (name === 'walk') {
      const s = Math.sin(phase), c = Math.cos(phase);
      o.lL = 0.62 * s; o.lR = -0.62 * s;
      o.upL = 0.055 * Math.max(0, c); o.upR = 0.055 * Math.max(0, -c);
      o.aLf = -0.6 * s; o.aRf = 0.6 * s;
      o.lean = 0.09; o.sway = 0.035 * c; o.turn = -0.1 * s; o.nod = -0.05;
    } else if (name === 'place') {
      const k = ease(t / 0.09) * (1 - ease((t - 0.15) / 0.15));
      o.lean = 0.42 * k; o.nod = 0.08 * k; o.aLf = o.aRf = 1.0 * k;
      o.aLo = o.aRo = D.armRest - 0.3 * k;
    } else if (name === 'lose') {
      // 吹き飛ばされて、手足をばたばたさせる(飛ばすのは view)
      const a = ease(t / 0.08), w = Math.sin(t * 24);
      o.aLo = D.armRest + (0.95 + 0.2 * w) * a; o.aRo = D.armRest + (0.95 - 0.2 * w) * a; o.lL = 0.35 * w * a; o.lR = -0.35 * w * a;
      o.lean = -0.1 * a; o.nod = -0.1 * a; o.eye = 1 - a; o.smile = -1;
    } else if (name === 'stun') { // 気絶: 目をつぶって、ふらふらする
      o.tilt = 0.16 * Math.sin(t * 9); o.sway = 0.06 * Math.sin(t * 9 - 0.6); o.nod = 0.1; o.eye = 0; o.smile = -1;
    } else if (name === 'win') {
      // 両手を上げて、左右に体重をうつす
      const k = ease(t / 0.3), w = Math.sin(t * 6.2);
      o.aLo = D.armRest + (1.28 + 0.14 * w) * k; o.aRo = D.armRest + (1.28 - 0.14 * w) * k;
      o.aLf = o.aRf = 0.3 * k;
      o.sway = 0.07 * w * k; o.tilt = -0.07 * w * k; o.lean = -0.04 * k;
      o.upL = 0.05 * Math.max(0, w) * k; o.upR = 0.05 * Math.max(0, -w) * k;
      o.eye = 1 - k;
    }
    return o;
  }

  function apply(b, o) {
    // いちばん低い足のうら(すわるときは、かかと)が、いつも床につく高さに腰を置く
    const hang = (a, up) => { const f = a * o.sit; return D.legLen * Math.cos(a) - up + 0.085 * Math.cos(f) + 0.095 * Math.sin(f); };
    b.pelvis.position.y = Math.max(hang(o.lL, o.upL), hang(o.lR, o.upR), 0.1) + o.y;
    b.torso.rotation.set(o.lean, o.turn, o.sway);
    b.head.rotation.set(o.nod, -o.turn, o.tilt - o.sway * 0.5);
    b.armL.rotation.set(-o.aLf, 0, o.aLo);
    b.armR.rotation.set(-o.aRf, 0, -o.aRo);
    b.legL.rotation.x = -o.lL; b.legR.rotation.x = -o.lR;
    b.legL.position.y = o.upL; b.legR.position.y = o.upR;
    // すわるときは足を前と外へ出し、おなかに入らないようにする
    b.legL.position.z = b.legR.position.z = 0.15 * o.sit;
    b.legL.rotation.y = 0.3 * o.sit; b.legR.rotation.y = -0.3 * o.sit;
    b.footL.rotation.x = o.lL * (1 - o.sit); b.footR.rotation.x = o.lR * (1 - o.sit);
    // 目: 開いた目と、つぶった目(喜ぶと ∩、やられると ∪)
    b.eyes.children.forEach(e => {
      const [open, shut] = e.children;
      open.visible = o.eye > 0.3; shut.visible = !open.visible;
      open.scale.y = Math.max(0.3, o.eye); shut.scale.y = o.smile < 0 ? -1 : 1;
    });
  }

  /* 使う側から見た形。GLB に差し替えたときも同じ3つ(root / set / update)を持たせる */
  function create(THREE, id) {
    const ch = build(THREE, id);
    let name = 'idle', t = 0, phase = 0, from = null, mix = 1, now = pose('idle', 0, 0);
    let hold = 0, hit = 9; // 爆弾をかかえる腕と、パンチの腕。どちらも歩きながら重ねる
    ch.carry = false; ch.punch = () => { hit = 0; };
    let put = 9; // 爆弾を置く動きは、歩きながらでも腰から上だけに重ねる
    ch.place = () => { put = 0; };
    ch.set = n => { if (n === name) return; from = now; mix = 0; name = n; t = 0; };
    ch.update = (dt, moved) => {
      t += dt; phase += (moved || 0) * 7.4; mix = Math.min(1, mix + dt / 0.1);
      const to = pose(name, t, phase), k = ease(mix);
      if (from && k < 1) for (const q in to) to[q] = from[q] + (to[q] - from[q]) * k;
      now = to;
      let out = now; put += dt;
      if (put < 0.3 && (name === 'idle' || name === 'walk')) {
        const q = pose('place', put, 0), w = q.lean / 0.42;
        out = Object.assign({}, now, { lean: now.lean + q.lean, nod: now.nod + q.nod });
        for (const a of ['aLf', 'aRf', 'aLo', 'aRo']) out[a] = now[a] + (q[a] - now[a]) * w;
      }
      hold += ((ch.carry ? 1 : 0) - hold) * Math.min(1, dt * 18); hit += dt;
      if (hold > 0.01 && name !== 'lose') { out = Object.assign({}, out); for (const [a, v] of [['aLf', 1.3], ['aRf', 1.3], ['aLo', 0.32], ['aRo', 0.32], ['lean', -0.1]]) out[a] += (v - out[a]) * hold; }
      if (hit < 0.26 && (name === 'idle' || name === 'walk')) { const w = ease(hit / 0.06) * (1 - ease((hit - 0.12) / 0.14)); out = Object.assign({}, out); out.aRf += (1.45 - out.aRf) * w; out.aRo += (0.35 - out.aRo) * w; out.turn += 0.3 * w; out.lean += 0.12 * w; }
      apply(ch.bones, out);
    };
    ch.still = (n, time, ph) => { now = pose(n, time, ph || 0); apply(ch.bones, now); };
    ch.update(0);
    return ch;
  }

  MB.characters = { INFO, D, create, pose, kit };
})(typeof window !== 'undefined' ? window : globalThis);
