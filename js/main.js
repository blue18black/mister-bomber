/* 進行: メニュー → 対戦 → 1本ごとの結果 → 優勝。計算は rules / ai、絵は view、画面の移り変わりは menu、部屋は online にまかせる。 */
(function (g) {
  'use strict';
  const MB = g.MB, R = MB.rules, $ = id => document.getElementById(id), body = document.body;
  const INFO = MB.characters.INFO, who = id => INFO.find(c => c.id === id), css = n => '#' + n.toString(16).padStart(6, '0');
  const TOUCH = matchMedia('(pointer: coarse)').matches;
  if (TOUCH) body.classList.add('touch');

  const set = { name: '', p1: 'owabi', cpu: '3', fill: '1', level: 'normal', goal: '3', stage: 'random' }, OK = { p1: INFO.map(c => c.id), cpu: ['1', '2', '3'], fill: ['0', '1'], level: ['weak', 'normal', 'strong'], goal: ['1', '2', '3', '5'], stage: ['random', ...R.STAGES.map(m => m.id)] };
  const save = () => { try { localStorage.setItem('mrbomber-set', JSON.stringify(set)); } catch { /* 保存できない設定でも遊べる */ } };
  try { const old = JSON.parse(localStorage.getItem('mrbomber-set') || '{}'); for (const k in OK) if (OK[k].includes(old[k])) set[k] = old[k]; if (typeof old.name === 'string') set.name = old.name; } catch { /* 同上 */ }

  let view, s, room, net = null, menu, roster = [], ais = [], wins = [], phase = 'title', clock = 0, acc = 0, last = 0, paused = false, chips = [], hurry = false;
  const SICK = { slow: '足が遅い', fast: '速すぎる', nobomb: '置けない', auto: '勝手に置く', weak: '火力が1', short: 'すぐ爆発', reverse: '向きが逆' }, SHOW = ['bomb', 'fire', 'speed', 'kick', 'punch', 'glove'], ONCE = { kick: 1, punch: 1, glove: 1 };
  const seed = () => Math.floor(Math.random() * 2 ** 31);

  // 一時停止の画面に出す、操作方法
  const HOW = TOUCH ? [['移動', '左のスライドパッド'], ['爆弾', '右の大きいボタン'], ['技', '右の小さいボタン']] : [['移動', '矢印キー / W A S D'], ['爆弾', 'スペース / Enter'], ['技', 'J / F（パンチなど）'], ['再開', 'Enter / P']];
  const KEYS = '<b>移動</b> 矢印キー / W A S D<br><b>爆弾</b> スペース / Enter<br><b>技</b> J / F（パンチなど）<br><b>一時停止</b> P';
  /* 対戦からメニューへ移る */
  function enter() {
    if (body.dataset.mode === 'title') return; phase = 'title'; net = null; paused = false; MB.sound.quiet(false); body.dataset.mode = 'title'; body.classList.remove('paused', 'finished', 'net'); say(''); MB.input.clear();
  }

  /* ---- アイテム説明(タイトルと一時停止から開く) ---- */
  function help() {
    const act = TOUCH ? '右の小さいボタン' : '技のキー', bomb = TOUCH ? '爆弾ボタン' : '爆弾のキー', max = R.C.max;
    const text = {
      bomb: ['爆弾', `同時に置ける爆弾が1つふえる（最大${max.bomb}）`], fire: ['炎', `爆風が1マス遠くまで届く（最大${max.fire}）`], speed: ['くつ', '足が速くなる'], full: ['金色の炎', '爆風が一気に最大まで伸びる'],
      kick: ['キック', `爆弾に向かって歩くと、けってすべらせる。${act}で止まる`], punch: ['パンチ', `${act}で、目の前の爆弾を${R.C.throwFar}マス先へなぐり飛ばす`],
      glove: ['グローブ', `爆弾の上で${bomb}をもう一度押すと持ち上げ、はなすと投げる`], skull: ['ドクロ', `取ると${R.C.sick}秒間、病気になる（足が遅い、爆弾を置けないなど）。さわった相手にもうつる`]
    };
    $('items').querySelector('ul').innerHTML = Object.entries(text).map(([k, [n, t]]) => `<li><img alt="" src="${view.pics.items[k]}"><div><b>${n}</b>${t}</div></li>`).join('');
    $('items').showModal();
  }

  /* ---- 対戦 ---- */
  let order = [];
  /* ---- 読みこみ画面 ---- */
  const TIPS = ['爆風が別の爆弾に当たると、つられて爆発する', '残り50秒になると、外側から壁が落ちてくる。影に注意', 'ドクロの病気は、さわった相手にもうつせる', 'やられた人が取ったアイテムは、ステージに散らばる', 'キックがあれば、爆弾に向かって歩くとけってすべらせる', 'パンチで、目の前の爆弾を3マス先へなぐり飛ばせる', 'グローブがあれば、爆弾を持ち上げて投げられる', 'こおりのステージでは、逆を押すと早く止まる', 'ワープの床は、真ん中の色と同じ色の床につながる', 'トンネルに入ると、人も爆弾も見えなくなる'];
  // 数字・ゲージ・火花は、いつも同じ値(shown)で動かす。読みこみが一気に進んでも、とばさずに追いつかせる。full は、画面の上で右端に着いたとき
  let shown = 0, target = 0, arrive; const full = new Promise(ok => { arrive = ok; }), gauge = p => { target = p; };
  requestAnimationFrame(function step(t) {
    const el = $('loading'); if (!el) return; const dt = Math.min(0.05, (t - (step.t || t)) / 1000); step.t = t; shown = Math.min(target, shown + dt * 1.5);
    el.style.setProperty('--p', shown.toFixed(4)); el.querySelector('b').textContent = Math.floor(shown * 100) + '%'; if (shown >= 1) arrive(); else requestAnimationFrame(step);
  });
  $('loading').querySelector('p').textContent = TIPS[Math.floor(Math.random() * TIPS.length)];
  /** 全員のキャラと、はじめに使う曲を読む。回線が遅いときは20秒で切り上げてタイトルを出し、残りは裏で続ける(対戦中は休む)。通信量を減らす設定の端末では、選んでいるキャラだけ読む */
  function load() {
    const left = [set.p1, ...INFO.map(c => c.id).filter(id => id !== set.p1)], rest = ms => new Promise(ok => setTimeout(ok, ms)); if (navigator.connection?.saveData) left.length = 1;
    const all = left.length + 2; let done = 0; const tick = () => gauge(0.1 + 0.9 * ++done / all); gauge(0.1); // はじめの1割は、プログラムの分
    const lane = async () => { while (left.length) { if (body.dataset.mode === 'play') { await rest(500); continue; } await view.need([left.shift()]); tick(); await rest(0); } };
    return Promise.race([Promise.all([...['title', 'menu'].map(async n => { await MB.sound.ahead(n); tick(); }), lane(), lane(), lane(), lane()]), rest(20000)]);
  }
  /** ひとりの相手を決めて、先に読んでおく */
  function warm() { order = INFO.map(c => [Math.random(), c.id]).sort((a, b) => a[0] - b[0]).map(a => a[1]).filter(id => id !== set.p1); view.need([set.p1, ...order.slice(0, 3)]); }
  /** still: まだ始めてよいか。読んでいる間に画面をもどったら、始めない */
  async function begin(still = () => true) {
    if (!order.length || order.includes(set.p1)) warm(); await view.need([set.p1]); const rest = [], left = order.slice(), n = +set.cpu;
    while (rest.length < n && left.length) { const some = left.splice(0, n - rest.length), ok = await view.need(some); rest.push(...some.filter((_, i) => ok[i])); } // 電波がなくて読めないキャラは、読めるキャラにかえる
    for (const id of order) if (rest.length < n && !rest.includes(id)) rest.push(id); if (!still()) return;
    order = [...rest, ...order.filter(id => !rest.includes(id))]; net = null; s = null;
    prepare([{ char: set.p1, me: true, name: 'あなた', label: 'あなた' }, ...rest.map(c => ({ char: c, name: who(c).name }))], +set.goal); round();
  }
  function prepare(list, goal) { roster = list; roster.goal = goal; menu.close(); document.activeElement?.blur?.(); wins = roster.map(() => 0); body.dataset.mode = 'play'; body.classList.toggle('net', !!net); $('home').textContent = net ? '部屋を出る' : 'タイトルへ'; $('pause').setAttribute('aria-label', net ? 'メニュー' : '一時停止'); buildChips(); }
  function round() {
    s = R.create({ count: roster.length, seed: seed(), map: R.pickStage(set.stage, s && s.map, Math.random) }); ais = roster.map(r => r.me ? null : MB.ai.create(set.level, seed())); ready();
  }
  function ready() {
    view.reset(s, roster); acc = 0; clock = 0; phase = 'ready'; MB.sound.music('', s.map); hurry = false; if (!net) paused = false; body.classList.remove('finished'); body.classList.toggle('paused', paused); MB.input.clear(); $('again').textContent = 'つづける';
    say(`${wins.some(Boolean) ? wins.reduce((a, b) => a + b, 0) + 1 + '本目 ' : ''}${R.stageOf(s.map).name}\nよーい`, false, 0, false, s.map === 'basic' ? '' : R.stageOf(s.map).text); MB.sound.play('ready'); hud();
  }
  /* オンライン: 部屋から呼ばれる */
  const app = {
    set, page: (name, note) => (name === 'room' ? menu.roomPage() : menu.online('', note)), draw: () => menu.draw(),
    match(m) { net = m; paused = false; $('items').close(); prepare(m.slots.map((p, i) => ({ char: p.char, me: i === m.my, name: i === m.my ? 'あなた' : p.name, label: i === m.my ? 'あなた' : p.id === null ? '' : p.name })), m.goal); },
    round(m) { if (net !== m) return; wins = m.wins.slice(); s = m.s; ready(); },
    gone(i) { const c = chips[i]; if (!net || !c) return; roster[i].name = who(roster[i].char).name; nameOf(c, roster[i].name); c.sig = ''; hud(); }
  };
  const STAR = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.2l3 6.3 6.9.9-5 4.8 1.2 6.9-6.1-3.3-6.1 3.3 1.2-6.9-5-4.8 6.9-.9z"/></svg>';
  const WORD = { bomb: '爆弾の数', fire: '火力', speed: '足の速さ', kick: 'キック', punch: 'パンチ', glove: 'グローブ' };
  function buildChips() {
    const all = $('players'), side = $('trays'); all.innerHTML = side.innerHTML = '';
    chips = roster.map(r => {
      const c = who(r.char), el = document.createElement('div'), me = r.me; el.className = me ? 'chip me' : 'chip'; el.style.setProperty('--c', css(c.color));
      const tray = `<div class="power" style="--c:${css(c.color)}">${SHOW.map(k => `<span data-k="${k}"><img alt="${WORD[k]}" src="${view.pics.items[k]}"><b></b></span>`).join('')}</div>`;
      el.innerHTML = `<div class="face"><img alt="" src="${view.pics.chars[r.char]}"></div><div class="name"></div><div class="wins">${STAR.repeat(roster.goal)}</div>${me ? tray : ''}`;
      all.append(el); const boxes = me ? [el] : [];
      if (me) { side.innerHTML = tray; boxes.push(side.firstChild); } // 縦長の画面では、札の中ではなく時計の横に出す
      const name = el.querySelector('.name');
      const chip = { el, sig: '', name, wins: el.querySelectorAll('.wins svg'), pow: me ? Object.fromEntries(SHOW.map(k => [k, boxes.map(b => b.querySelector(`[data-k=${k}]`))])) : null }; nameOf(chip, r.name); return chip;
    });
  }
  // 人が決めた名前なので、文字としてだけ入れる。長い名前は、札におさまる大きさにする
  function nameOf(c, text) { c.text = text; c.name.textContent = text; c.name.style.setProperty('--len', [...text].length); }
  let clockSig = '';
  function hud() {
    chips.forEach((c, i) => {
      const p = s.players[i], sig = [p.alive, wins[i], p.bomb, p.fire, p.speed, p.kick, p.punch, p.glove, p.sick].join(); if (sig === c.sig) return; c.sig = sig;
      c.el.classList.toggle('out', !p.alive); c.wins.forEach((u, k) => u.classList.toggle('got', k < wins[i]));
      if (p.sick) { nameOf(c, SICK[p.sick] || '病気'); c.name.classList.add('ill'); } else { nameOf(c, roster[i].name); c.name.classList.remove('ill'); }
      if (c.pow) for (const k of SHOW) for (const box of c.pow[k]) { const v = p[k]; box.lastChild.textContent = ONCE[k] ? '' : k === 'speed' ? v + 1 : v; box.classList.toggle('no', !!ONCE[k] && !v); }
    });
    const t = Math.ceil(R.timeLeft(s)), late = t <= R.C.closeAt, sig = t + '' + late; if (sig === clockSig) return; clockSig = sig;
    $('clock').lastElementChild.textContent = `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; $('clock').classList.toggle('late', late);
  }
  /* 真ん中に大きく出す文字。改行の前は小さい行、後ろは大きい行。boom: 後ろに爆発の形を出す */
  let sayT = 0, now = ['', false, 0, false], kept = now;
  function say(text, warn, time, boom, note) {
    const b = $('banner'); now = [text, warn, time, boom]; sayT = time || 0; b.classList.toggle('on', !!text); if (!text) return;
    const rows = text.split('\n'); let n = 0;
    b.className = 'on' + (warn ? ' warn' : '') + (boom ? ' boom' : '');
    b.innerHTML = rows.map((row, k) => `<div class="${k < rows.length - 1 ? 'small' : 'big'}" style="--n:${[...row].length}">${[...row].map(c => `<span style="--i:${n++}">${c === ' ' ? '&nbsp;' : c}</span>`).join('')}</div>`).join('');
    if (note) { const p = document.createElement('p'); p.textContent = note; b.append(p); }
  }

  const SOUND = { warp: 'warp', lift: 'lift', throw: 'throw', punch: 'punch', hop: 'hop', land: 'place', stun: 'stun', sick: 'sick', place: 'place', explode: 'explode', break: 'crack', burn: 'burn', spill: 'spill', swing: 'swing', item: 'item', kick: 'kick', die: 'die', wall: 'wall' };
  function show(events) { view.drama = true; view.handle(s, events); const hit = events.some(e => e.type === 'punch'); /* 当たったパンチは、空振りの音を重ねない */ for (const e of events) if (SOUND[e.type] && !(hit && e.type === 'swing')) MB.sound.play(SOUND[e.type]); }
  function tick() {
    s.players.forEach((p, i) => { if (ais[i]) MB.ai.control(ais[i], s, p); else if (p.alive) MB.input.apply(p); });
    R.step(s); if (s.events.length) { show(s.events); s.events.length = 0; }
  }
  /* オンラインの1こま分の操作。メニューを開いている間は、動かさない */
  function read() { if (paused) return 0; const p = {}; MB.input.apply(p); return MB.sync.encode(p); }
  function finish() {
    clock = 0;
    const w = s.winner;
    if (w >= 0) wins[w]++;
    const name = w < 0 ? '' : roster[w].name;
    if (w >= 0 && wins[w] >= roster.goal) { phase = 'end'; if (paused) pause(false); say(`${name}の\n優勝！`, false, 0, true); MB.sound.music('champion'); $('again').textContent = net ? '部屋にもどる' : 'もう一度'; body.classList.add('finished'); }
    else { phase = 'result'; say(w < 0 ? (s.timeUp ? '時間切れ\n引き分け' : '引き分け') : `${name}の\n勝ち！`); MB.sound.music(w < 0 ? 'draw' : 'round'); }
    hud();
  }
  /* 一時停止。オンラインでは試合は止まらず、メニューが出るだけ */
  function pause(on) {
    if (on === paused || !['play', 'ready', 'result', 'end'].includes(phase) || (on && phase === 'end')) return;
    paused = on; body.classList.toggle('paused', on); MB.input.clear(); $('again').textContent = 'つづける'; $('pause').setAttribute('aria-pressed', on); if (net) return;
    MB.sound.quiet(on); if (on) { kept = [now[0], now[1], sayT, now[3]]; say('一時停止'); } else say(...kept);
  }
  const leave = () => { if (net) { room.leave(); menu.online(); } else menu.title(); };

  /* ---- 毎こま ---- */
  let slow = 0, fast = 0, ending = '';
  function loop(ms) {
    requestAnimationFrame(loop);
    const real = (ms - last) / 1000; last = ms; if (!(real > 0)) return;
    const dt = Math.min(0.1, real);
    // 重い端末では、キャラの形はそのままで、画面の細かさだけを下げる
    if (real < 0.2) { if (real > 1 / 42) slow++; else fast++; if (slow + fast >= 90) { if (slow > 50 && view.ratio > 1) view.setRatio(Math.max(1, view.ratio - 0.35)); slow = fast = 0; } }
    if (phase === 'title') { view.menu(dt, innerWidth, innerHeight); return; }
    view.fit($('stage').getBoundingClientRect(), innerWidth, innerHeight);
    if (paused && !net) { view.frame(s, 1, 0, true); return; }
    clock += dt; if (sayT && (sayT -= dt) <= 0) { sayT = 0; say(''); }
    let a = 1, go = clock > 1.3;
    if (net && net.q) { const o = net.step(dt, read); s = o.s; a = o.a; go = o.go; if (o.events.length) show(o.events); }
    if (phase === 'ready') { if (go) { phase = 'play'; say('はじめ！', false, 0.8, true); MB.sound.play('go'); MB.sound.music(s.map, 'hurry'); } }
    if (phase === 'play') {
      if (!net) { acc += dt; while (acc >= R.DT && !s.over) { acc -= R.DT; tick(); } a = s.over ? 1 : acc / R.DT; }
      if (!s.over && !hurry && R.timeLeft(s) <= R.C.closeAt + 1.5) { hurry = true; say('壁が落ちてくる！', true, 2.4); MB.sound.play('hurry'); MB.sound.music('hurry'); }
      hud(); if (s.over) { const now = view.last; if (now === 'go' && ending === 'slow') MB.sound.play('fly'); ending = now; if (!now) finish(); } // 決着の演出が終わってから、結果を出す
    }
    if (phase === 'result' && clock > 4 && !net) round();
    view.frame(s, a, dt, phase === 'ready' || (phase === 'play' && s.t < 2.5));
  }

  MB.start = async THREE => {
    document.fonts?.load('40px MrTitle', '勝').catch(() => {}); // 大きい文字の字体を、使う前に読んでおく
    view = MB.v = await MB.view.create(THREE, $('view'), TOUCH);
    room = new MB.online.Room(app);
    menu = new MB.menu.Menu({ set, save, room, view, begin, warm, help, enter, touch: TOUCH }); $('home').before(...MB.menu.volumes()); $('guide').innerHTML = KEYS; $('how').innerHTML = HOW.map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join('');
    $('again').onclick = () => { $('again').blur(); if (paused) pause(false); else if (net) { room.quit(); menu.roomPage(); } else begin(); };
    document.querySelectorAll('.help').forEach(b => { b.onclick = () => { b.blur(); MB.sound.play('ui'); help(); }; });
    $('itemsclose').onclick = () => $('items').close(); $('items').onclick = e => { if (e.target === $('items')) $('items').close(); }; // 外側を押しても閉じる
    $('home').onclick = leave; $('pause').onclick = () => { $('pause').blur(); pause(!paused); };
    const mute = () => { const m = MB.sound.muted; $('mute').setAttribute('aria-pressed', m); $('mute').setAttribute('aria-label', m ? '音を出す' : '音を消す'); };
    $('mute').onclick = () => { MB.sound.toggle(); $('mute').blur(); }; document.addEventListener('volume', mute); mute();
    MB.input.setup($('pad'), $('bomb'), $('act'));
    for (const n of ['pointerdown', 'keydown']) addEventListener(n, MB.sound.wake, true);
    addEventListener('keydown', e => {
      if ($('items').open) return; if (body.dataset.mode !== 'play') { menu.key(e); return; }
      if (e.code === 'KeyP' || e.code === 'Escape') { if (!e.repeat) pause(!paused); return; }
      if (e.code === 'KeyM' && !e.repeat) { MB.sound.toggle(); return; }
      const side = { ArrowLeft: -1, KeyA: -1, ArrowRight: 1, KeyD: 1 }[e.code]; if (paused && side && e.target.adjust) { e.preventDefault(); e.target.adjust(side); return; } // 一時停止中の音量
      if (paused && (e.code === 'Enter' || e.code === 'NumpadEnter') && (e.target.adjust || !e.target.closest?.('button'))) { e.preventDefault(); if (!e.repeat) pause(false); return; } // Enter で再開(音量を押したあとも)
      if ((paused || phase === 'end') && e.target.closest?.('button')) return; // ボタンを選んでいるときの Enter は、ボタンのもの
      if (MB.input.key(e, true)) e.preventDefault();
    });
    addEventListener('keyup', e => { if (body.dataset.mode === 'play') MB.input.key(e, false); });
    addEventListener('blur', () => { MB.input.clear(); if (body.dataset.mode === 'play' && !net) pause(true); });
    document.addEventListener('visibilitychange', () => { if (document.hidden && !net) pause(true); });
    MB.online.pump(() => { if (net && net.q && room.isHost) net.step(0.033, () => 0); });
    $('view').addEventListener('webglcontextlost', e => { e.preventDefault(); location.reload(); });
    await load(); gauge(1); await full; const wait = ms => new Promise(ok => setTimeout(ok, ms)); await wait(250); $('loading').classList.add('boom'); await wait(450); // ゲージが伸びきって、火花が爆弾に触れてから爆発させる
    const code = new URLSearchParams(location.search).get('room'); // さそうリンクから来た
    if (/^\d{6}$/.test(code || '')) menu.invited(code); else menu.title();
    requestAnimationFrame(loop);
  };
  MB.failed = e => { $('loading')?.remove(); const d = document.createElement('div'); d.id = 'fail'; d.textContent = '3Dの部品を読みこめませんでした。インターネットにつながっているかを確かめて、ページを開き直してください。(' + (e && e.message) + ')'; body.append(d); };
  // 自動の確かめ用。画面の遊び方には使わない
  MB.debug = { get state() { return { s, phase, wins, roster, paused, page: menu.name }; }, get net() { return net; }, get room() { return room; }, get menu() { return menu; }, set, begin, stage(o) { Object.assign(s, o); } };
})(window);
