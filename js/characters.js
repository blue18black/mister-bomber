/* キャラクターの一覧と、読みこみ・動き。形を組み立てる部品(kit)は、爆弾や箱にも使う。
   単位: 1マス = 1。足の裏が y=0、正面は +z。 */
(function (g) {
  'use strict';
  const MB = g.MB = g.MB || {};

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

  /* ---- キャラクター ----
     形と動きは models/名前.js(GLB を tools/pack.js で変えたもの)。使うときに読む。色は、名前の札と目印に使う */
  const INFO = [
    { id: 'owabi', name: '工事', color: 0x2f66c4 },
    { id: 'ebi', name: 'エビフライ', color: 0xe0702a },
    { id: 'banana', name: 'バナナ', color: 0xe3b010 },
    { id: 'ninja', name: '忍者', color: 0x5a49a8 },
    { id: 'liberty', name: '女神', color: 0x3f9f82 },
    { id: 'oshi', name: 'オタク', color: 0xe64f96 },
    { id: 'kishi', name: 'ヨロイ', color: 0x8794a8 },
    { id: 'demae', name: '出前', color: 0x9c5b36 },
    { id: 'snorkel', name: '素潜り', color: 0x14a0a6 },
    { id: 'bou', name: '棒人間', color: 0x6fb4de },
    { id: 'furo', name: 'お風呂上がり', color: 0xe58f78 },
    { id: 'yopparai', name: '酔っ払い', color: 0xcf3f3a },
    { id: 'tetsuya', name: '徹夜', color: 0x566b8c },
    { id: 'tanken', name: '探検家', color: 0x9b8a42 },
    { id: 'dorobo', name: '泥棒', color: 0x2f8f4a },
    { id: 'kuroko', name: '黒子', color: 0x8d3648 }
  ];
  const NAMES = { idle: /idle|stand|wait/i, walk: /walk|run/i, place: /place|put|drop/i, lose: /lose|die|death|down/i, win: /win|cheer|victory|dance/i, stun: /stun|dizzy/i, carry: /carry|hold/i, punch: /punch|hit/i };
  const LEGS = /^(hips|thigh|shin|foot|log)/i, FADE = 0.1;

  function script(url) { return new Promise((ok, ng) => { const el = document.createElement('script'); el.onload = () => { el.remove(); ok(); }; el.onerror = () => { el.remove(); ng(new Error(url)); }; el.src = url; document.head.append(el); }); }
  async function read(id, url) {
    const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js'), L = new GLTFLoader(); if (/\.glb$/i.test(url)) return L.loadAsync(url);
    if (!(MB.glb && MB.glb[id])) await script(url);
    const text = atob(MB.glb[id]), data = new Uint8Array(text.length); delete MB.glb[id]; for (let i = 0; i < data.length; i++) data[i] = text.charCodeAt(i); return L.parseAsync(data.buffer, '');
  }

  /* 動きを、腰から下と上の2つに分けて重ねる。だから、歩きながら爆弾を置いたり、持ち上げたりできる */
  function motions(THREE, model, clips) {
    const mixer = new THREE.AnimationMixer(model), rows = [{}, {}], on = [null, null], w = [new Map(), new Map()], long = {};
    for (const n in NAMES) {
      const c = clips.find(a => NAMES[n].test(a.name)); if (!c) continue; long[n] = c.duration;
      rows.forEach((row, up) => { const tracks = c.tracks.filter(t => LEGS.test(t.name) === !up); if (!tracks.length) return; const a = row[n] = mixer.clipAction(new THREE.AnimationClip(n + up, c.duration, tracks)); if (n === 'lose' || n === 'place' || n === 'punch') { a.setLoop(THREE.LoopOnce); a.clampWhenFinished = true; } });
    }
    function play(up, n, again) {
      const a = rows[up][n] || rows[up].idle; if (!a || (a === on[up] && !again)) return; a.reset().play(); if (!w[up].size) w[up].set(a, 1); else if (!w[up].has(a)) w[up].set(a, 0); on[up] = a;
    }
    // 重さの合計はいつも1。前の動きは、残りを分けあって消える
    function step(dt, pace) {
      for (const up of [0, 1]) {
        const m = w[up], now = on[up]; if (!now) continue; const was = m.get(now), next = Math.min(1, was + dt / FADE), k = was < 1 ? (1 - next) / (1 - was) : 0;
        for (const [a, v] of m) { const q = a === now ? next : v * k; if (a !== now && q < 0.001) { a.stop(); m.delete(a); } else { m.set(a, q); a.setEffectiveWeight(q); } }
        if (rows[up].walk) rows[up].walk.setEffectiveTimeScale(pace);
      }
      mixer.update(dt);
    }
    return { play, step, long, has: n => !!rows[1][n] };
  }
  /* 歩く動きで、床についた足が後ろへ流れる速さ。進む速さと合わせて、足がすべらないようにする */
  function footSpeed(THREE, model, clips) {
    const clip = clips.find(a => NAMES.walk.test(a.name)), foot = model.getObjectByName('footL'); if (!clip || !foot) return 0;
    const mx = new THREE.AnimationMixer(model), v = new THREE.Vector3(), all = [], N = 40; mx.clipAction(clip).play();
    for (let i = 0; i <= N; i++) { mx.setTime(clip.duration * i / N * 0.9999); model.updateMatrixWorld(true); foot.getWorldPosition(v); all.push([v.y, v.z]); } mx.stopAllAction(); mx.uncacheRoot(model);
    const low = Math.min(...all.map(p => p[0])), back = []; for (let i = 1; i <= N; i++) if (all[i][0] < low + 0.03) back.push((all[i - 1][1] - all[i][1]) * N / clip.duration); back.sort((a, b) => a - b); return back[back.length >> 1] || 0;
  }

  /* 使う側から見た形。読みこむ前でも同じように使え、その間は何も出さない。対戦に間に合わなかったときだけ、hold(true) で単色の人形を立てる */
  function create(THREE, id, url) {
    const root = new THREE.Group(), ch = { id, root, carry: false, ready: false }; let m = null, name = 'idle', base = '', shot = '', left = 0, loading = null, stand = null, feet = 0;
    ch.hold = on => {
      if (on && !stand && !ch.ready) { const mat = new THREE.MeshStandardMaterial({ color: INFO.find(c => c.id === id).color, roughness: 0.8 }), body = new THREE.Mesh(new THREE.CapsuleGeometry(0.24, 0.5, 6, 20), mat), head = new THREE.Mesh(new THREE.SphereGeometry(0.27, 24, 16), mat); body.position.y = 0.49; head.position.y = 1.2; body.castShadow = head.castShadow = true; stand = new THREE.Group(); stand.add(body, head); root.add(stand); ch.mats = null; ch.k = undefined; }
      if (stand) stand.visible = on;
    };
    const once = n => { if (!m || !m.has(n) || name === 'lose') return; shot = n; left = m.long[n]; m.play(1, n, true); if (name === 'idle') m.play(0, n, true); };
    ch.set = n => { if (n !== name) { name = n; if (n !== 'walk' && n !== 'idle') left = 0; } };
    ch.place = () => once('place'); ch.punch = () => once('punch');
    ch.update = (dt, moved = 0) => {
      if (!m) return; left = Math.max(0, left - dt); if (!left) shot = '';
      if (!shot || name === 'walk') m.play(0, name);
      if (!shot) m.play(1, ch.carry && (name === 'idle' || name === 'walk') ? 'carry' : name);
      m.step(dt, feet && dt ? Math.max(0.5, Math.min(4, moved / dt / feet / root.scale.x)) : 1);
    };
    /** 1つの動きの、ある瞬間の姿にする。絵を描く道具用 */
    ch.still = (n, t) => { m.play(0, n, true); m.play(1, n, true); m.step(9, 1); m.play(0, n, true); m.play(1, n, true); m.step(t, 1); root.updateMatrixWorld(true); };
    /** 読みこむ。できたら true。だめだったら、つぎに呼んだときにやり直す */
    ch.load = () => loading || (loading = read(id, url).then(gltf => {
      const model = gltf.scene, clips = gltf.animations; model.updateMatrixWorld(true);
      const bb = new THREE.Box3().setFromObject(model, true), high = bb.max.y - bb.min.y; if (high < 1.2 || high > 2) { const k = 1.5 / high; model.scale.multiplyScalar(k); model.position.multiplyScalar(k); model.position.y -= bb.min.y * k; } // 決まりの大きさでないものだけ、高さで合わせる
      model.traverse(o => { if (o.isMesh) { o.castShadow = true; o.frustumCulled = false; } });
      feet = footSpeed(THREE, model, clips); m = motions(THREE, model, clips); base = name; m.play(0, base); m.play(1, base); m.step(0, 1);
      if (stand) { root.remove(stand); stand.children.forEach(o => { o.geometry.dispose(); o.material.dispose(); }); stand = null; } root.add(model); ch.mats = null; ch.k = undefined; ch.ready = true; return true;
    }).catch(e => { console.warn(`キャラを読めませんでした(${id})`, e); loading = null; return false; }));
    return ch;
  }

  MB.characters = { INFO, create, kit };
})(typeof window !== 'undefined' ? window : globalThis);
