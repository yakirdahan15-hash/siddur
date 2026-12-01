(function () {
  'use strict';
  const C = window.CONTENT;
  const H = window.HALACHOT;
  const { HDate, Location, Zmanim } = hebcal;

  const $ = (s, el) => (el || document).querySelector(s);
  const $$ = (s, el) => Array.from((el || document).querySelectorAll(s));
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const view = $('#view');

  /* ===== מצב שמור ===== */
  const KEY = 'tfilon-v1';
  const DEF = { nusach: 'em', font: 22, theme: null, city: 'jerusalem', custom: null, favs: [], bookmark: null };
  let S = (() => { try { return Object.assign({}, DEF, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) { return Object.assign({}, DEF); } })();
  if (!S.theme) S.theme = window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches ? 'night' : 'day';
  function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* אין אחסון */ } }

  const nusachName = id => (C.nusachim.find(n => n.id === id) || {}).name || '';

  function applyLook() {
    document.documentElement.dataset.theme = S.theme;
    document.documentElement.style.setProperty('--fs', S.font + 'px');
    const meta = $('meta[name=theme-color]');
    if (meta) meta.content = S.theme === 'day' ? '#f7f1e3' : '#000000';
    $$('.nusach-btn').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.n === S.nusach)));
    const tb = $('#tb-theme');
    if (tb) tb.innerHTML = THEMES[S.theme].icon + '<span>' + THEMES[S.theme].label + '</span>';
  }
  const THEMES = {
    day: { icon: '☀', label: 'יום', next: 'night' },
    night: { icon: '☾', label: 'לילה', next: 'contrast' },
    contrast: { icon: '◐', label: 'ניגודיות', next: 'day' },
  };

  function toast(msg) {
    const t = $('#toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toast.tm);
    toast.tm = setTimeout(() => t.classList.remove('show'), 2200);
  }

  /* ===== מיקומים וזמנים ===== */
  const CITIES = [
    ['jerusalem', 'ירושלים', 31.778, 35.235, 40], ['telaviv', 'תל אביב', 32.0853, 34.7818], ['haifa', 'חיפה', 32.794, 34.9896, 30],
    ['beersheva', 'באר שבע', 31.2518, 34.7913], ['netivot', 'נתיבות', 31.4231, 34.5889], ['ofakim', 'אופקים', 31.3141, 34.6203],
    ['sderot', 'שדרות', 31.525, 34.5969], ['ashdod', 'אשדוד', 31.8044, 34.6553], ['ashkelon', 'אשקלון', 31.6688, 34.5743],
    ['bneibrak', 'בני ברק', 32.0807, 34.8338], ['elad', 'אלעד', 32.0521, 34.9516], ['petahtikva', 'פתח תקווה', 32.0871, 34.8875],
    ['rishon', 'ראשון לציון', 31.973, 34.7925], ['rehovot', 'רחובות', 31.8928, 34.8113], ['modiin', 'מודיעין', 31.8969, 35.0095],
    ['beitshemesh', 'בית שמש', 31.747, 34.9881], ['beitarillit', 'ביתר עילית', 31.6969, 35.1153], ['netanya', 'נתניה', 32.3215, 34.8532],
    ['afula', 'עפולה', 32.6078, 35.2897], ['tiberias', 'טבריה', 32.7959, 35.531], ['safed', 'צפת', 32.9646, 35.496],
    ['kiryatshmona', 'קריית שמונה', 33.2079, 35.5702], ['dimona', 'דימונה', 31.0684, 35.0333], ['eilat', 'אילת', 29.5577, 34.9519],
  ].map(([id, name, lat, lon, candles]) => ({ id, name, lat, lon, tz: 'Asia/Jerusalem', candles: candles || 18 }));

  function city() {
    if (S.city === 'custom' && S.custom) return S.custom;
    return CITIES.find(c => c.id === S.city) || CITIES[0];
  }
  function zmanimFor(date, c) {
    return new Zmanim(new Location(c.lat, c.lon, true, c.tz, c.name, 'IL'), date, false);
  }
  function fmtTime(d) {
    if (!(d instanceof Date) || isNaN(d)) return '—';
    return new Intl.DateTimeFormat('he-IL', { hour: '2-digit', minute: '2-digit', timeZone: city().tz }).format(d);
  }
  function hebToday() {
    const now = new Date();
    let hd = new HDate(now);
    try { if (now >= zmanimFor(now, city()).sunset()) hd = hd.next(); } catch (e) { /* אין חישוב */ }
    return hd;
  }
  const HEB_DAYS = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];

  /* ===== הלכה יומית ===== */
  let halIdx = null;
  function dayIndex() {
    const d = new Date();
    return Math.floor((d - new Date(d.getFullYear(), 0, 0)) / 86400000);
  }
  function halachaCard() {
    if (halIdx === null) halIdx = dayIndex() % H.length;
    const h = H[halIdx];
    const txt = h.byNusach ? h.byNusach[S.nusach] : h.text;
    return `
      <section class="card halacha" aria-live="polite">
        <div class="card-head"><h2>הלכה יומית</h2>${h.byNusach ? '<span class="tag">לפי נוסח ' + esc(nusachName(S.nusach)) + '</span>' : ''}</div>
        <h3>${esc(h.title)}</h3>
        <p>${esc(txt)}</p>
        <div class="src">מקור: ${esc(h.src)}</div>
        <button class="btn ghost" id="hal-next">הלכה נוספת ←</button>
      </section>`;
  }
  function bindHalacha(rerender) {
    const b = $('#hal-next');
    if (b) b.addEventListener('click', () => { halIdx = (halIdx + 1) % H.length; rerender(); });
  }

  /* ===== עיבוד טקסט ===== */
  function inline(s) {
    return esc(s).replace(/[֑-֯׀]/g, '')
      .replace(/\(\((.+?)\)\)/g, '<span class="iins">$1</span>')
      .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
  }
  function renderText(src) {
    const toc = [];
    let html = '', sec = 0, pi = 0;
    src.split('\n').map(l => l.trim()).filter(Boolean).forEach(line => {
      if (line.startsWith('#')) {
        const key = line.startsWith('#*');
        const t = line.replace(/^#\*?\s*/, '');
        const id = 'sec-' + (sec++);
        toc.push({ id, t, key });
        html += `<h2 class="sec${key ? ' key' : ''}" id="${id}">${inline(t)}</h2>`;
      } else if (line.startsWith('>')) {
        html += `<p class="ins" data-i="${pi++}">${inline(line.slice(1).trim())}</p>`;
      } else if (line.startsWith('~')) {
        html += `<p class="opt" data-i="${pi++}">${inline(line.slice(1).trim())}</p>`;
      } else {
        html += `<p class="tx" data-i="${pi++}">${inline(line)}</p>`;
      }
    });
    return { html, toc };
  }
  function renderPlaceholder(p) {
    const toc = [];
    let html = '<div class="notice">מבנה התפילה מוכן. הנוסח המלא יתווסף בקרוב.</div>';
    (p.sections || []).forEach((s, i) => {
      const id = 'sec-' + i;
      toc.push({ id, t: s.title, key: !!s.key });
      html += `<h2 class="sec${s.key ? ' key' : ''}" id="${id}">${esc(s.title)}</h2><div class="slot" data-i="${i}">מקום שמור · נוסח ${esc(nusachName(S.nusach))}</div>`;
    });
    return { html, toc };
  }
  const hasText = p => !!(p.text && p.text[S.nusach] && p.text[S.nusach].trim());

  /* ===== מסכים ===== */
  let current = { page: 'home', id: null };

  function catOf(pid) { return C.categories.find(c => c.items.includes(pid)); }

  function itemRow(pid) {
    const p = C.prayers[pid];
    const fav = S.favs.includes(pid);
    const soon = !hasText(p);
    return `<a class="row" href="#/p/${pid}">
      <span class="row-main"><span class="row-title">${esc(p.title)}${fav ? ' <span class="star" aria-label="מועדף">★</span>' : ''}</span>
      ${p.subtitle ? '<span class="row-sub">' + esc(p.subtitle) + '</span>' : ''}</span>
      ${soon ? '<span class="soon">בקרוב</span>' : '<span class="chev" aria-hidden="true">‹</span>'}
    </a>`;
  }

  function renderHome() {
    const hd = hebToday();
    let date = '';
    try { date = hd.renderGematriya(true); } catch (e) { date = hd.toString(); }
    const bm = S.bookmark && C.prayers[S.bookmark.id] ? S.bookmark : null;
    view.innerHTML = `
      <section class="hero">
        <div class="hero-day">יום ${HEB_DAYS[hd.getDay()]}</div>
        <div class="hero-date">${esc(date)}</div>
        <div class="hero-nusach">נוסח ${esc(nusachName(S.nusach))}</div>
      </section>
      ${bm ? `<a class="card continue" href="#/p/${bm.id}?bm=1"><span class="ci" aria-hidden="true">🔖</span><span><b>המשך מהסימנייה</b><span class="row-sub">${esc(C.prayers[bm.id].title)}</span></span><span class="chev" aria-hidden="true">‹</span></a>` : ''}
      ${S.favs.length ? `<section class="card"><h2>מועדפים</h2><div class="list">${S.favs.filter(f => C.prayers[f]).map(itemRow).join('')}</div></section>` : ''}
      <div class="cat-grid">
        ${C.categories.map(c => `<a class="cat" href="${c.id === 'zmanim' ? '#/zmanim' : '#/cat/' + c.id}"><span class="cat-icon" aria-hidden="true">${c.icon}</span><span class="cat-title">${esc(c.title)}</span><span class="cat-desc">${esc(c.desc)}</span></a>`).join('')}
      </div>
      ${halachaCard()}`;
    bindHalacha(renderHome);
  }

  function renderCategory(id) {
    const c = C.categories.find(x => x.id === id);
    if (!c) return renderHome();
    view.innerHTML = `
      <h1 class="page-title">${esc(c.title)}</h1>
      <section class="card"><div class="list">${c.items.map(itemRow).join('')}</div></section>
      ${id === 'weekday' ? '<p class="fine">בכל תפילה אפשר לקפוץ ישירות לקריאת שמע ולתפילת העמידה.</p>' : ''}`;
  }

  let wakeLock = null;
  async function setWake(on) {
    try {
      if (on && 'wakeLock' in navigator && !wakeLock) { wakeLock = await navigator.wakeLock.request('screen'); wakeLock.addEventListener('release', () => { wakeLock = null; }); }
      if (!on && wakeLock) { await wakeLock.release(); wakeLock = null; }
    } catch (e) { /* לא נתמך */ }
  }

  function renderPrayer(id, jumpToBookmark) {
    const p = C.prayers[id];
    if (!p) return renderHome();
    const c = catOf(id);
    const { html, toc } = hasText(p) ? renderText(p.text[S.nusach]) : renderPlaceholder(p);
    view.innerHTML = `
      <div class="crumbs"><a href="#/cat/${c.id}">› ${esc(c.title)}</a></div>
      <h1 class="prayer-title">${esc(p.title)}</h1>
      <div class="prayer-meta">נוסח ${esc(nusachName(S.nusach))}${p.subtitle ? ' · ' + esc(p.subtitle) : ''}</div>
      ${toc.length > 1 ? `<nav class="jump" aria-label="קפיצה מהירה">${toc.filter(t => t.key).concat(toc.filter(t => !t.key)).map(t => `<button class="${t.key ? 'key' : ''}" data-to="${t.id}">${esc(t.t)}</button>`).join('')}</nav>` : ''}
      <article class="reader" id="reader">${html}</article>
      ${nextPrayerLink(id)}`;
    $$('.jump button').forEach(b => b.addEventListener('click', () => {
      const el = document.getElementById(b.dataset.to);
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }));
    if (jumpToBookmark && S.bookmark && S.bookmark.id === id) {
      requestAnimationFrame(() => {
        const el = $(`#reader [data-i="${S.bookmark.i}"]`) || $('#reader');
        el.scrollIntoView({ block: 'start' });
        el.classList.add('flash');
      });
    }
  }

  function nextPrayerLink(id) {
    const c = catOf(id);
    const i = c.items.indexOf(id);
    const nx = C.prayers[c.items[i + 1]];
    return nx ? `<a class="btn primary wide next" href="#/p/${c.items[i + 1]}">הבא: ${esc(nx.title)} ‹</a>` : `<a class="btn ghost wide next" href="#/cat/${c.id}">חזרה ל${esc(c.title)}</a>`;
  }

  const ZLIST = [
    ['alotHaShachar', 'עלות השחר'], ['misheyakir', 'זמן טלית ותפילין'], ['neitzHaChama', 'הנץ החמה'],
    ['sofZmanShmaMGA', 'סוף זמן ק"ש (מג"א)'], ['sofZmanShma', 'סוף זמן ק"ש (גר"א)'], ['sofZmanTfilla', 'סוף זמן תפילה (גר"א)'],
    ['chatzot', 'חצות היום'], ['minchaGedola', 'מנחה גדולה'], ['minchaKetana', 'מנחה קטנה'], ['plagHaMincha', 'פלג המנחה'],
    ['shkiah', 'שקיעה'], ['tzeit', 'צאת הכוכבים'],
  ];
  let zOffset = 0;

  function renderZmanim() {
    const now = new Date();
    const d = new Date(); d.setDate(d.getDate() + zOffset);
    if (zOffset !== 0) d.setHours(12, 0, 0, 0);
    const c = city();
    const z = zmanimFor(d, c);
    const rows = ZLIST.map(([k, n]) => ({ n, t: z[k]() }));
    if (d.getDay() === 5) rows.push({ n: 'הדלקת נרות שבת', t: z.sunsetOffset(-c.candles, true), hl: true });
    if (d.getDay() === 6) rows.push({ n: 'צאת השבת', t: z.tzeit(8.5), hl: true });
    const nextIdx = zOffset === 0 ? rows.findIndex(r => r.t instanceof Date && r.t > now) : -1;
    const hd = new HDate(d);
    let hdate = ''; try { hdate = hd.renderGematriya(true); } catch (e) { hdate = hd.toString(); }
    const opts = CITIES.map(x => `<option value="${x.id}" ${S.city === x.id ? 'selected' : ''}>${esc(x.name)}</option>`).join('');

    view.innerHTML = `
      <h1 class="page-title">זמני היום והלכות</h1>
      <section class="card">
        <label class="lbl" for="city">עיר</label>
        <div class="city-row">
          <select id="city">${S.custom ? `<option value="custom" ${S.city === 'custom' ? 'selected' : ''}>המיקום שלי</option>` : ''}${opts}</select>
          <button class="btn ghost" id="gps">📍 מיקום</button>
        </div>
        <div class="day-nav">
          <button class="icon-btn" data-d="-1" aria-label="יום קודם">›</button>
          <div class="day-mid"><b>יום ${HEB_DAYS[d.getDay()]} · ${esc(hdate)}</b><span>${esc(new Intl.DateTimeFormat('he-IL', { day: 'numeric', month: 'long', year: 'numeric' }).format(d))}</span></div>
          <button class="icon-btn" data-d="1" aria-label="יום הבא">‹</button>
        </div>
        ${zOffset !== 0 ? '<button class="btn ghost small" id="z-today">חזרה להיום</button>' : ''}
        <div class="ztable">
          ${rows.map((r, i) => `<div class="zrow${i === nextIdx ? ' next' : ''}${r.hl ? ' hl' : ''}"><span>${r.n}${i === nextIdx ? ' <em>הזמן הבא</em>' : ''}</span><b>${fmtTime(r.t)}</b></div>`).join('')}
        </div>
        <p class="fine">חישוב אסטרונומי לפי מיקום העיר, בגובה פני הים. צאת הכוכבים לפי 8.5° מתחת לאופק. הדלקת נרות: ${c.candles} דקות לפני השקיעה. בכל ספק יש לבדוק בלוח המקומי.</p>
        <div id="gps-msg" class="fine"></div>
      </section>
      ${halachaCard()}`;

    $('#city').addEventListener('change', e => { S.city = e.target.value; save(); renderZmanim(); });
    $('#gps').addEventListener('click', () => {
      if (!navigator.geolocation) { $('#gps-msg').textContent = 'המכשיר לא תומך באיתור מיקום.'; return; }
      $('#gps-msg').textContent = 'מאתר מיקום…';
      navigator.geolocation.getCurrentPosition(p => {
        S.custom = { id: 'custom', name: 'המיקום שלי', lat: p.coords.latitude, lon: p.coords.longitude, tz: 'Asia/Jerusalem', candles: 18 };
        S.city = 'custom'; save(); renderZmanim();
      }, () => { $('#gps-msg').textContent = 'לא התקבלה הרשאה למיקום. אפשר לבחור עיר מהרשימה.'; }, { timeout: 15000 });
    });
    $$('[data-d]').forEach(b => b.addEventListener('click', () => { zOffset += Number(b.dataset.d); renderZmanim(); }));
    const zt = $('#z-today'); if (zt) zt.addEventListener('click', () => { zOffset = 0; renderZmanim(); });
    bindHalacha(renderZmanim);
  }

  /* ===== סרגל כלים ===== */
  function updateToolbar() {
    const inPrayer = current.page === 'p';
    const fav = inPrayer && S.favs.includes(current.id);
    const favBtn = $('#tb-fav'), bmBtn = $('#tb-bm');
    favBtn.disabled = !inPrayer; bmBtn.disabled = !inPrayer;
    favBtn.setAttribute('aria-pressed', String(fav));
    favBtn.innerHTML = (fav ? '★' : '☆') + '<span>מועדף</span>';
    $('#tb-pray').setAttribute('aria-pressed', String(document.body.classList.contains('prayer-mode')));
  }

  function bindToolbar() {
    $('#tb-plus').addEventListener('click', () => { S.font = Math.min(44, S.font + 2); save(); applyLook(); });
    $('#tb-minus').addEventListener('click', () => { S.font = Math.max(14, S.font - 2); save(); applyLook(); });
    $('#tb-theme').addEventListener('click', () => { S.theme = THEMES[S.theme].next; save(); applyLook(); toast('מצב תצוגה: ' + THEMES[S.theme].label); });
    $('#tb-pray').addEventListener('click', () => {
      const on = !document.body.classList.contains('prayer-mode');
      document.body.classList.toggle('prayer-mode', on);
      setWake(on);
      updateToolbar();
      toast(on ? 'מצב תפילה: המסך יישאר דלוק' : 'יצאת ממצב תפילה');
    });
    $('#tb-fav').addEventListener('click', () => {
      const id = current.id; if (!id) return;
      const i = S.favs.indexOf(id);
      if (i >= 0) { S.favs.splice(i, 1); toast('הוסר מהמועדפים'); } else { S.favs.push(id); toast('נוסף למועדפים'); }
      save(); updateToolbar();
    });
    $('#tb-bm').addEventListener('click', () => {
      const id = current.id; if (!id) return;
      const els = $$('#reader [data-i]');
      const top = $('.topbar').getBoundingClientRect().bottom + 8;
      const el = els.find(e => e.getBoundingClientRect().bottom > top) || els[0];
      S.bookmark = { id, i: el ? el.dataset.i : 0 };
      save();
      toast('הסימנייה נשמרה');
    });
    $$('.nusach-btn').forEach(b => b.addEventListener('click', () => {
      if (S.nusach === b.dataset.n) return;
      S.nusach = b.dataset.n; save(); applyLook();
      toast('הנוסח הוחלף ל' + nusachName(S.nusach));
      route(true);
    }));
  }

  /* ===== ניווט ===== */
  function route(keepScroll) {
    const raw = location.hash.slice(1) || '/';
    const [path, query] = raw.split('?');
    const parts = path.split('/').filter(Boolean);
    const page = parts[0] || 'home';
    const id = parts[1] || null;
    current = { page, id };
    const activeCat = page === 'cat' ? id : page === 'p' ? (catOf(id) || {}).id : page === 'zmanim' ? 'zmanim' : null;
    $$('.tabs a').forEach(a => a.setAttribute('aria-current', a.dataset.cat === activeCat ? 'page' : 'false'));
    const y = window.scrollY;
    if (page === 'cat') renderCategory(id);
    else if (page === 'p') renderPrayer(id, query === 'bm=1');
    else if (page === 'zmanim') renderZmanim();
    else renderHome();
    if (keepScroll === true) window.scrollTo(0, y);
    else if (!(page === 'p' && query === 'bm=1')) window.scrollTo(0, 0);
    if (page !== 'p' && document.body.classList.contains('prayer-mode')) { document.body.classList.remove('prayer-mode'); setWake(false); }
    updateToolbar();
  }

  window.addEventListener('hashchange', () => route());
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && document.body.classList.contains('prayer-mode')) setWake(true);
  });

  const setTopH = () => document.documentElement.style.setProperty('--top-h', $('.topbar').offsetHeight + 'px');
  if ('ResizeObserver' in window) new ResizeObserver(setTopH).observe($('.topbar'));
  setTopH();

  bindToolbar();
  applyLook();
  route();
  if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});
})();
