// アプリとして入れたときの裏方。一度読んだファイルを端末に残し、電波がないときはそれで動かす。
// つながっているときは必ず新しいファイルを使う。古い物を先に出すと、更新の途中で新旧が混ざって壊れるため。
const NAME = 'mrbomber', STORE = NAME + '-2';
// 中身が変わらない外の部品(3Dと文字)。残してあれば、そのまま使う
const FIXED = /^https:\/\/(cdn\.jsdelivr\.net\/npm\/three@|fonts\.gstatic\.com\/)/, OUTSIDE = /^https:\/\/fonts\.googleapis\.com\//;
const THREE = 'https://cdn.jsdelivr.net/npm/three@0.170.0/'; // index.html の importmap と同じ版にする
// キャラ。はじめの4体はいつでも遊べるように先に残し、ほかは使ったときに残す
const ALL = ['owabi', 'ebi', 'banana', 'ninja', 'liberty', 'oshi', 'kishi', 'demae', 'snorkel', 'bou', 'furo', 'yopparai', 'tetsuya', 'tanken', 'dorobo', 'kuroko'];
const CORE = ['./', 'css/style.css', 'fonts/title.woff2', 'js/config.js', 'js/rules.js', 'js/ai.js', 'js/characters.js', 'js/models.js', 'js/show.js', 'js/stage3d.js', 'js/view.js', 'js/sounds.js', 'js/sound.js', 'js/input.js', 'js/net.js', 'js/sync.js', 'js/online.js', 'js/menu.js', 'js/vendor/peerjs.min.js', 'js/main.js', 'manifest.webmanifest', 'images/logo.webp', 'images/title.webp', 'images/title-square.webp', 'images/title-tall.webp', 'images/app/192.png', ...ALL.map((n) => `images/chars/${n}.webp`), ...ALL.slice(0, 4).map((n) => `models/${n}.js`),
  ...['build/three.module.min', 'examples/jsm/loaders/GLTFLoader', 'examples/jsm/utils/BufferGeometryUtils'].map((f) => `${THREE}${f}.js`)];

const keyOf = (href) => { const u = new URL(href, self.registration.scope); return u.origin === location.origin ? u.origin + u.pathname : u.href; }; // ?v= などが付いていても、同じファイル
const mark = (r) => r.headers.get('etag') || r.headers.get('last-modified');
async function keep(key, res) {
  const store = await caches.open(STORE), old = await store.match(key), now = mark(res);
  if (old && now && mark(old) === now) { await res.body?.cancel(); return; } // 変わっていなければ、書き直さない
  await store.put(key, res);
}
async function save(list) {
  for (const f of list) try { const r = await fetch(new URL(f, self.registration.scope)); if (r.status === 200) await keep(keyOf(r.url || f), r); } catch { /* 次に開いたときに、また試す */ }
}

self.addEventListener('install', (e) => { self.skipWaiting(); e.waitUntil(save(CORE)); });
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith(NAME + '-') && k !== STORE) await caches.delete(k);
  await self.clients.claim();
})()));
self.addEventListener('fetch', (e) => {
  const q = e.request, mine = q.url.startsWith(self.registration.scope), fixed = FIXED.test(q.url);
  if (q.method !== 'GET' || q.headers.has('range') || !(mine || fixed || OUTSIDE.test(q.url))) return;
  const key = keyOf(q.url);
  e.respondWith((async () => {
    const saved = async () => (await caches.open(STORE)).match(key);
    if (fixed) { const old = await saved(); if (old) return old; }
    let res;
    try { res = await fetch(q); } catch (err) {
      const old = await saved();
      if (old) return old;
      throw err;
    }
    if (res.status === 200 && (res.type === 'basic' || res.type === 'cors')) e.waitUntil(keep(key, res.clone()).catch(() => {})); // 端末の空きがなくても、遊ぶのには困らない
    return res;
  })());
});
