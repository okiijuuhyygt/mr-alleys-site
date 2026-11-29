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
 *   組隊（合唱）：{ "id": "team-…", "name": "A＋B", "team": true, "members": [ {id,name,uri,img,sprite}, {…} ], "songs": […] }
 *     頂層沒有 sprite，畫面用 members 的 sprite：格子放兩顆頭、對戰左邊站兩個人輪流出拳（共用一條血）。
 *   roles＝陳則皞在這首歌負責什麼。選歌手格子：第一格是耗耗本人（有 hao.songs 才出現，網址 #vs/hao），
 *   其他歌手依「合作首數多→少」排，同數照檔案順序。統計「幾位歌手・幾首歌」含耗耗，歌（trackId＋歌名）不重複算。
 *
 *   對戰站位：左（1P）＝歌手、右＝陳則皞。選耗耗本人＝鏡像對戰：右邊原色，左邊同一隻換 2P 色（色相轉 180°）。
 *
 *   選填角色圖（之後換成全身畫素角色用）：歌手 "sprite": "/credits/sprites/xxx.png"、"hao": { "sprite": … }。
 *     有 sprite 就用那張當角色（透明背景最好；純色背景會從四邊把同色去掉），沒有才用畫素小人＋頭像。
 *     spriteFlip 的意思：「這張圖原本面向哪邊跟預設相反，就設 true」。
 *       歌手（左邊、要面向右）：預設圖面向右、照原樣畫；圖原本面向左 → "spriteFlip": true。
 *       耗耗（右邊、要面向左）：hao.spriteFlip 預設 true＝把面向右的圖翻成面向左；圖原本就面向左 → 設 false。
 *       鏡像對戰時左邊那隻耗耗自動反過來（面向右）。
 *
 * 音樂：用 Spotify 官方 iFrame API。2026-11-29 改：「開打」只認 position 真的往前走（歌真的出聲）；
 *   playback_started／isPaused=false／點進播放器只跑開場（ROUND n → FIGHT!，FIGHT! 停著等），歌一出聲就切掉開場開打。暫停＝定格。一局固定 30 秒（歌比 30 秒短就用歌長），倒數跟著播放位置走。
 *   劇本：右邊陳則皞被打到沒血，0 秒 K.O. → 0.8 秒後切勝利畫面（左邊歌手 WIN!；鏡像對戰＝陳則皞 2P WIN!）。
 *   iFrame API 載不到／出錯 → 退回純 iframe ＋ 對打自己跑一個 30 秒時鐘。
 *   角色：對戰右邊（被打的那方）用 hao.fighter（狗狗，2026-11-29 耗耗：女歌手貼身打他本人有奇怪的侵犯感）；
 *     沒填 hao.fighter 才用 hao.sprite。選歌手格第一格、鎖定面板、鏡像對戰左邊的 2P 仍用 hao.sprite（他本人）；歌手有 sprite 用 sprite，沒有用畫素小人＋頭像。
 *
 * 兩個畫面同一頁：#（選歌手）／#vs/<id>（對戰）。用 history.pushState，瀏覽器上一頁會回到選歌手。
 * 不自動播任何聲音；prefers-reduced-motion 時對戰畫面停在靜態姿勢。
 */
(function () {
  'use strict';

  var DATA_URL = '/data/collabs.json';
  var SAMPLE_URL = '/data/collabs.sample.json';
  var CAN_HOVER = window.matchMedia && window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  var REDUCED = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  var $ = function (id) { return document.getElementById(id); };
  var el = function (tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };

  var HAO_ID = 'hao';
  var HAO_SPRITE = '/credits/sprites/sprite-hao.png';   // 沒填 hao.sprite 時用這張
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

  // 角色詞照 collabs.json 字面顯示（2026-11-30 起是耗耗給的短詞：製作人、編曲、混音、錄音、配唱、作詞、作曲、演唱），不轉換
  // ROLE_ORDER 只管排序；不在表裡的新詞照原順序排在後面。ROLE_WRITE＝詞曲演唱類（chip 換色），其餘算製作類
  var ROLE_ORDER = ['製作人', '編曲', '混音', '母帶', '錄音', '配唱', '作詞', '作曲', '演唱'];  // 11/30 00:30 他：漏掉的是主要藝人（取代演唱）
  var ROLE_WRITE = { '作詞': 1, '作曲': 1, '演唱': 1, '主要藝人': 1 };
  function sortRoles(list) {
    var seen = {}, out = [];
    (list || []).forEach(function (r) { r = String(r || '').trim(); if (r && !seen[r]) { seen[r] = 1; out.push(r); } });
    return out.map(function (r, i) { var k = ROLE_ORDER.indexOf(r); return { r: r, k: k < 0 ? 100 + i : k }; })
      .sort(function (a, b) { return a.k - b.k; }).map(function (o) { return o.r; });
  }
  // 這位歌手所有歌的角色聯集
  function haoRoles(c) {
    var all = [];
    (c.songs || []).forEach(function (s) { all = all.concat(s.roles || []); });
    return sortRoles(all);
  }
  // 像素小標籤一排；size：sm（曲目清單）／md（選歌手面板、勝利畫面）／lg（對戰頁「這首巷弄做了」）
  function roleChips(list, size) {
    var box = el('span', 'role-chips role-chips--' + (size || 'md'));
    sortRoles(list).forEach(function (r) { box.appendChild(el('span', 'role-chip' + (ROLE_WRITE[r] ? ' role-chip--write' : ''), r)); });
    return box;
  }
  // 同一首歌（例：〈比例〉林語千＋林育儒）會出現在兩位歌手底下：統計照 trackId 去重
  function songKey(s) { return s.trackId ? 'id:' + s.trackId : 't:' + (s.title || ''); }
  // 血條等窄處用的短名：名字裡有中文就只取中文那段（「未知過敏原 Unknown Allergies」→「未知過敏原」、「MIChelle 米咻」→「米咻」）
  function shortName(name) {
    name = String(name || '');
    if (name.indexOf('＋') >= 0) return name.split('＋').map(function (n) {          // 組隊：每個人各取短名；純英文多字名只取第一個字（jiMMY CHYN→jiMMY）
      var sn = shortName(n);
      return /[\u3400-\u9fff]/.test(sn) ? sn : sn.split(/\s+/)[0];
    }).join('＋');
    var parts = name.split(/\s+/).filter(Boolean), cjk = parts.filter(function (t) { return /[\u3400-\u9fff]/.test(t); });
    return cjk.length && cjk.length < parts.length ? cjk.join(' ') : name;
  }
  function isLongName(name) { return Array.from(String(name || '')).length > 8; }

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
    if (c.team && c.members && c.members.length) {
      // 組隊：等每個成員的頭像都準備好
      f.team = true;
      f.ready = Promise.all(c.members.map(function (m) { return prepFace(m).ready; })).then(function () { f.img = true; return f; });
      FACES[c.id] = f; return f;
    }
    if (c.sprite) {
      // 有畫素角色圖：頭像一律從角色圖裁頭部（不用 Spotify 照片）
      f.ready = loadImg(c.sprite, false).then(function (im) {
        f.img = im; f.sprite = true; f.crop = headCrop(im);
      }).catch(function () {
        f.img = null; f.sprite = false;
        // 角色圖載不到才退回照片
        if (c.img) return loadImg(c.img, false).then(function (im) { f.img = im; }).catch(function () {});
      }).then(function () { return f; });
      FACES[c.id] = f; return f;
    }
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

  // 頭部範圍：透明區域的外框，取最上面約 33% 當頭；兩個人並排的（寬圖）就把兩顆頭都框進來
  function headCrop(im) {
    var w = im.naturalWidth, h = im.naturalHeight;
    try {
      var g = document.createElement('canvas'); g.width = w; g.height = h;
      var gc = g.getContext('2d'); gc.drawImage(im, 0, 0);
      var d = gc.getImageData(0, 0, w, h).data, top = -1, bot = -1, x, y;
      for (y = 0; y < h && top < 0; y++) for (x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] > 40) { top = y; break; }
      for (y = h - 1; y >= 0 && bot < 0; y--) for (x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] > 40) { bot = y; break; }
      if (top < 0) throw 0;
      // 頭的左右範圍只看最上面 20%（避開吉他琴頭、舉起的手）；兩個人並排時會比較寬
      var s = Math.round((bot - top) * 0.33), minX = w, maxX = 0;
      for (y = top; y < Math.min(h, top + Math.round((bot - top) * 0.2)); y++) for (x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] > 40) { if (x < minX) minX = x; if (x > maxX) maxX = x; }
      s = Math.min(Math.max(s, maxX - minX + 4), w, h);
      var cx = (minX + maxX) / 2;
      return [Math.round(Math.max(0, Math.min(w - s, cx - s / 2))), Math.max(0, top - 2), s];
    } catch (e) {
      var s2 = Math.round(h * 0.34);
      return [Math.round((w - s2) / 2), 0, s2];
    }
  }

  // 畫成 n×n 的小像素臉；放大交給 CSS image-rendering: pixelated
  function drawFace(canvas, c, n) {
    var f = FACES[c.id];
    if (c.team && c.members) {
      // 組隊格：左右各半，每半放一位的頭（取臉偏右的那一條，角色都面向右）
      var a = c.members[0], b = c.members[1] || c.members[0];
      var ta = document.createElement('canvas'), tb = document.createElement('canvas');
      drawFace(ta, a, 24); drawFace(tb, b, 24);
      var S2 = Math.max(48, ta.width, tb.width) & ~1, half = S2 / 2;
      canvas.width = canvas.height = S2;
      var tc = canvas.getContext('2d'); tc.imageSmoothingEnabled = false;
      [[ta, 0], [tb, half]].forEach(function (p) {
        var src = p[0], sw = src.width;
        tc.drawImage(src, Math.round(sw * 0.3), 0, Math.round(sw / 2), sw, p[1], 0, half, S2);
      });
      tc.fillStyle = '#2a1f12'; tc.fillRect(half - 1, 0, 2, S2);   // 中間分隔線
      return;
    }
    if (f && f.img && f.sprite) {
      // 角色圖頭部：原尺寸畫（不重新取樣），交給 CSS 硬邊縮放
      var k = f.crop, sz = k[2];
      canvas.width = canvas.height = sz;
      var hc = canvas.getContext('2d');
      hc.imageSmoothingEnabled = false;
      hc.fillStyle = '#4a3a26'; hc.fillRect(0, 0, sz, sz);
      var u = Math.max(1, Math.round(sz / 24));
      hc.fillStyle = 'rgba(255,255,255,.12)'; hc.fillRect(0, 0, sz, u); hc.fillRect(0, 0, u, sz);
      hc.drawImage(f.img, k[0], k[1], sz, sz, 0, Math.round(sz * 0.04), sz, sz);
      return;
    }
    canvas.width = n; canvas.height = n;
    var ctx = canvas.getContext('2d');
    if (f && f.img) {
      var im = f.img, s = Math.min(im.naturalWidth, im.naturalHeight);
      var sx = (im.naturalWidth - s) / 2, sy = (im.naturalHeight - s) / 2;
      if (f.crop) { sx = f.crop[0]; sy = f.crop[1]; s = f.crop[2]; }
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

  var tileIO = ('IntersectionObserver' in window) ? new IntersectionObserver(function (ents) {
    ents.forEach(function (e) { if (e.isIntersecting) { tileIO.unobserve(e.target); if (e.target._load) e.target._load(); } });
  }, { rootMargin: '80px 0px' }) : null;

  function buildSelect() {
    var songs = {};
    LIST.forEach(function (c) { (c.songs || []).forEach(function (s) { songs[songKey(s)] = 1; }); });
    var nSongs = Object.keys(songs).length;
    var cnt = $('selCount');
    cnt.textContent = '';
    // 「幾位歌手」數的是人：組隊算成員數
    // 同一個人（例：陳則皞本人同時是第一格、也在合唱組裡）只算一次：照 id 去重
    var who = {};
    LIST.forEach(function (c) {
      if (c.team && c.members) c.members.forEach(function (m) { who[m.isHao || m.id === 'hao' ? 'hao' : (m.id || m.name)] = 1; });
      else who[c.isHao ? 'hao' : (c.id || c.name)] = 1;
    });
    var people = Object.keys(who).length;
    cnt.appendChild(el('b', null, String(people)));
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
      b._load = function () { prepFace(c).ready.then(function (f) { if (f.img) drawFace(cv, c, 24); }); };
      if (!tileIO) b._load();
      b.addEventListener('click', function () { onTile(i); });
      b.addEventListener('mouseenter', function () { setCursor(i, false); });
      b.addEventListener('focus', function () { setCursor(i, false); });
      grid.appendChild(b);
      return b;
    });
    // 頭像只載「已進入視窗」的格子（47 張角色圖不一次全載）
    if (tileIO) tiles.forEach(function (t) { tileIO.observe(t); });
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
    var cv = el('canvas', 'cr-panel__head');
    cv.setAttribute('aria-hidden', 'true');
    drawFace(cv, c, 32);
    prepFace(c).ready.then(function (f) { if (f.img && cv.isConnected) drawFace(cv, c, 32); });
    face.appendChild(cv);
    var bodies = c.team && c.members ? c.members.map(function (m) { return m.sprite; }).filter(Boolean) : (c.sprite ? [c.sprite] : []);
    if (bodies.length) {
      // 電腦：面板放全身角色圖（組隊放兩個人）；手機面板小，只放頭（CSS 切換）
      var bw = el('div', 'cr-panel__bodies' + (bodies.length > 1 ? ' is-duo' : ''));
      bodies.forEach(function (src) {
        var body = el('img', 'cr-panel__body');
        body.alt = ''; body.decoding = 'async'; body.src = src;
        bw.appendChild(body);
      });
      face.appendChild(bw);
      face.classList.add('has-body');
    }

    var nm = el('h2', 'cr-panel__name' + (isLongName(c.name) ? ' is-long' : ''), c.name);
    info.appendChild(nm);
    // 第一眼：合作幾首＋巷弄在這位歌手的歌裡做了什麼（所有歌的角色聯集）
    var cnt = el('p', 'cr-panel__count');
    cnt.appendChild(document.createTextNode(c.isHao ? '自己的歌 ' : '合作 '));
    cnt.appendChild(el('b', null, String((c.songs || []).length)));
    cnt.appendChild(document.createTextNode(' 首'));
    info.appendChild(cnt);
    var roles = haoRoles(c);
    if (roles.length) {
      var rl = el('div', 'cr-panel__roles');
      // 11/30 00:31 耗耗：「巷弄做了」這種字不要有；00:34：原本的「Hao 負責」改成 Credit（淺色小字）
      rl.appendChild(el('span', 'cr-panel__roles-label', 'Credit'));
      rl.appendChild(roleChips(roles, 'md'));
      info.appendChild(rl);
    }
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
    // 2026-11-29 耗耗：對戰右邊（狗狗）叫「巷弄故事館」；勝利畫面「與陳則皞合作」照舊、選歌手第一格仍叫陳則皞
    var rightName = (DATA.hao && DATA.hao.fighterName) || '巷弄故事館';
    document.title = c.name + ' VS ' + rightName + '｜選歌手｜巷弄故事館 MR. ALLEYS';
    var vt = $('vsTitle'); vt.textContent = '';
    // 名字各自一塊、不從中間斷（長名字縮小）
    vt.classList.toggle('is-long', isLongName(c.name));
    vt.appendChild(el('span', 'vs-title__n', c.name));
    vt.appendChild(el('i', null, 'VS'));
    vt.appendChild(el('span', 'vs-title__n', rightName));
    $('vsNameL').textContent = shortName(c.name);     // 左（1P）＝歌手（長名只取中文那段）
    $('vsNameL').title = c.name;
    $('vsNameR').textContent = rightName;  // 右＝巷弄故事館（狗狗）
    $('arena').setAttribute('aria-label', c.name + ' 與 ' + rightName + ' 的像素小人對打動畫');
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
      roles.appendChild(roleChips(s.roles, 'sm'));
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

    // Spotify 的 playback_update → 換算成「在播嗎／播到哪／放完了沒」交給對打
    // 開打要快：isPaused=false（就算還在 buffering）或 position 有往前走，都算「在播」
    function onUpdate(e) {
      var d = (e && e.data) || {};
      if (!want || (d.playingURI && String(d.playingURI).indexOf(want.trackId) < 0)) return;  // 舊歌的殘餘事件
      var dur = Number(d.duration) || 0, pos = Number(d.position) || 0;
      // advancing＝position 比上一則大＝歌真的在出聲（只有這個才開打）
      // isPaused＝true 的那則（暫停時回報的 position 也會比上一則大）一律當暫停
      var advancing = !d.isPaused && pos > 0 && pos > lastPos;
      // 放完：Spotify 會停下來，位置停在結尾，或跳回 0
      var atEnd = dur > 0 && (pos >= dur - 1200 || (pos === 0 && lastPos >= dur - 2500));
      var isEnd = !!d.isPaused && atEnd && !advancing;
      lastPos = pos;
      handle({ advancing: advancing && !isEnd, isPaused: !!d.isPaused, pos: isEnd ? dur : pos, dur: dur, ended: isEnd });
    }
    // playback_started：歌還沒真的出聲 → 只跑開場（ROUND → FIGHT!），不開打
    function onStarted(e) {
      var d = (e && e.data) || {};
      if (!want || (d.playingURI && String(d.playingURI).indexOf(want.trackId) < 0)) return;
      lastPos = 0;
      handle({ cue: true });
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
          try { c.addListener('playback_started', onStarted); } catch (e) {}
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

    // 再打一場：播放器重建回到開頭（不自動播，讓使用者自己按）
    function reload() {
      var s = want;
      if (!s || !s.trackId) return;
      if (mode === 'plain') { blankPlayer(); setPlayer('https://open.spotify.com/embed/track/' + encodeURIComponent(s.trackId) + '?utm_source=generator&theme=0'); return; }
      if (ctrl) { try { ctrl.destroy(); } catch (e) {} }
      ctrl = null; ctrlUri = null;
      gen++;
      load(s);
    }

    window.__creditsMusic = handle;
    return { load: load, stop: stop, reload: reload, mode: function () { return mode; }, controller: function () { return ctrl; } };
  })();

  function playSong(c, i, initial) {
    var s = (c.songs || [])[i];
    var btns = $('vsSongs').querySelectorAll('.vs-song');
    btns.forEach(function (b, j) {
      var on = j === i;
      if (on) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current');
      b.querySelector('.vs-song__state').textContent = on ? '▶ 這一局' : '▷ 換這首';
    });
    // 對戰畫面正下方：「這首巷弄做了：」＋這首的角色
    var did = $('vsDidChips'); did.textContent = '';
    if (s && s.roles && s.roles.length) { did.appendChild(roleChips(s.roles, 'lg')); $('vsDid').hidden = false; }
    else $('vsDid').hidden = true;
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
  // 一局固定 30 秒（＝沒登入 Spotify 的試聽長度；歌比 30 秒短就用歌長），倒數跟著播放位置走、暫停就停。
  // 劇本：右邊的陳則皞被打到沒血——血量依播放位置一路掉，0 秒剛好見底 → 「K.O.」＋閃白震動 → 0.8 秒後切勝利畫面。
  // 左邊歌手最多掉一點點血。倒數到 0 兩人立刻停手。
  var Fight = (function () {
    // 舞台邏輯像素：高 192 固定（背景圖 1024 高 → 1 邏輯像素≈5.3 圖像素，機車≈33、音箱≈27）
    // 寬依舞台比例：電腦 3:2＝288、手機 4:3＝256。GY＝腳底線，在畫面高 83%（背景下 1/3 的路面）
    // 畫布實際解析度＝邏輯 × S（整數倍，貼近螢幕實際像素），角色圖用最近鄰縮放，才不會糊
    var H = 192, GY = Math.round(192 * 0.83), W = 288, S = 1;
    var MQ_MOBILE = window.matchMedia ? window.matchMedia('(max-width: 600px)') : null;
    var STAGE_FULL = '/credits/stage-alley.jpg', STAGE_SMALL = '/credits/stage-alley-768.jpg';
    var HAO_SPRITE_DEFAULT = '/credits/sprites/sprite-hao.png';
    var stagePhoto = null, stageTried = {};   // stagePhoto=false → 圖載不到，改畫 canvas 備援背景
    var cv, ctx, bg = null, raf = 0, last = 0, running = false, started = false;
    var collab = null, pants = '#2a1f12';
    var L, R, L2 = null, st, fx = [];   // L2＝組隊時左邊第二位（共用 L 的血條）
    var POPS = ['POW!', 'BAM!', 'WHAM!', 'BONK!', 'SMACK!', 'THUD!'];   // 2026-11-29 耗耗：打擊字改英文
    var ROUND_MAX = 30000;           // 一局 30 秒
    var CHAR_H = 58;                 // 角色高（邏輯像素）：比背景機車高一半多一點，兩人一樣高
    var PERSON_SCALE = 1.25;         // 沒角色圖的畫素小人放大到差不多 58 高
    var LUNGE = 11, ATK_MS = 260, HIT_AT = 70;   // 前衝距離／一次出手長度／出手後幾毫秒打中
    // mode：'music' 跟著 Spotify 播放走（預設）；'auto' iFrame API 用不了時自己跑一個 30 秒時鐘
    var mode = 'music';
    var mus = { playing: false, pos: 0, dur: 0, at: 0 };
    var PROMPT_START = '按下面播放，開打！';
    var SIDE = { L: null, R: null, L2: null };
    var lastTimerText = '', armTimer = 0, koTimer = 0, autoTimer = 0;
    var introTimer = 0, pendingCue = false, roundNo = 0;
    var spriteCache = {};
    var nowMs = function () { return performance.now(); };

    function rnd(a, b) { return a + Math.random() * (b - a); }
    function roundMs() { return Math.min(ROUND_MAX, mus.dur > 0 ? mus.dur : ROUND_MAX); }
    function posNow() { return Math.max(0, mus.pos + (mus.playing ? nowMs() - mus.at : 0)); }
    function frac() { return Math.min(1, posNow() / roundMs()); }

    // 兩人之間留一段空（看起來是對打、不是貼身），出拳時再衝過去
    function homes() {
      var gap = Math.round((SIDE.L.w + SIDE.R.w) * 0.55) + 14;
      LUNGE = Math.max(11, gap - Math.round((SIDE.L.w + SIDE.R.w) * 0.4));
      var back = SIDE.L2 ? Math.round((SIDE.L.w + SIDE.L2.w) * 0.42) : 0;   // 組隊：後面那位站在左後方
      var shift = Math.round(back / 3);
      return [Math.round(W / 2 - gap / 2) + shift, Math.round(W / 2 + gap / 2) + shift, Math.round(W / 2 - gap / 2) + shift - back];
    }
    function fighter(x) { return { home: x, x: x, lunge: 0, push: 0, hp: 100, flash: 0, lean: 0, leanT: 0, pose: 'idle', ph: Math.random() * 6 }; }

    function reset() {
      var h = homes();
      L = fighter(h[0]); R = fighter(h[1]); L2 = SIDE.L2 ? fighter(h[2]) : null;
      st = { phase: 'waiting', atk: null, cool: 0, clock: 0, track: (st && st.track != null) ? st.track : 0, lastHpSec: -1 };
      fx = [];
      clearTimeout(koTimer); clearTimeout(armTimer); clearTimeout(autoTimer);
      if ($('arenaFx')) clearFx();
      $('vsKo').hidden = true; $('vsWin').hidden = true;
      hideIntro();
      $('arenaWrap').classList.remove('is-ko');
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
    // 倒數＝這一局剩幾秒（30 秒或歌長，減掉播放位置，向上取整）
    function setTimer() {
      var t = $('vsTimer');
      var r = st && (st.phase === 'ko' || st.phase === 'win') ? 0 : Math.max(0, Math.ceil((roundMs() - posNow()) / 1000));
      var txt = String(r).padStart(2, '0');
      if (txt !== lastTimerText) { t.textContent = txt; lastTimerText = txt; }
      t.classList.toggle('is-low', r <= 10 && mus.playing && st && st.phase === 'fight');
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

    /* ----- 角色 ----- */
    // 角色圖讀進來 → 純色背景從四邊去掉 → （鏡像對戰左邊那隻）換 2P 色 → 另做一張全白剪影（被打閃白用）
    function prepSprite(url, recolor) {
      var key = url + (recolor ? '#2p' : '');
      if (spriteCache[key]) return spriteCache[key];
      return (spriteCache[key] = new Promise(function (res) {
        var im = new Image();
        im.onload = function () {
          try {
            var w = im.naturalWidth, h = im.naturalHeight;
            var src = document.createElement('canvas'); src.width = w; src.height = h;
            var g = src.getContext('2d'); g.drawImage(im, 0, 0);
            try { keyOutBackground(g, w, h); } catch (e) { /* 跨網域圖：保持原樣 */ }
            if (recolor) recolor2P(g, w, h);
            var white = document.createElement('canvas'); white.width = w; white.height = h;
            var wg = white.getContext('2d'); wg.drawImage(src, 0, 0);
            wg.globalCompositeOperation = 'source-atop'; wg.fillStyle = '#fff8e0'; wg.fillRect(0, 0, w, h);
            res({ src: src, white: white, sw: w, sh: h });
          } catch (e) { res(null); }
        };
        im.onerror = function () { res(null); };
        im.src = url;
      }));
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
    // 2P 色：皮膚不動；白衣服染淺藍；其他有顏色的地方（頭髮、褲子…）色相轉 180°
    function recolor2P(g, w, h) {
      try {
        var d = g.getImageData(0, 0, w, h), p = d.data;
        for (var i = 0; i < p.length; i += 4) {
          if (!p[i + 3]) continue;
          var r = p[i] / 255, gg = p[i + 1] / 255, b = p[i + 2] / 255;
          var mx = Math.max(r, gg, b), mn = Math.min(r, gg, b), l = (mx + mn) / 2, hh = 0, s2 = 0;
          if (mx !== mn) {
            var dd = mx - mn; s2 = l > .5 ? dd / (2 - mx - mn) : dd / (mx + mn);
            hh = mx === r ? (gg - b) / dd + (gg < b ? 6 : 0) : mx === gg ? (b - r) / dd + 2 : (r - gg) / dd + 4; hh /= 6;
          }
          if (l > 0.68 && s2 < 0.3) {          // 白／淺色衣服 → 淺藍
            p[i] = Math.round(p[i] * 0.55 + 120 * 0.45); p[i + 1] = Math.round(p[i + 1] * 0.55 + 175 * 0.45); p[i + 2] = Math.round(p[i + 2] * 0.55 + 235 * 0.45);
            continue;
          }
          if (hh > 0.015 && hh < 0.13 && l > 0.5 && s2 > 0.25) continue;   // 皮膚
          if (s2 < 0.08) continue;             // 黑線、灰
          hh = (hh + 0.5) % 1; s2 = Math.min(1, s2 * 1.15);
          var q = l < .5 ? l * (1 + s2) : l + s2 - l * s2, pp = 2 * l - q;
          var f2 = function (t) { if (t < 0) t += 1; if (t > 1) t -= 1; return t < 1 / 6 ? pp + (q - pp) * 6 * t : t < .5 ? q : t < 2 / 3 ? pp + (q - pp) * (2 / 3 - t) * 6 : pp; };
          p[i] = Math.round(f2(hh + 1 / 3) * 255); p[i + 1] = Math.round(f2(hh) * 255); p[i + 2] = Math.round(f2(hh - 1 / 3) * 255);
        }
        g.putImageData(d, 0, 0);
      } catch (e) {}
    }

    // srcFacesRight：這張圖原本面向右嗎；faceRight：在舞台上要面向右嗎（左邊 true、右邊 false）
    function spriteSide(s, faceRight, srcFacesRight) {
      return { kind: 'sprite', s: s, h: CHAR_H, w: Math.round(s.sw * CHAR_H / s.sh), faceRight: faceRight, mirror: faceRight !== srcFacesRight };
    }
    function personSide(faceRight, headCanvas, shirt) {
      return { kind: 'person', head: headCanvas, shirt: shirt, w: Math.round(20 * PERSON_SCALE), h: CHAR_H, faceRight: faceRight };
    }

    // 待機呼吸：上下 1px（跟著對打時鐘走，暫停時一起停）
    function bobOf(f) { return st && (st.phase === 'fight' || st.phase === 'waiting') ? (Math.sin(st.clock / 520 + f.ph) > 0.2 ? 1 : 0) : 0; }

    function drawSprite(c, f, side) {
      c.save();
      c.translate(Math.round(f.x), GY - bobOf(f));
      if (f.lean || f.down) c.rotate((f.lean || 0) + (f.down || 0) * 1.4);   // 被打後仰／K.O. 倒地（以腳底為軸）
      if (side.mirror) c.scale(-1, 1);
      c.drawImage(f.flash > 0 ? side.s.white : side.s.src, -side.w / 2, -side.h, side.w, side.h);
      c.restore();
    }

    // 畫素小人＋頭像（原生面向左；沒有角色圖的歌手用）
    function drawPerson(c, f, side, footY) {
      var tmp = document.createElement('canvas'); tmp.width = 48; tmp.height = 52;
      var t = tmp.getContext('2d'); t.imageSmoothingEnabled = false;
      var ox = 24, oy = 50, shirt = side.shirt, head = side.head;
      function r(x, y, w, h, col) { t.fillStyle = col; t.fillRect(ox + x, oy + y, w, h); }
      var bob = bobOf(f) ? -1 : 0;
      r(-5, -11, 4, 10, pants); r(1, -11, 4, 10, pants);
      r(-7, -2, 6, 2, '#2a1f12'); r(1, -2, 6, 2, '#2a1f12');
      r(-8, -24 + bob, 16, 14, '#2a1f12'); r(-7, -23 + bob, 14, 12, shirt);
      r(-7, -23 + bob, 14, 2, 'rgba(255,255,255,.25)');
      r(5, -22 + bob, 4, 9, '#2a1f12'); r(6, -21 + bob, 2, 7, shirt);
      if (f.pose === 'punch') {
        r(-20, -21 + bob, 14, 4, '#2a1f12'); r(-19, -20 + bob, 12, 2, shirt);
        r(-24, -23 + bob, 6, 7, '#2a1f12'); r(-23, -22 + bob, 4, 5, '#e8c39a');
      } else {
        r(-11, -22 + bob, 4, 9, '#2a1f12'); r(-10, -21 + bob, 2, 7, shirt);
        r(-12, -14 + bob, 5, 4, '#2a1f12'); r(-11, -13 + bob, 3, 2, '#e8c39a');
      }
      var hx = ox - 9, hy = oy - 43 + bob;
      t.fillStyle = '#2a1f12'; t.fillRect(hx, hy, 18, 18);
      if (head) t.drawImage(head, hx + 1, hy + 1, 16, 16);
      r(-9, -45 + bob, 18, 2, '#2a1f12');
      r(-11, -37 + bob, 3, 7, '#2a1f12'); r(-10, -36 + bob, 1, 5, '#b8801f');
      r(8, -37 + bob, 3, 7, '#2a1f12'); r(9, -36 + bob, 1, 5, '#b8801f');
      if (f.flash > 0) { t.globalCompositeOperation = 'source-atop'; t.fillStyle = '#fff8e0'; t.fillRect(0, 0, 48, 52); }
      c.save();
      c.translate(Math.round(f.x), footY == null ? GY : footY);
      if (f.lean || f.down) c.rotate((f.lean || 0) + (f.down || 0) * 1.4);
      c.scale((side.faceRight ? -1 : 1) * PERSON_SCALE, PERSON_SCALE);
      c.drawImage(tmp, -ox, -oy);
      c.restore();
    }
    function drawFighter(c, f, side) { if (side.kind === 'sprite') drawSprite(c, f, side); else drawPerson(c, f, side); }

    function shadow(c, x, w) { c.fillStyle = 'rgba(20,12,16,.42)'; c.fillRect(Math.round(x - w / 2), GY - 1, w, 3); c.fillRect(Math.round(x - w / 2) + 3, GY + 2, w - 6, 1); }
    function spark(c, x, y, age) {
      var s = age < 60 ? 3 : age < 120 ? 6 : 8, col = age < 120 ? '#fff3c4' : '#f3c96a';
      for (var i = -s; i <= s; i++) { px(c, x + i, y, 1, 1, col); px(c, x, y + i, 1, 1, col); }
      var d = Math.round(s * 0.6);
      for (var j = 1; j <= d; j++) { px(c, x + j, y + j, 1, 1, '#e06a4f'); px(c, x - j, y - j, 1, 1, '#e06a4f'); px(c, x + j, y - j, 1, 1, '#e06a4f'); px(c, x - j, y + j, 1, 1, '#e06a4f'); }
    }

    function render() {
      ctx.setTransform(S, 0, 0, S, 0, 0);
      ctx.imageSmoothingEnabled = false;
      if (stagePhoto === false) ctx.drawImage(bg, 0, 0, bg.width, bg.height, 0, 0, W, H);  // 備援：舊的 canvas 巷口
      else ctx.clearRect(0, 0, W, H);
      if (L2) shadow(ctx, L2.x, Math.round(SIDE.L2.w * 0.8));
      shadow(ctx, L.x, Math.round(SIDE.L.w * 0.8)); shadow(ctx, R.x, Math.round(SIDE.R.w * 0.8));
      // 組隊：平常後面那位先畫；後面那位出手時畫在最前
      var l2front = L2 && st.atk && st.atk.who === 'L' && st.atk.m === 2;
      if (L2 && !l2front) drawFighter(ctx, L2, SIDE.L2);
      drawFighter(ctx, L, SIDE.L);
      if (l2front) drawFighter(ctx, L2, SIDE.L2);
      drawFighter(ctx, R, SIDE.R);
      if (R.leanT > 0 && !R.down) {
        // 嚇一跳的線（不是血）：頭旁邊三條短線
        var hx2 = Math.round(R.x + 2), hy2 = GY - CHAR_H - 3;
        px(ctx, hx2 - 8, hy2 - 4, 1, 3, '#fff4cf'); px(ctx, hx2, hy2 - 7, 1, 4, '#fff4cf'); px(ctx, hx2 + 8, hy2 - 4, 1, 3, '#fff4cf');
      }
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

    /* ----- 開場：ROUND n → FIGHT!（FIGHT! 停著等歌真的出聲） ----- */
    function showIntroText(txt, cls) {
      var box = $('vsIntro'), sp = box.firstChild;
      sp.textContent = txt;
      box.className = 'vs-intro ' + cls;
      void sp.offsetWidth; sp.classList.remove('is-pop'); void sp.offsetWidth; sp.classList.add('is-pop');
      box.hidden = false;
    }
    // fromEvent=false：只是點進播放器（arm），9 秒內沒等到播放事件就收回、換回提示
    function startIntro(fromEvent) {
      if (!st || st.phase !== 'waiting') return;
      if (st.intro) { if (fromEvent) { st.introCued = true; clearTimeout(armTimer); } return; }   // 不重播
      st.intro = true; st.introCued = !!fromEvent;
      clearTimeout(armTimer);
      prompt(null);
      showIntroText('ROUND ' + (roundNo + 1), 'is-round');
      clearTimeout(introTimer);
      introTimer = setTimeout(function () { if (st.intro && st.phase === 'waiting') showIntroText('FIGHT!', 'is-fight'); }, 800);
      if (!fromEvent) armTimer = setTimeout(function () {
        if (st.phase === 'waiting' && st.intro && !st.introCued) { hideIntro(); st.intro = false; prompt(PROMPT_START); }
      }, 9000);
    }
    function hideIntro() {
      clearTimeout(introTimer);
      var box = $('vsIntro'); if (box) box.hidden = true;
      if (st) st.intro = false;
    }

    /* ----- 一局的流程 ----- */
    function begin() {
      if (st.phase !== 'waiting') return;
      st.phase = 'fight';
      roundNo++;
      clearTimeout(armTimer);
      hideIntro();                      // 開場還沒跑完也直接切掉：音樂優先
      prompt(null); setPaused(false);
      startAttack('L');                 // 0 延遲：事件一到，左邊歌手馬上出手
      st.firstAt = nowMs();
    }
    function startAttack(who) {
      var m = 1;
      if (who === 'L' && L2) { st.lastM = st.lastM === 1 ? 2 : 1; m = st.lastM; }   // 兩人輪流出拳
      st.atk = { who: who, t: 0, hit: false, m: m };
    }

    function update(dt) {
      st.clock += dt;
      [L, R, L2].forEach(function (f) {
        if (!f) return;
        f.flash = Math.max(0, f.flash - dt);
        f.push *= Math.exp(-dt / 110); if (Math.abs(f.push) < 0.2) f.push = 0;
        var lm = f === R ? 0.3 : 0.17, ld = f === R ? 300 : 220;
        if (f.leanT > 0) { f.leanT = Math.max(0, f.leanT - dt); f.lean = f.leanDir * lm * Math.sin(Math.PI * Math.min(1, f.leanT / ld)); } else f.lean = 0;
        f.lunge = 0; f.pose = 'idle';
      });
      fx.forEach(function (e) { e.age += dt; });
      fx = fx.filter(function (e) { return e.age < 180; });
      if (st.phase === 'ko' && R.downT != null) { R.downT += dt; R.down = Math.min(1, R.downT / 380); }   // K.O.：往後倒
      if (st.phase !== 'fight') { L.x = L.home + L.push; R.x = R.home + R.push; if (L2) L2.x = L2.home + L2.push; return; }

      var remMs = roundMs() - posNow();
      if (remMs <= 0) { ko(); return; }

      if (REDUCED) {                    // 不動畫：只讓血量跟著時間掉
        var sec = Math.floor(posNow() / 1000);
        if (sec !== st.lastHpSec) { st.lastHpSec = sec; R.hp = Math.max(1, Math.round(100 * (1 - frac()))); L.hp = Math.max(90, Math.round(100 - sec * 0.3)); setHP(false); }
        L.x = L.home; R.x = R.home; if (L2) L2.x = L2.home;
        return;
      }

      var a = st.atk;
      if (a) {
        a.t += dt;
        var A = a.who === 'L' ? (a.m === 2 && L2 ? L2 : L) : R, D = a.who === 'L' ? R : L, dir = a.who === 'L' ? 1 : -1;
        // 組隊的後面那位出手時多衝一段，從前面那位旁邊打過去
        var reach = LUNGE + (A === L2 ? L.home - L2.home : 0);
        A.lunge = dir * reach * Math.sin(Math.PI * Math.min(1, a.t / ATK_MS));
        A.pose = a.t > 30 && a.t < 200 ? 'punch' : 'idle';
        if (!a.hit && a.t >= HIT_AT) {
          a.hit = true;
          D.flash = 130; D.push += dir * (D === R ? 9 : 6); D.leanT = D === R ? 300 : 220; D.leanDir = dir;   // 狗狗被打反應誇張一點
          if (a.who === 'L') {
            // 耗耗的血：照播放位置換算，一路往 0 掉（0 秒才會真的見底）
            R.hp = Math.max(1, Math.min(R.hp - 1, Math.round(100 * (1 - frac()))));
          } else {
            L.hp = Math.max(86, L.hp - Math.round(rnd(1, 3)));
          }
          setHP(false);
          var hx = Math.round(D.home + D.push - dir * (a.who === 'L' ? SIDE.R : SIDE.L).w * 0.3), hy = GY - Math.round(CHAR_H * 0.62);
          fx.push({ type: 'spark', x: hx, y: hy, age: 0 });
          pop(POPS[(Math.random() * POPS.length) | 0], hx, hy - 14);
          if (!st.firstHitAt) st.firstHitAt = nowMs();
        }
        if (a.t >= ATK_MS) {
          st.atk = null;
          st.cool = remMs < 2500 || R.hp - 100 * (1 - frac()) > 8 ? rnd(140, 240) : rnd(330, 650);   // 最後兩秒半（或血落後時）連打
        }
      } else {
        st.cool -= dt;
        // 耗耗的血落後時間太多（例如中間跳轉）→ 一定換歌手出手追上
        var lag = R.hp - 100 * (1 - frac());
        if (st.cool <= 0) startAttack(remMs < 2500 || lag > 8 || Math.random() < 0.7 ? 'L' : 'R');
      }
      L.x = L.home + L.lunge + L.push;
      if (L2) L2.x = L2.home + L2.lunge + L2.push;
      R.x = R.home + R.lunge + R.push;
    }

    function ko() {
      if (st.phase === 'ko' || st.phase === 'win') return;
      st.phase = 'ko'; st.atk = null; hideIntro();
      L.lunge = R.lunge = 0; L.pose = R.pose = 'idle';
      if (L2) { L2.lunge = 0; L2.pose = 'idle'; }
      R.hp = 0; setHP(false);
      R.flash = 160; R.leanT = 0; R.lean = 0; R.leanDir = 1; R.downT = 0; R.down = 0;
      var hx = Math.round(R.home - SIDE.R.w * 0.3), hy = GY - Math.round(CHAR_H * 0.62);
      fx.push({ type: 'spark', x: hx, y: hy, age: 0 });
      lastTimerText = ''; setTimer();
      $('vsKo').hidden = false;
      var aw = $('arenaWrap'); aw.classList.remove('is-ko'); void aw.offsetWidth; aw.classList.add('is-ko');
      render();
      koTimer = setTimeout(showWin, 800);
    }

    function showWin() {
      st.phase = 'win';
      $('vsKo').hidden = true;
      var c = collab, hao = (DATA.hao && DATA.hao.name) || '陳則皞';
      var song = (c.songs || [])[st.track] || {};
      // 名字照「＋」分段，每段不從中間斷（組隊長名才不會斷成「米／咻」）
      var wn = $('vsWinName'); wn.textContent = '';
      String(c.isHao ? hao + ' 2P' : c.name).split(/(?=＋)/).forEach(function (seg) { wn.appendChild(el('span', 'vs-win__seg', seg)); });
      $('vsWinName').classList.toggle('is-long', !c.isHao && isLongName(c.name));
      $('vsWin').classList.toggle('is-duo', !!SIDE.L2);
      // 組隊裡有陳則皞本人（跟他合唱的歌）→「合唱〈歌名〉」；其他照原句
      var withHao = c.team && c.members && c.members.some(function (m) { return m.id === 'hao' || m.name === hao; });
      $('vsWinSong').textContent = (c.isHao ? hao + '的歌' : withHao ? '合唱' : '與' + hao + '合作') + (song.title ? '〈' + song.title + '〉' : '');
      var wch = $('vsWinChips'); wch.textContent = '';
      if (song.roles && song.roles.length) wch.appendChild(roleChips(song.roles, 'md'));
      // 勝利角色：左邊那位放大（角色圖直接用原尺寸畫，CSS 縮到舞台高度、硬邊）
      var wc = $('vsWinChar'), side = SIDE.L, g;
      if (SIDE.L2 && SIDE.L.kind === 'sprite' && SIDE.L2.kind === 'sprite') {
        // 組隊：兩個人並排（後面那位在左）一起跳
        var a2 = SIDE.L2.s, a1 = SIDE.L.s, gapPx = Math.round(Math.max(a1.sw, a2.sw) * 0.08);
        var H2 = Math.max(a1.sh, a2.sh);
        wc.width = a2.sw + gapPx + a1.sw; wc.height = H2; g = wc.getContext('2d');
        [[SIDE.L2, 0], [SIDE.L, a2.sw + gapPx]].forEach(function (p) {
          var sd = p[0], x0 = p[1];
          g.save(); g.translate(x0, H2 - sd.s.sh);
          if (sd.mirror) { g.translate(sd.s.sw, 0); g.scale(-1, 1); }
          g.drawImage(sd.s.src, 0, 0); g.restore();
        });
      } else if (side.kind === 'sprite') {
        wc.width = side.s.sw; wc.height = side.s.sh; g = wc.getContext('2d');
        g.save(); if (side.mirror) { g.translate(side.s.sw, 0); g.scale(-1, 1); } g.drawImage(side.s.src, 0, 0); g.restore();
      } else {
        // 畫素小人：畫到 64×72 小畫布，CSS 放大（硬邊）
        wc.width = 64; wc.height = 72; g = wc.getContext('2d'); g.imageSmoothingEnabled = false;
        drawPerson(g, { x: 32, flash: 0, lean: 0, pose: 'idle', ph: 0 }, side, 70);
      }
      $('vsWin').hidden = false;
      $('arenaWrap').classList.remove('is-ko');
    }

    /* ----- 跟音樂綁在一起 ----- */
    // m = { playing, pos(ms), dur(ms), ended }（由 Music 從 playback_update／playback_started 換算）
    // m = { advancing, isPaused, pos(ms), dur(ms), ended } 或 { cue: true }（由 Music 換算）
    function setPos(p) { if (p != null) { mus.pos = p; mus.at = nowMs(); } }
    function music(m) {
      if (m.dur) mus.dur = m.dur;
      if (mode !== 'music' || !started) {          // 對戰畫面還沒準備好：先記著
        setPos(m.pos);
        if (m.advancing) mus.playing = true; else if (m.isPaused) mus.playing = false;
        if (m.cue || m.isPaused === false) pendingCue = true;
        return;
      }
      if (m.ended) { setPos(m.pos); mus.playing = false; if (st.phase === 'fight') ko(); return; }
      if (st.phase === 'ko' || st.phase === 'win') {
        if (st.phase === 'win') {
          // 勝利畫面時又從頭播 → 新的一局（一樣等歌真的出聲才開打）
          if (m.advancing && (m.pos || 0) < 2500) { reset(); setPos(m.pos); mus.playing = true; begin(); }
          else if (m.cue) { reset(); mus.pos = 0; mus.playing = false; startIntro(true); }
        }
        return;
      }
      if (st.phase === 'waiting') {
        if (m.advancing) { setPos(m.pos); mus.playing = true; begin(); }          // 歌真的出聲 → 開打，時鐘對齊這則的 position
        else { setPos(m.pos); if (m.cue || m.isPaused === false) startIntro(true); }
        setTimer();
        return;
      }
      // 對打中：暫停＝定格；續播也要等 position 真的往前走才動
      if (m.isPaused && !m.advancing) { setPos(m.pos); mus.playing = false; setPaused(true); }
      else if (m.advancing || (mus.playing && m.isPaused === false)) { setPos(m.pos); mus.playing = true; setPaused(false); }
      setTimer();
    }
    // 使用者點進播放器（還沒收到事件）：先進「準備」狀態
    function arm() {
      if (mode !== 'music' || !started || !st || st.phase !== 'waiting') return;
      startIntro(false);
    }
    function newTrack(i) {
      if (st) st.track = i; else st = { track: i };
      mus = { playing: false, pos: 0, dur: 0, at: 0 };
      lastTimerText = ''; pendingCue = false;
      if (!started) return;
      reset();
      setPaused(false);
      if (mode === 'music') prompt(PROMPT_START); else startAuto();
    }
    function rematch() {
      mus = { playing: false, pos: 0, dur: mus.dur, at: 0 };
      lastTimerText = '';
      reset(); setPaused(false);
      if (mode === 'music') { prompt(PROMPT_START); Music.reload(); } else startAuto();
    }
    // 退回模式：沒有播放事件，自己跑 30 秒
    function startAuto() {
      clearTimeout(autoTimer);
      prompt(null);
      startIntro(true);
      autoTimer = setTimeout(function () {
        if (mode !== 'auto' || !started || st.phase !== 'waiting') return;
        mus = { playing: true, pos: 0, dur: ROUND_MAX, at: nowMs() };
        begin();
      }, 1600);
    }
    function setMode(m) {
      if (mode === m) return;
      mode = m;
      prompt(null); setPaused(false);
      if (!started) return;
      reset();
      if (mode === 'auto') startAuto();
    }

    function loop(now) {
      if (!running) return;
      var dt = Math.min(64, now - (last || now));
      last = now;
      if (!document.hidden) {
        // 對打中只有「正在播」才往前走；暫停＝整個定格
        if (st.phase === 'waiting' || st.phase === 'ko' || (st.phase === 'fight' && mus.playing)) update(dt);
        if (st.phase === 'fight' || st.phase === 'waiting') setTimer();
        if (st.phase !== 'win') render();
      }
      raf = requestAnimationFrame(loop);
    }

    function sizeStage() {
      W = MQ_MOBILE && MQ_MOBILE.matches ? 256 : 288;
      var dpr = window.devicePixelRatio || 1;
      var cssW = cv.getBoundingClientRect().width || W;
      S = Math.max(1, Math.min(6, Math.round(cssW * dpr / W)));
      if (cv.width !== W * S) cv.width = W * S;
      if (cv.height !== H * S) cv.height = H * S;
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
    var resizeT = 0;
    window.addEventListener('resize', function () {
      clearTimeout(resizeT);
      resizeT = setTimeout(function () {
        if (!cv || !started) return;
        var oldW = W;
        sizeStage(); loadStage();
        if (oldW !== W && L) { var h = homes(); L.home = h[0]; R.home = h[1]; }
        if (st.phase !== 'win') render();
      }, 120);
    });

    function start(c) {
      running = false; if (raf) cancelAnimationFrame(raf); raf = 0; started = false;
      if ($('arenaFx')) clearFx();
      cv = $('arena'); ctx = cv.getContext('2d');
      sizeStage();
      if (!bg) bg = buildBg();
      collab = c;
      roundNo = 0; pendingCue = false;
      var hao = DATA.hao || {};
      var haoUrl = hao.sprite || HAO_SPRITE_DEFAULT;
      var fighterUrl = hao.fighter || haoUrl;          // 對戰右邊：狗狗
      var haoSrcRight = hao.spriteFlip !== false;   // 見檔頭：hao.spriteFlip 預設 true＝圖面向右，放右邊時翻成面向左
      var mirror = !!c.isHao;
      // 沒角色圖的歌手：畫素小人，衣服顏色跟字首方塊錯開
      var faceCol = PALETTE[hash(c.id || c.name) % PALETTE.length];
      var SHIRTS = ['#1f5b8b', '#b83a2a', '#4a8b3a', '#3d83b8', '#8a5a2b'].filter(function (x) { return x !== faceCol; });
      var headL = document.createElement('canvas'); drawFace(headL, c, 16);
      // 組隊：左邊兩個人（members[0] 站前面、members[1] 站左後方）
      var team = c.team && c.members && c.members.length > 1 ? c.members : null;
      var m1 = team ? team[0] : c, m2 = team ? team[1] : null;
      var head2 = null;
      if (team) { headL = document.createElement('canvas'); drawFace(headL, m1, 16); head2 = document.createElement('canvas'); drawFace(head2, m2, 16); }
      SIDE.L2 = null;
      Promise.all([
        loadStage(),
        prepSprite(fighterUrl, false),
        mirror ? prepSprite(haoUrl, true) : (m1.sprite ? prepSprite(m1.sprite, false) : Promise.resolve(null)),
        m2 && m2.sprite ? prepSprite(m2.sprite, false) : Promise.resolve(null)
      ]).then(function (res) {
        if (collab !== c) return;
        var hs = res[1], ls = res[2], ls2 = res[3];
        SIDE.R = hs ? spriteSide(hs, false, haoSrcRight) : personSide(false, null, '#b83a2a');
        SIDE.L = ls ? spriteSide(ls, true, mirror ? haoSrcRight : m1.spriteFlip !== true)
                    : personSide(true, headL, SHIRTS[hash(m1.id + '/shirt') % SHIRTS.length]);
        SIDE.L2 = !m2 ? null : ls2 ? spriteSide(ls2, true, m2.spriteFlip !== true)
                    : personSide(true, head2, SHIRTS[hash(m2.id + '/shirt') % SHIRTS.length]);
        SIDE.L.side = 'L'; SIDE.R.side = 'R';
        started = true;
        reset();
        if (mode === 'music') {
          if (mus.playing) begin(); else if (pendingCue) startIntro(true); else prompt(PROMPT_START);
          pendingCue = false;
        } else startAuto();
        running = true; last = 0;
        raf = requestAnimationFrame(loop);
      });
    }
    function stop() {
      running = false; started = false;
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      collab = null;
      clearTimeout(koTimer); clearTimeout(armTimer); clearTimeout(autoTimer);
      if ($('arenaFx')) clearFx();
      prompt(null); setPaused(false); hideIntro();
      $('vsKo').hidden = true; $('vsWin').hidden = true;
      $('arenaWrap').classList.remove('is-ko');
    }
    // 測試用：量延遲
    function stats() { return st ? { phase: st.phase, firstAt: st.firstAt || 0, firstHitAt: st.firstHitAt || 0, hpL: L && L.hp, hpR: R && R.hp, intro: $('vsIntro').hidden ? null : $('vsIntro').textContent, pos: Math.round(posNow()) } : null; }
    return { start: start, stop: stop, music: music, newTrack: newTrack, setMode: setMode, arm: arm, rematch: rematch, stats: stats };
  })();

  /* ---------------- global keys ---------------- */
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape') return;
    if (currentView === 'vs') { e.preventDefault(); backToSelect(); }
    else if (currentView === 'select' && lockedId) { e.preventDefault(); unlock(); if (tiles[cursor]) tiles[cursor].focus(); }
  });
  $('vsBack').addEventListener('click', backToSelect);
  $('vsAgain').addEventListener('click', function () { Fight.rematch(); });
  $('vsPick').addEventListener('click', backToSelect);
  // 點進 Spotify 播放器（iframe 拿走焦點）→ 先進「準備」狀態，播放事件一到就 0 延遲開打
  window.addEventListener('blur', function () {
    setTimeout(function () {
      var a = document.activeElement;
      if (a && a.tagName === 'IFRAME' && $('vsPlayerWrap').contains(a)) Fight.arm();
    }, 0);
  });
  window.__creditsFight = Fight;   // 測試用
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
      LIST.unshift({ id: hid, name: hao.name || '陳則皞', img: hao.img || null, sprite: hao.sprite || HAO_SPRITE, songs: hao.songs, isHao: true });
    }
    LIST.forEach(function (c) { BY_ID[c.id] = c; });
    buildSelect();
    route();
  }).catch(function () {
    $('selCount').textContent = '歌手名單暫時讀不到，晚點再來看看。';
  });
})();
