/* キャラ・ルール・部屋の画面の後ろに、画面いっぱいに出すキャラクターの絵(タイトルやモードの後ろは1枚の絵なので、ここでは何も描かない)。対戦で使うキャラを、そのまま借りて並べる。 */
(function (g) {
  'use strict';
  const MB = g.MB = g.MB || {};
  // 人数ごとの立ち位置 [横, 高さ, 奥行き, 向き]。縦長の画面では、後ろの2人を箱に乗せて2段にする
  const WIDE = { 1: [[0, 0, 1.1, 0]], 2: [[-0.6, 0, 1.1, 0.12], [0.6, 0, 1.1, -0.12]], 3: [[-1.2, 0, 1, 0.2], [0, 0, 1.3, 0], [1.2, 0, 1, -0.2]], 4: [[-0.6, 0, 1.2, 0.12], [0.6, 0, 1.2, -0.12], [-1.8, 0, 0.9, 0.25], [1.8, 0, 0.9, -0.3]] };
  const TALL = { 1: WIDE[1], 2: [[-0.6, 0, 1.2, 0.12], [0.6, 0, 1.2, -0.12]], 3: [[0, 0, 1.6, 0], [-1, 0.78, 0, 0.16], [1, 0.78, 0, -0.16]], 4: [[-0.42, 0, 1.6, 0.12], [0.42, 0, 1.6, -0.12], [-1.05, 0.78, 0, 0.16], [1.05, 0.78, 0, -0.16]] };

  function create(THREE, parts, chars, light) {
    const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(20, 1, 0.5, 80), set = new THREE.Group(), steps = new THREE.Group(), disc = new THREE.Group(); scene.add(set, steps, disc);
    scene.add(new THREE.HemisphereLight(0xffffff, 0xa89a86, 1.9)); const sun = new THREE.DirectionalLight(0xfff3df, 2); sun.position.set(-4, 8, 7);
    sun.castShadow = true; sun.shadow.mapSize.setScalar(light ? 1024 : 2048); sun.shadow.normalBias = 0.03; Object.assign(sun.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8 }); scene.add(sun);
    const o = new THREE.Object3D();
    const many = (to, geometry, material, list) => { const m = new THREE.InstancedMesh(geometry, material, list.length); list.forEach(([x, y, z, r = 0], i) => { o.position.set(x, y, z); o.rotation.set(0, r, 0); o.updateMatrix(); m.setMatrixAt(i, o.matrix); }); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; to.add(m); return m; };
    const put = (to, name, list) => parts[name].forEach(p => many(to, p.geometry, p.material, list));
    const tiles = [[], []], back = [[], []]; for (let x = -12; x <= 12; x++) { for (let z = -1; z <= 30; z++) tiles[(x + z + 40) % 2].push([x, 0, z]); back[Math.abs(x) % 2].push([x, 0, -1.2]); }
    const flat = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2); tiles.forEach((t, i) => { many(set, flat, new THREE.MeshStandardMaterial({ color: [0xc9c4a8, 0xd6d1b7][i], roughness: 1 }), t).castShadow = false; });
    put(set, 'soft', back[0]); put(set, 'pillar', back[1]); put(steps, 'soft', [[-1, 0, 0], [1, 0, 0]]);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.8, 0.16, 48), new THREE.MeshStandardMaterial({ color: 0x243a68, roughness: 0.8 })), edge = new THREE.Mesh(new THREE.TorusGeometry(0.72, 0.032, 10, 64).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffd23c }));
    base.position.y = -0.08; base.receiveShadow = true; disc.add(base, edge);

    let kind = '', cast = [], key = '', spin = 0, wait = 0, fill = false; // fill: 1人の絵を、横長の画面で右いっぱいに出す
    /** what: room(部屋の顔ぶれ) / pick(1人だけ大きく) / art(1枚の絵を使う画面。描かない) */
    function look(what, ids) {
      const wide = !!document.querySelector('#menu.solo'), now = what + ids.join() + wide; if (now === key) return; fill = wide; key = now; const fresh = cast.join() !== ids.join() || kind !== what; kind = what; cast = ids; size = '';
      clearTimeout(wait); wait = setTimeout(() => cast.forEach(id => chars[id].load()), what === 'pick' ? 150 : 0); // つぎつぎに見ている間は、読まない
      if (fresh) spin = 0; // だれを選んでも、正面から回り始める
      if (fresh) for (const id in chars) { const r = chars[id].root, i = ids.indexOf(id); scene.add(r); r.visible = i >= 0; r.scale.setScalar(1); r.rotation.set(0, 0, 0); chars[id].carry = false; chars[id].hold(false); chars[id].set(what !== 'pick' && i % 3 === 0 ? 'win' : 'idle'); }
    }
    let size = '';
    function place(w, h) {
      const now = w + 'x' + h; if (now === size) return; size = now;
      const panel = fill && document.querySelector('.solo .sheet'), side = panel ? 1 - panel.getBoundingClientRect().right / w : 0; // 真ん中のパネルの右に空いている幅(0〜1)
      const tall = h > w, pick = kind === 'pick', spots = (tall ? TALL : WIDE)[cast.length] || WIDE[4];
      set.visible = !pick; disc.visible = pick; steps.visible = !pick && tall && cast.length > 2;
      cast.forEach((id, i) => { const [x, y, z, r] = pick ? [0, 0, 0, 0.1] : spots[i], c = chars[id].root; c.position.set(x, y, z); c.rotation.y = r; });
      // need: 絵の中に必ず入れる幅と高さ。at: 絵の真ん中を、画面のどこに置くか(0〜1)
      const need = pick ? [1.8, 2.25] : tall ? [3.1, 3.1] : [5.4, 2.6], at = pick ? (tall ? [0.5, 0.27] : fill ? [1 - side / 2, 0.52] : [0.76, 0.36]) : tall ? [0.5, 0.27] : [0.74, 0.36], area = pick ? (tall ? [1, 0.32] : fill ? [side * 0.9, 0.74] : [0.42, 0.56]) : tall ? [1, 0.36] : [0.62, 0.62];
      const t = 2 * Math.tan(camera.fov * Math.PI / 360), d = Math.max(need[1] / area[1] / t, need[0] / area[0] / t * h / w), mid = pick ? 0.9 : tall && cast.length > 2 ? 1.2 : 0.85;
      camera.aspect = w / h; camera.clearViewOffset(); const up = pick ? 0.16 : 0.13; camera.position.set(0, mid + d * Math.sin(up), d * Math.cos(up) + 0.6); camera.lookAt(0, mid, 0.6); camera.far = d + 40; camera.near = Math.max(0.5, d - 12);
      camera.setViewOffset(w, h, (0.5 - at[0]) * w, (0.5 - at[1]) * h, w, h);
    }
    function frame(renderer, dt, w, h) { if (kind === 'art') return; place(w, h); for (const id of cast) chars[id].update(dt, 0); if (kind === 'pick') chars[cast[0]].root.rotation.y = 0.1 + (chars[cast[0]].ready ? spin += dt * 0.7 : 0); /* 出てきたときに、正面から回り始める */ renderer.render(scene, camera); }
    /** 対戦へもどるとき */
    const leave = () => { key = ''; cast = []; kind = ''; };
    return { look, frame, leave };
  }
  MB.show = { create };
})(window);
