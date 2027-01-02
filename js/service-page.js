/* service-page.js — 四個服務子頁共用的渲染器（2026-08-11 建）
 *
 * 為什麼是資料驅動而不是四份寫死的 HTML：
 *   耗耗要「後台能改字」。內容全部住在 content.json 的 servicePages，
 *   admin.html 本來就在編輯 content.json，所以完全不用新增第二套存檔路徑。改字不用碰 HTML，也不用找我。
 *
 * 每頁只差 <body data-page="consult"> 那個值，其餘完全一樣。
 * head 裡的 title / description / canonical / og 是寫死的（每頁各自一份）——
 * 那是給 Google 看的，不能等 JS 跑完才有。
 */
(function () {
  const PAGE_ID = document.body.dataset.page;
  const $ = (id) => document.getElementById(id);
  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };

  // 2026-12-31：內文裡用 **兩顆星包起來** 的字＝重點（粗體加底線）；tools/prerender.py 的 rich() 同一邏輯，要一起改。
  const rich = (node, text) => {
    String(text).split(/\*\*(.+?)\*\*/).forEach((t, i) => {
      if (t) node.appendChild(i % 2 ? el('strong', 'svc-key', t) : document.createTextNode(t));
    });
    return node;
  };

  fetch('../../content.json?v=' + Date.now())
    .then((r) => {
      if (!r.ok) throw new Error('content.json ' + r.status);
      return r.json();
    })
    .then((data) => {
      const page = (data.servicePages || []).find((p) => p.id === PAGE_ID);
      if (!page) throw new Error('找不到 id=' + PAGE_ID + ' 的頁面資料');
      pageBlocks = data.pageBlocks || {};
      render(page, data.servicePages);
    })
    .catch((err) => {
      // 讀不到就講清楚讀不到，不要留一片空白讓人以為站壞了
      const box = $('svcBody');
      box.innerHTML = '';
      const w = el('section', 'svc-sec');
      w.appendChild(el('h2', null, '內容暫時讀不到'));
      w.appendChild(el('p', null, '請稍後重新整理，或直接來信 hao@mralleys.com。'));
      w.appendChild(el('p', 'svc-note', String(err.message || err)));
      box.appendChild(w);
    });

  let pageBlocks = {};
  function render(page, allPages) {
    document.title = page.docTitle || (page.title + ' · 巷弄故事館 MR. ALLEYS');
    $('svcTitle').textContent = page.title;

    const body = $('svcBody');
    body.innerHTML = '';

    if (page.lead) {
      const lead = el('p', 'svc-lead', page.lead);
      body.appendChild(lead);
    }

    (page.sections || []).forEach((s) => {
      const sec = el('section', 'svc-sec');
      const h = el('h2');
      if (s.icon) {
        const i = el('span', 'svc-ico', s.icon);
        h.appendChild(i);
      }
      h.appendChild(document.createTextNode(s.heading || ''));
      sec.appendChild(h);

      (s.paras || []).forEach((p) => { if (p) sec.appendChild(rich(el('p'), p)); });

      if ((s.list || []).length) {
        const ul = el('ul', 'svc-list');
        s.list.forEach((li) => { if (li) ul.appendChild(el('li', null, li)); });
        sec.appendChild(ul);
      }

      if (s.note) sec.appendChild(el('p', 'svc-note', s.note));
      body.appendChild(sec);
    });

    // 2026-11-18：HTML 裡已經有 tools/prerender.py 預先寫好的同一份內容（給不跑 JS 的 AI 爬蟲讀），
    // 這裡先清掉再畫，不然會疊兩份。svcBody 上面已經 innerHTML='' 過了。
    const othersBox = document.getElementById('svcOthers');
    if (othersBox) othersBox.innerHTML = '';

    // 寫歌課入口（2026-11-05 加）：放在諮詢 CTA 之後、其他服務之前，跟其他服務同一種按鈕，不搶諮詢
    const course = el('nav', 'svc-others');
    course.setAttribute('aria-label', '寫歌課');
    course.appendChild(el('div', 'svc-others-label', '寫歌課'));
    // 2026-11-24：線上影片課整個先收起來，由 content.json 的 pageBlocks["courseOnline.enabled"] 控制（總開關，預設關）。
    // 回台中打開總開關後，這裡自動換回三種上法；tools/prerender.py 的 render_service 同一邏輯，要一起改。
    const onlineOn = !!(pageBlocks['courseOnline.enabled'] && String(pageBlocks['courseOnline.enabled'].enabled) === 'true');
    // 2027-01-02 整站收斂：教學只剩一對一寫歌課，這裡固定一行連到 /course/（小班、線上課、總覽都收了；onlineOn 先留著沒用到）。
    course.appendChild(el('p', 'svc-course-text', '還沒有歌？想自己學寫，有一對一寫歌課。'));
    const courseRow = el('div', 'svc-others-row');
    const courseLink = el('a', 'svc-other', '一對一寫歌課 →');
    courseLink.href = '/course/';
    courseRow.appendChild(courseLink);
    course.appendChild(courseRow);
    (document.getElementById('svcOthers') || body).appendChild(course);

    // 其他三個服務的橫向導覽（原本 Notion 頁上也有，留著）
    const nav = el('nav', 'svc-others');
    nav.appendChild(el('div', 'svc-others-label', '其他服務'));
    const row = el('div', 'svc-others-row');
    (allPages || []).forEach((p) => {
      if (p.id === page.id || p.retired) return; // retired：收掉的頁（人聲修整、一日工作坊）不列
      const a = el('a', 'svc-other', p.title);
      a.href = '../' + p.slug + '/';
      row.appendChild(a);
    });
    nav.appendChild(row);
    (document.getElementById('svcOthers') || body).appendChild(nav);
  }
})();
