/* tidy-lines.js — 中文斷行小工具（2027-01-03 建；耗耗：「『諮詢費用 1000 元』那邊會斷行，不太好看」）
 *
 * 做兩件事，任何螢幕寬度都適用，所以不用在文字裡硬塞 <br>：
 *   1. 價錢、數字加單位、「諮詢費用」這種不能拆的詞，包成 <x-nb>（不換行；不用 span，免得吃到各頁對 span 的樣式）。
 *   2. 一段話的最後幾個字綁在一起，最後一行不會只剩一個字。
 *   3. 標題在標點或（括號）前後換行，標點之間的短句、英文詞組、括號整組不拆。
 * 標題和按鈕其他的換行由各皮膚 css 的 word-break:keep-all（只在標點後換行）管。
 * 內容是 js 從 content.json 畫出來的（服務彈窗、服務頁、廢歌店），畫完會自動再整理一次。
 * 拿掉這支 <script>，只是回到瀏覽器預設的斷行，不會壞。
 */
(function () {
  if (!document.createTreeWalker || !window.getComputedStyle) return;
  var UNIT = '(?:分鐘|小時|個月|日內|天內|天|年|秒|堂|首|集|位|人|次)';
  var KEEP = new RegExp(
    '(?:諮詢費用?\\s*|每人\\s*|補\\s*)?NT\\$\\s?\\d[\\d,]*(?:\\s*[／/]\\s*[首次人堂])?' +
    '|(?:諮詢費用?\\s*)?\\d[\\d,]*\\s?元(?:\\s*[／/]\\s*[首次人堂])?' +
    '|\\d[\\d,]*(?:\\s?[–-]\\s?\\d+)?\\s?' + UNIT +
    '|[^\\s，。、/→]{1,8}\\s[/→](?=\\s)' + // 「demo / 想法」「你聽 → 提修改」：斜線、箭頭跟著前面的字，不放在行首
    '|諮詢費用|諮詢費|諮詢', 'g');
  var SKIP = 'script,style,svg,noscript,textarea,select,x-nb,.nb,[contenteditable]';
  var PUNCT = /[\s。，、；：！？…「」『』（）〈〉《》・｜／→▸.,!?;:()]/;
  var seg = window.Intl && Intl.Segmenter ? new Intl.Segmenter('zh-Hant', { granularity: 'word' }) : null;

  function nb(text) { var s = document.createElement('x-nb'); s.style.whiteSpace = 'nowrap'; s.textContent = text; return s; }
  function blockOf(el) { while (el && getComputedStyle(el).display === 'inline') el = el.parentElement; return el; }

  // 最後一行至少留三個字：從尾巴往前數，盡量切在詞的邊界；太長（英文、網址）就不綁
  function tailStart(t) {
    var end = t.replace(/\s+$/, '').length, cuts = [], i, n, from;
    if (seg) { var it = seg.segment(t)[Symbol.iterator](), x; while (!(x = it.next()).done) cuts.push(x.value.index); }
    else for (i = 0; i < t.length; i++) cuts.push(i);
    for (i = cuts.length - 1; i >= 0; i--) {
      from = cuts[i]; n = 0;
      for (var k = from; k < end; k++) if (!PUNCT.test(t[k])) n++;
      if (n >= 3) break;
    }
    if (i < 0) { from = t.search(/\S/); if (n < 2) return -1; }
    if (end - from > 8) return -1;
    return /[\u2E80-\u9FFF]/.test(t.slice(from, end)) ? from : -1;
  }

  function tidy(root) {
    var w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT), n, list = [], heads = [], last = new Map();
    while ((n = w.nextNode())) {
      var e = n.parentElement;
      if (!e || !n.nodeValue.trim() || e.closest(SKIP)) continue;
      var h = e.closest('h1,h2,h3,h4,.svc-other');
      if (h) { if (n.nodeValue.trim().length > 4) heads.push(n); continue; }
      if (!/[\u2E80-\u9FFF$]/.test(n.nodeValue)) continue;
      var b = blockOf(e);
      if (!b || /flex|grid/.test(getComputedStyle(b).display)) continue; // 彈性排版裡多包一層會變成兩格
      list.push(n);
      if (b.textContent.trim().length > 9) {
        // 最後一段文字只剩一個句點（前面是連結）時，綁前一段的尾巴
        if (!last.has(b) || n.nodeValue.replace(/[\s。，、！？）」]/g, '').length) last.set(b, n);
      }
    }
    heads.forEach(function (node) {
      var b = blockOf(node.parentElement), cs = getComputedStyle(b);
      var room = b.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
      var cap = room > 0 ? room / parseFloat(cs.fontSize) - 0.6 : 9; // 這一行放得下幾個字寬
      var ps = node.nodeValue.match(/（[^（）]*）|[^｜・：，、。？！；（）]*[｜・：，、。？！；]?|[（）]/g).filter(Boolean);
      if (ps.length < 2 && !/\s/.test(node.nodeValue.trim())) return;
      var f = document.createDocumentFragment();
      ps.forEach(function (t, i) {
        var em = 0;
        for (var k = 0; k < t.length; k++) em += t.charCodeAt(k) > 0x2E7F ? 1.02 : 0.58;
        if (i || node.previousSibling) f.appendChild(document.createElement('wbr'));
        f.appendChild(t.length > 1 && em <= cap ? nb(t) : document.createTextNode(t));
      });
      node.parentNode.replaceChild(f, node);
    });
    var tails = new Set(last.values());
    list.forEach(function (node) {
      var t = node.nodeValue, parts = [], m;
      KEEP.lastIndex = 0;
      while ((m = KEEP.exec(t))) parts.push([m.index, m.index + m[0].length]);
      if (tails.has(node)) {
        var s = tailStart(t), end = t.replace(/\s+$/, '').length;
        if (s >= 0) {
          // 尾巴碰到前面已經綁好的詞：併在一起
          while (parts.length && parts[parts.length - 1][1] > s) s = Math.min(s, parts.pop()[0]);
          if (end - s <= 14) parts.push([s, end]);
        }
      }
      if (!parts.length || (parts.length === 1 && parts[0][0] === 0 && parts[0][1] >= t.length && t.length > 14)) return;
      var f = document.createDocumentFragment(), at = 0;
      parts.forEach(function (p) {
        if (p[0] > at) f.appendChild(document.createTextNode(t.slice(at, p[0])));
        f.appendChild(nb(t.slice(p[0], p[1]))); at = p[1];
      });
      if (at < t.length) f.appendChild(document.createTextNode(t.slice(at)));
      node.parentNode.replaceChild(f, node);
    });
  }

  var mo = null, queued = false, runs = [];
  function run() {
    var now = Date.now();
    queued = false; runs = runs.filter(function (x) { return now - x < 1000; }).concat(now);
    if (mo) mo.disconnect();
    try { tidy(document.body); } catch (e) {}
    if (mo) mo.observe(document.body, { childList: true, subtree: true });
  }
  if (window.MutationObserver) mo = new MutationObserver(function () {
    if (queued) return;
    queued = true;
    // 一秒內改太多次就慢一點（選歌手頁的對戰畫面會一直改字）
    if (runs.length < 10) requestAnimationFrame(run); else setTimeout(run, 400);
  });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run); else run();
})();
