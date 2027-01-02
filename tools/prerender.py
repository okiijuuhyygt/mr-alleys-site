#!/usr/bin/env python3
"""tools/prerender.py — 把 content.json 的文字直接寫進首頁和四個服務頁的 HTML（2026-11-18 建，GEO 健檢第 3 項）

為什麼要有這支：
  首頁（js/main.js）和服務頁（js/service-page.js）的內容是頁面打開後才用 JS 從 content.json 載入的。
  ChatGPT、Claude、Perplexity 的爬蟲不跑 JS，只抓得到標題和「填寫表單」，約 150 字。
  這支照 JS 的渲染邏輯，把同一份內容預先寫進 HTML。JS 照舊會在載入後用最新的 content.json 重畫一次，
  所以人看到的畫面不變；爬蟲則不用跑 JS 也讀得到全文。

什麼時候要跑：
  改了 content.json（包括從後台 admin.html 改字）之後跑一次再 commit：
      python3 tools/prerender.py
  沒跑也不會壞畫面（JS 會畫最新版），只是爬蟲讀到的是上一次跑的版本。
  跑完會印出每頁 HTML 內可讀到的字數。

規則：
  - 只改 <!-- 或 id="..." 標記的容器內容，不動版面、class、樣式。
  - 純標準庫，不需要安裝任何東西。
  - 渲染邏輯要跟 js/main.js、js/service-page.js 保持一致；那兩支改了渲染方式，這裡也要跟著改。
  - 2026-11-19：content.json 的 seo 也由這支寫進 HTML（後台「SEO」面板改）：
      seo.home       → 首頁 <meta name="description">、<meta name="keywords">、結構化資料的 knowsAbout 與 hasOfferCatalog
      seo.courseHub  → course-hub/index.html 的 <title> 與 <meta name="description">
      seo.course     → course/index.html 的 <title> 與 <meta name="description">
    這幾頁的 og:title／og:description（社群分享預覽）本來就跟搜尋用的字不同，這支不動它們。
"""
import html, json, os, re, sys

SITE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
esc = lambda s: html.escape(str(s if s is not None else ''), quote=False)
attr = lambda s: html.escape(str(s if s is not None else ''), quote=True)


# ── 小工具：找到 id="X" 的元素，換掉它的內容 ─────────────────────
def _find(doc, el_id):
    m = re.search(r'<([a-zA-Z][\w-]*)\b[^>]*\bid="%s"[^>]*>' % re.escape(el_id), doc)
    if not m:
        raise SystemExit(f'[prerender] 找不到 id="{el_id}"，HTML 結構改了？')
    tag = m.group(1).lower()
    # 找對應的結束標籤（處理同名巢狀）
    depth, pos = 1, m.end()
    pat = re.compile(r'<(/?)%s\b[^>]*?(/?)>' % tag, re.I)
    while depth:
        n = pat.search(doc, pos)
        if not n:
            raise SystemExit(f'[prerender] id="{el_id}" 沒有結束標籤')
        if n.group(1):
            depth -= 1
        elif not n.group(2):
            depth += 1
        pos = n.end()
    return m, n  # open-tag match, close-tag match


def set_inner(doc, el_id, inner):
    m, n = _find(doc, el_id)
    return doc[:m.end()] + inner + doc[n.start():]


def set_attr(doc, el_id, name, value):
    """設定（或移除，value=None）開頭標籤上的屬性。"""
    m, _ = _find(doc, el_id)
    tag = m.group(0)
    tag2 = re.sub(r'\s%s(="[^"]*")?(?=[\s>/])' % re.escape(name), '', tag)
    if value is not None:
        tag2 = tag2[:-1].rstrip() + f' {name}="{attr(value)}">' if not tag2.endswith('/>') else tag2
    return doc[:m.start()] + tag2 + doc[m.end():]


def set_head(doc, title=None, desc=None):
    if title:
        doc = re.sub(r'<title>.*?</title>', lambda _: f'<title>{esc(title)}</title>', doc, count=1, flags=re.S)
        doc = re.sub(r'(<meta property="og:title" content=")[^"]*(")', lambda m: m.group(1) + attr(title) + m.group(2), doc, count=1)
    if desc:
        doc = re.sub(r'(<meta name="description" content=")[^"]*(")', lambda m: m.group(1) + attr(desc) + m.group(2), doc, count=1)
        doc = re.sub(r'(<meta property="og:description" content=")[^"]*(")', lambda m: m.group(1) + attr(desc) + m.group(2), doc, count=1)
    return doc


def set_meta_only(doc, title=None, desc=None, keywords=None):
    """只改 <title>／<meta name="description">／<meta name="keywords">，不碰 og（og 的字刻意跟搜尋用的不同）。"""
    if title:
        doc = re.sub(r'<title>.*?</title>', lambda _: f'<title>{esc(title)}</title>', doc, count=1, flags=re.S)
    if desc:
        doc = re.sub(r'(<meta name="description" content=")[^"]*(")', lambda m: m.group(1) + attr(desc) + m.group(2), doc, count=1)
    if keywords:
        doc = re.sub(r'(<meta name="keywords" content=")[^"]*(")', lambda m: m.group(1) + attr(', '.join(keywords)) + m.group(2), doc, count=1)
    return doc


def _lines(v):
    if isinstance(v, str):
        v = v.splitlines()
    return [str(x).strip() for x in (v or []) if str(x or '').strip()]


def home_services(c):
    """首頁要列的服務：帶 homeBlock 的看 pageBlocks 開關；code 照顯示順序排 CH-01、02…（js/main.js homeServices 同一邏輯）。"""
    pb = c.get('pageBlocks') or {}
    on = lambda k: str((pb.get(k) or {}).get('enabled')).lower() == 'true'
    out = []
    for s in c.get('services') or []:
        if s.get('homeBlock') and not on(s['homeBlock']):
            continue
        out.append(dict(s, code='CH-%02d' % (len(out) + 1)))
    return out


def home_hidden_urls(c):
    """首頁收起來的服務的說明頁路徑（結構化資料的服務清單要跟著略過）。"""
    shown = {s.get('id') for s in home_services(c)}
    return [(s.get('detailUrl') or '').strip() for s in c.get('services') or [] if s.get('id') not in shown and (s.get('detailUrl') or '').strip()]


def set_home_makes_offer(doc, c):
    """結構化資料的 makesOffer：照首頁現在列的服務產生（2027-01-02 起；原本是手寫的舊清單）。
    有明確定價（priceLabel 以 NT$ 開頭且有 priceNumeric）才寫 price，其餘只寫名稱與說明頁。"""
    lines = []
    for s in home_services(c):
        o = {"@type": "Offer", "name": str(s.get('title') or '').strip()}
        u = (s.get('detailUrl') or '').strip()
        if u.startswith('/'):
            o["url"] = 'https://mralleys.com' + u
        if str(s.get('priceLabel') or '').strip().startswith('NT$') and s.get('priceNumeric'):
            o["price"] = str(s['priceNumeric'])
            o["priceCurrency"] = "TWD"
        lines.append('        ' + json.dumps(o, ensure_ascii=False).replace('</', '<\\/'))
    if not lines:
        return doc
    return re.sub(r'("makesOffer": \[\n).*?(\n\s*\])', lambda m: m.group(1) + ',\n'.join(lines) + m.group(2), doc, count=1, flags=re.S)


def set_home_seo(doc, seo, hidden_urls=()):
    """seo.home → 首頁 head 的 description／keywords／結構化資料（knowsAbout、hasOfferCatalog）。"""
    if not seo:
        return doc
    doc = set_meta_only(doc, desc=(seo.get('description') or '').strip(), keywords=_lines(seo.get('keywords')))
    ka = _lines(seo.get('knowsAbout'))
    if ka:
        doc = re.sub(r'("knowsAbout": )\[[^\]]*\]', lambda m: m.group(1) + json.dumps(ka, ensure_ascii=False).replace('</', '<\\/'), doc, count=1)
    offers = [o for o in seo.get('offers') or [] if o.get('name') and o.get('url')
              and not any(str(o['url']).rstrip('/').endswith(h.rstrip('/')) for h in hidden_urls)]
    if offers:
        lines = []
        for o in offers:
            j = lambda v: json.dumps(str(v or '').strip(), ensure_ascii=False).replace('</', '<\\/')
            lines.append('          { "@type": "Offer", "itemOffered": { "@type": "Service", "name": %s, "url": %s, "description": %s } }'
                         % (j(o['name']), j(o['url']), j(o.get('description'))))
        doc = re.sub(r'("itemListElement": \[\n).*?(\n\s*\])', lambda m: m.group(1) + ',\n'.join(lines) + m.group(2), doc, count=1, flags=re.S)
    return doc


def render_head_only(rel, seo):
    """寫歌課兩頁：只換 <title> 與 description，內文不動（那兩頁不是 content.json 畫的）。"""
    path = os.path.join(SITE, rel)
    doc = open(path, encoding='utf-8').read()
    doc = set_meta_only(doc, title=(seo.get('title') or '').strip(), desc=(seo.get('description') or '').strip())
    open(path, 'w', encoding='utf-8').write(doc)
    return path, visible_chars(doc)


def visible_chars(doc):
    s = re.sub(r'(?is)<(script|style|head|noscript)\b[^>]*>.*?</\1>', ' ', doc)
    t = html.unescape(re.sub(r'<[^>]+>', ' ', s))
    return len(re.sub(r'\s+', '', t))


# ── 首頁（對照 js/main.js）─────────────────────────────────────
def status_for(svc):
    if svc.get('statusLabel'):
        return svc['statusLabel'], svc.get('statusClass') or ''
    url = str(svc.get('checkoutUrl') or '')
    mode = svc.get('mode')
    if mode == 'paid' and url and not url.startswith('PLACEHOLDER'):
        return '可預約', ''
    if mode == 'paid':
        return '設定中', 'service-card__status--soon'
    if mode == 'pre-order':
        return '預售中', 'service-card__status--quote'
    if mode == 'quote':
        return '諮詢報價', 'service-card__status--quote'
    return '—', 'service-card__status--soon'


def split_head(headline, default):
    parts = (headline or default).split('—')
    zh = parts[1].strip() if len(parts) > 1 else ''
    return parts[0].strip(), ('— ' + zh + ' —' if zh else '')


def render_home(c):
    path = os.path.join(SITE, 'index.html')
    doc = open(path, encoding='utf-8').read()
    m = c.get('meta', {}); h = c.get('hero', {})
    doc = set_home_seo(doc, (c.get('seo') or {}).get('home'), home_hidden_urls(c))
    doc = set_home_makes_offer(doc, c)

    # console bar
    doc = set_inner(doc, 'brandNameEn', esc(m.get('brandNameEn') or 'MR. ALLEYS'))
    doc = set_inner(doc, 'brandEst', esc(m.get('established') or ''))

    # marquee
    mq = c.get('marquee', {})
    items = mq.get('items')
    if isinstance(items, str):
        items = items.splitlines()
    items = [str(s or '').strip() for s in (items or []) if str(s or '').strip()]
    if (mq.get('enabled') in (True, 'true')) and items:
        sep = '  ●  '
        doc = set_attr(doc, 'marquee', 'hidden', None)
        doc = set_inner(doc, 'marqueeTrack', esc(sep.join(items) + sep + sep.join(items) + sep))
        doc = set_attr(doc, 'marqueeTrack', 'style', f'--marquee-speed: {int(mq.get("speed") or 28)}s;')
    else:
        doc = set_attr(doc, 'marquee', 'hidden', '')
        doc = set_inner(doc, 'marqueeTrack', '')

    # hero
    doc = set_inner(doc, 'heroTitleZh', esc(m.get('brandName') or '巷弄故事館'))
    doc = set_inner(doc, 'heroTitleEn', esc(m.get('brandNameEn') or 'MR. ALLEYS'))
    doc = set_inner(doc, 'heroSub', esc(m.get('subtagline') or ''))
    doc = set_inner(doc, 'heroCtaPrimary', esc(h.get('ctaPrimary') or '▶ 開始'))
    doc = set_inner(doc, 'heroCtaSecondary', esc(h.get('ctaSecondary') or '↓ 看服務'))
    doc = set_inner(doc, 'signalFlow', ''.join(
        f'<div class="signal-flow__line">{esc(line)}</div>' for line in h.get('consoleLines') or []))

    # services grid（卡片本體；點擊彈窗由 JS 綁定）
    cards = []
    for svc in home_services(c):
        label, cls = status_for(svc)
        cards.append(
            f'<button type="button" class="service-card reveal" data-service-id="{attr(svc.get("id"))}" aria-label="{attr(svc.get("title"))}">'
            f'<div class="service-card__head"><span class="service-card__code">{esc(svc.get("code") or "")}</span>'
            f'<span class="service-card__status {attr(cls)}">{esc(label)}</span></div>'
            '<h3 class="service-card__title">' + ''.join((f'<span class="nb">{esc(t)}</span>' if 1 < len(t) <= 7 else esc(t)) for t in re.findall('[^｜・]+[｜・]?|[｜・]', str(svc.get('title') or ''))) + '</h3>'
            f'<p class="service-card__sub">{esc(svc.get("subtitle") or "")}</p>'
            f'<div class="service-card__foot"><span class="service-card__price"></span>'
            f'<span class="service-card__cta">{esc(svc.get("ctaLabel") or "→ 詳情")}</span></div></button>')
    doc = set_inner(doc, 'servicesGrid', '\n    ' + '\n    '.join(cards) + '\n  ')
    # 三張卡下面那行「一對一寫歌課」：開關開著就把 hidden 拿掉（不跑 JS 的爬蟲也讀得到）；js/page-blocks.js 執行時同一邏輯
    _line = str(((c.get('pageBlocks') or {}).get('home.courseLine') or {}).get('enabled')).lower() == 'true'
    doc = set_attr(doc, 'homeCourseLine', 'hidden', None if _line else '')

    # process
    p = c.get('process', {})
    en, zh = split_head(p.get('headline'), 'SIGNAL FLOW')
    doc = set_inner(doc, 'processHeadline', esc(en))
    doc = set_inner(doc, 'processSub', esc(zh))
    steps = []
    for s in p.get('steps') or []:
        clickable = bool(s.get('detail'))
        extra_attr = ' role="button" tabindex="0"' if clickable else ''
        more = '<span class="process-step__more">點一下看說明 ▸</span>' if clickable else ''
        steps.append(
            f'<div class="process-step reveal{" process-step--clickable" if clickable else ""}"'
            f'{extra_attr}>'
            f'<div class="process-step__num">{esc(s.get("step"))}</div>'
            f'<h4 class="process-step__title">{esc(s.get("title"))}</h4>'
            f'<p class="process-step__desc">{esc(s.get("desc"))}</p>'
            f'{more}</div>')
    doc = set_inner(doc, 'processSteps', '\n    ' + '\n    '.join(steps) + '\n  ')

    # about
    a = c.get('about', {})
    en, zh = split_head(a.get('headline'), 'WORKSHOP NOTES')
    doc = set_inner(doc, 'aboutHeadline', esc(en))
    doc = set_inner(doc, 'aboutSub', esc(zh))
    # 2027-01-02：自介平常只留 about.shortKeep 指定的那幾段，其餘加 hidden（字還在 HTML 裡）；pageBlocks["home.aboutFull"] 打開就全顯示。js/main.js 同一邏輯。
    _full = str(((c.get('pageBlocks') or {}).get('home.aboutFull') or {}).get('enabled')).lower() == 'true'
    _keep = a.get('shortKeep') if isinstance(a.get('shortKeep'), list) else None
    doc = set_inner(doc, 'aboutManifesto', ''.join(
        f'<p{"" if _full or _keep is None or i in [int(k) for k in _keep] else " hidden"}>{esc(x)}</p>'
        for i, x in enumerate(a.get('manifesto') or [])))
    doc = set_inner(doc, 'aboutStats', ''.join(
        f'<div class="stat-card reveal"><span class="stat-card__label">{esc(s.get("label"))}</span>'
        f'<div><span class="stat-card__value">{esc(s.get("value"))}</span>'
        f'<span class="stat-card__unit">{esc(s.get("unit") or "")}</span></div></div>' for s in a.get('stats') or []))

    # showcase
    s = c.get('showcase', {})
    en, zh = split_head(s.get('headline'), 'ALREADY ON AIR')
    doc = set_inner(doc, 'showcaseHeadline', esc(en))
    doc = set_inner(doc, 'showcaseSub', esc(zh))
    doc = set_inner(doc, 'showcaseIntro', esc(s.get('intro') or ''))
    if s.get('playlistUrl'):
        doc = set_attr(doc, 'showcaseCta', 'href', s['playlistUrl'])
        # 2026-11-26：按鈕是圓形 A 鍵，只寫圓裡那個字（showcaseKey），不能蓋掉整顆按鈕
        doc = set_inner(doc, 'showcaseKey', esc(re.sub(r'^[▶→]\s*', '', s.get('playlistLabel') or 'YouTube')))

    # contact
    ct = c.get('contact', {})
    en, zh = split_head(ct.get('headline'), 'TRANSMIT')
    doc = set_inner(doc, 'contactHeadline', esc(en))
    doc = set_inner(doc, 'contactSub', esc(zh))
    if ct.get('email'):
        doc = set_attr(doc, 'contactEmail', 'href', 'mailto:' + ct['email'])
        doc = set_inner(doc, 'contactEmail', esc(ct['email']))
    doc = set_inner(doc, 'contactSocials', ''.join(
        f'<li><a href="{attr(x.get("url"))}" target="_blank" rel="noopener">→ {esc(x.get("label"))}</a></li>'
        for x in ct.get('socials') or []))

    # footer
    f = c.get('footer', {})
    doc = set_inner(doc, 'footerCredit', esc(f.get('credit') or ''))
    doc = set_inner(doc, 'footerBuild', esc(f.get('buildNote') or ''))

    open(path, 'w', encoding='utf-8').write(doc)
    return path, visible_chars(doc)


# ── 服務頁（對照 js/service-page.js）──────────────────────────────
# 2026-11-24：線上影片課由 pageBlocks["courseOnline.enabled"] 總開關控制（預設關，跟 js/service-page.js 同一邏輯）。
# 回台中打開總開關後重跑本支，這裡自動換回三種上法。
COURSE_NAV_ON = ('<nav class="svc-others" aria-label="寫歌課"><div class="svc-others-label">寫歌課</div>'
                 '<p class="svc-course-text">還沒有歌？想自己學寫，有一對一寫歌課。</p>'
                 '<div class="svc-others-row"><a class="svc-other" href="/course/">一對一寫歌課 →</a></div></nav>')
COURSE_NAV_OFF = COURSE_NAV_ON  # 2027-01-02 整站收斂：教學只剩一對一寫歌課，開關開或關都是同一行（js/service-page.js 同）
COURSE_NAV = COURSE_NAV_OFF  # main() 依開關覆寫


def rich(s):
    """**重點** → 粗體加底線（2026-12-31；js/service-page.js 的 rich 同一邏輯，要一起改）。"""
    return re.sub(r'\*\*(.+?)\*\*', r'<strong class="svc-key">\1</strong>', esc(s))


def set_service_ld(doc, page, services):
    """2026-12-31：服務頁的結構資料（Service＋價格＋常見問題＋麵包屑），全部取自頁面上看得到的字。價格只放固定價，寫「依規模」「起」的不放。"""
    url = f'https://mralleys.com/services/{page["slug"]}/'
    svc = next((s for s in services if s.get('detailUrl') == f'/services/{page["slug"]}/'), {})
    node = {"@type": "Service", "@id": url + "#service", "name": page['title'], "url": url, "areaServed": "TW", "inLanguage": "zh-Hant",
            "description": page.get('metaDescription') or page.get('lead') or '', "provider": {"@id": "https://mralleys.com/#org", "@type": "ProfessionalService", "name": "巷弄故事館 MR. ALLEYS", "url": "https://mralleys.com/"}}
    if svc.get('priceNumeric') and str(svc.get('priceLabel') or '').startswith('NT$') and '起' not in svc['priceLabel']:
        node["offers"] = {"@type": "Offer", "price": str(svc['priceNumeric']), "priceCurrency": "TWD", "url": url, "description": svc.get('priceNote') or ''}
    node = {k: v for k, v in node.items() if v and k != 'inLanguage'}
    graph = [node, {"@type": "BreadcrumbList", "itemListElement": [{"@type": "ListItem", "position": 1, "name": "巷弄故事館", "item": "https://mralleys.com/"}, {"@type": "ListItem", "position": 2, "name": page['title'], "item": url}]}]
    qa = [re.match(r'\*\*(.+?)\*\*\s*(.+)$', p, re.S) for s in page.get('sections') or [] if s.get('heading') in ('常見問題', '常見問答') for p in s.get('paras') or []]
    if any(qa):
        graph.append({"@type": "FAQPage", "@id": url + "#faq", "mainEntity": [{"@type": "Question", "name": m.group(1), "acceptedAnswer": {"@type": "Answer", "text": m.group(2)}} for m in qa if m]})
    tag = '<script type="application/ld+json" id="svcLd">' + json.dumps({"@context": "https://schema.org", "@graph": graph}, ensure_ascii=False).replace('</', '<\\/') + '</script>'
    doc = re.sub(r'<script type="application/ld\+json" id="svcLd">.*?</script>\n?', '', doc, flags=re.S)
    return doc.replace('</head>', tag + '\n</head>', 1)


def render_service(page, all_pages, services=()):
    path = os.path.join(SITE, 'services', page['slug'], 'index.html')
    doc = open(path, encoding='utf-8').read()
    doc = set_head(doc, page.get('docTitle') or (page['title'] + ' · 巷弄故事館 MR. ALLEYS'), page.get('metaDescription'))
    doc = set_inner(doc, 'svcTitle', esc(page['title']))

    out = []
    if page.get('lead'):
        out.append(f'<p class="svc-lead">{esc(page["lead"])}</p>')
    for s in page.get('sections') or []:
        h = (f'<span class="svc-ico">{esc(s["icon"])}</span>' if s.get('icon') else '') + esc(s.get('heading') or '')
        body = ''.join(f'<p>{rich(p)}</p>' for p in s.get('paras') or [] if p)
        lst = [li for li in s.get('list') or [] if li]
        if lst:
            body += '<ul class="svc-list">' + ''.join(f'<li>{esc(li)}</li>' for li in lst) + '</ul>'
        if s.get('note'):
            body += f'<p class="svc-note">{esc(s["note"])}</p>'
        out.append(f'<section class="svc-sec"><h2>{h}</h2>{body}</section>')
    doc = set_inner(doc, 'svcBody', '\n    ' + '\n    '.join(out) + '\n  ')

    doc = set_service_ld(doc, page, services)
    others = ''.join(f'<a class="svc-other" href="../{attr(p["slug"])}/">{esc(p["title"])}</a>'
                     for p in all_pages if p['id'] != page['id'] and not p.get('retired'))
    nav = f'<nav class="svc-others"><div class="svc-others-label">其他服務</div><div class="svc-others-row">{others}</div></nav>'
    doc = set_inner(doc, 'svcOthers', COURSE_NAV + nav)
    open(path, 'w', encoding='utf-8').write(doc)
    return path, visible_chars(doc)


def main():
    c = json.load(open(os.path.join(SITE, 'content.json'), encoding='utf-8'))
    global COURSE_NAV
    _sw = (c.get('pageBlocks') or {}).get('courseOnline.enabled') or {}
    COURSE_NAV = COURSE_NAV_ON if str(_sw.get('enabled')).lower() == 'true' else COURSE_NAV_OFF
    results = [render_home(c)]
    pages = c.get('servicePages') or []
    for p in pages:
        if p.get('redirectTo'):
            continue  # 整頁是轉址頁（2027-01-02 人聲修整 → 人聲製作），不重畫
        results.append(render_service(p, pages, (c.get('services') or []) + (c.get('servicesHidden') or [])))
    seo = c.get('seo') or {}
    # 2027-01-02：/course-hub/ 改成轉到 /course/ 的轉址頁，不再寫它的 head（seo.courseHub 資料留著）
    for key, rel in (('course', 'course/index.html'),):
        if seo.get(key):
            results.append(render_head_only(rel, seo[key]))
    for path, n in results:
        print(f'{os.path.relpath(path, SITE):32s} HTML 可讀字數 {n}')


if __name__ == '__main__':
    main()
