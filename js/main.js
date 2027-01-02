/* =========================================================
   巷弄故事館 · MR. ALLEYS — main.js
   v0.1 MVP
   ========================================================= */

let CONTENT = null;
let CURRENT_SERVICE = null;

// ---------------------------------------------------------
// Boot
// ---------------------------------------------------------
async function boot() {
  try {
    const res = await fetch('content.json?_=' + Date.now());
    CONTENT = await res.json();
  } catch (err) {
    console.error('[mr-alleys] failed to load content.json', err);
    document.body.innerHTML = '<pre style="padding:40px;color:#f0e6d2;background:#14100c;font-family:monospace;">⚠ content.json 載入失敗。請檢查路徑與 JSON 格式。</pre>';
    return;
  }
  renderConsoleBar();
  renderMarquee();
  renderMascot();
  renderHero();
  renderServices();
  renderProcess();
  renderAbout();
  renderShowcase();
  renderContact();
  renderFooter();
  renderBgm();
  bindModal();
  bindReveal();
}

// ---------------------------------------------------------
// Helpers
// ---------------------------------------------------------
function $(id) { return document.getElementById(id); }
function setText(id, text) { const el = $(id); if (el) el.textContent = text; }
function setAttr(id, attr, value) { const el = $(id); if (el) el.setAttribute(attr, value); }

function statusForService(svc) {
  // per-service override wins
  if (svc.statusLabel) {
    return { label: svc.statusLabel, className: svc.statusClass || '' };
  }
  // mode-based fallback (中文化)
  if (svc.mode === 'paid' && svc.checkoutUrl && !String(svc.checkoutUrl).startsWith('PLACEHOLDER')) {
    return { label: '可預約', className: '' };
  }
  if (svc.mode === 'paid') {
    return { label: '設定中', className: 'service-card__status--soon' };
  }
  if (svc.mode === 'pre-order') {
    return { label: '預售中', className: 'service-card__status--quote' };
  }
  if (svc.mode === 'quote') {
    return { label: '諮詢報價', className: 'service-card__status--quote' };
  }
  return { label: '—', className: 'service-card__status--soon' };
}

// ---------------------------------------------------------
// Console top bar
// ---------------------------------------------------------
function renderConsoleBar() {
  const m = CONTENT.meta || {};
  setText('brandCode', m.studioCode || 'STUDIO');
  setText('brandNameEn', m.brandNameEn || 'MR. ALLEYS');
  setText('brandEst', m.established || '');
  setText('brandVersion', m.version || '');
}

// ---------------------------------------------------------
// Hero
// ---------------------------------------------------------
function renderHero() {
  const m = CONTENT.meta || {};
  const h = CONTENT.hero || {};
  setText('heroTitleZh', m.brandName || '巷弄故事館');
  setText('heroTitleEn', m.brandNameEn || 'MR. ALLEYS');
  setText('heroSub', m.subtagline || '');
  setText('heroCtaPrimary', h.ctaPrimary || '▶ 開始');
  setText('heroCtaSecondary', h.ctaSecondary || '↓ 看服務');
  setText('heroEyebrow', '— ' + (m.tagline || '音樂製作工作室') + ' —');

  const flow = $('signalFlow');
  flow.innerHTML = '';
  (h.consoleLines || []).forEach(line => {
    const div = document.createElement('div');
    div.className = 'signal-flow__line';
    div.textContent = line;
    flow.appendChild(div);
  });
}

// ---------------------------------------------------------
// Services grid
// ---------------------------------------------------------
// 2027-01-02：首頁只列「沒收起來」的服務。服務帶 homeBlock 的，看 pageBlocks[homeBlock].enabled（後台「頁面區塊顯示」）；
// 編號 CH-01、02… 照顯示順序自動排，不吃 content.json 的 code。tools/prerender.py 同一邏輯。
function homeServices() {
  const pb = CONTENT.pageBlocks || {};
  const on = (k) => { const b = pb[k]; return Boolean(b && (b.enabled === true || b.enabled === 'true')); };
  return (CONTENT.services || [])
    .filter((s) => !s.homeBlock || on(s.homeBlock))
    .map((s, i) => Object.assign({}, s, { code: 'CH-' + String(i + 1).padStart(2, '0') }));
}

function renderServices() {
  const grid = $('servicesGrid');
  grid.innerHTML = '';
  homeServices().forEach((svc) => {
    const status = statusForService(svc);
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'service-card reveal';
    card.dataset.serviceId = svc.id;
    card.setAttribute('aria-label', svc.title);

    card.innerHTML = `
      <div class="service-card__head">
        <span class="service-card__code">${svc.code || ''}</span>
        <span class="service-card__status ${status.className}">${status.label}</span>
      </div>
      <h3 class="service-card__title">${(String(svc.title || '').match(/[^｜・]+[｜・]?|[｜・]/g) || []).map((t) => (t.length > 1 && t.length <= 7 ? `<span class="nb">${t}</span>` : t)).join('')}</h3><!-- 2027-01-02：用｜・分開的短詞（「編曲」這種，6 個字以內）不拆成兩行，｜・跟著前面的詞、不放在行首（2027-01-03）；prerender.py 同 -->
      <p class="service-card__sub">${svc.subtitle || ''}</p>
      <div class="service-card__foot">
        <span class="service-card__price"></span><!-- 2026-11-24 耗耗：首頁卡片不顯示價錢（原 ${svc.priceLabel}），詳情彈窗照舊 -->
        <span class="service-card__cta">${svc.ctaLabel || '→ 詳情'}</span>
      </div>
    `;
    card.addEventListener('click', () => openServiceModal(svc.id));
    grid.appendChild(card);
  });
}

// ---------------------------------------------------------
// Process steps
// ---------------------------------------------------------
function setSubFromHeadline(id, headline) {
  const parts = (headline || '').split('—');
  const zh = (parts[1] || '').trim();
  setText(id, zh ? '— ' + zh + ' —' : '');
}

function renderProcess() {
  const p = CONTENT.process || {};
  setText('processHeadline', (p.headline || 'SIGNAL FLOW').split('—')[0].trim());
  setSubFromHeadline('processSub', p.headline);
  const wrap = $('processSteps');
  wrap.innerHTML = '';
  (p.steps || []).forEach(s => {
    const div = document.createElement('div');
    div.className = 'process-step reveal';
    div.innerHTML = `
      <div class="process-step__num">${s.step}</div>
      <h4 class="process-step__title">${s.title}</h4>
      <p class="process-step__desc">${s.desc}</p>
      ${s.detail ? '<span class="process-step__more">點一下看說明 ▸</span>' : ''}
    `;
    if (s.detail) {
      div.classList.add('process-step--clickable');
      div.setAttribute('role', 'button'); div.setAttribute('tabindex', '0');
      const open = () => openFlowCard(s);
      div.addEventListener('click', open);
      div.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } });
    }
    wrap.appendChild(div);
  });
}

// 製作流程說明卡（2026-09-04 耗耗：五格太像按鈕，點了要有東西）
function ensureFlowCard() {
  let el = document.getElementById('flowCard');
  if (el) return el;
  el = document.createElement('div');
  el.id = 'flowCard'; el.className = 'flow-card'; el.setAttribute('aria-hidden', 'true');
  el.innerHTML = `
    <div class="flow-card__box" role="dialog" aria-modal="true" aria-labelledby="flowCardTitle">
      <button class="flow-card__close" type="button" aria-label="關閉">✕</button>
      <div class="flow-card__num" id="flowCardNum"></div>
      <h4 class="flow-card__title" id="flowCardTitle"></h4>
      <p class="flow-card__desc" id="flowCardDesc"></p>
      <p class="flow-card__detail" id="flowCardDetail"></p>
    </div>`;
  document.body.appendChild(el);
  const close = () => { el.classList.remove('open'); el.setAttribute('aria-hidden', 'true'); };
  el.querySelector('.flow-card__close').addEventListener('click', close);
  el.addEventListener('click', (e) => { if (e.target === el) close(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && el.classList.contains('open')) close(); });
  return el;
}
function openFlowCard(s) {
  const el = ensureFlowCard();
  el.querySelector('#flowCardNum').textContent = 'STEP ' + s.step;
  el.querySelector('#flowCardTitle').textContent = s.title;
  el.querySelector('#flowCardDesc').textContent = s.desc || '';
  el.querySelector('#flowCardDetail').textContent = s.detail || '';
  el.classList.add('open'); el.setAttribute('aria-hidden', 'false');
  el.querySelector('.flow-card__close').focus();
}

// ---------------------------------------------------------
// About
// ---------------------------------------------------------
function renderAbout() {
  const a = CONTENT.about || {};
  const headline = (a.headline || 'WORKSHOP NOTES').split('—')[0].trim();
  setText('aboutHeadline', headline);
  setSubFromHeadline('aboutSub', a.headline);

  const m = $('aboutManifesto');
  m.innerHTML = '';
  // 2027-01-02：自介平常只留一段（about.shortKeep 指定留第幾段，從 0 算），其餘收著；
  // 後台「頁面區塊顯示」的 home.aboutFull 打開就四段全出來。tools/prerender.py 同一邏輯，要一起改。
  const fullBlk = (CONTENT.pageBlocks || {})['home.aboutFull'];
  const full = Boolean(fullBlk && (fullBlk.enabled === true || fullBlk.enabled === 'true'));
  const keep = Array.isArray(a.shortKeep) ? a.shortKeep.map(Number) : null;
  (a.manifesto || []).forEach((line, i) => {
    const p = document.createElement('p');
    p.textContent = line;
    if (!full && keep && !keep.includes(i)) p.hidden = true;
    m.appendChild(p);
  });

  const stats = $('aboutStats');
  stats.innerHTML = '';
  (a.stats || []).forEach(s => {
    const card = document.createElement('div');
    card.className = 'stat-card reveal';
    card.innerHTML = `
      <span class="stat-card__label">${s.label}</span>
      <div>
        <span class="stat-card__value">${s.value}</span>
        <span class="stat-card__unit">${s.unit || ''}</span>
      </div>
    `;
    stats.appendChild(card);
  });
}

// ---------------------------------------------------------
// Showcase
// ---------------------------------------------------------
function renderShowcase() {
  const s = CONTENT.showcase || {};
  setText('showcaseHeadline', (s.headline || 'ALREADY ON AIR').split('—')[0].trim());
  setSubFromHeadline('showcaseSub', s.headline);
  setText('showcaseIntro', s.intro || '');
  const cta = $('showcaseCta');
  if (s.playlistUrl) {
    cta.href = s.playlistUrl;
    // 2026-11-26 13:57 耗耗：圓鍵只寫「YouTube」，不要小字 → 圓裡的字＝後台 playlistLabel（開頭的 ▶／→ 拿掉）
    const key = $('showcaseKey');
    if (key) key.textContent = (s.playlistLabel || 'YouTube').replace(/^[▶→]\s*/, '');
  } else {
    cta.style.display = 'none';
  }
}

// ---------------------------------------------------------
// Contact
// ---------------------------------------------------------
function renderContact() {
  const c = CONTENT.contact || {};
  setSubFromHeadline('contactSub', c.headline);
  setText('contactHeadline', (c.headline || 'TRANSMIT').split('—')[0].trim());
  const email = $('contactEmail');
  if (c.email) {
    email.textContent = c.email;
    email.href = 'mailto:' + c.email;
  }
  const list = $('contactSocials');
  list.innerHTML = '';
  (c.socials || []).forEach(s => {
    const li = document.createElement('li');
    const a = document.createElement('a');
    a.href = s.url; a.target = '_blank'; a.rel = 'noopener';
    a.textContent = '→ ' + s.label;
    li.appendChild(a);
    list.appendChild(li);
  });
}

// ---------------------------------------------------------
// Footer
// ---------------------------------------------------------
function renderFooter() {
  const f = CONTENT.footer || {};
  setText('footerCredit', f.credit || '');
  setText('footerBuild', f.buildNote || '');
}

// ---------------------------------------------------------
// BGM (Web Audio API, bypasses iOS silent switch, no UI button)
// ---------------------------------------------------------
function renderBgm() {
  const b = CONTENT.bgm || { mode: 'off' };
  if (b.mode === 'off') return;
  const url = b.mode === 'custom' ? (b.customUrl || '') : (b.defaultUrl || '');
  if (!url) return;

  const VOL = 0.4;
  let ctx = null, buffer = null, source = null, gainNode = null;
  let isPlaying = false;
  let heroVisible = true;

  async function ensureBuffer() {
    if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state === 'suspended') await ctx.resume();
    if (buffer) return;
    const res = await fetch(url);
    const arr = await res.arrayBuffer();
    buffer = await ctx.decodeAudioData(arr);
  }

  function startSource() {
    if (!ctx || !buffer) return;
    gainNode = ctx.createGain();
    gainNode.gain.value = heroVisible ? VOL : 0;
    gainNode.connect(ctx.destination);
    source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    source.connect(gainNode);
    source.start(0);
  }

  async function startBgm() {
    if (isPlaying) return;
    try {
      await ensureBuffer();
      startSource();
      isPlaying = true;
    } catch (e) {
      console.error('[bgm] play failed', e);
    }
  }

  // Auto-start on any first user interaction
  const autoStart = () => {
    document.removeEventListener('pointerdown', autoStart);
    document.removeEventListener('touchstart', autoStart);
    document.removeEventListener('scroll', autoStart);
    startBgm();
  };
  document.addEventListener('pointerdown', autoStart, { once: true, passive: true });
  document.addEventListener('touchstart', autoStart, { once: true, passive: true });
  document.addEventListener('scroll', autoStart, { once: true, passive: true });

  // Hero in/out viewport → mute via gain
  const hero = document.getElementById('hero');
  if (hero && 'IntersectionObserver' in window) {
    const observer = new IntersectionObserver((entries) => {
      entries.forEach(e => {
        heroVisible = e.isIntersecting;
        if (gainNode) gainNode.gain.value = heroVisible ? VOL : 0;
      });
    }, { threshold: 0.2 });
    observer.observe(hero);
  }
}

// ---------------------------------------------------------
// Mascot — 巷弄黃狗 (hero 角落 walk cycle, admin toggleable)
// ---------------------------------------------------------
function renderMascot() {
  const m = CONTENT.mascot || {};
  const el = $('mascot');
  if (!el) return;

  // Default to enabled if undefined (backward-compat); explicit false / "false" → hide
  const enabled = m.enabled === undefined
    ? true
    : (m.enabled === true || m.enabled === 'true');

  if (!enabled) {
    el.hidden = true;
    return;
  }
  el.hidden = false;

  const speed = parseInt(m.speed) || 18;
  el.style.setProperty('--mascot-speed', `${speed}s`);
}

// ---------------------------------------------------------
// Marquee top bar (admin toggleable via content.json)
// ---------------------------------------------------------
function renderMarquee() {
  const m = CONTENT.marquee || {};
  const el = $('marquee');
  const track = $('marqueeTrack');
  if (!el || !track) return;

  // items: support array or newline-string (admin textarea may save either)
  let items = m.items;
  if (typeof items === 'string') items = items.split(/\r?\n/);
  items = (Array.isArray(items) ? items : []).map(s => String(s || '').trim()).filter(Boolean);

  // enabled accepts true / "true"
  const enabled = m.enabled === true || m.enabled === 'true';

  if (!enabled || items.length === 0) {
    el.hidden = true;
    return;
  }

  el.hidden = false;
  // Repeat 2x for seamless loop coverage on wide screens
  const sep = '  ●  ';
  const text = items.join(sep) + sep + items.join(sep) + sep;
  track.textContent = text;

  const speed = parseInt(m.speed) || 28;
  track.style.setProperty('--marquee-speed', `${speed}s`);
}

// ---------------------------------------------------------
// Service modal
// ---------------------------------------------------------
function openServiceModal(id) {
  const svc = homeServices().find(s => s.id === id);
  if (!svc) return;
  CURRENT_SERVICE = svc;

  setText('modalCode', svc.code || '');
  setText('modalTitle', svc.title || '');
  setText('modalSub', svc.subtitle || '');
  setText('modalDesc', svc.description || '');
  setText('modalDuration', svc.duration || '—');
  setText('modalDeliverable', svc.deliverable || '—');
  // 彈窗那兩格的標籤預設是「交期／交付」（寫在 index.html）。
  // 寫歌課卡是給學生的，用 durationLabel／deliverableLabel 換成「上課方式／你會帶走」；沒設的卡照舊。
  [['modalDuration', svc.durationLabel], ['modalDeliverable', svc.deliverableLabel]].forEach(([id, label]) => {
    const tag = $(id) && $(id).previousElementSibling;
    if (!tag) return;
    if (tag.dataset.defaultLabel == null) tag.dataset.defaultLabel = tag.textContent;
    tag.textContent = label || tag.dataset.defaultLabel;
  });
  setText('modalPrice', svc.priceLabel || '—');
  setText('modalPriceNote', svc.priceNote || '');

  const list = $('modalIncludes');
  list.innerHTML = '';
  const incDetails = svc.includesDetails || [];
  (svc.includes || []).forEach((item, idx) => {
    const li = document.createElement('li');
    const detail = incDetails[idx];
    if (detail) {
      li.classList.add('has-detail');
      li.innerHTML = '<details><summary></summary><p class="inc-detail"></p></details>';
      li.querySelector('summary').textContent = item;
      li.querySelector('.inc-detail').textContent = detail;
    } else {
      li.textContent = item;
    }
    list.appendChild(li);
  });

  const checkout = $('modalCheckout');
  const soon = $('modalSoon');
  soon.hidden = true;
  checkout.disabled = false;
  checkout.style.display = '';

  if (svc.mode === 'paid' && svc.checkoutUrl && !String(svc.checkoutUrl).startsWith('PLACEHOLDER')) {
    checkout.textContent = svc.ctaLabel || '▶ 前往結帳';
    // 站內網址（例：寫歌課總入口 /course-hub/）同分頁開；外部結帳／表單照舊開新分頁
    const internal = /^\/(?!\/)/.test(String(svc.checkoutUrl));
    checkout.onclick = () => internal ? (location.href = svc.checkoutUrl) : window.open(svc.checkoutUrl, '_blank', 'noopener');
  } else if (svc.mode === 'quote' && svc.quoteFormUrl) {
    checkout.textContent = svc.ctaLabel || '→ 索取報價';
    checkout.onclick = () => window.open(svc.quoteFormUrl, '_blank', 'noopener');
  } else if (svc.mode === 'pre-order') {
    checkout.textContent = '→ 留 email 候補';
    checkout.disabled = true;
    soon.hidden = false;
    soon.textContent = svc.preOrderText || '排程整理中，請來信 ' + (CONTENT.contact?.email || '');
  } else {
    // Paid but URL not configured yet
    checkout.disabled = true;
    checkout.textContent = '結帳系統建置中';
    soon.hidden = false;
    soon.textContent = svc.preOrderText || '結帳設定中，請先 email 預約：' + (CONTENT.contact?.email || '');
  }

  // 完整介紹連結（2026-08-11 從 Notion 切成站內子頁 /services/<slug>/，同頁跳轉）
  const notionLink = $('modalNotionLink');
  const detailUrl = svc.detailUrl || svc.notionUrl;
  // 跟主按鈕同一個網址就不用再放一顆（寫歌課卡片兩顆都是 /course-hub/）
  if (detailUrl && detailUrl !== svc.checkoutUrl) {
    notionLink.href = detailUrl;
    notionLink.textContent = '📖 看完整介紹';
    notionLink.hidden = false;
  } else {
    notionLink.hidden = true;
  }

  // Coupon button (only show if service.discount is configured)
  const couponBtn = $('modalCoupon');
  if (couponBtn) {
    const d = svc.discount;
    const enabled = d && (d.enabled === true || d.enabled === 'true');
    if (enabled && d.code && d.discountedUrl) {
      couponBtn.hidden = false;
      couponBtn.textContent = d.buttonLabel || '🎟️ 我有優惠碼';
      couponBtn.onclick = () => openCouponDialog(svc);
    } else {
      couponBtn.hidden = true;
      couponBtn.onclick = null;
    }
  }

  const modal = $('serviceModal');
  modal.classList.add('open');
  modal.setAttribute('aria-hidden', 'false');
  document.body.style.overflow = 'hidden';
}

// ---------------------------------------------------------
// Coupon dialog (優惠碼輸入 → 對碼後跳優惠版 ECPay URL)
// ---------------------------------------------------------
function openCouponDialog(svc) {
  const dialog = $('couponDialog');
  const input = $('couponInput');
  const feedback = $('couponFeedback');
  const apply = $('couponApply');
  const cancel = $('couponCancel');
  if (!dialog || !input || !feedback) return;

  const d = (svc && svc.discount) || {};
  input.value = '';
  feedback.textContent = '';
  feedback.className = 'coupon-dialog__feedback';

  if (typeof dialog.showModal === 'function') {
    try { dialog.showModal(); } catch (e) { dialog.setAttribute('open', ''); }
  } else {
    dialog.setAttribute('open', '');
  }
  setTimeout(() => input.focus(), 50);

  const closeIt = () => {
    if (typeof dialog.close === 'function') dialog.close();
    else dialog.removeAttribute('open');
  };

  const tryApply = () => {
    const userCode = input.value.trim().toUpperCase();
    const validCode = String(d.code || '').trim().toUpperCase();
    if (!userCode) {
      feedback.textContent = '請輸入優惠碼';
      feedback.className = 'coupon-dialog__feedback';
      return;
    }
    if (userCode === validCode) {
      feedback.textContent = d.successMessage || '優惠碼有效，跳到優惠價結帳...';
      feedback.className = 'coupon-dialog__feedback is-success';
      setTimeout(() => {
        closeIt();
        window.open(d.discountedUrl, '_blank', 'noopener');
      }, 700);
    } else {
      feedback.textContent = d.wrongCodeMessage || '優惠碼無效，請確認後再試';
      feedback.className = 'coupon-dialog__feedback';
    }
  };

  apply.onclick = tryApply;
  cancel.onclick = closeIt;
  input.onkeydown = (e) => {
    if (e.key === 'Enter') { e.preventDefault(); tryApply(); }
  };
}

function closeServiceModal() {
  const modal = $('serviceModal');
  modal.classList.remove('open');
  modal.setAttribute('aria-hidden', 'true');
  document.body.style.overflow = '';
  CURRENT_SERVICE = null;
}

function bindModal() {
  $('modalClose').addEventListener('click', closeServiceModal);
  $('serviceModal').addEventListener('click', (e) => {
    if (e.target.id === 'serviceModal') closeServiceModal();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && $('serviceModal').classList.contains('open')) {
      closeServiceModal();
    }
  });
}

// ---------------------------------------------------------
// Reveal on scroll
// ---------------------------------------------------------
function bindReveal() {
  if (!('IntersectionObserver' in window)) {
    document.querySelectorAll('.reveal').forEach(el => el.classList.add('in'));
    return;
  }
  const io = new IntersectionObserver((entries) => {
    entries.forEach(en => {
      if (en.isIntersecting) {
        en.target.classList.add('in');
        io.unobserve(en.target);
      }
    });
  }, { threshold: 0.12, rootMargin: '0px 0px -40px 0px' });
  document.querySelectorAll('.reveal').forEach(el => io.observe(el));
}

// ---------------------------------------------------------
// Go
// ---------------------------------------------------------
boot();

// ---------------------------------------------------------
// GoatCounter 事件：第一屏按鈕／服務卡／專欄連結的點擊（2026-09-10）
// 之前只有 pageview，沒有任何點擊事件，所以體檢裡的「按鈕 0 點擊」是沒在量，不是沒人點（耗耗 9/10 13:08 抓到）
// ---------------------------------------------------------
document.addEventListener('click', (e) => {
  const a = e.target.closest('.hero__cta a, .service-card, a[href^="/blog"], #showcaseCta, .console-bar a');
  if (!a || !window.goatcounter || typeof window.goatcounter.count !== 'function') return;
  const label = (a.id || a.getAttribute('href') || a.textContent || '').trim().slice(0, 40);
  try { window.goatcounter.count({ path: 'cta/' + label, title: (a.textContent || '').trim().slice(0, 60), event: true }); } catch (_) {}
}, { passive: true });

/* 2026-11-26 耗耗：「YouTube 那顆怎麼沒有像『找製作』那樣有被壓下去的感覺」→ 照抄 artist 站那段：
   手機點下去會馬上開新頁，:active 來不及顯示 → 按下時加 .is-press，用手指點的延遲 140ms 再開。滑鼠點照舊。只管 #showcaseCta。 */
(() => {
  let lastType = 'mouse';
  document.addEventListener('touchstart', () => {}, {passive: true});
  document.addEventListener('pointerdown', e => {
    lastType = e.pointerType || 'mouse';
    const b = e.target.closest && e.target.closest('#showcaseCta');
    if (b) b.classList.add('is-press');
  });
  const up = () => setTimeout(() => document.querySelectorAll('#showcaseCta.is-press').forEach(x => x.classList.remove('is-press')), 140);
  document.addEventListener('pointerup', up);
  document.addEventListener('pointercancel', up);
  document.addEventListener('click', e => {
    const a = e.target.closest && e.target.closest('#showcaseCta');
    if (!a || lastType !== 'touch') return;
    const href = a.getAttribute('href');
    if (!href || href === '#') return;
    e.preventDefault();
    a.classList.add('is-press');
    // 延遲後用 window.open 開新分頁會被手機 Safari 當成彈窗擋掉 → 跟 artist 站一樣原分頁跳（手機上 YouTube App 會接走）
    setTimeout(() => { location.href = href; }, 140);
  });
})();
