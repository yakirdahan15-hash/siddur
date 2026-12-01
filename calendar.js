/* לוח עברי, זמני היום וכללי "מה אומרים היום" */
(function () {
  const { HDate, HebrewCalendar, Location, Zmanim, flags, months } = hebcal;

  const CITIES = [
    { id: 'jerusalem', name: 'ירושלים', lat: 31.778, lon: 35.235, tz: 'Asia/Jerusalem', il: true, candles: 40 },
    { id: 'telaviv', name: 'תל אביב', lat: 32.0853, lon: 34.7818, tz: 'Asia/Jerusalem', il: true, candles: 18 },
    { id: 'bneibrak', name: 'בני ברק', lat: 32.0807, lon: 34.8338, tz: 'Asia/Jerusalem', il: true, candles: 18 },
    { id: 'haifa', name: 'חיפה', lat: 32.794, lon: 34.9896, tz: 'Asia/Jerusalem', il: true, candles: 30 },
    { id: 'beersheva', name: 'באר שבע', lat: 31.2518, lon: 34.7913, tz: 'Asia/Jerusalem', il: true, candles: 18 },
    { id: 'ashdod', name: 'אשדוד', lat: 31.8044, lon: 34.6553, tz: 'Asia/Jerusalem', il: true, candles: 18 },
    { id: 'netanya', name: 'נתניה', lat: 32.3215, lon: 34.8532, tz: 'Asia/Jerusalem', il: true, candles: 18 },
    { id: 'petahtikva', name: 'פתח תקווה', lat: 32.0871, lon: 34.8875, tz: 'Asia/Jerusalem', il: true, candles: 18 },
    { id: 'rishon', name: 'ראשון לציון', lat: 31.973, lon: 34.7925, tz: 'Asia/Jerusalem', il: true, candles: 18 },
    { id: 'tiberias', name: 'טבריה', lat: 32.7959, lon: 35.531, tz: 'Asia/Jerusalem', il: true, candles: 18 },
    { id: 'safed', name: 'צפת', lat: 32.9646, lon: 35.496, tz: 'Asia/Jerusalem', il: true, candles: 18 },
    { id: 'eilat', name: 'אילת', lat: 29.5577, lon: 34.9519, tz: 'Asia/Jerusalem', il: true, candles: 18 },
    { id: 'newyork', name: 'ניו יורק', lat: 40.7128, lon: -74.006, tz: 'America/New_York', il: false, candles: 18 },
    { id: 'losangeles', name: 'לוס אנג\'לס', lat: 34.0522, lon: -118.2437, tz: 'America/Los_Angeles', il: false, candles: 18 },
    { id: 'london', name: 'לונדון', lat: 51.5074, lon: -0.1278, tz: 'Europe/London', il: false, candles: 18 },
    { id: 'paris', name: 'פריז', lat: 48.8566, lon: 2.3522, tz: 'Europe/Paris', il: false, candles: 18 },
  ];

  function makeLocation(loc) {
    return new Location(loc.lat, loc.lon, !!loc.il, loc.tz, loc.name, loc.il ? 'IL' : 'XX');
  }

  function zmanimFor(date, loc) {
    return new Zmanim(makeLocation(loc), date, false);
  }

  function isGregLeap(y) { return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0; }

  /**
   * מחזיר את כל המידע על היום ההלכתי.
   * now – רגע בזמן. אחרי השקיעה היום העברי מתקדם ביום.
   */
  function getDayInfo(now, loc, opts) {
    opts = opts || {};
    const z = zmanimFor(now, loc);
    const sunset = z.sunset();
    const afterSunset = !opts.ignoreSunset && now >= sunset;
    let hd = new HDate(now);
    if (afterSunset) hd = hd.next();

    const il = !!loc.il;
    const dow = hd.getDay(); // 0 = ראשון
    const m = hd.getMonth();
    const d = hd.getDate();
    const events = HebrewCalendar.getHolidaysOnDate(hd, il) || [];
    const descs = events.map(e => e.getDesc());
    const has = f => events.some(e => e.getFlags() & f);
    const starts = p => descs.some(s => s.startsWith(p));

    const info = {
      now, hd, il, dow, month: m, day: d, afterSunset, events,
      shabbat: dow === 6,
      rc: has(flags.ROSH_CHODESH),
      chanukah: starts('Chanukah'),
      purim: descs.includes('Purim'),
      shushanPurim: descs.includes('Shushan Purim'),
      cholHamoed: has(flags.CHOL_HAMOED),
      pesach: starts('Pesach'),
      sukkot: starts('Sukkot'),
      shavuot: starts('Shavuot'),
      shminiAtzeret: starts('Shmini Atzeret') || starts('Simchat Torah'),
      roshHashana: starts('Rosh Hashana') && m === months.TISHREI,
      yomKippur: starts('Yom Kippur'),
      yomTov: has(flags.CHAG),
      fast: has(flags.MINOR_FAST) || has(flags.MAJOR_FAST),
      tishaBav: starts("Tish'a B'Av"),
      aseret: m === months.TISHREI && d <= 10,
      motzaeiShabbat: dow === 0 && afterSunset,
    };

    // משיב הרוח ומוריד הגשם: משמיני עצרת עד ראשון של פסח
    const winterMonths = [months.CHESHVAN, months.KISLEV, months.TEVET, months.SHVAT, months.ADAR_I, months.ADAR_II];
    info.geshem = (m === months.TISHREI && d >= 22) || winterMonths.includes(m) || (m === months.NISAN && d < 15);

    // ותן טל ומטר: בארץ מז' חשוון, בחו"ל מ-4/5 בדצמבר
    if (il) {
      info.matar = (m === months.CHESHVAN && d >= 7) || winterMonths.slice(1).includes(m) || (m === months.NISAN && d < 15);
    } else {
      const g = hd.greg();
      const gm = g.getMonth();
      const startDay = isGregLeap(g.getFullYear() + 1) ? 6 : 5;
      info.matar = (gm === 11 && g.getDate() >= startDay) ||
        (gm <= 3 && m !== months.IYYAR && !(m === months.NISAN && d >= 15));
    }

    try { info.tachanun = HebrewCalendar.tachanun(hd, il).shacharit; } catch (e) { info.tachanun = true; }
    try { info.hallel = HebrewCalendar.hallel(hd, il); } catch (e) { info.hallel = 0; }

    // ספירת העומר
    const y = hd.getFullYear();
    const omerStart = new HDate(15, months.NISAN, y).abs();
    const omerDay = hd.abs() - omerStart;
    info.omer = omerDay >= 1 && omerDay <= 49 ? omerDay : 0;

    // פרשת השבוע (השבת הקרובה)
    try {
      const sat = hd.onOrAfter(6);
      const sedra = HebrewCalendar.getSedra(sat.getFullYear(), il);
      const r = sedra.lookup(sat);
      info.parsha = r.chag ? null : sedra.getString(sat, 'he');
    } catch (e) { info.parsha = null; }

    info.zmanim = z;
    return info;
  }

  const TACHANUN_NOTE = 'לפי הלוח (hebcal); ייתכנו הבדלי מנהג';

  /* כללים: הוראה בסידור → האם אומרים היום. null = לא יודעים / תלוי במצב */
  const NEUTRAL = /חזרת הש"ץ|חזרת הש''ץ|^אם |יש אומרים|יש נוהגים|סגולה|בכל לילות|שמתפללים מוסף/;
  const RULES = [
    [/עשרת ימי תשובה|עשי"ת/, i => i.aseret],
    [/(ראש חו?דש|ר"ח|ר''ח).*(יום טוב|יו"ט|יו''ט)/, i => i.rc || i.yomTov || i.cholHamoed],
    [/(ראש חו?דש|ר"ח|ר''ח).*(חול המועד|חוה"מ)/, i => i.rc || i.cholHamoed],
    [/חוה"מ סוכות|חול המועד סוכות/, i => i.cholHamoed && i.sukkot],
    [/חוה"מ פסח|חול המועד פסח/, i => i.cholHamoed && i.pesach],
    [/חול המועד|חוה"מ/, i => i.cholHamoed],
    [/חנוכה ופורים/, i => i.chanukah || i.purim || i.shushanPurim],
    [/חנוכה/, i => i.chanukah],
    [/פורים/, i => i.purim || i.shushanPurim],
    [/ראש השנה|רה"ש|רה''ש/, i => i.roshHashana],
    [/ראש חו?דש|ר"ח|ר''ח/, i => i.rc],
    [/תשעה באב/, i => i.tishaBav],
    [/תענית|צום|צומות/, i => i.fast],
    [/שאין בהם תחנון|שאין אומרים תחנון/, i => !i.tachanun],
    [/שני וחמישי/, i => i.dow === 1 || i.dow === 4],
    [/מוצאי שבת|מוצ"ש/, i => i.motzaeiShabbat],
    [/שמיני עצרת/, i => i.shminiAtzeret],
    [/שבועות/, i => i.shavuot],
    [/סוכות|בסוכה/, i => i.sukkot],
    [/פסח/, i => i.pesach],
    [/יום טוב|יו"ט|יו''ט|במועדים|שלש רגלים/, i => i.yomTov || i.cholHamoed],
    [/^ב?שבת|^לשבת/, i => i.shabbat],
    [/חורף/, (i, ctx) => /משיב הרוח|מוריד הגשם/.test(ctx) ? i.geshem : i.matar],
    [/קיץ/, (i, ctx) => /מוריד הטל/.test(ctx) ? !i.geshem : !i.matar],
  ];

  function ruleStatus(label, ctx, info) {
    if (NEUTRAL.test(label)) return null;
    for (const [re, fn] of RULES) {
      if (re.test(label)) return !!fn(info, ctx || '');
    }
    return null;
  }

  const HEB_DAYS = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];

  window.Cal = { CITIES, getDayInfo, zmanimFor, ruleStatus, HEB_DAYS, TACHANUN_NOTE, HDate, months };
})();
