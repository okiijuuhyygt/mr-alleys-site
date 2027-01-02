/* skin-service.js — 關於頁＋服務頁手繪皮膚的小動作（2027-01-02）。原稿在 workspace/drafts/20270102-官網換皮/工具-服務頁/skin-service.src.js
 * 1. 開頭的手繪圖離開畫面就停（加 .sk-off），回到畫面再動
 * 2. 後台改字之後，這頁的小字型檔裡沒有的新字：發現了才載 Google 字型補（平常不載）
 * 沒載皮膚檔（css/skin-service.css 被拿掉）時什麼都不做。
 */
(function () {
  if (getComputedStyle(document.documentElement).getPropertyValue('--sks-on').trim() !== '1') return;
  if ('IntersectionObserver' in window) {
    var seen = new IntersectionObserver(function (es) {
      es.forEach(function (e) { e.target.classList.toggle('sk-off', !e.isIntersecting); });
    }, { rootMargin: '40px 0px' });
    document.querySelectorAll('.sk-anim').forEach(function (el) { seen.observe(el); });
  }
  var have = window.SKS_HAVE || '', asked = false;
  function missing() {
    var w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT), n;
    while ((n = w.nextNode())) {
      var e = n.parentElement, t = n.nodeValue;
      if (!e || !t.trim() || e.closest('script,style,svg,[hidden]')) continue;
      for (var i = 0; i < t.length; i++) { var c = t.charCodeAt(i); if (c > 0x2E7F && c < 0xD800 && have.indexOf(t[i]) < 0) return true; }
    }
    return false;
  }
  function patch() {
    if (asked || !have || !missing()) return;
    asked = true;
    var l = document.createElement('link'); l.rel = 'stylesheet';
    l.href = 'https://fonts.googleapis.com/css2?family=LXGW+Marker+Gothic&family=Noto+Sans+TC:wght@400;700&display=swap';
    document.head.appendChild(l);
  }
  function later(f, ms) { if (document.readyState === 'complete') setTimeout(f, ms); else window.addEventListener('load', function () { setTimeout(f, ms); }); }
  later(patch, 1500); later(patch, 5000);
})();
