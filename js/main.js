/* 進行: タイトル → よーい → 対戦 → 1本ごとの結果 → 優勝。計算は rules / ai、絵は view にまかせる。 */
(function (g) {
  'use strict';
  const MB = g.MB, R = MB.rules, $ = id => document.getElementById(id), body = document.body;
  const INFO = MB.characters.INFO, who = id => INFO.find(c => c.id === id), css = n => '#' + n.toString(16).padStart(6, '0');
  const TOUCH = matchMedia('(pointer: coarse)').matches, KEYBOARD = !TOUCH || matchMedia('(any-pointer: fine)').matches;
  if (TOUCH) body.classList.add('touch');

  const set = { mode: '1', p1: 'mister', p2: 'mimi', cpu: '3', level: 'normal', goal: '2' };
  try { Object.assign(set, JSON.parse(localStorage.getItem('mrbomber-set') || '{}')); } catch { /* 保存できない設定でも遊べる */ }
  if (!KEYBOARD) set.mode = '1';

  let view, s, roster = [], ais = [], wins = [], phase = 'title', clock = 0, acc = 0, last = 0, paused = false, demoSeed = Math.floor(Math.random() * 1e9), chips = [], hurry = false;
  const SICK = { slow: '足が遅い', fast: '速すぎる', nobomb: '置けない', auto: '勝手に置く', weak: '火力が1', short: 'すぐ爆発', reverse: '向きが逆' }, SHOW = ['bomb', 'fire', 'speed', 'kick', 'punch', 'glove'], ONCE = { kick: 1, punch: 1, glove: 1 };
  const seed = () => Math.floor(Math.random() * 2 ** 31);

  /* ---- タイトル ---- */
  function menu() {
    if (set.p2 === set.p1) set.p2 = INFO.find(c => c.id !== set.p1).id;
    const two = set.mode === '2', cpu = Math.max(two ? 0 : 1, Math.min(two ? 2 : 3, +set.cpu)); set.cpu = '' + cpu;
    document.querySelectorAll('.row').forEach(row => {
      const k = row.dataset.key;
      row.querySelectorAll('button').forEach(b => {
        b.setAttribute('aria-pressed', set[k] === b.dataset.v);
        if (k === 'cpu') b.hidden = +b.dataset.v < (two ? 0 : 1) || +b.dataset.v > (two ? 2 : 3);
        if (k === 'p2') b.disabled = b.dataset.v === set.p1;
      });
      if (k === 'p2') row.hidden = !two;
      if (k === 'mode') row.hidden = !KEYBOARD;
      if (k === 'level') row.querySelectorAll('button').forEach(b => { b.disabled = cpu === 0; });
    });
    $('p1name').textContent = two ? '1P' : 'キャラ';
    const h = keyHelp(); $('keys').innerHTML = TOUCH && !two ? '左の十字で移動、右の大きいボタンで爆弾、小さいボタンで技。' : h; $('guide').innerHTML = h;
    try { localStorage.setItem('mrbomber-set', JSON.stringify(set)); } catch { /* 同上 */ }
  }
  const keyHelp = () => set.mode === '2'
    ? '<b>1P</b> W A S D　<br>爆弾 スペース / 技 E<br><b>2P</b> 矢印キー　<br>爆弾 Enter / 技 ／<br><b>一時停止</b> P'
    : '<b>移動</b> 矢印キー / W A S D<br><b>爆弾</b> スペース / Enter<br><b>技</b> E（パンチなど）<br><b>一時停止</b> P';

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

  function title() {
    phase = 'title'; MB.sound.music('title'); paused = false; body.dataset.mode = 'title'; body.classList.remove('paused', 'finished'); say(''); MB.input.clear(); demo(); menu();
  }
  function demo() { // 後ろで動く見本の試合
    roster = INFO.map(c => ({ char: c.id })); s = R.create({ count: 4, seed: demoSeed++ }); ais = roster.map((_, i) => MB.ai.create('normal', demoSeed * 7 + i)); acc = 0; clock = 0; view.reset(s, roster);
  }

  /* ---- 対戦 ---- */
  function begin() {
    const two = set.mode === '2', people = two ? [set.p1, set.p2] : [set.p1], rest = INFO.map(c => c.id).filter(id => !people.includes(id));
    roster = people.map((c, i) => ({ char: c, human: i, label: two ? `${i + 1}P` : 'あなた' }));
    for (let i = 0; i < +set.cpu; i++) roster.push({ char: rest[i] });
    wins = roster.map(() => 0); MB.input.two = two; body.dataset.mode = 'play'; buildChips(); round();
  }
  function round() {
    s = R.create({ count: roster.length, seed: seed() }); ais = roster.map(r => r.human == null ? MB.ai.create(set.level, seed()) : null);
    view.reset(s, roster); acc = 0; clock = 0; phase = 'ready'; MB.sound.music(''); hurry = false; paused = false; body.classList.remove('paused', 'finished'); MB.input.clear();
    say(wins.some(Boolean) ? `${wins.reduce((a, b) => a + b, 0) + 1}本目\nよーい` : 'よーい'); MB.sound.play('ready'); hud();
  }
  const STAR = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.2l3 6.3 6.9.9-5 4.8 1.2 6.9-6.1-3.3-6.1 3.3 1.2-6.9-5-4.8 6.9-.9z"/></svg>';
  const WORD = { bomb: '爆弾の数', fire: '火力', speed: '足の速さ', kick: 'キック', punch: 'パンチ', glove: 'グローブ' };
  function buildChips() {
    const two = set.mode === '2', all = $('players'), side = $('trays'); all.innerHTML = side.innerHTML = ''; side.classList.toggle('two', two);
    chips = roster.map(r => {
      const c = who(r.char), el = document.createElement('div'), me = r.human != null; el.className = me ? 'chip me' : 'chip'; el.style.setProperty('--c', css(c.color));
      const tray = tag => `<div class="power" style="--c:${css(c.color)}">${tag}${SHOW.map(k => `<span data-k="${k}"><img alt="${WORD[k]}" src="${view.pics.items[k]}"><b></b></span>`).join('')}</div>`;
      el.innerHTML = `<div class="face"><img alt="" src="${view.pics.chars[r.char]}">${me && two ? `<i>${r.human + 1}P</i>` : ''}</div><div class="name">${me && !two ? 'あなた' : c.name}</div><div class="wins">${STAR.repeat(+set.goal)}</div>${me ? tray('') : ''}`;
      all.append(el); const boxes = me ? [el] : [];
      if (me) { const d = document.createElement('div'); d.innerHTML = tray(two ? `<i>${r.human + 1}P</i>` : ''); boxes.push(d.firstChild); side.append(d.firstChild); } // 縦長の画面では、札の中ではなく時計の横に出す
      const name = el.querySelector('.name');
      return { el, sig: '', name, html: name.innerHTML, wins: el.querySelectorAll('.wins svg'), pow: me ? Object.fromEntries(SHOW.map(k => [k, boxes.map(b => b.querySelector(`[data-k=${k}]`))])) : null };
    });
  }
  let clockSig = '';
  function hud() {
    chips.forEach((c, i) => {
      const p = s.players[i], sig = [p.alive, wins[i], p.bomb, p.fire, p.speed, p.kick, p.punch, p.glove, p.sick].join(); if (sig === c.sig) return; c.sig = sig;
      c.el.classList.toggle('out', !p.alive); c.wins.forEach((u, k) => u.classList.toggle('got', k < wins[i]));
      c.name.innerHTML = p.sick ? `<span class="ill">${SICK[p.sick]}</span>` : c.html;
      if (c.pow) for (const k of SHOW) for (const box of c.pow[k]) { const v = p[k]; box.lastChild.textContent = ONCE[k] ? '' : k === 'speed' ? v + 1 : v; box.classList.toggle('no', !!ONCE[k] && !v); }
    });
    const t = Math.ceil(R.timeLeft(s)), late = t <= R.C.closeAt, sig = t + '' + late; if (sig === clockSig) return; clockSig = sig;
    $('clock').lastElementChild.textContent = `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; $('clock').classList.toggle('late', late);
  }
  /* 真ん中に大きく出す文字。改行の前は小さい行、後ろは大きい行。boom: 後ろに爆発の形を出す */
  let sayT = 0, now = ['', false, 0, false], kept = now;
  function say(text, warn, time, boom) {
    const b = $('banner'); now = [text, warn, time, boom]; sayT = time || 0; b.classList.toggle('on', !!text); if (!text) return;
    const rows = text.split('\n'); let n = 0;
    b.className = 'on' + (warn ? ' warn' : '') + (boom ? ' boom' : '');
    b.innerHTML = rows.map((row, k) => `<div class="${k < rows.length - 1 ? 'small' : 'big'}" style="--n:${[...row].length}">${[...row].map(c => `<span style="--i:${n++}">${c === ' ' ? '&nbsp;' : c}</span>`).join('')}</div>`).join('');
  }

  const SOUND = { lift: 'lift', throw: 'throw', punch: 'punch', hop: 'hop', land: 'place', stun: 'stun', sick: 'sick', place: 'place', explode: 'explode', item: 'item', kick: 'kick', die: 'die', wall: 'wall' };
  function tick() {
    s.players.forEach((p, i) => { if (ais[i]) MB.ai.control(ais[i], s, p); else if (p.alive) MB.input.apply(p, roster[i].human); });
    R.step(s);
    if (s.events.length) { view.drama = phase !== 'title'; view.handle(s, s.events); if (phase !== 'title') for (const e of s.events) if (SOUND[e.type]) MB.sound.play(SOUND[e.type]); s.events.length = 0; }
  }
  function finish() {
    clock = 0; MB.sound.music('');
    const w = s.winner;
    if (w >= 0) wins[w]++;
    const name = w < 0 ? '' : roster[w].human != null && set.mode === '1' ? 'あなた' : (roster[w].human != null ? `${roster[w].human + 1}P ` : '') + who(roster[w].char).name;
    if (w >= 0 && wins[w] >= +set.goal) { phase = 'end'; say(`${name}の\n優勝！`, false, 0, true); MB.sound.play('win'); $('again').textContent = 'もう一度'; body.classList.add('finished'); }
    else { phase = 'result'; say(w < 0 ? (s.timeUp ? '時間切れ\n引き分け' : '引き分け') : `${name}の\n勝ち！`); MB.sound.play(w < 0 ? 'draw' : 'win'); }
    hud();
  }
  function pause(on) {
    if (on === paused || !['play', 'ready', 'result'].includes(phase)) return;
    paused = on; MB.sound.music(on || phase !== 'play' ? '' : 'battle', hurry); body.classList.toggle('paused', on); MB.input.clear(); $('again').textContent = 'つづける';
    $('pause').setAttribute('aria-pressed', on); if (on) { kept = [now[0], now[1], sayT, now[3]]; say('一時停止'); } else say(...kept);
  }

  /* ---- 毎こま ---- */
  let slow = 0, fast = 0, ending = '';
  function loop(ms) {
    requestAnimationFrame(loop);
    const real = (ms - last) / 1000; last = ms; if (!(real > 0)) return;
    const dt = Math.min(0.1, real);
    const box = $('stage').getBoundingClientRect(); view.fit(box, innerWidth, innerHeight);
    // 重い端末では、キャラの形はそのままで、画面の細かさだけを下げる
    if (real < 0.2) { if (real > 1 / 42) slow++; else fast++; if (slow + fast >= 90) { if (slow > 50 && view.ratio > 1) view.setRatio(Math.max(1, view.ratio - 0.35)); slow = fast = 0; } }
    if (paused) { view.frame(s, 1, 0, true); return; }
    clock += dt; if (sayT && (sayT -= dt) <= 0) { sayT = 0; say(''); }
    let a = 1;
    if (phase === 'ready') { if (clock > 1.3) { phase = 'play'; say('はじめ！', false, 0.8, true); MB.sound.play('go'); MB.sound.music('battle'); } }
    if (phase === 'title' || phase === 'play') {
      acc += dt; while (acc >= R.DT && !s.over) { acc -= R.DT; tick(); }
      a = s.over ? 1 : acc / R.DT;
      if (phase === 'play') {
        if (!s.over && !hurry && R.timeLeft(s) <= R.C.closeAt + 1.5) { hurry = true; say('壁が落ちてくる！', true, 2.4); MB.sound.play('hurry'); MB.sound.music('battle', true); }
        hud(); if (s.over) { const now = view.last; if (now === 'go' && ending === 'slow') MB.sound.play('fly'); ending = now; if (!now) finish(); } // 決着の演出が終わってから、結果を出す
      } else if (s.over) { if ((demo.wait = (demo.wait || 0) + dt) > 3) { demo.wait = 0; demo(); } }
    }
    if (phase === 'result' && clock > 3) round();
    view.frame(s, a, dt, phase === 'ready' || (phase === 'play' && s.t < 2.5));
  }

  MB.start = async THREE => {
    document.fonts?.load('40px MrTitle', '勝').catch(() => {}); // 大きい文字の字体を、使う前に読んでおく
    view = MB.v = await MB.view.create(THREE, $('view'), TOUCH);
    for (const k of ['p1', 'p2']) document.querySelector(`[data-key=${k}] .seg`).innerHTML = INFO.map(c => `<button data-v="${c.id}" aria-label="${c.name}" title="${c.name}"><img alt="" src="${view.pics.chars[c.id]}"></button>`).join('');
    if (MB.CONFIG.logo) { const i = new Image(); i.alt = 'ミスターボンバー'; i.onload = () => $('logo').replaceChildren(i); i.src = MB.CONFIG.logo; }
    document.querySelectorAll('.row').forEach(row => row.addEventListener('click', e => { const b = e.target.closest('button'); if (!b || b.disabled) return; set[row.dataset.key] = b.dataset.v; MB.sound.play('ui'); menu(); }));
    $('start').onclick = () => { $('start').blur(); begin(); };
    $('again').onclick = () => { $('again').blur(); if (paused) pause(false); else begin(); };
    document.querySelectorAll('.help').forEach(b => { b.onclick = () => { b.blur(); MB.sound.play('ui'); help(); }; });
    $('itemsclose').onclick = () => $('items').close(); $('items').onclick = e => { if (e.target === $('items')) $('items').close(); }; // 外側を押しても閉じる
    $('home').onclick = title; $('pause').onclick = () => { $('pause').blur(); pause(!paused); };
    const mute = () => { const m = MB.sound.muted; $('mute').setAttribute('aria-pressed', m); $('mute').setAttribute('aria-label', m ? '音を出す' : '音を消す'); };
    $('mute').onclick = () => { MB.sound.toggle(); mute(); $('mute').blur(); }; mute();
    MB.input.setup($('pad'), $('bomb'), $('act'));
    for (const n of ['pointerdown', 'keydown']) addEventListener(n, MB.sound.wake, true);
    addEventListener('keydown', e => {
      if (body.dataset.mode !== 'play' || $('items').open) return;
      if (e.code === 'KeyP' || e.code === 'Escape') { if (!e.repeat) pause(!paused); return; }
      if (e.code === 'KeyM' && !e.repeat) { MB.sound.toggle(); mute(); return; }
      if ((paused || phase === 'end') && e.target.closest?.('button')) return; // ボタンを選んでいるときの Enter は、ボタンのもの
      if (MB.input.key(e, true)) e.preventDefault();
    });
    addEventListener('keyup', e => { if (body.dataset.mode === 'play') MB.input.key(e, false); });
    addEventListener('blur', () => { MB.input.clear(); if (body.dataset.mode === 'play') pause(true); });
    document.addEventListener('visibilitychange', () => { if (document.hidden) pause(true); });
    $('view').addEventListener('webglcontextlost', e => { e.preventDefault(); location.reload(); });
    title(); requestAnimationFrame(loop);
  };
  MB.failed = e => { const d = document.createElement('div'); d.id = 'fail'; d.textContent = '3Dの部品を読みこめませんでした。インターネットにつながっているかを確かめて、ページを開き直してください。(' + (e && e.message) + ')'; body.append(d); };
  // 自動の確かめ用。画面の遊び方には使わない
  MB.debug = { get state() { return { s, phase, wins, roster, paused }; }, set, begin, stage(o) { Object.assign(s, o); } };
})(window);
