/* credits.js — /credits/ 選歌手頁（2026-11-29 建；同日改：選角→選歌手、歌手 1P 在左、耗耗本人也可選）
 *
 * 資料：先讀 /data/collabs.json，讀不到（404／壞掉）就退回 /data/collabs.sample.json。格式：
 *   { "updated": "YYYY-MM-DD",
 *     "hao": { "name": "陳則皞", "uri": "spotify:artist:…",
 *              "songs": [ …耗耗自己名下發的歌，結構同下面 songs… ] },
 *     "collaborators": [
 *       { "id": "網址用的短代號（英數、-）", "name": "顯示名稱", "uri": "spotify:artist:…",
 *         "img": "https://i.scdn.co/image/…"（沒有就 null）,
 *         "songs": [ { "title": "歌名", "trackId": "22 字的 Spotify track id", "roles": ["編曲", "製作人"] } ] } ] }
 *   roles＝陳則皞在這首歌負責什麼。選歌手格子：第一格是耗耗本人（有 hao.songs 才出現，網址 #vs/hao），
 *   其他歌手依「合作首數多→少」排，同數照檔案順序。統計「幾位歌手・幾首歌」含耗耗，歌（trackId＋歌名）不重複算。
 *
 *   對戰站位：左（1P）＝歌手、右＝陳則皞。選耗耗本人＝鏡像對戰：右邊原色，左邊同一隻換 2P 色（色相轉 180°）。
 *
 *   選填角色圖（之後換成全身畫素角色用）：歌手 "sprite": "/credits/sprites/xxx.png"、"hao": { "sprite": … }。
 *     有 sprite 就用那張當角色（透明背景最好；純色背景會從四邊把同色去掉），沒有才用現在的畫素小人＋頭像／黃狗。
 *     spriteFlip 的意思：「這張圖原本面向哪邊跟預設相反，就設 true」。
 *       歌手（左邊、要面向右）：預設圖面向右、照原樣畫；圖原本面向左 → "spriteFlip": true。
 *       耗耗（右邊、要面向左）：hao.spriteFlip 預設 true＝把面向右的圖翻成面向左；圖原本就面向左 → 設 false。
 *       鏡像對戰時左邊那隻耗耗自動反過來（面向右）。
 *
 * 音樂：用 Spotify 官方 iFrame API。按播放＝開打、暫停＝定格、中間倒數＝這首歌剩幾秒、歌放完＝這局結束。
 *   iFrame API 載不到／出錯 → 退回純 iframe ＋ 對打自己循環（倒數 99）。
 *
 * 兩個畫面同一頁：#（選歌手）／#vs/<id>（對戰）。用 history.pushState，瀏覽器上一頁會回到選歌手。
 * 不自動播任何聲音；prefers-reduced-motion 時對戰畫面停在靜態姿勢。
 */
(function () {
  'use strict';

  var DATA_URL = '/data/collabs.json';
  var SAMPLE_URL = '/data/collabs.sample.json';
  var SPRITE_URL = '/assets/mascot-hao.png?v=20260502walk2';
  var CAN_HOVER = window.matchMedia && window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  var REDUCED = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  var $ = function (id) { return document.getElementById(id); };
  var el = function (tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };

  var MASCOT = null;   // 黃狗 sprite sheet（耗耗本人的頭像格／對戰角色共用）
  var mascotReady = new Promise(function (res) {
    var im = new Image();
    im.onload = function () { MASCOT = im; res(im); };
    im.onerror = function () { res(null); };
    im.src = SPRITE_URL;
  });
  var HAO_ID = 'hao';
  var DATA = null;
  var LIST = [];          // sorted collaborators
  var BY_ID = {};
  var FACES = {};         // id -> { img: HTMLImageElement|null, cors: bool, ready: Promise }
  var cursor = 0;
  var lockedId = null;
  var currentView = null;
  var currentVsId = null;

  var PALETTE = ['#1f5b8b', '#b83a2a', '#4a8b3a', '#6e4d10', '#b8801f', '#3d83b8', '#5e4a30', '#8a5a2b'];

  function hash(s) { var h = 2166136261; for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }

  /* ---------------- data ---------------- */
  function loadJSON(url) {
    return fetch(url, { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); });
  }
  function loadData() {
    return loadJSON(DATA_URL).catch(function () { return loadJSON(SAMPLE_URL); });
  }

  function haoRoles(c) {
    var count = {}, order = [];
    (c.songs || []).forEach(function (s) {
      (s.roles || []).forEach(function (r) { if (!(r in count)) { count[r] = 0; order.push(r); } count[r]++; });
    });
    return order.sort(function (a, b) { return count[b] - count[a] || order.indexOf(a) - order.indexOf(b); });
  }
  function songKey(s) { return (s.trackId || '') + '|' + (s.title || ''); }

  /* ---------------- pixel faces ---------------- */
  function initials(name) {
    name = String(name || '?').trim();
    if (/^[\x00-\x7F]+$/.test(name)) {
      var w = name.split(/[\s._-]+/).filter(Boolean);
      return ((w[0] || '?')[0] + (w[1] ? w[1][0] : '')).toUpperCase();
    }
    return Array.from(name)[0];
  }

  // Spotify 圖片 640px 版本換成 160px 版本，省流量（失敗就退回原圖）
  function smallVariant(url) {
    return url.replace('ab6761610000e5eb', 'ab6761610000f178').replace('ab67616d0000b273', 'ab67616d00004851');
  }
  function loadImg(src, cors) {
    return new Promise(function (res, rej) {
      var im = new Image();
      if (cors) im.crossOrigin = 'anonymous';
      im.decoding = 'async';
      im.onload = function () { res(im); };
      im.onerror = rej;
      im.src = src;
    });
  }
  function prepFace(c) {
    if (FACES[c.id]) return FACES[c.id];
    var f = { img: null, cors: false };
    if (c.isHao && !c.img) { f.ready = mascotReady.then(function () { return f; }); FACES[c.id] = f; return f; }
    if (!c.img) { f.ready = Promise.resolve(f); FACES[c.id] = f; return f; }
    var small = smallVariant(c.img);
    var tries = [[small, true], [c.img, true], [small, false], [c.img, false]];
    if (small === c.img) tries = [[c.img, true], [c.img, false]];
    f.ready = tries.reduce(function (p, t) {
      return p.catch(function () { return loadImg(t[0], t[1]).then(function (im) { f.img = im; f.cors = t[1]; }); });
    }, Promise.reject()).catch(function () {}).then(function () { return f; });
    FACES[c.id] = f;
    return f;
  }

  // 畫成 n×n 的小像素臉；放大交給 CSS image-rendering: pixelated
  function drawFace(canvas, c, n) {
    if (c.isHao && !c.img && MASCOT) {
      // 耗耗本人：用黃狗第 1 格，整數倍放大（格子 32、面板 64）
      var m = n >= 32 ? 64 : 32, k = m / 32;
      canvas.width = canvas.height = m;
      var hc = canvas.getContext('2d');
      hc.imageSmoothingEnabled = false;
      hc.fillStyle = '#1f5b8b'; hc.fillRect(0, 0, m, m);
      hc.fillStyle = 'rgba(255,255,255,.22)'; hc.fillRect(0, 0, m, k); hc.fillRect(0, 0, k, m);
      hc.fillStyle = 'rgba(0,0,0,.28)'; hc.fillRect(0, m - k, m, k); hc.fillRect(m - k, 0, k, m);
      hc.drawImage(MASCOT, 2, 4, 25, 16, Math.round((m - 25 * k) / 2), Math.round((m - 16 * k) / 2) + k, 25 * k, 16 * k);
      return;
    }
    canvas.width = n; canvas.height = n;
    var ctx = canvas.getContext('2d');
    var f = FACES[c.id];
    if (f && f.img) {
      var im = f.img, s = Math.min(im.naturalWidth, im.naturalHeight);
      var sx = (im.naturalWidth - s) / 2, sy = (im.naturalHeight - s) / 2;
      // 兩段縮小，邊緣比較乾淨
      var mid = document.createElement('canvas');
      mid.width = mid.height = n * 4;
      var mctx = mid.getContext('2d');
      mctx.imageSmoothingEnabled = true; mctx.imageSmoothingQuality = 'high';
      mctx.drawImage(im, sx, sy, s, s, 0, 0, n * 4, n * 4);
      ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(mid, 0, 0, n * 4, n * 4, 0, 0, n, n);
      if (f.cors) posterize(ctx, n);
      return;
    }
    // 沒有照片：像素字首方塊
    var col = PALETTE[hash(c.id || c.name) % PALETTE.length];
    ctx.fillStyle = col; ctx.fillRect(0, 0, n, n);
    var u = Math.max(1, Math.round(n / 16));
    ctx.fillStyle = 'rgba(255,255,255,.22)'; ctx.fillRect(0, 0, n, u); ctx.fillRect(0, 0, u, n);
    ctx.fillStyle = 'rgba(0,0,0,.28)'; ctx.fillRect(0, n - u, n, u); ctx.fillRect(n - u, 0, u, n);
    // 字首用 Cubic 11 原生 12px 畫（才是乾淨的像素字），再整數倍放大
    var t = initials(c.name), k = n >= 28 ? 2 : 1;
    var sh = glyph(t, '#2a1f12'), fg = glyph(t, '#f3ead4');
    var gw = fg.w * k, gh = 13 * k;
    var gx = Math.round((n - gw) / 2), gy = Math.round((n - gh) / 2);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(sh.c, 0, 0, fg.w, 13, gx + k, gy + k, gw, gh);
    ctx.drawImage(fg.c, 0, 0, fg.w, 13, gx, gy, gw, gh);
  }
  var GLYPHS = {};
  function glyph(t, color) {
    var key = t + color;
    if (GLYPHS[key]) return GLYPHS[key];
    var c = document.createElement('canvas'); c.width = 32; c.height = 13;
    var g = c.getContext('2d');
    g.font = '12px "Cubic 11", monospace';
    g.textBaseline = 'top';
    g.fillStyle = color;
    var w = Math.max(1, Math.min(32, Math.ceil(g.measureText(t).width)));
    g.fillText(t, 0, 0);
    try { // 去反鋸齒 → 硬邊像素
      var d = g.getImageData(0, 0, 32, 13), p = d.data;
      for (var i = 3; i < p.length; i += 4) p[i] = p[i] > 100 ? 255 : 0;
      g.putImageData(d, 0, 0);
    } catch (e) {}
    return (GLYPHS[key] = { c: c, w: w });
  }
  function posterize(ctx, n) {
    try {
      var d = ctx.getImageData(0, 0, n, n), p = d.data, L = 6, st = 255 / (L - 1);
      for (var i = 0; i < p.length; i += 4) {
        // 微暖色調，貼近羊皮紙色票
        var r = p[i] * 1.04 + 6, g = p[i + 1] * 1.0 + 2, b = p[i + 2] * 0.9;
        p[i] = Math.min(255, Math.round(r / st) * st);
        p[i + 1] = Math.min(255, Math.round(g / st) * st);
        p[i + 2] = Math.min(255, Math.round(b / st) * st);
      }
      ctx.putImageData(d, 0, 0);
    } catch (e) { /* 跨網域圖：保持原色 */ }
  }

  /* ---------------- VIEW 1：選歌手 ---------------- */
  var tiles = [];

  function buildSelect() {
    var songs = {};
    LIST.forEach(function (c) { (c.songs || []).forEach(function (s) { songs[songKey(s)] = 1; }); });
    var nSongs = Object.keys(songs).length;
    var cnt = $('selCount');
    cnt.textContent = '';
    cnt.appendChild(el('b', null, String(LIST.length)));
    cnt.appendChild(document.createTextNode('位歌手・'));
    cnt.appendChild(el('b', null, String(nSongs)));
    cnt.appendChild(document.createTextNode('首歌'));
    if (DATA.updated) $('selUpdated').textContent = '資料更新：' + DATA.updated;

    var grid = $('grid');
    grid.textContent = '';
    tiles = LIST.map(function (c, i) {
      var b = el('button', 'cr-tile');
      b.type = 'button';
      b.dataset.id = c.id;
      b.tabIndex = -1;
      b.setAttribute('aria-label', c.name + '，' + songsLabel(c));
      b.setAttribute('aria-pressed', 'false');
      var cv = el('canvas');
      cv.setAttribute('aria-hidden', 'true');
      drawFace(cv, c, 24);
      b.appendChild(cv);
      prepFace(c).ready.then(function (f) { if (f.img) drawFace(cv, c, 24); });
      b.addEventListener('click', function () { onTile(i); });
      b.addEventListener('mouseenter', function () { setCursor(i, false); });
      b.addEventListener('focus', function () { setCursor(i, false); });
      grid.appendChild(b);
      return b;
    });
    grid.addEventListener('keydown', onGridKey);
    setCursor(0, false);
    renderPanel(false, CAN_HOVER ? LIST[0] : null);
  }

  function setCursor(i, focus) {
    if (!tiles.length) return;
    i = Math.max(0, Math.min(tiles.length - 1, i));
    if (tiles[cursor]) { tiles[cursor].classList.remove('is-cursor'); tiles[cursor].tabIndex = -1; }
    cursor = i;
    var t = tiles[i];
    t.classList.add('is-cursor');
    t.tabIndex = 0;
    if (focus) t.focus({ preventScroll: false });
    var c = LIST[i];
    $('stripName').textContent = c.name;
    $('stripMeta').textContent = songsLabel(c);
    if (!lockedId && CAN_HOVER && currentView !== 'vs') renderPanel(false, c);
  }

  function songsLabel(c) { return (c.isHao ? '自己的歌 ' : '合作 ') + (c.songs || []).length + ' 首'; }

  function columns() {
    if (tiles.length < 2) return 1;
    var top = tiles[0].offsetTop, n = 0;
    for (var i = 0; i < tiles.length && tiles[i].offsetTop === top; i++) n++;
    return n || 1;
  }

  function onGridKey(e) {
    var cols = columns(), k = e.key, n = null;
    if (k === 'ArrowRight') n = cursor + 1;
    else if (k === 'ArrowLeft') n = cursor - 1;
    else if (k === 'ArrowDown') n = cursor + cols;
    else if (k === 'ArrowUp') n = cursor - cols;
    else if (k === 'Home') n = 0;
    else if (k === 'End') n = tiles.length - 1;
    if (n === null) return;
    e.preventDefault();
    if (n < 0 || n >= tiles.length) return;
    setCursor(n, true);
  }

  function onTile(i) {
    var c = LIST[i];
    setCursor(i, false);
    if (lockedId === c.id) { goVs(c.id); return; }
    lock(c.id);
  }

  function lock(id) {
    lockedId = id;
    tiles.forEach(function (t) {
      var on = t.dataset.id === id;
      t.classList.toggle('is-locked', on);
      t.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    renderPanel(true);
  }
  function unlock() {
    if (!lockedId) return;
    lockedId = null;
    tiles.forEach(function (t) { t.classList.remove('is-locked'); t.setAttribute('aria-pressed', 'false'); });
    renderPanel(false, CAN_HOVER ? LIST[cursor] : null);
  }

  // preview＝桌機滑鼠停在頭像上（還沒選定）時的預覽
  function renderPanel(animate, preview) {
    var p = $('panel');
    p.textContent = '';
    var c = (lockedId && BY_ID[lockedId]) || preview || null;
    var locked = !!(lockedId && BY_ID[lockedId]);
    p.classList.toggle('is-locked', locked);
    p.classList.toggle('is-preview', !locked && !!c);

    var tag = el('div', 'cr-panel__tag');
    tag.appendChild(el('span', null, locked ? 'SINGER · 1P' : 'CHOOSE'));
    tag.appendChild(el('b', null, locked ? 'LOCKED' : (c ? 'PREVIEW' : '1P ?')));
    p.appendChild(tag);

    var face = el('div', 'cr-panel__face');
    var info = el('div', 'cr-panel__info');
    if (!c) {
      face.classList.add('cr-panel__face--empty');
      face.appendChild(el('span', null, '?'));
      info.appendChild(el('h2', 'cr-panel__name', '選一位歌手'));
      info.appendChild(el('p', 'cr-panel__hint', '點頭像選定，看看我們一起做了哪些歌。'));
      p.appendChild(face); p.appendChild(info);
      return;
    }
    var cv = el('canvas');
    cv.setAttribute('aria-hidden', 'true');
    drawFace(cv, c, 32);
    prepFace(c).ready.then(function (f) { if (f.img && cv.isConnected) drawFace(cv, c, 32); });
    face.appendChild(cv);

    info.appendChild(el('h2', 'cr-panel__name', c.name));
    var dl = el('dl', 'cr-stats');
    var r1 = el('div'); r1.appendChild(el('dt', null, c.isHao ? '自己的歌' : '合作'));
    var dd1 = el('dd'); dd1.appendChild(el('b', null, String((c.songs || []).length))); dd1.appendChild(document.createTextNode('首'));
    r1.appendChild(dd1); dl.appendChild(r1);
    var roles = haoRoles(c);
    if (roles.length) {
      var r2 = el('div'); r2.appendChild(el('dt', null, 'Hao 負責'));
      r2.appendChild(el('dd', null, roles.join('・'))); dl.appendChild(r2);
    }
    info.appendChild(dl);
    var titles = (c.songs || []).slice(0, 3).map(function (s) { return '《' + s.title + '》'; }).join('');
    if (titles) info.appendChild(el('p', 'cr-panel__hint cr-panel__songs', titles + ((c.songs || []).length > 3 ? '⋯⋯' : '')));
    if (!locked) {
      p.appendChild(face); p.appendChild(info);
      p.appendChild(el('p', 'cr-panel__hint cr-panel__cta', '點一下頭像（或按 Enter）選定'));
      return;
    }

    var btn = el('button', 'btn btn--primary cr-ready cr-panel__ready');
    btn.type = 'button';
    btn.appendChild(document.createTextNode('確認 ▶'));
    btn.appendChild(el('span', null, 'READY'));
    btn.addEventListener('click', function () { goVs(c.id); });

    p.appendChild(face); p.appendChild(info); p.appendChild(btn);
    if (!animate) return;
    // 手機：鎖定後把上方面板帶進畫面
    var r = p.getBoundingClientRect();
    if (r.top < 0 || r.bottom > window.innerHeight) p.scrollIntoView({ block: 'nearest', behavior: REDUCED ? 'auto' : 'smooth' });
  }

  /* ---------------- routing ---------------- */
  function parseHash() {
    var m = location.hash.match(/^#vs\/(.+)$/);
    if (!m) return null;
    var id = decodeURIComponent(m[1]);
    return BY_ID[id] ? id : null;
  }
  function route() {
    var id = parseHash();
    if (id) showVs(id); else showSelect();
  }
  function goVs(id) {
    history.pushState({ cr: 'vs', id: id }, '', '#vs/' + encodeURIComponent(id));
    showVs(id);
  }
  function backToSelect() {
    if (history.state && history.state.cr === 'vs') history.back();
    else { history.replaceState(null, '', location.pathname + location.search); showSelect(); }
  }

  var BASE_TITLE = document.title;
  function showSelect() {
    if (currentView === 'select') return;
    currentView = 'select';
    currentVsId = null;
    Fight.stop();
    Music.stop();  // 停掉試聽
    $('viewVs').hidden = true;
    $('viewSelect').hidden = false;
    document.body.dataset.view = 'select';
    document.title = BASE_TITLE;
    window.scrollTo(0, 0);
    if (lockedId) {
      var i = LIST.findIndex(function (c) { return c.id === lockedId; });
      if (i >= 0) setCursor(i, true);
    }
  }

  function showVs(id) {
    if (currentView === 'vs' && currentVsId === id) return;
    currentView = 'vs';
    currentVsId = id;
    var c = BY_ID[id];
    if (lockedId !== id) lock(id);
    var i = LIST.indexOf(c);
    if (i >= 0) setCursor(i, false);

    $('viewSelect').hidden = true;
    $('viewVs').hidden = false;
    document.body.dataset.view = 'vs';
    var haoName = (DATA.hao && DATA.hao.name) || '陳則皞';
    document.title = c.name + ' VS ' + haoName + '｜選歌手｜巷弄故事館 MR. ALLEYS';
    var vt = $('vsTitle'); vt.textContent = '';
    vt.appendChild(document.createTextNode(c.name));
    vt.appendChild(el('i', null, 'VS'));
    vt.appendChild(document.createTextNode(haoName));
    $('vsNameL').textContent = c.name;     // 左（1P）＝歌手
    $('vsNameR').textContent = haoName;    // 右＝陳則皞
    $('arena').setAttribute('aria-label', c.name + ' 與 ' + haoName + ' 的像素小人對打動畫');
    renderSongs(c);
    window.scrollTo(0, 0);
    prepFace(c).ready.then(function () { if (currentVsId === id) Fight.start(c); });
    if (CAN_HOVER) $('vsBack').focus({ preventScroll: true });  // 手機不搶焦點（不然按鈕一直亮框）
  }

  function renderSongs(c) {
    var songs = c.songs || [];
    $('vsSongCount').textContent = (c.isHao ? '陳則皞的歌・' : '合作曲目・') + songs.length + ' 首';
    var ol = $('vsSongs');
    ol.textContent = '';
    songs.forEach(function (s, i) {
      var li = el('li');
      var b = el('button', 'vs-song');
      b.type = 'button';
      b.appendChild(el('span', 'vs-song__no', String(i + 1).padStart(2, '0')));
      b.appendChild(el('span', 'vs-song__title', s.title));
      b.appendChild(el('span', 'vs-song__state', ''));
      var roles = el('span', 'vs-song__roles');
      (s.roles || []).forEach(function (r, j) { roles.appendChild(el('span', 'vs-role' + (j === 0 ? ' vs-role--lead' : ''), r)); });
      b.appendChild(roles);
      b.addEventListener('click', function () { playSong(c, i); });
      li.appendChild(b);
      ol.appendChild(li);
    });
    playSong(c, 0, true);
  }

  // 退回模式用：換歌＝換一個新的 iframe（直接改 src 會在瀏覽器歷史多塞一筆，「上一頁」就回不到選歌手）
  function setPlayer(src) {
    var old = $('vsPlayer');
    if (src && old.getAttribute('src') === src) return old;
    var f = document.createElement('iframe');
    f.id = 'vsPlayer';
    f.title = 'Spotify 試聽';
    f.width = '100%'; f.height = '152';
    f.setAttribute('frameborder', '0');
    f.setAttribute('allow', 'autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture');
    f.setAttribute('loading', 'lazy');
    if (src) f.src = src;
    old.parentNode.replaceChild(f, old);
    return f;
  }
  function blankPlayer() {
    var old = $('vsPlayer');
    var d = el('div'); d.id = 'vsPlayer';
    if (old) old.parentNode.replaceChild(d, old); else $('vsPlayerWrap').appendChild(d);
  }

  /* ---------------- 音樂：Spotify iFrame API ---------------- */
  var Music = (function () {
    var API_URL = 'https://open.spotify.com/embed/iframe-api/v1';
    var mode = 'loading';          // 'loading' → 'api'（跟著播放走）或 'plain'（退回純 iframe）
    var apiPromise = null, ctrl = null, ctrlUri = null, want = null, ended = false, lastPos = 0, gen = 0;

    function loadApi() {
      if (apiPromise) return apiPromise;
      apiPromise = new Promise(function (res, rej) {
        if (window.SpotifyIframeApi) { res(window.SpotifyIframeApi); return; }
        var to = setTimeout(function () { rej(new Error('timeout')); }, 8000);
        var prev = window.onSpotifyIframeApiReady;
        window.onSpotifyIframeApiReady = function (api) {
          clearTimeout(to); window.SpotifyIframeApi = api; res(api);
          if (typeof prev === 'function') try { prev(api); } catch (e) {}
        };
        var sc = document.createElement('script');
        sc.src = API_URL; sc.async = true;
        sc.onerror = function () { clearTimeout(to); rej(new Error('load')); };
        document.head.appendChild(sc);
      });
      return apiPromise;
    }

    function fallback(why) {
      if (mode === 'plain') return;
      mode = 'plain';
      try { if (ctrl) ctrl.destroy(); } catch (e) {}
      ctrl = null; ctrlUri = null;
      if (!$('vsPlayer')) blankPlayer();
      if (want) setPlayer('https://open.spotify.com/embed/track/' + encodeURIComponent(want.trackId) + '?utm_source=generator&theme=0');
      Fight.setMode('auto');
      if (window.console) console.info('[credits] Spotify iFrame API 用不了，改用一般播放器：', why && why.message);
    }

    // Spotify 的 playback_update → 換算成「在播嗎／剩幾秒／放完了沒」交給對打
    function onUpdate(e) {
      var d = (e && e.data) || {};
      if (!want || (d.playingURI && String(d.playingURI).indexOf(want.trackId) < 0)) return;  // 舊歌的殘餘事件
      var dur = Number(d.duration) || 0, pos = Number(d.position) || 0;
      // 放完：Spotify 會停下來，位置停在結尾，或跳回 0
      var atEnd = dur > 0 && (pos >= dur - 1200 || (pos === 0 && lastPos >= dur - 2500));
      var isEnd = !!d.isPaused && atEnd;
      if (!d.isPaused && !d.isBuffering) ended = false;
      if (isEnd) ended = true;
      lastPos = pos;
      handle({ playing: !d.isPaused && !d.isBuffering && !isEnd, buffering: !!d.isBuffering && !d.isPaused, pos: isEnd ? dur : pos, dur: dur, ended: isEnd });
    }
    function handle(m) { Fight.music(m); }   // 測試時可以直接餵假事件：window.__creditsMusic(m)

    function makeController(uri, myGen) {
      blankPlayer();
      var host = $('vsPlayer');
      var done = false;
      var to = setTimeout(function () { if (!done && myGen === gen) fallback(new Error('controller timeout')); }, 8000);
      try {
        window.SpotifyIframeApi.createController(host, { uri: uri, width: '100%', height: 152 }, function (c) {
          done = true; clearTimeout(to);
          if (myGen !== gen) { try { c.destroy(); } catch (e) {} return; }
          ctrl = c; ctrlUri = uri;
          c.addListener('playback_update', onUpdate);
          if (want && 'spotify:track:' + want.trackId !== uri) load(want);
        });
      } catch (e) { clearTimeout(to); fallback(e); }
    }

    function load(song) {
      want = song; ended = false; lastPos = 0;
      if (!song || !song.trackId) { if (mode === 'plain') setPlayer(null); return; }
      var uri = 'spotify:track:' + song.trackId;
      if (mode === 'plain') { setPlayer('https://open.spotify.com/embed/track/' + encodeURIComponent(song.trackId) + '?utm_source=generator&theme=0'); return; }
      var myGen = gen;
      loadApi().then(function () {
        if (myGen !== gen || mode === 'plain' || want !== song) return;
        mode = 'api';
        if (ctrl && ctrlUri === uri) return;
        // 換歌：重建一個播放器（loadUri 換 src 可能在瀏覽器歷史多塞一筆，重建最穩）
        if (ctrl) { try { ctrl.destroy(); } catch (e) {} ctrl = null; ctrlUri = null; }
        makeController(uri, myGen);
      }).catch(fallback);
    }

    function stop() {
      gen++;
      want = null;
      if (ctrl) { try { ctrl.destroy(); } catch (e) {} }
      ctrl = null; ctrlUri = null;
      blankPlayer();
      if (mode === 'api') mode = 'loading';  // 下次進來重新建播放器；plain 就維持 plain
    }

    window.__creditsMusic = handle;
    return { load: load, stop: stop, mode: function () { return mode; }, controller: function () { return ctrl; } };
  })();

  function playSong(c, i, initial) {
    var s = (c.songs || [])[i];
    var btns = $('vsSongs').querySelectorAll('.vs-song');
    btns.forEach(function (b, j) {
      var on = j === i;
      if (on) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current');
      b.querySelector('.vs-song__state').textContent = on ? '▶ 這一局' : '▷ 換這首';
    });
    var full = $('vsFull');
    if (s && s.trackId) { full.href = 'https://open.spotify.com/track/' + encodeURIComponent(s.trackId); full.hidden = false; }
    else full.hidden = true;
    Fight.newTrack(i);
    Music.load(s || null);
    if (!initial) {
      var cab = document.querySelector('.vs-cabinet');
      var r = cab.getBoundingClientRect();
      if (r.top < 0 || r.bottom > window.innerHeight) cab.scrollIntoView({ block: 'start', behavior: REDUCED ? 'auto' : 'smooth' });
    }
  }

  /* ---------------- VIEW 2：對打動畫 ---------------- */
  var Fight = (function () {
    // 舞台邏輯像素：高 192 固定（背景圖 1024 高 → 1 邏輯像素≈5.3 圖像素，機車≈33、音箱≈27，角色比例對得上）
    // 寬依舞台比例：電腦 3:2＝288、手機 4:3＝256。GY＝腳底線，在畫面高 83%（背景下 1/3 的路面）
    var H = 192, GY = Math.round(192 * 0.83), W = 288;
    var MQ_MOBILE = window.matchMedia ? window.matchMedia('(max-width: 600px)') : null;
    var STAGE_FULL = '/credits/stage-alley.jpg', STAGE_SMALL = '/credits/stage-alley-768.jpg';
    var stagePhoto = null, stageTried = {};   // stagePhoto=false → 圖載不到，改畫 canvas 備援背景
    var cv, ctx, bg = null, sprite = null, raf = 0, last = 0;
    var collab = null, head = null, shirt = '#1f5b8b', pants = '#2a1f12';
    var L, R, st, fx = [], notes = [];
    var POPS = ['咚！', '啪！', '鏘！', '碰！', '叮！', '嘿！'];
    var running = false, started = false;
    // mode：'music' 跟著 Spotify 播放走（預設）；'auto' iFrame API 用不了時自己循環
    var mode = 'music';
    var mus = { playing: false, pos: 0, dur: 0, at: 0, track: 0 };
    var PROMPT_START = '按下面播放，開打！', PROMPT_AGAIN = '再按一次播放，再來一局！';
    // 兩邊角色：L＝歌手（面向右）、R＝陳則皞（面向左）
    // kind：'person'（畫素小人＋頭像）／'dog'（黃狗 sheet）／'sprite'（選填角色圖，已翻好方向）
    var SIDE = { L: { kind: 'person', faceRight: true, glove: '#1f5b8b' }, R: { kind: 'dog', faceRight: false, glove: '#b83a2a' } };
    var sheet2P = null;              // 2P 色的黃狗 sheet（鏡像對戰用）
    var lastTimerText = '';

    function rnd(a, b) { return a + Math.random() * (b - a); }

    function reset() {
      L = { x: Math.round(W * 0.2), hp: 100, flash: 0, kb: 0, pose: 'idle', frame: 0, jump: 0 };
      R = { x: Math.round(W * 0.8), hp: 100, flash: 0, kb: 0, pose: 'idle', frame: 0, jump: 0 };
      st = { phase: mode === 'music' ? 'waiting' : 'intro', t: 0, timer: 99, tick: 0, next: 900, atk: null, track: (st && st.track != null) ? st.track : 0 };
      fx = [];
      if ($('arenaFx')) clearFx();
      setHP(true);
      setTimer();
    }

    function setHP(instant) {
      [['L', L], ['R', R]].forEach(function (p) {
        var f = $('hpFill' + p[0]), tr = $('hpTrail' + p[0]);
        var v = Math.max(0, p[1].hp) / 100;
        if (instant) { f.style.transition = tr.style.transition = 'none'; }
        f.style.transform = 'scaleX(' + v + ')';
        tr.style.transform = 'scaleX(' + v + ')';
        if (instant) { void f.offsetWidth; f.style.transition = tr.style.transition = ''; }
      });
    }
    // 音樂模式：倒數＝這首歌剩下幾秒（duration − position，向上取整；播放中用時間差補間）
    function remaining() {
      if (!mus.dur) return null;
      var pos = mus.pos + (mus.playing ? performance.now() - mus.at : 0);
      return Math.max(0, Math.ceil((mus.dur - pos) / 1000));
    }
    function setTimer() {
      var t = $('vsTimer'), txt, low;
      if (mode === 'music') {
        var r = remaining();
        txt = r == null ? '--' : String(r).padStart(2, '0');
        low = r != null && r <= 10 && mus.playing;
      } else {
        txt = String(Math.max(0, st.timer)).padStart(2, '0');
        low = st.timer <= 10;
      }
      if (txt !== lastTimerText) { t.textContent = txt; lastTimerText = txt; }
      t.classList.toggle('is-low', !!low);
    }
    function prompt(text) {
      var p = $('vsPrompt');
      if (!text) { p.hidden = true; return; }
      p.lastChild.textContent = text;
      p.hidden = false;
    }
    function setPaused(on) { $('arenaWrap').classList.toggle('is-paused', !!on); }

    /* ----- background: 黃昏巷弄 ----- */
    function px(c, x, y, w, h, col) { c.fillStyle = col; c.fillRect(x, y, w || 1, h || 1); }
    function buildBg() {
      var b = document.createElement('canvas'); b.width = W; b.height = H;
      var c = b.getContext('2d');
      // sky bands with dithered seams
      var bands = [[0, '#1b2433'], [16, '#22344a'], [30, '#2f5677'], [44, '#9a5f3c'], [55, '#c98b3e'], [65, '#e2a94e'], [75, '#f0c879']];
      bands.forEach(function (bd, i) {
        var y0 = bd[0], y1 = bands[i + 1] ? bands[i + 1][0] : H;
        px(c, 0, y0, W, y1 - y0, bd[1]);
        if (i > 0) for (var x = 0; x < W; x++) { if ((x % 2) === 0) px(c, x, y0, 1, 1, bands[i - 1][1]); if ((x % 4) === 1) px(c, x, y0 + 1, 1, 1, bands[i - 1][1]); }
      });
      // stars
      [[12, 6], [40, 11], [77, 4], [118, 9], [150, 3], [181, 12], [210, 7], [230, 15], [96, 15], [60, 22]].forEach(function (s) { px(c, s[0], s[1], 1, 1, '#f3ead4'); });
      // setting sun behind skyline
      c.fillStyle = '#f7dc9c';
      for (var r = 0; r < 16; r++) { var hw = Math.round(Math.sqrt(16 * 16 - r * r)); c.fillRect(146 - hw, 80 - r, hw * 2, 1); }
      c.fillStyle = '#fbe9bd';
      for (var r2 = 0; r2 < 10; r2++) { var hw2 = Math.round(Math.sqrt(100 - r2 * r2)); c.fillRect(146 - hw2, 80 - r2, hw2 * 2, 1); }
      // far skyline
      var far = '#6b4a2e';
      var fb = [[0, 72, 22], [22, 66, 16], [38, 74, 20], [58, 68, 14], [72, 76, 24], [96, 70, 18], [114, 78, 14], [128, 84, 12], [156, 82, 12], [168, 70, 18], [186, 74, 22], [206, 66, 16], [222, 72, 18]];
      fb.forEach(function (q) {
        px(c, q[0], q[1], q[2], 92 - q[1], far);
        for (var wy = q[1] + 4; wy < 88; wy += 6) for (var wx = q[0] + 2; wx < q[0] + q[2] - 2; wx += 4)
          if (hash('f' + wx + ',' + wy) % 7 === 0) px(c, wx, wy, 2, 2, '#c48a45');
      });
      // near buildings (alley walls) with lit windows
      var near = '#3b2a1b', edge = '#4f3923';
      var nb = [[0, 46, 30], [30, 58, 24], [54, 66, 18], [168, 64, 20], [188, 52, 26], [214, 40, 26]];
      nb.forEach(function (q) {
        px(c, q[0], q[1], q[2], 96 - q[1], near);
        px(c, q[0], q[1], q[2], 2, edge);
        for (var wy = q[1] + 6; wy < 88; wy += 8) for (var wx = q[0] + 3; wx < q[0] + q[2] - 4; wx += 6) {
          var lit = (hash(wx + ',' + wy) % 5) < 2;
          px(c, wx, wy, 3, 4, lit ? '#f3c96a' : '#2a1f12');
          if (lit) px(c, wx, wy, 3, 1, '#fbe3a0');
        }
      });
      // AC units & a vertical shop sign
      px(c, 24, 70, 6, 5, '#8a7556'); px(c, 25, 71, 4, 3, '#5e4a30');
      px(c, 196, 66, 7, 5, '#8a7556'); px(c, 197, 67, 5, 3, '#5e4a30');
      px(c, 50, 44, 8, 26, '#2a1f12'); px(c, 51, 45, 6, 24, '#b83a2a');
      for (var k = 0; k < 3; k++) { px(c, 53, 48 + k * 7, 2, 4, '#f3ead4'); px(c, 52, 49 + k * 7, 4, 1, '#f3ead4'); }
      // utility pole + wires with lights
      px(c, 160, 20, 3, 76, '#2a1f12'); px(c, 154, 26, 15, 2, '#2a1f12');
      function wire(x0, y0, x1, y1, sag, lights) {
        for (var x = x0; x <= x1; x++) {
          var t = (x - x0) / (x1 - x0), y = Math.round(y0 + (y1 - y0) * t + sag * 4 * t * (1 - t));
          px(c, x, y, 1, 1, '#1a130b');
          if (lights && x % 9 === 0) { px(c, x - 1, y + 1, 3, 2, (x / 9) % 2 ? '#f3c96a' : '#e06a4f'); }
        }
      }
      wire(0, 30, 160, 27, 10, true); wire(163, 27, 239, 34, 6, true); wire(0, 38, 160, 28, 7, false); wire(163, 28, 239, 22, 4, false);
      // ground: worn tiles
      px(c, 0, 96, W, H - 96, '#8a7556');
      for (var gy = 96; gy < H; gy += 6) {
        px(c, 0, gy, W, 1, '#6e5a3e');
        var off = ((gy / 6) % 2) * 8;
        for (var gx = off; gx < W; gx += 16) px(c, gx, gy, 1, 6, '#6e5a3e');
      }
      px(c, 0, 96, W, 2, '#5e4a30');
      for (var hx = 0; hx < W; hx += 3) px(c, hx, 98 + (hx % 2), 1, 1, '#a08a66');
      // amp stacks at both sides
      function amp(x) {
        px(c, x, 80, 20, 30, '#2a1f12'); px(c, x + 1, 81, 18, 4, '#b8801f');
        for (var yy = 87; yy < 108; yy += 2) for (var xx = x + 2; xx < x + 18; xx += 2) px(c, xx, yy, 1, 1, '#5e4a30');
        px(c, x + 3, 82, 2, 2, '#e06a4f'); px(c, x + 15, 82, 2, 2, '#f3ead4');
      }
      amp(2); amp(218);
      return b;
    }

    /* ----- fighters ----- */
    // 選填角色圖：腳底對齊地面；出拳時往前衝幾格；被打時整張閃白
    function drawSpriteFighter(c, f, spr, dir) {
      var lunge = f.pose === 'punch' ? 4 * dir : 0;
      var bob = f.pose === 'idle' && ((f.frame | 0) % 2) ? 1 : 0;
      var x = Math.round(f.x - spr.width / 2 + lunge), y = GY - spr.height - Math.round(f.jump) + bob;
      if (f.flash > 0) {
        var tmp = document.createElement('canvas'); tmp.width = spr.width; tmp.height = spr.height;
        var t = tmp.getContext('2d'); t.drawImage(spr, 0, 0);
        t.globalCompositeOperation = 'source-atop'; t.fillStyle = '#fff8e0'; t.fillRect(0, 0, tmp.width, tmp.height);
        c.drawImage(tmp, x, y);
      } else c.drawImage(spr, x, y);
    }

    // 把原生朝向畫好的小畫布貼到舞台；要反方向就左右鏡射（ax＝角色中心在小畫布裡的 x）
    function blit(c, tmp, cx, top, ax, mirror) {
      if (!mirror) { c.drawImage(tmp, Math.round(cx) - ax, top); return; }
      c.save(); c.translate(Math.round(cx) + (tmp.width - ax), 0); c.scale(-1, 1); c.drawImage(tmp, 0, top); c.restore();
    }

    // 黃狗（sheet 原生面向右）
    function drawDog(c, f, side) {
      var sheet = side.sheet || sprite;
      var fr = f.frame | 0;
      var tmp = document.createElement('canvas'); tmp.width = 72; tmp.height = 64;
      var t = tmp.getContext('2d'); t.imageSmoothingEnabled = false;
      if (sheet) t.drawImage(sheet, fr * 32, 0, 32, 32, 0, 0, 64, 64);
      else { t.fillStyle = '#d4a13a'; t.fillRect(6, 10, 44, 28); }
      var g = side.glove || '#b83a2a';
      // 拳擊手套（前方）
      if (f.pose === 'punch') {
        t.fillStyle = '#2a1f12'; t.fillRect(50, 24, 8, 2);
        t.fillStyle = '#2a1f12'; t.fillRect(57, 19, 12, 11);
        t.fillStyle = g; t.fillRect(58, 20, 10, 9);
        t.fillStyle = 'rgba(255,255,255,.35)'; t.fillRect(59, 21, 4, 2);
        t.fillStyle = '#f3ead4'; t.fillRect(56, 27, 3, 3);
      } else {
        t.fillStyle = '#2a1f12'; t.fillRect(42, 27, 9, 8);
        t.fillStyle = g; t.fillRect(43, 28, 7, 6);
        t.fillStyle = 'rgba(255,255,255,.35)'; t.fillRect(44, 29, 3, 1);
      }
      if (f.flash > 0) { t.globalCompositeOperation = 'source-atop'; t.fillStyle = '#fff8e0'; t.fillRect(0, 0, 72, 64); }
      blit(c, tmp, f.x, GY - 40 - Math.round(f.jump), 29, !side.faceRight);   // sheet 腳底在第 20 列 ×2 = 40
    }

    // 畫素小人＋頭像（原生面向左）
    function drawPerson(c, f, side) {
      var cx = Math.round(f.x), gy = GY - Math.round(f.jump);
      var tmp = document.createElement('canvas'); tmp.width = 48; tmp.height = 52;
      var t = tmp.getContext('2d'); t.imageSmoothingEnabled = false;
      var ox = 24, oy = 50;  // feet anchor inside tmp
      function r(x, y, w, h, col) { t.fillStyle = col; t.fillRect(ox + x, oy + y, w, h); }
      var step = f.pose === 'walk' ? ((f.frame | 0) % 2) : 0;
      var bob = f.pose === 'idle' ? (((f.frame | 0) % 2) ? 1 : 0) : 0;
      // legs + shoes
      r(-5, -11 + step, 4, 10 - step, pants); r(1, -11, 4, 10 - (1 - step), pants);
      r(-7, -2, 6, 2, '#2a1f12'); r(1, -2, 6, 2, '#2a1f12');
      // torso
      r(-8, -24 + bob, 16, 14, '#2a1f12'); r(-7, -23 + bob, 14, 12, shirt);
      r(-7, -23 + bob, 14, 2, 'rgba(255,255,255,.25)');
      // back arm
      r(5, -22 + bob, 4, 9, '#2a1f12'); r(6, -21 + bob, 2, 7, shirt);
      // front arm (faces left)
      if (f.pose === 'punch') {
        r(-20, -21 + bob, 14, 4, '#2a1f12'); r(-19, -20 + bob, 12, 2, shirt);
        r(-24, -23 + bob, 6, 7, '#2a1f12'); r(-23, -22 + bob, 4, 5, '#e8c39a');
      } else if (f.pose === 'cheer') {
        r(-10, -34 + bob, 4, 12, '#2a1f12'); r(-9, -33 + bob, 2, 10, shirt); r(-11, -37 + bob, 5, 4, '#e8c39a');
      } else {
        r(-11, -22 + bob, 4, 9, '#2a1f12'); r(-10, -21 + bob, 2, 7, shirt);
        r(-12, -14 + bob, 5, 4, '#2a1f12'); r(-11, -13 + bob, 3, 2, '#e8c39a');
      }
      // head = pixelated face
      var hx = ox - 9, hy = oy - 43 + bob;
      t.fillStyle = '#2a1f12'; t.fillRect(hx, hy, 18, 18);
      if (head) t.drawImage(head, hx + 1, hy + 1, 16, 16);
      // headphones
      r(-9, -45 + bob, 18, 2, '#2a1f12');
      r(-11, -37 + bob, 3, 7, '#2a1f12'); r(-10, -36 + bob, 1, 5, '#b8801f');
      r(8, -37 + bob, 3, 7, '#2a1f12'); r(9, -36 + bob, 1, 5, '#b8801f');
      if (f.flash > 0) { t.globalCompositeOperation = 'source-atop'; t.fillStyle = '#fff8e0'; t.fillRect(0, 0, 48, 52); }
      blit(c, tmp, cx, gy - oy, ox, side.faceRight);
    }

    function drawFighter(c, f, side) {
      if (side.kind === 'sprite' && side.spr) drawSpriteFighter(c, f, side.spr, side.faceRight ? 1 : -1);
      else if (side.kind === 'dog') drawDog(c, f, side);
      else drawPerson(c, f, side);
    }
    function halfW(side) { return side.kind === 'sprite' && side.spr ? side.spr.width / 2 : side.kind === 'dog' ? 25 : 9; }
    function shadowW(side) { return side.kind === 'sprite' && side.spr ? Math.round(side.spr.width * 0.8) : side.kind === 'dog' ? 40 : 20; }

    // 2P 色：色相轉 180°（黃狗變藍狗；角色圖也適用）
    function hueShift(src, deg) {
      var out = document.createElement('canvas'); out.width = src.width || src.naturalWidth; out.height = src.height || src.naturalHeight;
      var g = out.getContext('2d'); g.drawImage(src, 0, 0);
      try {
        var d = g.getImageData(0, 0, out.width, out.height), p = d.data, rot = deg / 360;
        for (var i = 0; i < p.length; i += 4) {
          if (!p[i + 3]) continue;
          var r = p[i] / 255, gg = p[i + 1] / 255, b = p[i + 2] / 255;
          var mx = Math.max(r, gg, b), mn = Math.min(r, gg, b), l = (mx + mn) / 2, h = 0, s2 = 0;
          if (mx !== mn) {
            var dd = mx - mn; s2 = l > .5 ? dd / (2 - mx - mn) : dd / (mx + mn);
            h = mx === r ? (gg - b) / dd + (gg < b ? 6 : 0) : mx === gg ? (b - r) / dd + 2 : (r - gg) / dd + 4; h /= 6;
          }
          if (s2 < 0.12) continue;           // 白肚子、黑邊不動
          h = (h + rot) % 1;
          var q = l < .5 ? l * (1 + s2) : l + s2 - l * s2, pp = 2 * l - q;
          var f2 = function (t) { if (t < 0) t += 1; if (t > 1) t -= 1; return t < 1 / 6 ? pp + (q - pp) * 6 * t : t < .5 ? q : t < 2 / 3 ? pp + (q - pp) * (2 / 3 - t) * 6 : pp; };
          p[i] = Math.round(f2(h + 1 / 3) * 255); p[i + 1] = Math.round(f2(h) * 255); p[i + 2] = Math.round(f2(h - 1 / 3) * 255);
        }
        g.putImageData(d, 0, 0);
      } catch (e) {}
      return out;
    }

    function shadow(c, x, w) { c.fillStyle = 'rgba(20,12,16,.42)'; c.fillRect(Math.round(x - w / 2), GY - 1, w, 3); c.fillRect(Math.round(x - w / 2) + 3, GY + 2, w - 6, 1); }

    var NOTE = ['..##', '..#.', '..#.', '###.', '##..'];
    function drawNote(c, x, y, col) { NOTE.forEach(function (row, j) { for (var i = 0; i < row.length; i++) if (row[i] === '#') px(c, x + i, y + j, 1, 1, col); }); }
    function spark(c, x, y, age) {
      var s = age < 60 ? 3 : age < 120 ? 6 : 8, col = age < 120 ? '#fff3c4' : '#f3c96a';
      for (var i = -s; i <= s; i++) { px(c, x + i, y, 1, 1, col); px(c, x, y + i, 1, 1, col); }
      var d = Math.round(s * 0.6);
      for (var j = 1; j <= d; j++) { px(c, x + j, y + j, 1, 1, '#e06a4f'); px(c, x - j, y - j, 1, 1, '#e06a4f'); px(c, x + j, y - j, 1, 1, '#e06a4f'); px(c, x - j, y + j, 1, 1, '#e06a4f'); }
    }

    function render() {
      ctx.imageSmoothingEnabled = false;
      if (stagePhoto === false) ctx.drawImage(bg, 0, 0, bg.width, bg.height, 0, 0, W, H);  // 備援：舊的 canvas 巷口
      else ctx.clearRect(0, 0, W, H);
      notes.forEach(function (n) { drawNote(ctx, Math.round(n.x), Math.round(n.y), n.col); });
      shadow(ctx, L.x, shadowW(SIDE.L)); shadow(ctx, R.x, shadowW(SIDE.R));
      drawFighter(ctx, L, SIDE.L);
      drawFighter(ctx, R, SIDE.R);
      fx.forEach(function (e) { if (e.type === 'spark') spark(ctx, e.x, e.y, e.age); });
    }

    /* ----- DOM overlays ----- */
    function clearFx() { $('arenaFx').textContent = ''; }
    function pop(text, x, y) {
      var s = el('span', 'vs-pop', text);
      s.style.left = (x / W * 100) + '%'; s.style.top = (y / H * 100) + '%';
      $('arenaFx').appendChild(s);
      setTimeout(function () { s.remove(); }, 750);
    }
    function banner(en, zh) {
      var fxl = $('arenaFx');
      var old = fxl.querySelector('.vs-banner'); if (old) old.remove();
      if (!en) return;
      var b = el('div', 'vs-banner is-in');
      b.appendChild(el('span', 'vs-banner__en', en));
      if (zh) b.appendChild(el('span', 'vs-banner__zh', zh));
      fxl.appendChild(b);
    }

    /* ----- simulation ----- */
    var GAP = 40;
    function update(dt) {
      st.t += dt;
      [L, R].forEach(function (f) {
        f.flash = Math.max(0, f.flash - dt);
        if (f.kb) { var m = f.kb * Math.min(1, dt / 90); f.x += m; f.kb -= m; if (Math.abs(f.kb) < 0.3) f.kb = 0; }
      });
      notes.forEach(function (n) { n.y -= dt * 0.012; n.x += Math.sin((n.y + n.s) / 6) * 0.15; });
      notes = notes.filter(function (n) { return n.y > GY - 70; });
      if (Math.random() < dt / 1600 && notes.length < 3) notes.push({ x: rnd(W * 0.3, W * 0.7), y: GY - 34, s: rnd(0, 20), col: Math.random() < .5 ? '#ffd21f' : '#fff4cf' });
      fx.forEach(function (e) { e.age += dt; });
      fx = fx.filter(function (e) { return e.age < 180; });

      var walkAnim = function (f) { f.frame = (f.frame + dt / 140) % 4; };
      var idleAnim = function (f) { f.frame = (f.frame + dt / 380) % 4; };

      if (st.phase === 'waiting' || st.phase === 'done') {
        L.pose = R.pose = 'idle';
      } else if (st.phase === 'intro') {
        L.pose = R.pose = 'idle'; idleAnim(L); idleAnim(R);
        if (st.t > 1500) { banner(null); st.phase = 'approach'; st.t = 0; }
      } else if (st.phase === 'approach') {
        L.pose = R.pose = 'walk'; walkAnim(L); walkAnim(R);
        var mid = (L.x + R.x) / 2;
        if (R.x - L.x > GAP) { L.x += dt * 0.03; R.x -= dt * 0.03; }
        else { st.phase = 'fight'; st.t = 0; st.next = 350; L.pose = R.pose = 'idle'; }
        void mid;
      } else if (st.phase === 'fight') {
        if (mode === 'auto') tickTimer(dt);
        var a = st.atk;
        if (!a) {
          // drift back toward spacing
          [L, R].forEach(function (f) { f.pose = 'idle'; idleAnim(f); });
          var gap = R.x - L.x;
          if (gap > GAP + 2) { L.x += dt * 0.02; R.x -= dt * 0.02; L.pose = R.pose = 'walk'; walkAnim(L); walkAnim(R); }
          if (st.t > st.next) {
            var who = (st.lastAtk === 'L' ? Math.random() < 0.7 : Math.random() < 0.3) ? 'R' : 'L';
            st.atk = { who: who, t: 0, hit: false };
            st.lastAtk = who;
          }
        } else {
          a.t += dt;
          var A = a.who === 'L' ? L : R, D = a.who === 'L' ? R : L, dir = a.who === 'L' ? 1 : -1;
          if (a.t < 110) { A.x += dir * dt * 0.06; A.pose = 'walk'; walkAnim(A); }
          else if (a.t < 300) { A.pose = 'punch'; }
          else { A.pose = 'idle'; }
          if (!a.hit && a.t >= 140) {
            a.hit = true;
            var dmg = Math.round(rnd(7, 14));
            D.hp = Math.max(0, D.hp - dmg);
            D.flash = 140; D.kb = dir * 9;
            var hx = D.x - dir * Math.round(halfW(a.who === 'L' ? SIDE.R : SIDE.L) * 0.8), hy = GY - 20;
            fx.push({ type: 'spark', x: Math.round(hx), y: hy, age: 0 });
            pop(POPS[(Math.random() * POPS.length) | 0], hx, hy - 16);
            setHP(false);
          }
          if (a.t >= 420) { st.atk = null; st.t = 0; st.next = rnd(500, 950); }
        }
        var hl = halfW(SIDE.L), hr = halfW(SIDE.R);
        L.x = Math.max(hl + 4, Math.min(W - hr - 44, L.x)); R.x = Math.max(hl + 44, Math.min(W - hr - 4, R.x));
        if (R.x - L.x < 30) { var push = (30 - (R.x - L.x)) / 2; L.x -= push; R.x += push; }
        if (mode === 'auto') {
          if (!st.atk && (L.hp <= 0 || R.hp <= 0 || st.timer <= 0)) finish();
        } else if (!st.atk && (L.hp <= 0 || R.hp <= 0)) {
          // 音樂模式：歌還沒完就有人見底 → 兩邊回滿，繼續打到歌放完
          L.hp = R.hp = 100; setHP(false);
          pop('安可！', (L.x + R.x) / 2, GY - 58);
        }
      } else if (st.phase === 'finish') {
        // 兩個一起開心跳
        var ph = st.t / 160;
        L.jump = Math.max(0, Math.sin(ph) * 8); R.jump = Math.max(0, Math.sin(ph + 1.2) * 8);
        L.pose = 'cheer'; R.pose = 'cheer'; idleAnim(L); idleAnim(R);
        if (st.t > 2800) {
          L.jump = R.jump = 0;
          if (mode === 'auto') { st.track = (st.track + 1) % Math.max(1, (collab.songs || []).length); restart(); }
          else { st.phase = 'done'; L.pose = 'idle'; R.pose = 'idle'; banner(null); prompt(PROMPT_AGAIN); }
        }
      }
    }
    function tickTimer(dt) {
      st.tick += dt;
      while (st.tick >= 300 && st.timer > 0) { st.tick -= 300; st.timer--; setTimer(); }
    }
    function finish() {
      st.phase = 'finish'; st.t = 0; st.atk = null;
      banner('DUET!', '合奏完成！');
      // 合奏完成＝兩邊一起回滿
      setTimeout(function () { if (st.phase === 'finish') { L.hp = R.hp = 100; setHP(false); } }, 500);
    }
    function restart() {
      reset();
      st.phase = 'intro';
      banner('TRACK ' + String(st.track + 1).padStart(2, '0'), '準備⋯⋯開唱！');
    }

    /* ----- 跟音樂綁在一起 ----- */
    // m = { playing, pos(ms), dur(ms), ended }（由 Music 的 playback_update 換算）
    function music(m) {
      if (m.dur) { mus.dur = m.dur; mus.pos = m.pos || 0; mus.at = performance.now(); }
      var wasPlaying = mus.playing;
      mus.playing = !!m.playing;
      if (mode !== 'music' || !started) return;
      if (m.ended) {
        mus.playing = false; setPaused(false); prompt(null);
        if (st.phase !== 'finish' && st.phase !== 'done') finish();
      } else if (m.playing) {
        if (st.phase === 'finish' || st.phase === 'done') { reset(); }   // 放完又按播放＝新的一局
        setPaused(false); prompt(null);
        if (st.phase === 'waiting') restart();
      } else if (wasPlaying || m.buffering) {
        setPaused(st.phase !== 'waiting');   // 暫停＝整個畫面定格
      }
      setTimer();
      if (REDUCED) { if (L) placeStatic(); render(); }
    }
    function newTrack(i) {
      if (st) st.track = i; else st = { track: i };
      mus = { playing: false, pos: 0, dur: 0, at: 0, track: i };
      lastTimerText = '';
      if (!started) return;
      reset();
      setPaused(false);
      if (mode === 'music') prompt(PROMPT_START);
      else restart();
      if (REDUCED) { placeStatic(); render(); }
    }
    function setMode(m) {
      if (mode === m) return;
      mode = m;
      prompt(null); setPaused(false);
      if (!started) return;
      reset();
      if (mode === 'auto') {
        if (REDUCED) { placeStatic(); render(); return; }
        restart();
        if (!running) { running = true; last = 0; raf = requestAnimationFrame(loop); }
      }
    }
    function placeStatic() { L.x = Math.round(W / 2 - 28); R.x = Math.round(W / 2 + 30); L.pose = 'idle'; R.pose = 'idle'; }

    // 選填角色圖：讀進來 → 純色背景從四邊去掉 → 縮成舞台用的高度（硬邊）
    function loadFighterSprite(url, targetH, flip) {
      if (!url) return Promise.resolve(null);
      return new Promise(function (res) {
        var im = new Image();
        im.onload = function () {
          try {
            var w0 = im.naturalWidth, h0 = im.naturalHeight;
            var src = document.createElement('canvas'); src.width = w0; src.height = h0;
            var g = src.getContext('2d'); g.drawImage(im, 0, 0);
            try { keyOutBackground(g, w0, h0); } catch (e) { /* 跨網域圖：保持原樣 */ }
            var th = targetH, tw = Math.max(1, Math.round(w0 * th / h0));
            var mid = document.createElement('canvas'); mid.width = tw * 4; mid.height = th * 4;
            var mg = mid.getContext('2d'); mg.imageSmoothingEnabled = true; mg.imageSmoothingQuality = 'high';
            mg.drawImage(src, 0, 0, tw * 4, th * 4);
            var out = document.createElement('canvas'); out.width = tw; out.height = th;
            var og = out.getContext('2d'); og.imageSmoothingEnabled = true; og.imageSmoothingQuality = 'high';
            if (flip) { og.translate(tw, 0); og.scale(-1, 1); }
            og.drawImage(mid, 0, 0, tw, th);
            try {
              var d = og.getImageData(0, 0, tw, th), p = d.data;
              for (var i = 3; i < p.length; i += 4) p[i] = p[i] > 120 ? 255 : 0;
              og.putImageData(d, 0, 0);
            } catch (e) {}
            res(out);
          } catch (e) { res(null); }
        };
        im.onerror = function () { res(null); };
        im.src = url;
      });
    }
    function keyOutBackground(g, w, h) {
      var d = g.getImageData(0, 0, w, h), p = d.data;
      if (p[3] < 250) return;                      // 已經是透明背景
      var r0 = p[0], g0 = p[1], b0 = p[2], TOL = 60;
      var seen = new Uint8Array(w * h), stack = [];
      for (var x = 0; x < w; x++) { stack.push(x, (h - 1) * w + x); }
      for (var y = 0; y < h; y++) { stack.push(y * w, y * w + w - 1); }
      while (stack.length) {
        var i = stack.pop();
        if (seen[i]) continue; seen[i] = 1;
        var k = i * 4;
        if (Math.abs(p[k] - r0) + Math.abs(p[k + 1] - g0) + Math.abs(p[k + 2] - b0) > TOL) continue;
        p[k + 3] = 0;
        var px0 = i % w;
        if (px0 > 0) stack.push(i - 1);
        if (px0 < w - 1) stack.push(i + 1);
        if (i >= w) stack.push(i - w);
        if (i < w * (h - 1)) stack.push(i + w);
      }
      g.putImageData(d, 0, 0);
    }

    function loop(now) {
      if (!running) return;
      var dt = Math.min(64, now - (last || now));
      last = now;
      if (!document.hidden) {
        var go = mode === 'auto' || mus.playing || st.phase === 'finish';
        if (go) update(dt);
        if (mode === 'music') setTimer();
        render();
      }
      raf = requestAnimationFrame(loop);
    }

    function loadSprite() {
      if (sprite) return Promise.resolve();
      return new Promise(function (res) {
        var im = new Image();
        im.onload = function () { sprite = im; res(); };
        im.onerror = function () { res(); };
        im.src = SPRITE_URL;
      });
    }

    function sizeStage() {
      W = MQ_MOBILE && MQ_MOBILE.matches ? 256 : 288;
      if (cv.width !== W) cv.width = W;
      if (cv.height !== H) cv.height = H;
    }
    // 跟 CSS 用同一張圖（電腦 1536、手機 768），先預載確認載得到；載不到就換 canvas 備援
    function loadStage() {
      var url = MQ_MOBILE && MQ_MOBILE.matches ? STAGE_SMALL : STAGE_FULL;
      if (stageTried[url]) return stageTried[url];
      return (stageTried[url] = new Promise(function (res) {
        var im = new Image();
        im.onload = function () { stagePhoto = true; $('arenaWrap').classList.remove('is-nophoto'); res(); };
        im.onerror = function () { stagePhoto = false; $('arenaWrap').classList.add('is-nophoto'); res(); };
        im.src = url;
      }));
    }
    if (MQ_MOBILE && MQ_MOBILE.addEventListener) MQ_MOBILE.addEventListener('change', function () {
      if (!cv) return;
      sizeStage(); loadStage();
      if (L) { L.x = Math.min(L.x, W - 40); R.x = Math.min(R.x, W - 28); }
      if (REDUCED && L) render();
    });

    function start(c) {
      running = false; if (raf) cancelAnimationFrame(raf); raf = 0; started = false;
      if ($('arenaFx')) clearFx();
      cv = $('arena'); ctx = cv.getContext('2d');
      sizeStage();
      if (!bg) bg = buildBg();
      collab = c;
      // 衣服顏色：跟沒照片時的字首方塊錯開，頭跟身體才分得出來
      var faceCol = PALETTE[hash(c.id || c.name) % PALETTE.length];
      var SHIRTS = ['#1f5b8b', '#b83a2a', '#4a8b3a', '#3d83b8', '#8a5a2b'].filter(function (x) { return x !== faceCol; });
      shirt = SHIRTS[hash(c.id + '/shirt') % SHIRTS.length];
      head = document.createElement('canvas');
      drawFace(head, c, 16);
      var hao = DATA.hao || {};
      var mirror = !!c.isHao;                       // 選耗耗本人＝鏡像對戰
      var haoFlipR = hao.spriteFlip !== false;      // 耗耗在右邊：預設把（面向右的）圖翻成面向左
      var sprL = null, sprR = null;
      Promise.all([
        loadSprite(), loadStage(),
        (mirror ? loadFighterSprite(hao.sprite, 48, !haoFlipR).then(function (x) { return x && hueShift(x, 180); })
                : loadFighterSprite(c.sprite, 52, c.spriteFlip === true)).then(function (x) { sprL = x; }),
        loadFighterSprite(hao.sprite, 48, haoFlipR).then(function (x) { sprR = x; })
      ]).then(function () {
        if (collab !== c) return;
        if (mirror && sprite && !sheet2P) sheet2P = hueShift(sprite, 180);
        SIDE.L = { kind: sprL ? 'sprite' : (mirror ? 'dog' : 'person'), spr: sprL, sheet: mirror ? sheet2P : null, faceRight: true, glove: '#1f5b8b' };
        SIDE.R = { kind: sprR ? 'sprite' : 'dog', spr: sprR, sheet: null, faceRight: false, glove: '#b83a2a' };
        started = true;
        reset();
        if (REDUCED) placeStatic();
        if (mode === 'music') {
          if (mus.playing) { restart(); } else prompt(PROMPT_START);
        } else if (!REDUCED) restart();
        if (REDUCED) { render(); return; }
        running = true; last = 0;
        raf = requestAnimationFrame(loop);
      });
    }
    function stop() {
      running = false; started = false;
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      collab = null;
      if ($('arenaFx')) clearFx();
      prompt(null); setPaused(false);
    }
    return { start: start, stop: stop, music: music, newTrack: newTrack, setMode: setMode };
  })();

  /* ---------------- global keys ---------------- */
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape') return;
    if (currentView === 'vs') { e.preventDefault(); backToSelect(); }
    else if (currentView === 'select' && lockedId) { e.preventDefault(); unlock(); if (tiles[cursor]) tiles[cursor].focus(); }
  });
  $('vsBack').addEventListener('click', backToSelect);
  window.addEventListener('popstate', route);
  window.addEventListener('hashchange', route);

  /* ---------------- boot ---------------- */
  var fontReady = (document.fonts && document.fonts.load)
    ? Promise.race([document.fonts.load('12px "Cubic 11"'), new Promise(function (r) { setTimeout(r, 1500); })]).catch(function () {})
    : Promise.resolve();

  Promise.all([loadData(), fontReady]).then(function (res) {
    DATA = res[0] || {};
    var raw = Array.isArray(DATA.collaborators) ? DATA.collaborators : [];
    LIST = raw.map(function (c, i) { return { c: c, i: i }; })
      .filter(function (o) { return o.c && o.c.id && o.c.name; })
      .sort(function (a, b) { return ((b.c.songs || []).length - (a.c.songs || []).length) || (a.i - b.i); })
      .map(function (o) { return o.c; });
    // 耗耗本人＝第一格（有 hao.songs 才放）
    var hao = DATA.hao || {};
    if (Array.isArray(hao.songs) && hao.songs.length) {
      var hid = HAO_ID;
      while (LIST.some(function (c) { return c.id === hid; })) hid += '-self';
      LIST.unshift({ id: hid, name: hao.name || '陳則皞', img: hao.img || null, songs: hao.songs, isHao: true });
    }
    LIST.forEach(function (c) { BY_ID[c.id] = c; });
    buildSelect();
    route();
  }).catch(function () {
    $('selCount').textContent = '歌手名單暫時讀不到，晚點再來看看。';
  });
})();
