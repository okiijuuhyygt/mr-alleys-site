/* skin-sketch.js — 首頁手繪皮膚的小動作（2027-01-02）。原稿在 workspace/drafts/20270102-官網換皮/工具/skin-sketch.src.js
 * 1. 往下捲過開場才讓「LINE 聊聊」出現（開場那一畫面只留一顆按鈕）
 * 2. 手繪圖離開畫面就停（加 .sk-off），回到畫面再動
 * 3. 開場以外的圖捲到附近才載（data-sk-src）
 */
(function () {
  var root = document.documentElement;
  function onScroll() { root.classList.toggle('sk-scrolled', (window.scrollY || 0) > Math.min(innerHeight * 0.5, 360)); }
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  if (!('IntersectionObserver' in window)) {
    document.querySelectorAll('[data-sk-src]').forEach(load);
    return;
  }
  function load(el) {
    var src = el.getAttribute('data-sk-src');
    if (!src) return;
    el.removeAttribute('data-sk-src');
    fetch(src).then(function (r) { if (!r.ok) throw new Error(r.status); return r.text(); })
      .then(function (t) { if (t.indexOf('<svg') === 0) { el.innerHTML = t; } })
      .catch(function () {});
  }
  var near = new IntersectionObserver(function (es) {
    es.forEach(function (e) { if (e.isIntersecting) { near.unobserve(e.target); load(e.target); } });
  }, { rootMargin: '700px 0px' });
  document.querySelectorAll('[data-sk-src]').forEach(function (el) { near.observe(el); });

  // iPhone、iPad、Mac 有內建的蘋方（含真的粗體），字型檔一個都不用載
  var APPLE = /Mac|iPhone|iPad|iPod/.test(navigator.platform || navigator.userAgent);

  // 內文黑體：頁面載完才補，不跟第一畫面搶
  function later(f) { if (document.readyState === 'complete') setTimeout(f, 300); else window.addEventListener('load', function () { setTimeout(f, 300); }); }
  later(function () {
    if (APPLE || !('FontFace' in window) || !document.fonts) return;
    try {
      var f = new FontFace('Sk Noto', 'url(/assets/sketch/fonts/noto-400.woff2?v=20270102p) format("woff2")', { weight: '400', unicodeRange: 'U+20-2FF,U+2000-206F,U+3000-9FFF,U+FF00-FFEF' });
      f.load().then(function (x) { document.fonts.add(x); }).catch(function () {});
    } catch (e) {}
  });

  // 後台改字之後，小字型檔裡沒有的新字：發現了才載 Google 字型補（平常不載）
  var HAVE_B = "、。「」・一上下不中事交人什介付以估作你來依修候做停價優入再出到前務包取口含品圍坊報天套婚學宅完寄實寫專對小工己已巷帳帶建弄往後從情惠想成我手打按探提播改放故整於日明暫曲有服架某樂欄歌母求沒法流混牠班生用留的目看碼程範系約索細紹結絡統線編置聊聯聲聽自行補裡製評詞詢詳說課諮購起輸透這進過選還那錄開關陪離音項預館首驗體麼", HAVE_N = "、。「」・一七上下不丟並中久之也乾了事交人什介付以件份伏估伴但位住作你佳來依信修個們候借做備像價優元先入內全兩其再出分初到制券前創加助動務包化十協卡原去參取口句另只可台各合同名向含吸告呼和咬品哪哼售唱商問單器四回固圍在地基堂報場塑外多大天失奏套好始婚子字學它宅完定客室容寄實審寫封專對導小少就尾展屬工己已巷市師帳帶常幫平年幾序底店度建弄式引張強彈形影往很律後徑得從您情惠想意感成我或手才打找把抖折抵拆拍拿挑捷掉排探接控提換操擺改放故效敗整數料新方於旋日早明易是時曲更書最會月有服期本東析架某查格案條楚業概樂標模樣機檔檢欄次歌正步歲殊段母每氣水求決沒法流消淨深混清準滿演為無然照片版牠特班現球理環生用由留畫登發的目直看真知短確碼示租程種空窗站第等算節範簡系約級索細紹結絡給統經緒線編續缺置翻老考者耗聊聯聲聽能自致與舊落著處行街衡表補裡製西要見規解計討訪設評詞詢試話詳認說課調談請論諮議讓象負責資質購走起超跟路跳身軌軟載輕輸轉送透逐這通造週進運遍過達適選還那部都配重量釐金錄錢鐘長門閉開間閱關陪際雜離難零需面音頁項順預題額顯風館饋首驗體高麼點齊龍（），／：；？｜", asked = false;
  function missing() {
    var w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT), n, fam = new Map();
    while ((n = w.nextNode())) {
      var e = n.parentElement, t = n.nodeValue;
      if (!e || !t.trim() || e.closest('script,style,svg,[hidden]')) continue;
      var bold = fam.get(e);
      if (bold === undefined) { bold = parseInt(getComputedStyle(e).fontWeight, 10) >= 600; fam.set(e, bold); }
      var have = bold ? HAVE_B : HAVE_N;
      for (var i = 0; i < t.length; i++) { var c = t.charCodeAt(i); if (c > 0x2E7F && c < 0xD800 && have.indexOf(t[i]) < 0) return true; }
    }
    return false;
  }
  function patch() {
    if (APPLE || asked || !missing()) return;
    asked = true;
    var l = document.createElement('link'); l.rel = 'stylesheet';
    l.href = 'https://fonts.googleapis.com/css2?family=Noto+Sans+TC:wght@400;700&display=swap';
    document.head.appendChild(l);
  }
  later(function () { setTimeout(patch, 1200); });
  document.addEventListener('click', function () { setTimeout(patch, 400); }, { passive: true });

  var seen = new IntersectionObserver(function (es) {
    es.forEach(function (e) { e.target.classList.toggle('sk-off', !e.isIntersecting); });
  }, { rootMargin: '40px 0px' });
  document.querySelectorAll('.sk-anim').forEach(function (el) { seen.observe(el); });
})();
