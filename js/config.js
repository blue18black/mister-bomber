/* 差し替えの設定。ファイルを models/ などに入れて、ここに場所を書くと使われる。空のままなら、コードで作った形を使う。
   GLB の読み込みは、公開ページやローカルのサーバーで開いたときだけ動く(ブラウザの決まりで、ファイルを直接開いたときは読めない)。 */
(function (g) {
  const MB = g.MB = g.MB || {};
  MB.CONFIG = {
    site: 'https://blue18black.github.io/mister-bomber/', // 公開している場所。index.html を直接開いているときの、さそうリンクに使う
    logo: 'images/logo.webp', // 空にすると、文字の題名になる
    glb: {
      // キャラは、書かなければ models/名前.js を使う。別のファイルにするときだけ書く(例: owabi: 'models/new.glb')
      // 正面は +z(手前)、足の裏が原点。動きの名前: idle / walk / place / lose / win / stun / carry / punch (ない動きは、立ったままになる)
      characters: {},
      // 1マス = 1 の大きさで、底の真ん中が原点
      props: { bomb: '', soft: '', pillar: '', wall: '', itemBomb: '', itemFire: '', itemSpeed: '', itemKick: '', itemPunch: '', itemGlove: '', itemFull: '', itemSkull: '' }
    }
  };
})(typeof window !== 'undefined' ? window : globalThis);
