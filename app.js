(function () {
  'use strict';
  const BOOK = 'Siddur Edot HaMizrach';
  const API = 'https://www.sefaria.org/api/';
  const TEXT_CACHE = 'siddur-texts-v1';

  const $ = (s, el) => (el || document).querySelector(s);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const plain = s => String(s || '').replace(/[֑-ׇ]/g, '').replace(/\s+/g, ' ');
  const view = $('#view');

  /* ---------- הגדרות ---------- */
  const DEFAULTS = { city: 'jerusalem', font: 22, theme: 'auto', hideTeamim: false, hideNotToday: false, custom: null };
  let S = loadSettings();
  function loadSettings() {
    try { return Object.assign({}, DEFAULTS, JSON.parse(localStorage.getItem('siddur-settings') || '{}')); }
    catch (e) { return Object.assign({}, DEFAULTS); }
  }
  function saveSettings() {
    try { localStorage.setItem('siddur-settings', JSON.stringify(S)); } catch (e) { /* אין אחסון */ }
    applyTheme();
  }
  function applyTheme() {
    const r = document.documentElement;
    if (S.theme === 'auto') delete r.dataset.theme; else r.dataset.theme = S.theme;
    r.style.setProperty('--fs', S.font + 'px');
    document.body.classList.toggle('hide-no', !!S.hideNotToday);
  }
  function loc() {
    if (S.city === 'custom' && S.custom) return S.custom;
    return Cal.CITIES.find(c => c.id === S.city) || Cal.CITIES[0];
  }

  /* ---------- תאריך נבחר ---------- */
  let dayOffset = 0;
  function currentDate() {
    if (dayOffset === 0) return new Date();
    const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() + dayOffset); return d;
  }
  function currentInfo() { return Cal.getDayInfo(currentDate(), loc(), { ignoreSunset: dayOffset !== 0 }); }

  /* ---------- רשת ומטמון ---------- */
  async function cachedJSON(url) {
    let cache = null;
    try { cache = await caches.open(TEXT_CACHE); } catch (e) { /* אין Cache API */ }
    if (cache) {
      const hit = await cache.match(url);
      if (hit) return hit.json();
    }
    const res = await fetch(url);
    if (!res.ok) throw new Error('HTTP ' + res.status);
    if (cache) await cache.put(url, res.clone());
    return res.json();
  }

  let IDX = null;
  async function getIndex() {
    if (IDX) return IDX;
    const j = await cachedJSON(API + 'v2/raw/index/' + BOOK.replace(/ /g, '_'));
    const byId = {};
    const title = (n, lang) => ((n.titles || []).find(t => t.lang === lang && t.primary) || {}).text;
    function build(n, path) {
      const en = title(n, 'en');
      const p = path.concat(en);
      const node = { en, he: (title(n, 'he') || en).trim(), path: p, id: p.join('/'), ref: BOOK + ', ' + p.join(', ') };
      node.children = n.nodes ? n.nodes.map(c => build(c, p)) : null;
      if (node.children) node.children.forEach(c => { c.parent = node; });
      byId[node.id] = node;
      return node;
    }
    const roots = j.schema.nodes.map(n => build(n, []));
    IDX = { roots, byId };
    return IDX;
  }
  const leavesOf = n => n.children ? n.children.flatMap(leavesOf) : [n];
  const flat = t => Array.isArray(t) ? t.flatMap(flat) : (t ? [String(t)] : []);

  const textMem = {};
  async function getText(leaf) {
    if (textMem[leaf.id]) return textMem[leaf.id];
    const url = API + 'v3/texts/' + encodeURIComponent(leaf.ref.replace(/ /g, '_'));
    const j = await cachedJSON(url);
    const v = (j.versions || []).find(v => v.language === 'he') || (j.versions || [])[0];
    const segs = v ? flat(v.text) : [];
    textMem[leaf.id] = segs;
    return segs;
  }

  /* ---------- ניקוי HTML שמגיע מספריא ---------- */
  const ALLOWED = new Set(['B', 'I', 'SMALL', 'BIG', 'BR', 'STRONG', 'EM', 'SUP', 'SUB', 'U', 'SPAN']);
  function sanitize(html) {
    const doc = new DOMParser().parseFromString('<div>' + html + '</div>', 'text/html');
    const root = doc.body.firstChild;
    (function walk(el) {
      for (const ch of Array.from(el.childNodes)) {
        if (ch.nodeType === 1) {
          if (ch.classList.contains('footnote') || ch.classList.contains('footnote-marker')) { ch.remove(); continue; }
          if (!ALLOWED.has(ch.tagName)) { walk(ch); ch.replaceWith(...ch.childNodes); continue; }
          for (const a of Array.from(ch.attributes)) ch.removeAttribute(a.name);
          walk(ch);
        } else if (ch.nodeType !== 3) ch.remove();
      }
    })(root);
    return root.innerHTML;
  }

  /* ---------- סימון "אומרים היום / לא היום" ---------- */
  const NIKUD = /[֑-ׇ]/;
  function isLabel(el) {
    if (!el || el.nodeType !== 1 || el.tagName !== 'SMALL') return false;
    const t = el.textContent.trim();
    return t.length > 0 && t.length < 140 && !NIKUD.test(t) && /[א-ת]/.test(t);
  }
  const containsLabel = el => el.nodeType === 1 && (isLabel(el) || Array.from(el.querySelectorAll('small')).some(isLabel));

  function applyRules(segEls, info) {
    segEls.forEach((seg, idx) => {
      const labels = Array.from(seg.querySelectorAll('small')).filter(isLabel);
      labels.forEach(lab => {
        const labelText = plain(lab.textContent).trim();
        let scope = null, ctx = '';
        const segOnly = plain(seg.textContent).trim() === labelText;
        if (segOnly) {
          const next = segEls[idx + 1];
          if (next && plain(next.textContent).trim() && !Array.from(next.querySelectorAll('small')).some(isLabel)) {
            scope = next; ctx = plain(next.textContent);
          }
        } else if (lab.parentElement && lab.parentElement.tagName === 'SMALL' && lab.parentElement.firstElementChild === lab) {
          scope = lab.parentElement;
          ctx = plain(scope.textContent).replace(labelText, '');
        } else {
          const nodes = [];
          let n = lab.nextSibling;
          while (n && !containsLabel(n)) { nodes.push(n); n = n.nextSibling; }
          if (nodes.length) {
            const span = document.createElement('span');
            lab.after(span);
            nodes.forEach(x => span.appendChild(x));
            scope = span; ctx = plain(span.textContent);
          }
        }
        const st = Cal.ruleStatus(labelText, ctx, info);
        if (st === null) return;
        lab.classList.add('lab', st ? 'yes' : 'no');
        lab.insertAdjacentHTML('afterbegin', '<span class="badge">' + (st ? 'אומרים היום' : 'לא היום') + '</span>');
        if (scope) scope.classList.add('scope', st ? 'scope-yes' : 'scope-no');
      });
    });
  }

  /* ---------- עזרי תצוגה ---------- */
  function fmtTime(d) {
    if (!(d instanceof Date) || isNaN(d)) return '—';
    return new Intl.DateTimeFormat('he-IL', { hour: '2-digit', minute: '2-digit', timeZone: loc().tz }).format(d);
  }
  function hebDate(info) {
    try { return info.hd.renderGematriya(true); } catch (e) { return info.hd.toString(); }
  }
  function gregDate(info) {
    return new Intl.DateTimeFormat('he-IL', { day: 'numeric', month: 'long', year: 'numeric' }).format(info.hd.greg());
  }
  function eventNames(info) {
    return info.events.map(e => { try { return e.render('he'); } catch (x) { return e.getDesc(); } });
  }
  function omerText(info) {
    if (!info.omer) return '';
    try { return new hebcal.OmerEvent(info.hd, info.omer).getTodayIs('he'); }
    catch (e) { return 'היום ' + info.omer + ' יום לעומר'; }
  }
  function todayChips(info) {
    const c = [];
    c.push(info.geshem ? 'משיב הרוח ומוריד הגשם' : 'מוריד הטל');
    c.push(info.matar ? 'ותן טל ומטר (ברך עלינו)' : 'ותן ברכה (ברכנו)');
    if (info.aseret) c.push('עשרת ימי תשובה – תוספות');
    if (info.rc || info.cholHamoed) c.push('יעלה ויבוא');
    if (info.chanukah || info.purim || info.shushanPurim) c.push('על הניסים');
    if (info.fast) c.push('עננו');
    if (info.hallel === 2) c.push('הלל שלם'); else if (info.hallel === 1) c.push('חצי הלל');
    if (!info.shabbat && !info.yomTov) c.push(info.tachanun ? 'אומרים תחנון' : 'אין תחנון');
    if (info.omer) c.push('ספירת העומר: ' + info.omer);
    return c;
  }

  /* ---------- מסכים ---------- */
  const PERIOD_NAMES = { night: 'לילה', shacharit: 'זמן שחרית', mincha: 'זמן מנחה', arvit: 'זמן ערבית' };

  function recommendations(info) {
    const z = info.zmanim;
    let period = 'all';
    if (dayOffset === 0) {
      const t = info.now;
      if (info.afterSunset) period = 'arvit';
      else if (t < z.alotHaShachar()) period = 'night';
      else if (t < z.chatzot()) period = 'shacharit';
      else period = 'mincha';
    }
    const ids = [];
    const P = id => { if (!ids.includes(id)) ids.push(id); };
    const sh = info.shabbat;
    const all = period === 'all';
    if (all || period === 'shacharit') { if (sh) { P('Shabbat Shacharit'); P('Shabbat Mussaf'); } else { P('Preparatory Prayers'); P('Weekday Shacharit'); } }
    if (all || period === 'mincha') P(sh ? 'Shabbat Mincha' : 'Weekday Mincha');
    if (all || period === 'arvit' || period === 'night') {
      if (sh) { P('Kabbalat Shabbat'); P('Shabbat Arvit'); P('Shabbat Evening'); } else P('Weekday Arvit');
    }
    if (info.motzaeiShabbat || (all && info.dow === 0)) P('Havdalah');
    if (info.dow === 5 && !info.afterSunset) { P('Shabbat Candle Lighting'); P('Song of Songs'); }
    if (info.rc) P('Rosh Hodesh');
    else if (info.hallel) P('Rosh Hodesh/Hallel');
    if (info.chanukah) P('Hanukkah');
    if (info.purim || info.shushanPurim) P('Purim');
    if (info.omer && (all || period === 'arvit' || period === 'night')) P('Counting of the Omer');
    if (info.yomTov || info.cholHamoed) P('Prayers for Three Festivals');
    if (info.fast) P('Fast Days and Mourning');
    if (info.month === Cal.months.NISAN) P('Nissan');
    if (period === 'night' || period === 'arvit') P('Bedtime Shema');
    P('Post Meal Blessing');
    P('Blessings on Enjoyments');
    P("Assorted Blessings and Prayers/Traveler's Prayer");
    return { period, ids };
  }

  let deferredInstall = null;

  async function renderHome() {
    const info = currentInfo();
    const L = loc();
    const ev = eventNames(info);
    const om = omerText(info);
    const z = info.zmanim;
    const rec = recommendations(info);
    const quick = [['alotHaShachar', 'עלות השחר'], ['neitzHaChama', 'הנץ'], ['sofZmanShmaMGA', 'סוף ק"ש מג"א'], ['sofZmanShma', 'סוף ק"ש גר"א'], ['chatzot', 'חצות'], ['shkiah', 'שקיעה'], ['tzeit', 'צאת הכוכבים']];
    const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
    const standalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone;

    view.innerHTML = `
      <section class="card date-card">
        <div class="day-nav">
          <button class="icon-btn" data-act="prev" aria-label="יום קודם">›</button>
          <div class="date-main">
            <div class="weekday">${info.afterSunset ? 'אור ליום' : 'יום'} ${Cal.HEB_DAYS[info.dow]}</div>
            <div class="hdate">${esc(hebDate(info))}</div>
            <div class="gdate">${esc(gregDate(info))}</div>
          </div>
          <button class="icon-btn" data-act="next" aria-label="יום הבא">‹</button>
        </div>
        ${dayOffset !== 0 ? '<button class="link-btn" data-act="today">חזרה להיום</button>' : ''}
        ${ev.length ? '<div class="events">' + ev.map(e => '<span class="event">' + esc(e) + '</span>').join('') + '</div>' : ''}
        ${info.parsha ? '<div class="parsha">' + esc(info.parsha) + '</div>' : ''}
        ${om ? '<div class="omer">' + esc(om) + '</div>' : ''}
      </section>

      ${deferredInstall ? '<button class="primary wide" data-act="install">התקנת האפליקציה בטלפון</button>' : ''}
      ${isIOS && !standalone ? '<div class="hint">להתקנה באייפון: לחצו על כפתור השיתוף ואז על "הוסף למסך הבית".</div>' : ''}

      <section class="card">
        <h2>${dayOffset === 0 ? 'מתפללים עכשיו' : 'תפילות ליום זה'}${PERIOD_NAMES[rec.period] ? ' <span class="muted">· ' + PERIOD_NAMES[rec.period] + '</span>' : ''}</h2>
        <div class="rec-list" id="rec"><div class="muted">טוען…</div></div>
      </section>

      <section class="card">
        <h2>מה אומרים היום</h2>
        <div class="chips">${todayChips(info).map(c => '<span class="chip">' + esc(c) + '</span>').join('')}</div>
        <p class="fine">בתוך התפילות, תוספות שנאמרות היום מסומנות בירוק ותוספות שלא נאמרות מעומעמות. כדאי לבדוק מול מנהג הקהילה.</p>
      </section>

      <section class="card">
        <h2>זמני היום <span class="muted">· ${esc(L.name)}</span></h2>
        <div class="ztable">${quick.map(([k, n]) => `<div class="zrow"><span>${n}</span><b>${fmtTime(z[k]())}</b></div>`).join('')}
          ${info.dow === 5 && !info.afterSunset ? `<div class="zrow hl"><span>הדלקת נרות</span><b>${fmtTime(z.sunsetOffset(-(L.candles || 18), true))}</b></div>` : ''}
        </div>
        <a class="link-btn" href="#/zmanim">כל הזמנים ‹</a>
      </section>`;

    view.querySelectorAll('[data-act]').forEach(b => b.addEventListener('click', () => {
      const a = b.dataset.act;
      if (a === 'prev') dayOffset--;
      if (a === 'next') dayOffset++;
      if (a === 'today') dayOffset = 0;
      if (a === 'install' && deferredInstall) { deferredInstall.prompt(); deferredInstall = null; }
      renderHome();
    }));

    try {
      const idx = await getIndex();
      $('#rec').innerHTML = rec.ids.map(id => idx.byId[id]).filter(Boolean)
        .map(n => `<a class="rec" href="#/read/${encodeURIComponent(n.id)}">${esc(n.he)}</a>`).join('');
    } catch (e) {
      $('#rec').innerHTML = '<div class="error">אין חיבור לאינטרנט, והסידור עוד לא נשמר במכשיר. אחרי חיבור ראשון אפשר לשמור אותו בהגדרות.</div>';
    }
  }

  async function renderSiddur() {
    view.innerHTML = `<section class="card"><input id="q" class="search" type="search" placeholder="חיפוש תפילה…" aria-label="חיפוש תפילה"><div id="list" class="list"><div class="muted">טוען…</div></div></section>`;
    let idx;
    try { idx = await getIndex(); } catch (e) { $('#list').innerHTML = '<div class="error">לא ניתן לטעון את רשימת התפילות. בדקו את החיבור לאינטרנט.</div>'; return; }
    const link = n => n.children ? '#/section/' + encodeURIComponent(n.id) : '#/read/' + encodeURIComponent(n.id);
    function draw(q) {
      q = plain(q).trim();
      if (!q) {
        $('#list').innerHTML = idx.roots.map(n => `<a class="row" href="${link(n)}"><span>${esc(n.he)}</span><span class="chev">${n.children ? n.children.length + ' ‹' : '‹'}</span></a>`).join('');
        return;
      }
      const hits = Object.values(idx.byId).filter(n => plain(n.he).includes(q) || (n.en || '').toLowerCase().includes(q.toLowerCase()));
      $('#list').innerHTML = hits.length ? hits.map(n => `<a class="row" href="${link(n)}"><span>${esc(n.he)}${n.parent ? ' <span class="muted">· ' + esc(n.parent.he) + '</span>' : ''}</span><span class="chev">‹</span></a>`).join('') : '<div class="muted">לא נמצא</div>';
    }
    draw('');
    $('#q').addEventListener('input', e => draw(e.target.value));
  }

  async function renderSection(id) {
    const idx = await getIndex();
    const n = idx.byId[id];
    if (!n) { location.hash = '#/siddur'; return; }
    view.innerHTML = `
      <div class="topbar"><a class="back" href="#/siddur">› הסידור</a></div>
      <section class="card">
        <h1>${esc(n.he)}</h1>
        <a class="primary wide" href="#/read/${encodeURIComponent(n.id)}">קריאה ברצף של הכל</a>
        <div class="list">${n.children.map(c => `<a class="row" href="#/read/${encodeURIComponent(c.id)}"><span>${esc(c.he)}</span><span class="chev">‹</span></a>`).join('')}</div>
      </section>`;
  }

  let wakeLock = null;
  async function keepAwake(on) {
    try {
      if (on && 'wakeLock' in navigator && !wakeLock) { wakeLock = await navigator.wakeLock.request('screen'); wakeLock.addEventListener('release', () => { wakeLock = null; }); }
      if (!on && wakeLock) { await wakeLock.release(); wakeLock = null; }
    } catch (e) { /* לא נתמך */ }
  }

  async function renderReader(id) {
    let idx;
    try { idx = await getIndex(); } catch (e) { view.innerHTML = '<div class="card error">לא ניתן לטעון. בדקו את החיבור לאינטרנט.</div>'; return; }
    const n = idx.byId[id];
    if (!n) { location.hash = '#/siddur'; return; }
    const info = currentInfo();
    const leaves = leavesOf(n);
    const backHref = n.parent ? '#/section/' + encodeURIComponent(n.parent.id) : '#/siddur';
    const backName = n.parent ? n.parent.he : 'הסידור';

    view.innerHTML = `
      <div class="topbar reader-bar">
        <a class="back" href="${backHref}">› ${esc(backName)}</a>
        <div class="font-ctl"><button class="icon-btn" data-f="-1" aria-label="הקטנת גופן">א-</button><button class="icon-btn" data-f="1" aria-label="הגדלת גופן">א+</button></div>
      </div>
      <h1 class="reader-title">${esc(n.he)}</h1>
      <div class="day-strip">יום ${Cal.HEB_DAYS[info.dow]} · ${esc(hebDate(info))}${eventNames(info).length ? ' · ' + esc(eventNames(info).join(', ')) : ''}</div>
      ${leaves.length > 1 ? '<nav class="toc">' + leaves.map((l, i) => `<button data-i="${i}">${esc(l.he)}</button>`).join('') + '</nav>' : ''}
      <article class="reader" id="reader">
        ${leaves.map((l, i) => `<section class="part" id="part-${i}">${leaves.length > 1 ? '<h2>' + esc(l.he) + '</h2>' : ''}<div class="segs"><div class="muted">טוען…</div></div></section>`).join('')}
      </article>
      <div class="reader-end">
        ${nextLink(idx, n)}
      </div>`;

    view.querySelectorAll('[data-f]').forEach(b => b.addEventListener('click', () => {
      S.font = Math.max(14, Math.min(44, S.font + 2 * Number(b.dataset.f))); saveSettings();
    }));
    view.querySelectorAll('.toc button').forEach(b => b.addEventListener('click', () => {
      document.getElementById('part-' + b.dataset.i).scrollIntoView({ behavior: 'smooth', block: 'start' });
    }));
    keepAwake(true);

    await Promise.all(leaves.map(async (leaf, i) => {
      const box = $('#part-' + i + ' .segs');
      try {
        const segs = await getText(leaf);
        box.innerHTML = segs.map(s => {
          let h = s;
          if (S.hideTeamim) h = h.replace(/[֑-֯]/g, '');
          return '<p class="seg">' + sanitize(h) + '</p>';
        }).join('') || '<div class="muted">אין טקסט בקטע זה</div>';
        applyRules(Array.from(box.querySelectorAll('.seg')), info);
      } catch (e) {
        box.innerHTML = '<div class="error">לא ניתן לטעון את הקטע. בדקו את החיבור לאינטרנט. <button class="link-btn" data-retry>נסו שוב</button></div>';
        box.querySelector('[data-retry]').addEventListener('click', () => renderReader(id));
      }
    }));
  }

  function nextLink(idx, n) {
    if (!n.parent) return '<a class="link-btn" href="#/siddur">חזרה לסידור</a>';
    const sib = n.parent.children;
    const i = sib.indexOf(n);
    const nx = sib[i + 1];
    return nx ? `<a class="primary wide" href="#/read/${encodeURIComponent(nx.id)}">הבא: ${esc(nx.he)} ‹</a>` : `<a class="link-btn" href="#/section/${encodeURIComponent(n.parent.id)}">סוף ${esc(n.parent.he)}</a>`;
  }

  const ZLIST = [
    ['alotHaShachar', 'עלות השחר'], ['misheyakir', 'זמן טלית ותפילין (משיכיר)'], ['neitzHaChama', 'הנץ החמה'],
    ['sofZmanShmaMGA', 'סוף זמן קריאת שמע (מג"א)'], ['sofZmanShma', 'סוף זמן קריאת שמע (גר"א)'],
    ['sofZmanTfillaMGA', 'סוף זמן תפילה (מג"א)'], ['sofZmanTfilla', 'סוף זמן תפילה (גר"א)'],
    ['chatzot', 'חצות היום'], ['minchaGedola', 'מנחה גדולה'], ['minchaKetana', 'מנחה קטנה'], ['plagHaMincha', 'פלג המנחה'],
    ['shkiah', 'שקיעה'], ['tzeit', 'צאת הכוכבים'], ['chatzotNight', 'חצות הלילה'],
  ];

  function citySelect() {
    const opts = Cal.CITIES.map(c => `<option value="${c.id}" ${S.city === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('');
    const custom = S.custom ? `<option value="custom" ${S.city === 'custom' ? 'selected' : ''}>המיקום שלי</option>` : '';
    return `<div class="loc-row"><select id="city" aria-label="מיקום">${custom}${opts}</select><button class="secondary" id="gps">📍 המיקום שלי</button></div><div id="gps-msg" class="fine"></div>`;
  }
  function bindCity(after) {
    $('#city').addEventListener('change', e => { S.city = e.target.value; saveSettings(); after(); });
    $('#gps').addEventListener('click', () => {
      const msg = $('#gps-msg');
      if (!navigator.geolocation) { msg.textContent = 'המכשיר לא תומך באיתור מיקום.'; return; }
      msg.textContent = 'מאתר מיקום…';
      navigator.geolocation.getCurrentPosition(p => {
        const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
        S.custom = { id: 'custom', name: 'המיקום שלי', lat: p.coords.latitude, lon: p.coords.longitude, tz, il: tz === 'Asia/Jerusalem', candles: 18 };
        S.city = 'custom'; saveSettings(); after();
      }, () => { msg.textContent = 'לא התקבלה הרשאה למיקום. אפשר לבחור עיר מהרשימה.'; }, { timeout: 15000 });
    });
  }

  function renderZmanim() {
    const info = currentInfo();
    const z = info.zmanim;
    const L = loc();
    const extra = [];
    if (info.dow === 5 && !info.afterSunset) extra.push(['הדלקת נרות שבת', z.sunsetOffset(-(L.candles || 18), true)]);
    if (info.dow === 6 && !info.afterSunset) extra.push(['צאת השבת', z.tzeit(8.5)]);
    view.innerHTML = `
      <section class="card">
        <h2>זמני היום</h2>
        ${citySelect()}
        <div class="day-nav small">
          <button class="icon-btn" data-d="-1" aria-label="יום קודם">›</button>
          <div class="date-main"><div class="weekday">יום ${Cal.HEB_DAYS[new Date(currentDate()).getDay()]}</div><div class="gdate">${esc(new Intl.DateTimeFormat('he-IL', { day: 'numeric', month: 'long', year: 'numeric' }).format(currentDate()))}</div></div>
          <button class="icon-btn" data-d="1" aria-label="יום הבא">‹</button>
        </div>
        <div class="ztable">
          ${ZLIST.map(([k, nm]) => `<div class="zrow"><span>${nm}</span><b>${fmtTime(z[k]())}</b></div>`).join('')}
          ${extra.map(([nm, d]) => `<div class="zrow hl"><span>${nm}</span><b>${fmtTime(d)}</b></div>`).join('')}
        </div>
        <p class="fine">חישוב אסטרונומי לפי קואורדינטות המיקום, בגובה פני הים. צאת הכוכבים לפי 8.5° מתחת לאופק. הדלקת נרות: ${L.candles || 18} דקות לפני השקיעה.</p>
      </section>`;
    bindCity(renderZmanim);
    view.querySelectorAll('[data-d]').forEach(b => b.addEventListener('click', () => { dayOffset += Number(b.dataset.d); renderZmanim(); }));
  }

  function renderSettings() {
    view.innerHTML = `
      <section class="card">
        <h2>מיקום</h2>
        ${citySelect()}
        ${S.city === 'custom' && S.custom ? `<label class="toggle"><input type="checkbox" id="il" ${S.custom.il ? 'checked' : ''}> אני בארץ ישראל</label>` : ''}
      </section>
      <section class="card">
        <h2>תצוגה</h2>
        <label class="field">גודל גופן: <b id="fsv">${S.font}</b>
          <input type="range" id="fs" min="14" max="44" step="1" value="${S.font}"></label>
        <p class="preview" style="font-size:var(--fs)">בָּרוּךְ אַתָּה יְהֹוָה, אֱלֹהֵֽינוּ מֶֽלֶךְ הָעוֹלָם</p>
        <label class="field">ערכת צבעים:
          <select id="theme"><option value="auto">לפי המכשיר</option><option value="light">בהירה</option><option value="dark">כהה</option></select></label>
        <label class="toggle"><input type="checkbox" id="teamim" ${S.hideTeamim ? 'checked' : ''}> הסתרת טעמי המקרא</label>
        <label class="toggle"><input type="checkbox" id="hideno" ${S.hideNotToday ? 'checked' : ''}> הסתרת תוספות שלא נאמרות היום</label>
      </section>
      <section class="card">
        <h2>שימוש בלי אינטרנט</h2>
        <p class="fine">כל תפילה שפותחים נשמרת במכשיר. אפשר גם לשמור את כל הסידור עכשיו.</p>
        <button class="primary wide" id="dl">שמירת כל הסידור במכשיר</button>
        <div id="dlp" class="fine"></div>
      </section>
      <section class="card about">
        <h2>אודות</h2>
        <p class="fine">נוסח התפילות: סידור עדות המזרח, מהדורת Shaliehsaboo מתוך ספריא (Sefaria), ברישיון CC0. לוח עברי וזמנים: ספריית hebcal. הסימון "אומרים היום" נעשה אוטומטית לפי ההוראות שבסידור והלוח העברי. בכל ספק, הקובע הוא מנהג הקהילה והרב.</p>
      </section>`;
    $('#theme').value = S.theme;
    bindCity(renderSettings);
    const il = $('#il'); if (il) il.addEventListener('change', e => { S.custom.il = e.target.checked; saveSettings(); });
    $('#fs').addEventListener('input', e => { S.font = Number(e.target.value); $('#fsv').textContent = S.font; saveSettings(); });
    $('#theme').addEventListener('change', e => { S.theme = e.target.value; saveSettings(); });
    $('#teamim').addEventListener('change', e => { S.hideTeamim = e.target.checked; saveSettings(); });
    $('#hideno').addEventListener('change', e => { S.hideNotToday = e.target.checked; saveSettings(); });
    $('#dl').addEventListener('click', downloadAll);
  }

  async function downloadAll() {
    const btn = $('#dl'), p = $('#dlp');
    btn.disabled = true;
    let idx;
    try { idx = await getIndex(); } catch (e) { p.textContent = 'אין חיבור לאינטרנט.'; btn.disabled = false; return; }
    const leaves = idx.roots.flatMap(leavesOf);
    const queue = leaves.slice();
    let done = 0, fail = 0;
    async function worker() {
      while (queue.length) {
        const l = queue.shift();
        try { await getText(l); } catch (e) { fail++; }
        done++;
        p.textContent = 'נשמרו ' + done + ' מתוך ' + leaves.length + ' קטעים…';
      }
    }
    await Promise.all([1, 2, 3, 4].map(worker));
    p.textContent = fail ? 'הסתיים. ' + fail + ' קטעים לא נשמרו, אפשר לנסות שוב.' : 'כל הסידור נשמר במכשיר ✓';
    btn.disabled = false;
  }

  /* ---------- ניווט ---------- */
  async function route() {
    const h = location.hash.slice(1) || '/home';
    const parts = h.split('/');
    const page = parts[1] || 'home';
    const arg = decodeURIComponent(parts.slice(2).join('/'));
    document.querySelectorAll('.tabbar a').forEach(a => a.classList.toggle('active', a.dataset.page === (page === 'read' || page === 'section' ? 'siddur' : page)));
    if (page !== 'read') keepAwake(false);
    window.scrollTo(0, 0);
    try {
      if (page === 'siddur') await renderSiddur();
      else if (page === 'section') await renderSection(arg);
      else if (page === 'read') await renderReader(arg);
      else if (page === 'zmanim') renderZmanim();
      else if (page === 'settings') renderSettings();
      else { if (page !== 'home') dayOffset = 0; await renderHome(); }
    } catch (e) {
      console.error(e);
      view.innerHTML = '<div class="card error">אירעה שגיאה. נסו לרענן את הדף.</div>';
    }
  }

  window.addEventListener('hashchange', route);
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferredInstall = e; if ((location.hash || '#/home') === '#/home') renderHome(); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && location.hash.startsWith('#/read')) keepAwake(true); });

  applyTheme();
  route();
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
})();
