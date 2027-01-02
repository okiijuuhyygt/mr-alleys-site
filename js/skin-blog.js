/* skin-blog.js — 專欄手繪皮膚的小補丁（2027-01-02）。原稿在 workspace/drafts/20270102-官網換皮/工具-專欄/skin-blog.src.js
 * 標題的手寫字只抽了目前文章用得到的字（assets/sketch/fonts/blog-marker-*.woff2）。
 * 新文章的標題、小標如果有小檔裡沒有的字，這裡發現了才去載 Google 字型補那幾個字；平常不載。
 */
(function () {
  function later(f) { if (document.readyState === 'complete') setTimeout(f, 400); else window.addEventListener('load', function () { setTimeout(f, 400); }); }
  later(function () {
    if (!document.fonts || !document.fonts.forEach) return;
    var have = [];
    document.fonts.forEach(function (f) {
      if (f.family.replace(/["']/g, '') !== 'Skb Marker') return;
      f.unicodeRange.split(',').forEach(function (r) {
        var m = /U\+([0-9a-f]+)(?:-([0-9a-f]+))?/i.exec(r); if (!m) return;
        have.push([parseInt(m[1], 16), parseInt(m[2] || m[1], 16)]);
      });
    });
    if (!have.length) return;
    function has(c) { for (var i = 0; i < have.length; i++) if (c >= have[i][0] && c <= have[i][1]) return true; return false; }
    var els = document.querySelectorAll('h1,h2,h3,h4,.badge,.btn,.chat-fab,.line-sub,.card__more,.card__series,.cta-listen p,.qa>strong:first-child');
    for (var i = 0; i < els.length; i++) {
      var t = els[i].textContent;
      for (var j = 0; j < t.length; j++) {
        var c = t.charCodeAt(j);
        if (c > 0x2E7F && c < 0xFE00 && !has(c)) {
          var l = document.createElement('link'); l.rel = 'stylesheet';
          l.href = 'https://fonts.googleapis.com/css2?family=LXGW+Marker+Gothic&display=swap';
          document.head.appendChild(l); return;
        }
      }
    }
  });
})();
