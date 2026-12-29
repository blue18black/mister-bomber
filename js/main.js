/* 進行: タイトル → ひとり / オンライン → 設定 → 対戦 → 1本ごとの結果 → 優勝。計算は rules / ai、絵は view、部屋は online にまかせる。 */
(function (g) {
  'use strict';
  const MB = g.MB, R = MB.rules, $ = id => document.getElementById(id), body = document.body;
  const INFO = MB.characters.INFO, who = id => INFO.find(c => c.id === id), css = n => '#' + n.toString(16).padStart(6, '0');
  const TOUCH = matchMedia('(pointer: coarse)').matches;
  if (TOUCH) body.classList.add('touch');

  const set = { name: '', p1: 'mister', cpu: '3', fill: '1', level: 'normal', goal: '2' }, OK = { p1: INFO.map(c => c.id), cpu: ['1', '2', '3'], fill: ['0', '1'], level: ['weak', 'normal', 'strong'], goal: ['1', '2', '3', '5'] };
  const save = () => { try { localStorage.setItem('mrbomber-set', JSON.stringify(set)); } catch { /* 保存できない設定でも遊べる */ } };
  try { const old = JSON.parse(localStorage.getItem('mrbomber-set') || '{}'); for (const k in OK) if (OK[k].includes(old[k])) set[k] = old[k]; if (typeof old.name === 'string') set.name = old.name; } catch { /* 同上 */ }

  let view, s, room, net = null, page = 'title', roster = [], ais = [], wins = [], phase = 'title', clock = 0, acc = 0, last = 0, paused = false, demoSeed = Math.floor(Math.random() * 1e9), chips = [], hurry = false;
  const SICK = { slow: '足が遅い', fast: '速すぎる', nobomb: '置けない', auto: '勝手に置く', weak: '火力が1', short: 'すぐ爆発', reverse: '向きが逆' }, SHOW = ['bomb', 'fire', 'speed', 'kick', 'punch', 'glove'], ONCE = { kick: 1, punch: 1, glove: 1 };
  const seed = () => Math.floor(Math.random() * 2 ** 31);

  /* ---- タイトルと設定。page: title / solo / online / visit(さそうリンクから来た) / missing(その部屋がない) / room ---- */
  const WHERE = { solo: () => 'ひとりであそぶ', online: () => 'オンライン', visit: () => 'オンライン', missing: () => 'オンライン', room: () => `部屋 ${room.code}` };
  function open(to, note = '') {
    page = to; if (body.dataset.mode !== 'title') { phase = 'title'; net = null; MB.sound.music('title'); paused = false; body.classList.remove('paused', 'finished', 'net'); say(''); MB.input.clear(); demo(); }
    body.dataset.mode = 'title'; body.dataset.page = to; tell(note, true); menu();
  }
  function tell(text, bad) { $('note').textContent = text; $('note').classList.toggle('bad', !!bad); }
  function back() { if (page === 'solo') open('title'); else if (page === 'online') { room.leave(); open('title'); } else if (page !== 'title') { room.leave(); busy(false); open('online'); } }
  function menu() {
    if (page === 'title') return;
    const inRoom = page === 'room', mine = !inRoom || room.isHost, v = inRoom ? Object.assign({ p1: room.me.char }, room.set) : set, taken = inRoom ? room.players.filter(p => p.id !== room.my).map(p => p.char) : [];
    $('where').textContent = WHERE[page]();
    document.querySelectorAll('.row').forEach(row => {
      const k = row.dataset.key; row.hidden = k === (inRoom ? 'cpu' : 'fill');
      row.querySelectorAll('button').forEach(b => { b.setAttribute('aria-pressed', v[k] === b.dataset.v); b.disabled = k === 'p1' ? taken.includes(b.dataset.v) : !mine || (k === 'level' && inRoom && v.fill === '0'); });
    });
    const go = $('start'); go.disabled = inRoom && !room.ready; go.textContent = !inRoom ? 'はじめる' : room.racing ? '対戦中です。終わるまでお待ちください' : mine ? (room.ready ? 'はじめる' : '友だちを待っています') : 'ホストが始めるのを待っています'; go.classList.toggle('long', go.textContent.length > 8);
    if (inRoom) $('seats').replaceChildren(...Array.from({ length: MB.online.MAX }, (_, i) => seat(room.players[i], v.fill === '1')));
    $('guide').innerHTML = KEYS; $('keys').innerHTML = TOUCH ? '左のスライドパッドで移動、右の大きいボタンで爆弾、小さいボタンで技。' : KEYS; save();
  }
  function seat(p, cpu) {
    const li = document.createElement('li'); if (!p) { li.className = 'empty'; li.textContent = cpu ? 'CPU' : 'あき'; return li; }
    li.className = (p.id === room.my ? 'me' : '') + (p.id === 0 || p.wins ? '' : ' plain'); const i = new Image(); i.alt = ''; i.src = view.pics.chars[p.char]; const n = document.createElement('b'), t = document.createElement('small'); n.textContent = p.name; n.style.setProperty('--len', [...p.name].length); t.textContent = [p.id === 0 ? 'ホスト' : '', p.wins ? `優勝${p.wins}回` : ''].filter(Boolean).join(' '); li.append(i, n, t); return li;
  }
  const KEYS = '<b>移動</b> 矢印キー / W A S D<br><b>爆弾</b> スペース / Enter<br><b>技</b> E（パンチなど）<br><b>一時停止</b> P';

  /* ---- 部屋を作る・入る ---- */
  const busy = on => { for (const k of ['make', 'enter', 'visitgo', 'own', 'retry']) $(k).disabled = on; };
  async function connect(label, work, code) {
    const from = page; busy(true); tell(label);
    try { if (await work()) { busy(false); open('room'); } } catch (e) { if (page !== from) return; busy(false); if (from === 'visit' && e.message === 'nobody') open('missing'); else tell(MB.online.errorText(e), true); }
  }
  const make = () => connect('部屋を作っています…', () => room.create()), join = code => connect('つないでいます…', () => room.join(code));
  function enter() {
    const code = $('code').value.replace(/[０-９]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xfee0)).replace(/\D/g, '');
    if (code.length !== 6) { tell('部屋の番号(6けた)を入れてください', true); $('code').focus(); } else join(code);
  }
  /* さそうリンクから来たとき。名前を入れて押すだけで入れる。部屋がもうなければ、開いたときに知らせる */
  let guest = '';
  function invited(code) {
    guest = code; $('code').value = code; open('visit'); const at = (text) => { $('found').innerHTML = `${text}<br>部屋 <b>${code}</b>`; }; at('部屋をさがしています…'); const mine = invited.now = {};
    MB.Link.exists(code).then(found => { if (invited.now !== mine || page !== 'visit' || room.link || $('visitgo').disabled) return; if (found === false) open('missing'); else at(found ? '友だちが部屋で待っています。' : '下のボタンで部屋に入れます。'); });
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

  function demo() { // 後ろで動く見本の試合
    roster = INFO.map(c => ({ char: c.id })); s = R.create({ count: 4, seed: demoSeed++ }); ais = roster.map((_, i) => MB.ai.create('normal', demoSeed * 7 + i)); acc = 0; clock = 0; view.reset(s, roster);
  }

  /* ---- 対戦 ---- */
  function begin() {
    const rest = INFO.map(c => c.id).filter(id => id !== set.p1); net = null;
    prepare([{ char: set.p1, me: true, name: 'あなた', label: 'あなた' }, ...rest.slice(0, +set.cpu).map(c => ({ char: c, name: who(c).name }))], +set.goal); round();
  }
  function prepare(list, goal) { roster = list; roster.goal = goal; wins = roster.map(() => 0); body.dataset.mode = 'play'; body.classList.toggle('net', !!net); $('home').textContent = net ? '部屋を出る' : 'タイトルへ'; $('pause').setAttribute('aria-label', net ? 'メニュー' : '一時停止'); buildChips(); }
  function round() {
    s = R.create({ count: roster.length, seed: seed() }); ais = roster.map(r => r.me ? null : MB.ai.create(set.level, seed())); ready();
  }
  function ready() {
    view.reset(s, roster); acc = 0; clock = 0; phase = 'ready'; MB.sound.music(''); hurry = false; if (!net) paused = false; body.classList.remove('finished'); body.classList.toggle('paused', paused); MB.input.clear(); $('again').textContent = 'つづける';
    say(wins.some(Boolean) ? `${wins.reduce((a, b) => a + b, 0) + 1}本目\nよーい` : 'よーい'); MB.sound.play('ready'); hud();
  }
  /* オンライン: 部屋から呼ばれる */
  const app = {
    set, page: open, draw() { if (page === 'room' && body.dataset.mode === 'title') menu(); },
    match(m) { net = m; page = 'room'; paused = false; $('items').close(); prepare(m.slots.map((p, i) => ({ char: p.char, me: i === m.my, name: i === m.my ? 'あなた' : p.name, label: i === m.my ? 'あなた' : p.id === null ? '' : p.name })), m.goal); },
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
  function say(text, warn, time, boom) {
    const b = $('banner'); now = [text, warn, time, boom]; sayT = time || 0; b.classList.toggle('on', !!text); if (!text) return;
    const rows = text.split('\n'); let n = 0;
    b.className = 'on' + (warn ? ' warn' : '') + (boom ? ' boom' : '');
    b.innerHTML = rows.map((row, k) => `<div class="${k < rows.length - 1 ? 'small' : 'big'}" style="--n:${[...row].length}">${[...row].map(c => `<span style="--i:${n++}">${c === ' ' ? '&nbsp;' : c}</span>`).join('')}</div>`).join('');
  }

  const SOUND = { lift: 'lift', throw: 'throw', punch: 'punch', hop: 'hop', land: 'place', stun: 'stun', sick: 'sick', place: 'place', explode: 'explode', item: 'item', kick: 'kick', die: 'die', wall: 'wall' };
  function show(events) { view.drama = phase !== 'title'; view.handle(s, events); if (phase !== 'title') for (const e of events) if (SOUND[e.type]) MB.sound.play(SOUND[e.type]); }
  function tick() {
    s.players.forEach((p, i) => { if (ais[i]) MB.ai.control(ais[i], s, p); else if (p.alive) MB.input.apply(p); });
    R.step(s); if (s.events.length) { show(s.events); s.events.length = 0; }
  }
  /* オンラインの1こま分の操作。メニューを開いている間は、動かさない */
  function read() { if (paused) return 0; const p = {}; MB.input.apply(p); return MB.sync.encode(p); }
  function finish() {
    clock = 0; MB.sound.music('');
    const w = s.winner;
    if (w >= 0) wins[w]++;
    const name = w < 0 ? '' : roster[w].name;
    if (w >= 0 && wins[w] >= roster.goal) { phase = 'end'; if (paused) pause(false); say(`${name}の\n優勝！`, false, 0, true); MB.sound.play('win'); $('again').textContent = net ? '部屋にもどる' : 'もう一度'; body.classList.add('finished'); }
    else { phase = 'result'; say(w < 0 ? (s.timeUp ? '時間切れ\n引き分け' : '引き分け') : `${name}の\n勝ち！`); MB.sound.play(w < 0 ? 'draw' : 'win'); }
    hud();
  }
  /* 一時停止。オンラインでは試合は止まらず、メニューが出るだけ */
  function pause(on) {
    if (on === paused || !['play', 'ready', 'result', 'end'].includes(phase) || (on && phase === 'end')) return;
    paused = on; body.classList.toggle('paused', on); MB.input.clear(); $('again').textContent = 'つづける'; $('pause').setAttribute('aria-pressed', on); if (net) return;
    MB.sound.music(on || phase !== 'play' ? '' : 'battle', hurry); if (on) { kept = [now[0], now[1], sayT, now[3]]; say('一時停止'); } else say(...kept);
  }
  const leave = () => { if (net) { room.leave(); open('online'); } else open('title'); };

  /* ---- 毎こま ---- */
  let slow = 0, fast = 0, ending = '';
  function loop(ms) {
    requestAnimationFrame(loop);
    const real = (ms - last) / 1000; last = ms; if (!(real > 0)) return;
    const dt = Math.min(0.1, real);
    const box = $('stage').getBoundingClientRect(); view.fit(box, innerWidth, innerHeight);
    // 重い端末では、キャラの形はそのままで、画面の細かさだけを下げる
    if (real < 0.2) { if (real > 1 / 42) slow++; else fast++; if (slow + fast >= 90) { if (slow > 50 && view.ratio > 1) view.setRatio(Math.max(1, view.ratio - 0.35)); slow = fast = 0; } }
    if (paused && !net) { view.frame(s, 1, 0, true); return; }
    clock += dt; if (sayT && (sayT -= dt) <= 0) { sayT = 0; say(''); }
    let a = 1, go = clock > 1.3;
    if (net && net.q) { const o = net.step(dt, read); s = o.s; a = o.a; go = o.go; if (o.events.length) show(o.events); }
    if (phase === 'ready') { if (go) { phase = 'play'; say('はじめ！', false, 0.8, true); MB.sound.play('go'); MB.sound.music('battle'); } }
    if (phase === 'title' || phase === 'play') {
      if (!net) { acc += dt; while (acc >= R.DT && !s.over) { acc -= R.DT; tick(); } a = s.over ? 1 : acc / R.DT; }
      if (phase === 'play') {
        if (!s.over && !hurry && R.timeLeft(s) <= R.C.closeAt + 1.5) { hurry = true; say('壁が落ちてくる！', true, 2.4); MB.sound.play('hurry'); MB.sound.music('battle', true); }
        hud(); if (s.over) { const now = view.last; if (now === 'go' && ending === 'slow') MB.sound.play('fly'); ending = now; if (!now) finish(); } // 決着の演出が終わってから、結果を出す
      } else if (s.over) { if ((demo.wait = (demo.wait || 0) + dt) > 3) { demo.wait = 0; demo(); } }
    }
    if (phase === 'result' && clock > 3 && !net) round();
    view.frame(s, a, dt, phase === 'ready' || (phase === 'play' && s.t < 2.5));
  }

  MB.start = async THREE => {
    document.fonts?.load('40px MrTitle', '勝').catch(() => {}); // 大きい文字の字体を、使う前に読んでおく
    view = MB.v = await MB.view.create(THREE, $('view'), TOUCH);
    room = new MB.online.Room(app);
    document.querySelector('[data-key=p1] .seg').innerHTML = INFO.map(c => `<button data-v="${c.id}" aria-label="${c.name}" title="${c.name}"><img alt="" src="${view.pics.chars[c.id]}"></button>`).join('');
    if (MB.CONFIG.logo) { const i = new Image(); i.alt = 'ミスターボンバー'; i.onload = () => $('logo').replaceChildren(i); i.src = MB.CONFIG.logo; }
    const on = (id, f) => { $(id).onclick = () => { $(id).blur(); MB.sound.play('ui'); f(); }; };
    document.querySelectorAll('.row').forEach(row => row.addEventListener('click', e => {
      const b = e.target.closest('button'), k = row.dataset.key; if (!b || b.disabled) return; set[k] = b.dataset.v; MB.sound.play('ui'); save();
      if (page !== 'room') menu(); else if (k === 'p1') room.pick(b.dataset.v); else room.change(k, b.dataset.v);
    }));
    document.querySelectorAll('[data-go]').forEach(b => { b.onclick = () => { b.blur(); MB.sound.play('ui'); open(b.dataset.go); }; });
    on('back', back); on('make', make); on('enter', enter); on('visitgo', () => join(guest)); on('retry', () => invited(guest)); on('own', () => { open('online'); make(); });
    on('invite', async () => { const b = $('invite'), text = await room.invite(TOUCH); if (!text) return; b.textContent = text; clearTimeout(on.t); on.t = setTimeout(() => { b.textContent = 'さそうリンクを送る'; }, 2500); });
    const names = document.querySelectorAll('.yourname'); names.forEach(n => { n.value = set.name; n.oninput = () => { set.name = n.value; names.forEach(o => { if (o !== n) o.value = n.value; }); save(); }; });
    document.querySelectorAll('input').forEach(n => n.addEventListener('keydown', e => { if (e.key !== 'Enter' || e.isComposing) return; e.preventDefault(); n.blur(); if (n.id === 'code' && !$('enter').disabled) enter(); }));
    $('start').onclick = () => { $('start').blur(); if (page === 'room') room.start(); else begin(); };
    $('again').onclick = () => { $('again').blur(); if (paused) pause(false); else if (net) { room.quit(); open('room'); } else begin(); };
    document.querySelectorAll('.help').forEach(b => { b.onclick = () => { b.blur(); MB.sound.play('ui'); help(); }; });
    $('itemsclose').onclick = () => $('items').close(); $('items').onclick = e => { if (e.target === $('items')) $('items').close(); }; // 外側を押しても閉じる
    $('home').onclick = leave; $('pause').onclick = () => { $('pause').blur(); pause(!paused); };
    const mute = () => { const m = MB.sound.muted; $('mute').setAttribute('aria-pressed', m); $('mute').setAttribute('aria-label', m ? '音を出す' : '音を消す'); };
    $('mute').onclick = () => { MB.sound.toggle(); mute(); $('mute').blur(); }; mute();
    MB.input.setup($('pad'), $('bomb'), $('act'));
    for (const n of ['pointerdown', 'keydown']) addEventListener(n, MB.sound.wake, true);
    addEventListener('keydown', e => {
      if ($('items').open) return; if (body.dataset.mode !== 'play') { if (e.code === 'Escape' && !e.isComposing) back(); return; }
      if (e.code === 'KeyP' || e.code === 'Escape') { if (!e.repeat) pause(!paused); return; }
      if (e.code === 'KeyM' && !e.repeat) { MB.sound.toggle(); mute(); return; }
      if ((paused || phase === 'end') && e.target.closest?.('button')) return; // ボタンを選んでいるときの Enter は、ボタンのもの
      if (MB.input.key(e, true)) e.preventDefault();
    });
    addEventListener('keyup', e => { if (body.dataset.mode === 'play') MB.input.key(e, false); });
    addEventListener('blur', () => { MB.input.clear(); if (body.dataset.mode === 'play' && !net) pause(true); });
    document.addEventListener('visibilitychange', () => { if (document.hidden && !net) pause(true); });
    MB.online.pump(() => { if (net && net.q && room.isHost) net.step(0.033, () => 0); });
    $('view').addEventListener('webglcontextlost', e => { e.preventDefault(); location.reload(); });
    const code = new URLSearchParams(location.search).get('room'); // さそうリンクから来た
    if (/^\d{6}$/.test(code || '')) invited(code); else open('title');
    requestAnimationFrame(loop);
  };
  MB.failed = e => { const d = document.createElement('div'); d.id = 'fail'; d.textContent = '3Dの部品を読みこめませんでした。インターネットにつながっているかを確かめて、ページを開き直してください。(' + (e && e.message) + ')'; body.append(d); };
  // 自動の確かめ用。画面の遊び方には使わない
  MB.debug = { get state() { return { s, phase, wins, roster, paused, page }; }, get net() { return net; }, get room() { return room; }, set, begin, stage(o) { Object.assign(s, o); } };
})(window);
