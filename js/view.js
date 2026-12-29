/* 3D の表示。ルールの状態を読んで描くだけで、書きかえない。 */
(function (g) {
  'use strict';
  const MB = g.MB = g.MB || {};
  const R = MB.rules, { W, H, C, DIRS, idx } = R;
  const YAW = [Math.PI / 2, -Math.PI / 2, 0, Math.PI], CX = (W - 1) / 2, CZ = (H - 1) / 2;
  const FOV = 24;

  async function create(THREE, canvas, light) {
    const M = MB.models, cfg = MB.CONFIG.glb;
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    const scene = new THREE.Scene(), stage = new THREE.Group(); scene.add(stage);
    scene.add(new THREE.HemisphereLight(0xffffff, 0xa89a86, 1.75));
    const sun = new THREE.DirectionalLight(0xfff3df, 2.0); sun.position.set(CX - 5, 14, CZ + 7); sun.target.position.set(CX, 0, CZ);
    sun.castShadow = true; sun.shadow.mapSize.setScalar(light ? 1024 : 2048); sun.shadow.normalBias = 0.03;
    Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 2, far: 30 }); scene.add(sun, sun.target);
    const camera = new THREE.PerspectiveCamera(FOV, 1, 1, 100);

    /* まとめて描く物 */
    const parts = M.build(THREE), warn = (n, e) => console.warn(`GLB を読めませんでした(${n})。コードで作った形を使います`, e);
    for (const n in cfg.props) if (cfg.props[n]) try { parts[n] = await M.loadProp(cfg.props[n]); } catch (e) { warn(n, e); }
    const N = W * H, batch = (p, max, s) => new M.Batch(THREE, stage, p, max, s);
    const B = { wall: batch(parts.wall, N, 'both'), bomb: batch(parts.bomb, 40) };
    const KEY = { bomb: 'itemBomb', fire: 'itemFire', speed: 'itemSpeed', kick: 'itemKick', punch: 'itemPunch', glove: 'itemGlove', full: 'itemFull', skull: 'itemSkull' }, itemB = {};
    for (const k of R.ITEMS) itemB[k] = batch(parts[KEY[k]], 30);
    const basic = o => new THREE.MeshBasicMaterial(o);
    const tile = new THREE.ShapeGeometry(rounded(THREE, 0.9, 0.12), 4).rotateX(-Math.PI / 2);
    const shade = batch([{ geometry: tile, material: basic({ color: 0x1d2030, transparent: true, opacity: 0.45, depthWrite: false }) }], 8, false);
    /* 炎: もこもこした火の玉の絵を、カメラに向けて何枚も重ねる。赤いふちを全部描いてから白い中心を重ねるので、ひとつながりの火に見える */
    const puff = (seed, edge, mid, core, blur) => { // blur: ふちをぼかして、となりの玉とつなげる
      const c = document.createElement('canvas'), x = c.getContext('2d'); c.width = c.height = 128; const rnd = R.rng(seed);
      const ball = (px, py, rad, col, soft) => { const q = x.createRadialGradient(px, py, 0, px, py, rad); q.addColorStop(0, col); q.addColorStop(soft, col); q.addColorStop(1, col + '00'); x.fillStyle = q; x.beginPath(); x.arc(px, py, rad, 0, 7); x.fill(); };
      for (const [n, far, rad, col, soft] of [[13, 40, 21, edge, 0.72], [11, 29, 22, mid, 0.45], [7, 14, 26, core, 0.25]]) for (let k = 0; k < n; k++) { const a = k / n * 6.283 + rnd() * 0.4, d = far * (0.8 + rnd() * 0.2); ball(64 + Math.cos(a) * d, 64 + Math.sin(a) * d, rad * (0.8 + rnd() * 0.35), col, blur || soft); }
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
    };
    // 1枚ずつ濃さを変えられる材料。色の赤の値を、濃さとして使う
    const fading = map => { const m = basic({ map, transparent: true, depthWrite: false }); m.onBeforeCompile = q => { q.fragmentShader = q.fragmentShader.replace('#include <color_fragment>', 'diffuseColor.a *= vColor.r;'); }; return m; }, tone = new THREE.Color();
    const puffs = (tex, order) => { const m = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), fading(tex), N * 5); m.frustumCulled = false; m.renderOrder = order; m.count = 0; stage.add(m); return m; };
    const fireOut = puffs(puff(5, '#ea4310', '#ff8a22', '#ffc552'), 3), fireIn = puffs(puff(9, '#fff0c4', '#fff6dc', '#fffdf2', 0.1), 4), fume = puffs(puff(3, '#bfc3c8', '#e6e8ea', '#ffffff'), 5), po = new THREE.Object3D(), roll = new THREE.Quaternion(), AXIS = new THREE.Vector3(0, 0, 1);
    const putPuff = (m, x, y, z, size, turn, alpha, kind = 0) => { if (m.count >= N * 5) return; po.position.set(x, y, z); po.quaternion.copy(camera.quaternion).multiply(roll.setFromAxisAngle(AXIS, turn)); po.scale.setScalar(size); po.updateMatrix(); m.setColorAt(m.count, tone.setRGB(alpha, kind, 0)); m.setMatrixAt(m.count++, po.matrix); };
    // ざらざらした模様。炎の燃えつきと、箱が焼け落ちるところで使う
    const NOISE = 'float hash(vec3 p){ return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }' +
      'float noise(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y), mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z); }' +
      'float rough(vec3 p){ return noise(p) * .6 + noise(p * 2.3) * .28 + noise(p * 5.1) * .12; }';
    /* 炎の消えぎわ: マスごとに、真ん中から穴があいて広がり、残ったふちがちぎれて燃えつきる。色の赤が進みぐあい(0〜1)、緑がマスごとの模様のちがい */
    const ember = (() => {
      const material = new THREE.ShaderMaterial({ transparent: true, depthWrite: false,
        vertexShader: 'varying vec2 vU; varying vec3 vK; void main(){ vU = uv * 2. - 1.; vK = instanceColor; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.); }',
        fragmentShader: NOISE + 'varying vec2 vU; varying vec3 vK; void main(){ float k = vK.r, n = rough(vec3(vU * 4.5, vK.g * 37.)); vec2 a = abs(vU); float d = pow(pow(a.x, 4.) + pow(a.y, 4.), .25);' +
          'float rim = .9 - d + (n - .5) * .3;' + // 外がわのふち
          'float hole = d - (.5 * pow(min(1., k * 5.), .6) + .26 * k) + (n - .5) * .55;' + // 真ん中の穴
          'float tear = n + .12 - smoothstep(.25, 1., k) * .95;' + // ちぎれて減る
          'float e = min(min(rim, hole), tear); if (e < 0.) discard;' +
          'vec3 c = mix(vec3(.93, .22, .04), vec3(1., .6, .16), smoothstep(0., .07, e)); c = mix(c, vec3(1., .94, .78), smoothstep(.06, .17, e)); gl_FragColor = vec4(c, smoothstep(0., .03, e)); }' });
      const m = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), material, N * 5); m.setColorAt(0, new THREE.Color()); m.frustumCulled = false; m.renderOrder = 3; m.count = 0; stage.add(m); return m;
    })();
    // 燃えている箱: 赤 → 明るいだいだい → まだらに焼け落ちる。burn が進みぐあい(0〜1)
    const burn = new THREE.InstancedBufferAttribute(new Float32Array(N), 1);
    const makeHot = (group, soft) => new M.Batch(THREE, group, soft.map(p => {
      const material = p.material.clone(), geometry = p.geometry.clone(); geometry.setAttribute('burn', burn);
      if (material.emissive) material.onBeforeCompile = q => {
        q.vertexShader = 'attribute float burn; varying float vB; varying vec3 vP;\n' + q.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvB = burn; vP = position;');
        q.fragmentShader = NOISE + 'varying float vB; varying vec3 vP;\n' + q.fragmentShader.replace('#include <emissivemap_fragment>', 'float bn = rough(vP * 7.), be = bn + .1 - smoothstep(.62, 1., vB) * 1.05; if (be < 0.) discard;' +
          'totalEmissiveRadiance = mix(vec3(.62, .03, .0), vec3(.95, .3, .04), smoothstep(.35, .7, vB)) * (.55 + bn * .9) + vec3(1., .75, .35) * (1. - smoothstep(0., .12, be)) * step(.62, vB);');
      };
      return { geometry, material };
    }), N, false);
    // ステージは、はじめて使うときに作る
    const themes = {}, own = { soft: cfg.props.soft && parts.soft, pillar: cfg.props.pillar && parts.pillar }; let th = null;
    function theme(id) { th = themes[id] || (themes[id] = MB.stage3d.create(THREE, stage, id, own, makeHot)); for (const k in themes) themes[k].group.visible = themes[k] === th; document.body.style.setProperty('--bg', th.back); }
    // アイテムのふちの光
    const shine = (() => {
      const c = document.createElement('canvas'), x = c.getContext('2d'); c.width = c.height = 128; x.lineJoin = 'round';
      for (const [w, col] of [[34, 'rgba(255,120,10,.10)'], [27, 'rgba(255,130,10,.16)'], [20, 'rgba(255,145,15,.28)'], [14, 'rgba(255,165,25,.6)'], [9, '#ffc02e'], [4, '#fff6c8']]) { x.lineWidth = w; x.strokeStyle = col; x.beginPath(); x.roundRect(24, 24, 80, 80, 6); x.stroke(); }
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
      const geometry = new THREE.PlaneGeometry(1.18, 1.18).translate(0, 0, 0.075).rotateX(-Math.PI / 2 + 0.62).translate(0, 0.34, 0), b = batch([{ geometry, material: basic({ map: t, transparent: true, depthWrite: false }) }], N, false);
      b.list[0].renderOrder = 2; return b;
    })();
    const spark = batch([{ geometry: new THREE.SphereGeometry(0.07, 10, 8), material: basic({ color: 0xffb52e }) }], 40, false);

    /* キャラクター */
    const chars = {}, faceOf = id => `images/chars/${id}.webp`;
    /** 使うキャラを読む。返すのは、読めたかどうかの並び */
    const need = ids => Promise.all(ids.map(id => chars[id].load()));
    for (const { id } of MB.characters.INFO) {
      chars[id] = MB.characters.create(THREE, id, cfg.characters[id] || `models/${id}.js`, location.protocol === 'file:' ? '' : faceOf(id)); // index.html を直接開いたときは、絵を3Dの中では使えない
      chars[id].root.visible = false; stage.add(chars[id].root);
    }
    const actors = [], BIG = 1.4, HELD = 1.95; // BIG: 上から見る盤面で見分けやすいように、対戦中は大きくする。HELD: 持ち上げた爆弾は、頭の上
    const hash = i => (i * 0.618) % 1, smooth = k => { k = Math.max(0, Math.min(1, k)); return k * k * (3 - 2 * k); };
    const HOLE = 0.09, RING = 0.24; // 炎が消えるどれだけ前から穴があき始めるかと、消えたあと燃えつきるまでの秒数。燃えのこりに当たりはない
    let flames = [], smoke = [], sig = '', time = 0, had = [], burnt = [], drop = {}; // had・burnt: 1つ前の絵のときのアイテムと燃えている箱、drop: 出てくる途中のアイテム

    function reset(s, roster) {
      show.leave(); theme(s.map); for (const id in chars) { const o = chars[id].root; stage.add(o); o.visible = false; o.rotation.set(0, 0, 0); }
      for (const a of actors) { a.ch.root.visible = false; tintOf(a.ch, 0); if (a.tag) { stage.remove(a.tag); a.tag.free(); } }
      actors.length = 0; flames = []; smoke = []; last = null; zoom(1); sig = ''; had = s.items.slice(); burnt = []; drop = {};
      s.players.forEach((p, i) => {
        const info = MB.characters.INFO.find(c => c.id === roster[i].char), ch = chars[info.id]; ch.load();
        ch.root.visible = true; ch.root.scale.setScalar(BIG); ch.set('idle');
        ch.carry = false;
        const a = { ch, yaw: 0, pop: 1, tag: roster[i].label ? label(THREE, roster[i].label, info.color) : null, gone: 0 };
        if (a.tag) stage.add(a.tag);
        actors.push(a);
      });
    }

    /* 決着の瞬間: 時間がほとんど止まり、やられた人にカメラが寄る。ためてから動き出し、吹き飛んでカメラがもどる */
    const HOLD = 1.7, CLOSE = 1.4, still = g.matchMedia('(prefers-reduced-motion: reduce)').matches; let last = null, drama = false, base = null, zoomed = 1;
    function finale(dt) {
      last.t += dt; const t = last.t; if (t > HOLD + 0.5) { last = null; zoom(1); return dt; }
      if (!still) zoom(1 + (CLOSE - 1) * smooth((t - 0.06) / 0.3) * (1 - smooth((t - HOLD) / 0.42)));
      return t < 0.09 || t > HOLD ? dt : dt * 0.035;
    }
    function zoom(k) {
      if (!base || k === zoomed) return; zoomed = k; const [w, h, x, y] = base; camera.setViewOffset(w, h, x, y, w, h); if (k === 1 || !last) return;
      const p = new THREE.Vector3(last.x, 0.6, last.z).project(camera), fx = (p.x + 1) / 2 * w, fy = (1 - p.y) / 2 * h;
      camera.setViewOffset(w, h, x + fx * (1 - 1 / k), y + fy * (1 - 1 / k), w / k, h / k);
    }
    // 病気の間は、紫っぽく点めつする
    const PURPLE = new THREE.Color(0.42, 0.28, 0.62);
    function tintOf(ch, k) { if (ch.k === k) return; ch.k = k; (ch.mats || (ch.mats = collect(ch.root))).forEach(m => m.mat.color.copy(m.base).lerp(PURPLE, k * 0.8)); }
    function collect(root) { const set = new Set(); root.traverse(o => { if (o.isMesh) [].concat(o.material).forEach(m => m.color && set.add(m)); }); return [...set].map(mat => ({ mat, base: mat.color.clone() })); }

    function handle(s, events) {
      for (const e of events) {
        if (e.type === 'place') actors[e.player].ch.place();
        else if (e.type === 'warp') { if (e.player != null) actors[e.player].pop = 0; }
        else if (e.type === 'swing') actors[e.player].ch.punch && actors[e.player].ch.punch();
        else if (e.type === 'die') { blow(s.players[e.player], actors[e.player], e.how === 'wall'); if (s.over && drama && e.how !== 'wall') last = { t: 0, x: s.players[e.player].x, z: s.players[e.player].y }; }
        else if (e.type === 'spill') drop[e.i] = { t: 0, x: e.x, z: e.y }; // 壁の下じきは、すぐ消す
        else if (e.type === 'explode') {
          for (const c of e.cells) if (!c.soft) {
            let f = flames.find(o => o.i === c.i); if (!f) flames.push(f = { i: c.i, m: 0, t: 0 });
            f.t = 0; f.arm = c.arm;
            if (c.arm < 0) { for (let d = 0; d < 4; d++) if (e.cells.some(k => k.arm === d)) f.m |= 1 << d; }
            else { f.m |= 1 << (c.arm ^ 1); if (goesOn(e.cells, c)) f.m |= 1 << c.arm; }
          }
        }
      }
    }
    // やられたとき: 爆風の向きへ、白い煙を引いて画面の外まで吹き飛ぶ。壁につぶされたときは、飛ばずにすぐ消える
    function blow(p, v, flat) {
      const f = flames.find(o => o.i === idx(Math.round(p.x), Math.round(p.y))), d = f && f.arm >= 0 ? f.arm : 3, far = [W - p.x, p.x + 1, H - p.y, p.y + 1][d] + 8;
      Object.assign(v, { flat, dx: DIRS[d][0] * far, dz: DIRS[d][1] * far, up: [5, 5, 3, 8][d], far, puffed: 0, last: flat ? 0.14 : 0.55 + far * 0.045 });
    }
    function fly(v, r, x, z) {
      const u = Math.min(1, v.gone / v.last); r.visible = u < 1; if (v.flat) { r.scale.setScalar(BIG * Math.max(0.01, 1 - u)); return; }
      const at = k => { const e = k * (0.55 + 0.45 * k); return [x + e * v.dx, e * v.up, z + e * v.dz]; }, [tx, y, tz] = at(u); // はじめは少しゆっくり、だんだん速く
      r.position.set(tx, y, tz); r.rotation.set(0, v.yaw + v.gone * 9, 0);
      for (const n = Math.ceil(v.far * 2.6); v.puffed < u * n; v.puffed++) { const [sx, sy, sz] = at(v.puffed / n), k = v.puffed; smoke.push({ x: sx + 0.16 * Math.sin(k * 2.3), y: sy + 0.35, z: sz, a: k * 1.7, size: 0.72 + 0.3 * Math.abs(Math.sin(k * 3.1)), t: 0 }); }
    }
    // 同じ向きに続きのマスがあるか。なければ、そこが炎の先(まるく閉じる)
    const goesOn = (cells, c) => cells.some(k => k.arm === c.arm && k.i === c.i + DIRS[c.arm][0] + DIRS[c.arm][1] * W);

    function drawStage(s) {
      let h = s.closed + ':'; for (let i = 0; i < N; i++) h += s.tiles[i] === R.SOFT && s.burning[i] > 0 ? 9 : s.tiles[i];
      if (h === sig) return; sig = h;
      const B = th.B; B.soft.begin(); B.pillar.begin();
      for (let i = 0; i < N; i++) { const x = i % W, z = Math.floor(i / W); if (s.tiles[i] === R.PILLAR) B.pillar.put(x, 0, z); else if (s.tiles[i] === R.SOFT && !s.burning[i]) B.soft.put(x, 0, z); }
      B.soft.end(); B.pillar.end();
    }

    /* a: 前の1こまと今の間のどこか(0〜1)。画面の速さがちがっても、なめらかに見せるため */
    function frame(s, a, dt, showTag) {
      if (last) dt = finale(dt);
      time += dt; th.move(dt);
      drawStage(s); const hot = th.B.hot;
      const mix = (o, k) => o['p' + k] + (o[k] - o['p' + k]) * a;

      B.bomb.begin(); spark.begin();
      for (const b of s.bombs) {
        const x = mix(b, 'x'), z = mix(b, 'y'), born = Math.min(1, (s.t - b.born) / 0.08 + 0.3), sw = born * (1 + 0.035 * Math.sin((C.fuse - b.t) * (6 + 6 * (1 - b.t / C.fuse))));
        B.bomb.put(x, 0, z, sw);
        if (th.cover(x, z) < 1) spark.put(x + 0.29 * sw, 0.93 * sw, z + 0.02, 0.85 + 0.35 * Math.sin(time * 41 + b.id * 2));
      }
      for (const b of s.air) { const x = mix(b, 'x'), z = mix(b, 'y'), y = mix(b, 'h'); B.bomb.put(x, y, z); spark.put(x + 0.29, y + 0.93, z + 0.02); }
      s.players.forEach((p, i) => { const v = actors[i]; v.ch.carry = !!p.carry; if (!p.carry || th.cover(p.x, p.y) >= 1) return; const x = mix(p, 'x'), z = mix(p, 'y'); B.bomb.put(x, HELD, z, 0.95); spark.put(x + 0.28, HELD + 0.88, z + 0.02); });
      B.bomb.end(); spark.end();

      // 箱から出たアイテムは、ぴょんと跳ねて落ちる。やられた人の物は、その人の所から弧をえがいて飛んでくる
      for (const k of R.ITEMS) itemB[k].begin();
      shine.begin(); shine.list[0].material.opacity = 0.78 + 0.22 * Math.sin(time * 6);
      for (let i = 0; i < N; i++) {
        const it = s.items[i], x = i % W, z = Math.floor(i / W); if (!it) { had[i] = null; delete drop[i]; continue; }
        if (had[i] !== it) { had[i] = it; drop[i] = drop[i] || { t: 0 }; }
        const d = drop[i]; let px = x, py = 0, pz = z, size = 1;
        if (d) {
          d.t += dt; const T = d.x == null ? 0.3 : 0.5, u = Math.min(1, d.t / T), after = Math.max(0, d.t - T) / 0.16;
          if (d.x != null) { px = d.x + (x - d.x) * u; pz = d.z + (z - d.z) * u; }
          py = after ? 0.16 * Math.max(0, 4 * after * (1 - after)) : (d.x == null ? 0.75 : 2.4) * 4 * u * (1 - u); size = 0.45 + 0.55 * Math.min(1, u * 2.5);
          if (after >= 1) { delete drop[i]; py = 0; }
        }
        itemB[it].put(px, py, pz, size); shine.put(px, py, pz, size);
      }
      for (const k of R.ITEMS) itemB[k].end(); shine.end();

      // 落ちてくる壁: 影で知らせてから、まっすぐ落とす
      B.wall.begin(); shade.begin();
      for (let k = 0; k < s.order.length; k++) {
        const i = s.order[k], x = i % W, z = Math.floor(i / W), left = s.crush[i] - s.t - (a - 1) * R.DT;
        if (k < s.closed) { B.wall.put(x, 0, z); continue; }
        if (left > C.warn) break;
        shade.put(x, 0.016, z, 1 - 0.75 * left / C.warn);
        if (left < 0.3) B.wall.put(x, 9 * (left / 0.3), z);
      }
      B.wall.end(); shade.end();

      flames = flames.filter(f => (f.t += dt) < C.flame + RING); fireOut.count = fireIn.count = fume.count = ember.count = 0;
      for (const f of flames) {
        const x = f.i % W, z = Math.floor(f.i / W), left = C.flame - f.t, over = th.roof(f.i) ? 0.75 : 0; // 屋根の下の炎は、屋根の上にふき出して見せる
        if (left < HOLE && s.tiles[f.i] !== R.WALL) putPuff(ember, x, 0.6 + over + f.t * 0.1, z, 1.2, 0, (HOLE - left) / (HOLE + RING), hash(f.i));
        if (left <= 0) continue;
        const grow = Math.min(1, 0.5 + f.t / 0.07 * 0.5), out = Math.max(0, Math.min(1, (left - HOLE + 0.05) / 0.05)); if (!out) continue;
        const blob = (dx, dz, n) => {
          const h = f.i * 2.7 + n * 1.9, w = 1 + 0.07 * Math.sin(time * 23 + h * 3), up = 0.6 + over + f.t * 0.25;
          putPuff(fireOut, x + dx, up, z + dz, 1.34 * grow * w, h + time * 2.2, out); putPuff(fireIn, x + dx, up + 0.03, z + dz, 1.16 * grow * w, -h - time * 3, out);
        };
        blob(0, 0, 0); for (let d = 0; d < 4; d++) if (f.m & 1 << d) blob(DIRS[d][0] * 0.36, DIRS[d][1] * 0.36, d + 1);
      }
      smoke = smoke.filter(q => (q.t += dt) < 1);
      for (const q of smoke) putPuff(fume, q.x, q.y + q.t * 0.3, q.z, q.size * Math.min(1, 0.5 + q.t * 5) * Math.min(1, (1 - q.t) / 0.45), q.a + q.t * 0.6, 1);
      for (const m of [fireOut, fireIn, fume, ember]) { m.visible = m.count > 0; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; }

      hot.begin();
      for (let i = 0; i < N; i++) {
        const was = burnt[i] || 0, on = s.tiles[i] === R.SOFT && s.burning[i] > 0; // was が -1 のときは、もうくずれたあと
        const b = !on ? 0 : was < 0 ? -1 : s.over && was > 0 ? Math.max(0, was - dt) : s.burning[i]; // 終わったあとはルールが止まるので、絵のほうで数える
        if (b > 0) { burn.array[hot.n] = 1 - b / C.flame; hot.put(i % W, 0, Math.floor(i / W)); }
        burnt[i] = on && b <= 0 ? -1 : b;
      }
      hot.end(); burn.needsUpdate = true;


      s.players.forEach((p, i) => {
        const v = actors[i], r = v.ch.root, x = mix(p, 'x'), z = mix(p, 'y');
        const won = s.over && s.winner === i && !(last && last.t < HOLD);
        v.ch.set(!p.alive ? 'lose' : won ? 'win' : p.stun > 0 && !s.over ? 'stun' : p.moving && !s.over ? 'walk' : 'idle');
        const want = !p.alive || won ? 0 : YAW[p.dir]; let diff = (want - v.yaw) % (2 * Math.PI); if (diff > Math.PI) diff -= 2 * Math.PI; if (diff < -Math.PI) diff += 2 * Math.PI;
        v.yaw += diff * (1 - Math.exp(-dt * (p.alive && !won ? 24 : 9)));
        const moved = v.x == null ? 0 : Math.hypot(x - v.x, z - v.z); v.x = x; v.z = z;
        r.position.set(x, 0, z); r.rotation.set(0, v.yaw, 0); v.pop = Math.min(1, v.pop + dt / 0.18);
        const hid = p.alive ? th.cover(x, z) : 0; if (p.alive) { r.visible = hid < 2; const k = BIG * (0.25 + 0.75 * v.pop); r.scale.set(k, k * (1 - 0.58 * Math.min(1, hid)), k); } else if (!v.gone) { r.visible = true; r.scale.setScalar(BIG); } // 屋根の下では、かがんで隠れる
        v.ch.update(dt, Math.min(0.3, moved));
        if (!p.alive && v.last) { v.gone += dt; fly(v, r, x, z); }
        tintOf(v.ch, p.alive && p.sick ? 0.5 + 0.5 * Math.sin(time * 9) : 0);
        if (v.tag) { v.tag.visible = p.alive && showTag && hid < 1; v.tag.place(x, z); }
      });
      renderer.render(scene, camera);
    }

    /* ステージ全体が rect(画面の中の空いている所)にちょうど入る距離と、ずらす量をもとめる */
    const pts = []; for (const x of [-1, W]) for (const y of [0, 1]) for (const z of [-1, H]) pts.push(new THREE.Vector3(x, y * (z < 0 ? 1.0 : 0.4), z));
    let ratio = Math.min(2, g.devicePixelRatio || 1), size = '';
    function fit(rect, w, h) {
      const key = [rect.left, rect.top, rect.width, rect.height, w, h, ratio].join(); if (key === size || !w || !h) return; size = key;
      renderer.setPixelRatio(ratio); renderer.setSize(w, h, false);
      camera.aspect = w / h; camera.clearViewOffset();
      const look = new THREE.Vector3(CX, 0, CZ), v = new THREE.Vector3(), TILT = (h > w ? 67 : 61) * Math.PI / 180; // 見下ろす角度。縦長の画面では少し立てて、盤面を大きく見せる
      const measure = d => { camera.position.set(CX, Math.sin(TILT) * d, CZ + Math.cos(TILT) * d); camera.lookAt(look); camera.updateMatrixWorld(true); camera.updateProjectionMatrix();
        const b = [9e9, 9e9, -9e9, -9e9]; for (const p of pts) { v.copy(p).project(camera); const x = (v.x + 1) / 2 * w, y = (1 - v.y) / 2 * h; b[0] = Math.min(b[0], x); b[1] = Math.min(b[1], y); b[2] = Math.max(b[2], x); b[3] = Math.max(b[3], y); } return b; };
      let lo = 12, hi = 400; for (let k = 0; k < 40; k++) { const m = (lo + hi) / 2, b = measure(m); if (b[2] - b[0] > rect.width || b[3] - b[1] > rect.height) lo = m; else hi = m; }
      const b = measure(hi); camera.far = hi + 40; camera.near = Math.max(1, hi - 40);
      camera.setViewOffset(w, h, (b[0] + b[2]) / 2 - (rect.left + rect.width / 2), (b[1] + b[3]) / 2 - (rect.top + rect.height / 2), w, h);
      base = [w, h, camera.view.offsetX, camera.view.offsetY]; zoomed = 1;
    }
    const setRatio = r => { ratio = r; size = ''; };

    /* 顔やアイテムの小さな絵。画面の上の表示に使う */
    function picture(obj, eye, at, fov) {
      const s2 = new THREE.Scene(); s2.add(new THREE.HemisphereLight(0xffffff, 0xb8ab98, 2.2)); const l = new THREE.DirectionalLight(0xffffff, 1.7); l.position.set(-2, 3, 4); s2.add(l);
      const back = obj.parent, seen = obj.visible, pos = obj.position.clone(), rot = obj.rotation.y; obj.visible = true; obj.position.set(0, 0, 0); obj.rotation.y = 0; s2.add(obj);
      const cam = new THREE.PerspectiveCamera(fov, 1, 0.1, 30); cam.position.set(...eye); cam.lookAt(...at);
      renderer.setPixelRatio(1); renderer.setSize(160, 160, false); renderer.render(s2, cam); const url = canvas.toDataURL('image/png');
      s2.remove(obj); if (back) back.add(obj); obj.visible = seen; obj.position.copy(pos); obj.rotation.y = rot; size = ''; return url;
    }
    const pics = { chars: {}, items: {} };
    for (const id in chars) pics.chars[id] = faceOf(id);
    for (const k of R.ITEMS) { const grp = new THREE.Group(); parts[KEY[k]].forEach(p => grp.add(new THREE.Mesh(p.geometry, p.material))); pics.items[k] = picture(grp, [0, 3.2, 4.6], [0, 0.36, 0], 11); }

    const show = MB.show.create(THREE, parts, chars, light), menu = (dt, w, h) => { const key = 'menu' + [w, h, ratio]; if (size !== key) { size = key; renderer.setPixelRatio(ratio); renderer.setSize(w, h, false); } show.frame(renderer, dt, w, h); };
    return { need, show, menu, THREE, renderer, scene, camera, stage, chars, actors, reset, handle, frame, fit, setRatio, get ratio() { return ratio; }, set drama(on) { drama = on; }, get last() { return last ? (last.t < HOLD ? 'slow' : 'go') : ''; }, pics };
  }

  function rounded(THREE, w, r) {
    const s = new THREE.Shape(), h = w / 2; s.moveTo(-h + r, -h); s.lineTo(h - r, -h); s.quadraticCurveTo(h, -h, h, -h + r); s.lineTo(h, h - r); s.quadraticCurveTo(h, h, h - r, h); s.lineTo(-h + r, h); s.quadraticCurveTo(-h, h, -h, h - r); s.lineTo(-h, -h + r); s.quadraticCurveTo(-h, -h, -h + r, -h); return s;
  }
  // 頭の上の名前
  function label(THREE, text, color) {
    const font = n => `700 ${n}px "BIZ UDPGothic","Hiragino Kaku Gothic ProN",sans-serif`, ruler = document.createElement('canvas').getContext('2d'); ruler.font = font(44);
    const long = ruler.measureText(text).width, w = Math.round(Math.max(192, Math.min(320, long + 40))), px = Math.min(44, 44 * (w - 36) / long), m = w / 2;
    const draw = below => { // below: 足もとに出すとき用に、とがった先を上へ向ける
      const c = document.createElement('canvas'); c.width = w; c.height = 96; const x = c.getContext('2d'), y = below ? 22 : 0, tip = below ? [28, 4] : [68, 92];
      x.fillStyle = '#' + new THREE.Color(color).getHexString(); x.beginPath(); x.roundRect(8, 4 + y, w - 16, 66, 18); x.fill(); x.beginPath(); x.moveTo(m - 18, tip[0]); x.lineTo(m + 18, tip[0]); x.lineTo(m, tip[1]); x.fill();
      x.fillStyle = '#fff'; x.font = font(px); x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(text, m, 39 + y);
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
    };
    const maps = [draw(false), draw(true)], s = new THREE.Sprite(new THREE.SpriteMaterial({ map: maps[0], depthTest: false })); s.scale.set(1.5 * w / 192, 0.75, 1); s.renderOrder = 9;
    // 奥の段では、頭の上だと画面の外に切れるので、足もとに出す
    const half = s.scale.x / 2; // 長い名前が、画面の横に切れないようにする
    s.place = (x, z) => { x = Math.max(half - 1.1, Math.min(W + 0.1 - half, x)); const low = z < 2; s.material.map = maps[+low]; if (low) s.position.set(x, 0, z + 1); else s.position.set(x, 2.7, z); };
    s.free = () => { maps.forEach(m => m.dispose()); s.material.dispose(); };
    return s;
  }

  MB.view = { create };
})(window);
