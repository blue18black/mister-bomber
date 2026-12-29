/* タイトルから対戦までの画面。モードをえらび、ひとりならキャラ、つよさとルールの順に決めて始める。オンラインは、部屋に集まってから始める。
   どの画面も、後ろの絵を画面いっぱいに出し、その上に重ねる。 */
(function (g) {
  'use strict';
  const MB = g.MB, $ = id => document.getElementById(id);
  const LEVEL = { weak: 'よわい', normal: 'ふつう', strong: 'つよい' };
  const GOALS = ['1', '2', '3', '5'], MAPS = [{ id: 'random', name: 'おまかせ', text: '1本ごとに、違うステージになる' }, ...MB.rules.STAGES];

  /** 要素を作る。h('button.big', { onclick }, 子...)。文字は、必ず文字として入る */
  function h(tag, props = {}, ...children) {
    const [name, ...cls] = tag.split('.'), el = document.createElement(name); if (cls.length) el.className = cls.join(' ');
    for (const [k, v] of Object.entries(props)) if (k === 'style') el.style.cssText = v; else if (k in el) el[k] = v; else el.setAttribute(k, v);
    el.append(...children.flat().filter(c => c !== null && c !== undefined && c !== false)); return el;
  }
  const usable = b => !b.disabled && b.tabIndex >= 0 && b.getClientRects().length > 0;

  /** 音量のボタン2つ。左右のキーか、目盛りを押して変える */
  function volumes() {
    return [['bgm', 'おんがく'], ['sfx', 'こうかおん']].map(([kind, label]) => {
      const marks = Array.from({ length: 10 }, () => h('u')), meter = h('i', {}, marks), zero = h('s', {}, '0'), num = h('em');
      const set = v => { MB.sound.setVolume(kind, v); if (kind === 'sfx') MB.sound.play('item'); };
      const b = h('button.volume', { onclick: e => {
        const r = meter.getBoundingClientRect(); // キーの決定では、1つずつ上げて、最大の次は0へもどる
        if (zero.contains(e.target)) set(0); else if (e.detail && e.clientX >= r.left - 6) set(Math.max(1, Math.ceil((e.clientX - r.left) / r.width * 10))); else set((MB.sound.volume(kind) + 1) % 11);
      } }, h('b', {}, label), zero, meter, num);
      const draw = () => { const v = MB.sound.volume(kind); marks.forEach((m, i) => { m.className = i < v ? 'on' : ''; }); num.textContent = v; b.classList.toggle('off', !v); b.setAttribute('aria-label', `${label}の音量 ${v}`); };
      b.adjust = d => set(MB.sound.volume(kind) + d);
      document.addEventListener('volume', function redraw() { if (b.isConnected) draw(); else document.removeEventListener('volume', redraw); }); draw(); return b;
    });
  }

  class Menu {
    /** app = { set, save(), room, view, begin(), help(), touch, enter() } */
    constructor(app) {
      this.app = app; this.root = $('menu'); this.name = ''; this.back = null; this.readyAt = 0; this.turn = 0;
      this.root.addEventListener('click', e => { if (performance.now() < this.readyAt) { e.stopPropagation(); e.preventDefault(); return; } const b = e.target.closest('button'); if (b && !b.disabled && !b.adjust) MB.sound.play('ui'); }, true); // 開いた直後の押し間違いは無視する
      this.root.addEventListener('pointerover', e => { if (e.pointerType !== 'mouse') return; const b = e.target.closest('button'); if (b && usable(b) && b !== document.activeElement && !this.typing) b.focus({ preventScroll: true }); });
    }
    get set() { return this.app.set; }
    get room() { return this.app.room; }
    get inRoom() { return !!this.room.link; }
    get typing() { return document.activeElement?.tagName === 'INPUT'; }
    face(id) { return h('img', { style: `--c:#${MB.characters.INFO.find(c => c.id === id).color.toString(16).padStart(6, '0')}`, src: this.app.view.pics.chars[id], alt: '', draggable: false }); }

    open(name, { title = '', sub = '', back = null, focus = null, wait = 0.15, look = ['art', []] }, ...body) {
      this.app.enter(); MB.sound.music(['title', 'list modes', 'list sound'].includes(name) ? 'title' : 'menu', name === 'list modes' ? 'menu' : ''); this.name = this.root.className = name; this.app.view.show.look(...look); this.back = back; this.readyAt = performance.now() + wait * 1000;
      this.root.replaceChildren(...(back ? [h('header', {}, h('button.back', { onclick: () => back(), tabIndex: -1, ariaLabel: 'もどる' }), h('h1', {}, sub && h('small', {}, sub), title))] : []), h('main', {}, ...body),
        ...(back && !this.app.touch ? [h('footer', {}, ...[['矢印', 'えらぶ'], ['Enter', 'けってい'], ['Esc', 'もどる']].map(([k, t]) => h('span', {}, h('kbd', {}, k), t)))] : []));
      this.root.hidden = false; (focus || [...this.root.querySelectorAll('button')].find(usable))?.focus({ preventScroll: true });
    }
    close() { this.name = ''; this.back = null; this.root.hidden = true; this.root.replaceChildren(); }

    /* ---- ひとり ---- */
    title() {
      const logo = MB.CONFIG.logo ? h('img.logo', { src: MB.CONFIG.logo, alt: 'ミスターボンバー' }) : h('h1.logo', {}, 'ミスターボンバー');
      this.open('title', { wait: 0.4 }, logo, h('button.press', { onclick: () => this.modes() }, h('span', {}, this.app.touch ? 'タップでスタート' : 'PRESS START')));
    }
    big(color, name, text, onclick, faces = []) { return h('button.big', { style: `--c:${color}`, onclick }, faces.length > 0 && h('span.faces', {}, faces.map(id => this.face(id))), h('b', {}, name), h('small', {}, text)); }
    modes(at = 0) {
      const list = [this.big('#ffc61a', 'ひとりであそぶ', 'コンピューター1〜3人と対戦', () => this.chars(), [this.set.p1]), this.big('#43d17c', 'オンライン', '友だちとリアルタイムで対戦。4人まで', () => this.online(), ['ebi', 'ninja'])];
      const sound = h('button.sub', { onclick: () => this.volume() }, '音の大きさ');
      this.open('list modes', { title: 'モードをえらぶ', back: () => this.title(), focus: list[at] || sound }, list, h('div.extra', {}, h('button.sub', { onclick: () => this.app.help() }, 'アイテム説明'), sound));
    }
    volume() { const back = () => this.modes(2); this.open('list sound', { title: '音の大きさ', back }, volumes(), h('button.go', { onclick: back }, 'とじる')); }
    /* ひとりであそぶ時の1つめの画面。部屋の「キャラをかえる」からも開く */
    chars() {
      const online = this.inRoom, name = h('h2', {}), start = online ? this.room.me.char : this.set.p1, back = () => (online ? this.roomPage() : this.modes(0)); let now = start, before = null; // タッチでは、1回目で選び、もう1回で決まる
      const pick = id => { now = id; name.textContent = MB.characters.INFO.find(c => c.id === id).name; for (const t of tiles) t.classList.toggle('picked', t.dataset.id === id); this.app.view.show.look('pick', [id]); };
      const go = () => { this.set.p1 = now; this.app.save(); if (!online) { this.solo(); return; } if (now !== this.room.me.char) this.room.pick(now); this.roomPage(); };
      const tiles = MB.characters.INFO.map(c => { const b = h('button.tile', { ariaLabel: c.name, title: c.name, onpointerdown: e => { before = e.pointerType === 'mouse' ? c.id : now; }, onfocus: () => pick(c.id), onclick: () => { const same = before === null || before === c.id; before = null; pick(c.id); if (same) go(); } }, this.face(c.id)); b.style.setProperty('--c', '#' + c.color.toString(16).padStart(6, '0')); b.dataset.id = c.id; return b; });
      this.free = () => { if (!online) return; const used = this.room.players.filter(p => p.id !== this.room.my).map(p => p.char); tiles.forEach(b => { b.disabled = used.includes(b.dataset.id); }); if (used.includes(now)) pick(this.room.me.char); }; this.free();
      this.open('cars', { sub: online ? 'オンライン' : 'ひとりであそぶ', title: 'キャラをえらぶ', back, focus: tiles.find(t => t.dataset.id === start), look: ['pick', [start]] },
        h('div.grid', {}, tiles), h('aside', {}, name, h('p', {}, '見た目だけのちがいで、強さはみんな同じです'), h('button.go', { onclick: go, tabIndex: -1 }, 'けってい'))); pick(start);
    }
    /* 横にならんだ中から1つえらぶ段。options は [値, 中身] */
    choice(label, key, options, after) {
      const list = options.map(([v, text]) => h('button.opt', { onclick: () => { this.set[key] = v; this.app.save(); mark(); if (after) after(); } }, ...[].concat(text))), mark = () => list.forEach((b, i) => b.setAttribute('aria-pressed', this.set[key] === options[i][0])); mark();
      return h(`div.choice.${key}`, {}, h('b', {}, label), h('div', {}, list));
    }
    /** キャラのつぎ。つよさとルールを決めて始める */
    solo() {
      this.app.warm();
      const go = h('button.go.start', { onclick: () => { go.disabled = true; go.textContent = 'よみこみ中…'; this.app.begin(() => go.isConnected); } }, 'はじめる'), about = h('p.about', {}), tell = () => { about.textContent = MAPS.find(m => m.id === this.set.stage).text; }; tell();
      this.open('solo', { sub: 'ひとりであそぶ', title: 'つよさとルール', back: () => this.chars(), focus: go, look: ['pick', [this.set.p1]] },
        h('div.sheet', {}, this.choice('ステージ', 'stage', MAPS.map(m => [m.id, [MB.stage3d.thumb(m.id), h('span', {}, m.name)]]), tell), about, this.choice('つよさ', 'level', Object.entries(LEVEL)), this.choice('コンピューター', 'cpu', ['1', '2', '3'].map(v => [v, v + '人'])), this.choice('先取', 'goal', GOALS.map(v => [v, v + '本'])), go,
          h('p.keys', {}, this.app.touch ? '左のスライドパッドで移動、右の大きいボタンで爆弾、小さいボタンで技' : '移動: 矢印 / WASD  爆弾: スペース  技: E  一時停止: P')));
    }

    /* ---- オンライン: 部屋を作る、入る ---- */
    field() { const el = h('input.field', { type: 'text', maxLength: 8, value: this.set.name, placeholder: 'プレイヤー', ariaLabel: 'なまえ', autocomplete: 'off', spellcheck: false, autocapitalize: 'off', oninput: () => { this.set.name = el.value; this.app.save(); } }); this.onEnter(el, () => el.blur()); return el; }
    onEnter(el, f) { el.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); f(); } }); }
    /** work が終わったら部屋へ。途中でもどったら、room.leave() で取り消される */
    async connect(work, label, buttons, text, failed) {
      const page = this.name, mine = ++this.turn; for (const b of buttons) b.disabled = true; text.textContent = label; text.classList.remove('bad');
      try { if (await work() && mine === this.turn) this.roomPage(); } catch (e) { if (mine !== this.turn || this.name !== page) return; if (failed && failed(e)) return; for (const b of buttons) b.disabled = false; text.textContent = MB.online.errorText(e); text.classList.add('bad'); }
    }
    cancel() { this.turn++; this.room.leave(); }
    online(code = '', note = '') {
      const digits = h('input.field.code', { type: 'text', inputMode: 'numeric', maxLength: 6, value: code, placeholder: '6けたの番号', ariaLabel: '部屋の番号', autocomplete: 'off', spellcheck: false }), text = h(note ? 'p.note.bad' : 'p.note', { role: 'status' }, note);
      const make = h('button.go.make', { onclick: () => this.connect(() => this.room.create(), '部屋を作っています…', [make, join], text) }, '部屋をつくる');
      const enter = () => {
        const to = digits.value.replace(/[０-９]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xfee0)).replace(/\D/g, ''); if (join.disabled) return;
        if (to.length !== 6) { text.textContent = '部屋の番号(6けた)を入れてください'; text.classList.add('bad'); digits.focus(); } else { digits.blur(); this.connect(() => this.room.join(to), 'つないでいます…', [make, join], text); }
      }, join = h('button.go.join', { onclick: enter }, '部屋に入る'); this.onEnter(digits, enter);
      this.open('list online', { title: 'オンライン', back: () => { this.cancel(); this.modes(1); }, focus: code ? join : make }, h('div.sheet', {}, h('label.line', {}, h('b', {}, 'なまえ'), this.field()), h('div.line', {}, h('b', {}, 'はじめる人'), make), h('div.line', {}, h('b', {}, 'さそわれた人'), digits, join), text));
    }
    /** さそうリンクから来たとき。名前を入れて押すだけで、部屋に入れる。部屋がもうなければ、開いた時に知らせる */
    invited(code) {
      const text = h('p.note', { role: 'status' }), state = h('span', {}, '部屋をさがしています…'), missing = e => e.message === 'nobody' && (this.missing(code), true);
      const go = h('button.go.join', { onclick: () => this.connect(() => this.room.join(code), 'つないでいます…', [go], text, missing) }, '部屋に入る');
      this.open('list visit', { title: 'オンライン', back: () => { this.cancel(); this.online(code); }, focus: go }, h('div.sheet.guest', {}, h('h2', {}, '一緒に遊ぼう!'), h('p', {}, state, ' 部屋', h('b', {}, code)), h('label.line', {}, h('b', {}, 'なまえ'), this.field()), go, text));
      MB.Link.exists(code).then(found => { if (!state.isConnected || go.disabled) return; if (found === false) this.missing(code); else state.textContent = found ? '友だちが部屋で待っています。' : '下のボタンで部屋に入れます。'; });
    }
    missing(code) {
      const make = h('button.go', { onclick: () => { this.online(); this.root.querySelector('.make').disabled = false; this.readyAt = 0; this.root.querySelector('.make').click(); } }, '自分で部屋をつくる');
      this.open('list missing', { title: 'オンライン', back: () => this.online(), focus: make }, h('div.sheet.guest', { role: 'alert' }, h('h2.lost', {}, '部屋が見つかりませんでした'), h('p', {}, '友だちが部屋を閉じたみたいです。', h('br'), '新しいリンクを送ってもらうか、自分で部屋をつくって遊ぼう!'), make, h('button.sub.retry', { onclick: () => this.invited(code) }, 'もう一度さがす')));
    }

    /* ---- 待合室 ---- */
    roomPage() {
      const R = this.room, S = R.set, host = R.isHost, cpu = S.fill === '1', me = R.me;
      const list = h('div.members', {}, R.players.map(p => h('div' + (p.id === R.my ? '.me' : '') + (p.id === 0 || p.wins ? '' : '.plain'), {}, this.face(p.char), h('b', {}, p.name), p.id === 0 && h('em', {}, 'ホスト'), h('strong', {}, p.wins ? `${p.wins}勝` : ''))), Array.from({ length: MB.online.MAX - R.players.length }, () => h('div.empty', {}, cpu ? 'CPU' : 'あき')));
      const invite = h('button.invite', { onclick: async () => { const said = await R.invite(this.app.touch); if (!said) return; invite.textContent = said; setTimeout(() => { invite.textContent = 'さそうリンクを送る'; }, 2500); } }, 'さそうリンクを送る');
      const next = (k, all) => R.change(k, all[(all.indexOf(S[k]) + 1) % all.length]), rule = (cls, label, text, f, off) => h(`button.rule.${cls}`, { disabled: !host || !!off, onclick: f }, h('small', {}, label), h('b', {}, text));
      const start = h('button.go.start', { disabled: !R.ready, onclick: () => R.start() }, R.racing ? '対戦中…' : !host ? 'ホストが始めるのを待っています' : R.ready ? 'はじめる' : '友だちを待っています'); if (start.textContent.length > 8) start.classList.add('long');
      const cast = [me.char, ...R.players.filter(p => p !== me).map(p => p.char), ...(cpu ? R.spare : [])].slice(0, 4);
      this.open('room', { sub: 'オンライン', title: `部屋 ${R.code}`, back: () => { this.cancel(); this.online(); }, focus: R.ready ? start : invite, look: ['room', cast] },
        h('div.party', {}, list, h('div.pair', {}, invite, h('button.mychar', { onclick: () => this.chars() }, 'キャラをかえる'))),
        h('div.plan', {}, h('div.pair', {}, rule('stage', 'ステージ', MAPS.find(m => m.id === S.stage).name, () => next('stage', MAPS.map(m => m.id))), rule('goal', '先取', `${S.goal}本`, () => next('goal', GOALS)), rule('fill', 'あいた席', cpu ? 'CPU' : 'なし', () => next('fill', ['1', '0'])), rule('level', 'CPUのつよさ', LEVEL[S.level], () => next('level', Object.keys(LEVEL)), !cpu)), start));
    }
    /** 顔ぶれや設定が変わったとき。選んでいたボタンはそのまま */
    draw() {
      if (this.name === 'cars' && this.inRoom) { this.free(); return; } if (this.name !== 'room' || !this.inRoom) return;
      const cls = document.activeElement?.className.split(' ').filter(c => !['go', 'rule', 'long'].includes(c))[0], quiet = this.readyAt; this.roomPage(); this.readyAt = quiet; if (cls) this.root.querySelector(`button.${cls}:not(:disabled)`)?.focus({ preventScroll: true });
    }

    /* ---- キーボード: 矢印か WASD で、押した向きの一番近いボタンへ ---- */
    key(e) {
      if (e.isComposing || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.code === 'Escape') { if (this.back) { MB.sound.play('ui'); this.back(); } return; }
      if (this.typing && !['ArrowUp', 'ArrowDown'].includes(e.code)) return;
      const dir = { ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right' }[e.code]; if (!dir) { if (e.code === 'Enter' && !this.root.contains(document.activeElement)) { e.preventDefault(); [...this.root.querySelectorAll('button')].find(usable)?.focus(); } return; }
      e.preventDefault(); const all = [...this.root.querySelectorAll('button, input')].filter(usable), now = document.activeElement; if (!all.includes(now)) { all[0]?.focus(); return; }
      const r = now.getBoundingClientRect(), side = dir === 'left' || dir === 'right', sign = dir === 'left' || dir === 'up' ? -1 : 1; if (side && now.adjust) { now.adjust(sign); return; } let best = null, cost = 1e9;
      for (const b of all) { if (b === now) continue; const q = b.getBoundingClientRect(), dx = q.left + q.width / 2 - r.left - r.width / 2, dy = q.top + q.height / 2 - r.top - r.height / 2, along = (side ? dx : dy) * sign, lined = side ? q.top < r.bottom - 4 && q.bottom > r.top + 4 : q.left < r.right - 4 && q.right > r.left + 4; if (along < 5 || (side && !lined)) continue; const c = along + Math.abs(side ? dy : dx) * (lined ? 0.6 : 2.5); if (c < cost) { cost = c; best = b; } }
      if (best) { best.focus(); MB.sound.play('ui'); }
    }
  }
  MB.menu = { Menu, volumes };
})(window);
