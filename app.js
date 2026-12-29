/* منصة رصد — المنطق التفاعلي، التقويم الدراسي (21 أسبوعًا)، والمزامنة السحابية */
(function () {
  'use strict';

  const DATA = window.RASD_DATA || { members: [], schools: [] };
  const STORAGE_KEYS = {
    session: 'rasd_session_v2',
    lastSchool: 'rasd_last_school_v1',
    settings: 'rasd_settings_v2',
    records: 'rasd_records_v1',
    phones: 'rasd_phones_v1',
    apiUrl: 'rasd_api_url_v1',
    installDismissed: 'rasd_install_dismissed_v1'
  };

  const DEFAULT_API_URL = 'https://script.google.com/macros/s/AKfycbzX7TwIqyd4Dft0xFJmJDLoOjuESE7CLXrdLwiM2uLA7TRXwKUy_0N484D-Wnj8x7AD/exec';

  const SECTOR_CHIEFS = [
    'د. زامل الرويس',
    'حمد الحزيمي',
    'ماجد المقاطي'
  ];

  const TEAM_CHAIR_NAME = 'د. غريب بن عبدالرحمن العضياني';
  const TEAM_CHAIR_TITLE = 'رئيس الفريق التنفيذي بمحافظة الدوادمي';

  const DEFAULT_SETTINGS = {
    absenceDeadline: '08:00',
    closeDeadline: '13:00',
    memberCode: '1448',
    sectorChiefCode: 'NTQ1448',
    teamChairCode: 'GH1448',
    adminCode: 'AKO-1448',
    thanksMessages: '[]'
  };

  // ====== OFFICIAL 21-WEEK ACADEMIC CALENDAR (MOE Riyadh 1448–1449هـ) ======
  // Source: Saudi MOE Academic Calendar (moe.gov.sa) & taqweem.app (General Regions / Riyadh)
  // Covers Week 1 (Sun 27 Dec 2026) through Week 21 (Thu 24 Jun 2027), Sun–Thu only, excluding all official holidays:
  // - Thu 7 Jan 2027 (Additional holiday)
  // - 8–16 Jan 2027 (Mid-year break)
  // - Sun–Mon 21–22 Feb 2027 (Founding Day holiday)
  // - 26 Feb – 13 Mar 2027 (Eid Al-Fitr break — 2 weeks)
  // - Sun 11 Apr 2027 (Additional holiday)
  // - 7–22 May 2027 (Eid Al-Adha break — 2 weeks)
  const OFFICIAL_HOLIDAYS = new Set([
    '2027-01-07',
    '2027-02-21', '2027-02-22',
    '2027-04-11'
  ]);

  const CALENDAR_WEEK_DEFS = [
    { num: 1,  term: 'الفصل الأول',  sunday: '2026-12-27', note: 'الأسبوع قبل الأخير من الفصل الدراسي الأول' },
    { num: 2,  term: 'الفصل الأول',  sunday: '2027-01-03', note: 'اختبارات الفصل الأول (الخميس 7 يناير إجازة إضافية)' },
    { num: 3,  term: 'الفصل الثاني', sunday: '2027-01-17', note: 'بداية الفصل الدراسي الثاني (بعد إجازة منتصف العام)' },
    { num: 4,  term: 'الفصل الثاني', sunday: '2027-01-24', note: '' },
    { num: 5,  term: 'الفصل الثاني', sunday: '2027-01-31', note: '' },
    { num: 6,  term: 'الفصل الثاني', sunday: '2027-02-07', note: '' },
    { num: 7,  term: 'الفصل الثاني', sunday: '2027-02-14', note: '' },
    { num: 8,  term: 'الفصل الثاني', sunday: '2027-02-21', note: 'يُستثنى الأحد 21 والاثنين 22 فبراير (إجازة يوم التأسيس)' },
    { num: 9,  term: 'الفصل الثاني', sunday: '2027-03-14', note: 'العودة بعد إجازة عيد الفطر المبارك' },
    { num: 10, term: 'الفصل الثاني', sunday: '2027-03-21', note: '' },
    { num: 11, term: 'الفصل الثاني', sunday: '2027-03-28', note: '' },
    { num: 12, term: 'الفصل الثاني', sunday: '2027-04-04', note: '' },
    { num: 13, term: 'الفصل الثاني', sunday: '2027-04-11', note: 'يُستثنى الأحد 11 أبريل (إجازة إضافية — تعليم الرياض)' },
    { num: 14, term: 'الفصل الثاني', sunday: '2027-04-18', note: '' },
    { num: 15, term: 'الفصل الثاني', sunday: '2027-04-25', note: '' },
    { num: 16, term: 'الفصل الثاني', sunday: '2027-05-02', note: 'الأسبوع الأخير قبل إجازة عيد الأضحى' },
    { num: 17, term: 'الفصل الثاني', sunday: '2027-05-23', note: 'العودة بعد إجازة عيد الأضحى المبارك' },
    { num: 18, term: 'الفصل الثاني', sunday: '2027-05-30', note: '' },
    { num: 19, term: 'الفصل الثاني', sunday: '2027-06-06', note: '' },
    { num: 20, term: 'الفصل الثاني', sunday: '2027-06-13', note: '' },
    { num: 21, term: 'الفصل الثاني', sunday: '2027-06-20', note: 'اختبارات الفصل الدراسي الثاني ونهاية العام الدراسي' }
  ];

  function addDaysUTC(dateStr, offset) {
    const p = dateStr.split('-').map(Number);
    const d = new Date(Date.UTC(p[0], p[1] - 1, p[2] + offset));
    return d.toISOString().slice(0, 10);
  }

  const CALENDAR_WEEKS = CALENDAR_WEEK_DEFS.map((w) => {
    const days = [];
    for (let i = 0; i < 5; i++) {
      const ds = addDaysUTC(w.sunday, i);
      if (!OFFICIAL_HOLIDAYS.has(ds)) days.push(ds);
    }
    return {
      num: w.num,
      term: w.term,
      sunday: w.sunday,
      start: days[0],
      end: days[days.length - 1],
      days: days,
      note: w.note
    };
  });

  const ALL_SCHOOL_DAYS = CALENDAR_WEEKS.reduce((acc, w) => acc.concat(w.days), []);
  const CALENDAR_MIN_DATE = ALL_SCHOOL_DAYS[0];
  const CALENDAR_MAX_DATE = ALL_SCHOOL_DAYS[ALL_SCHOOL_DAYS.length - 1];

  function getWeekForDate(dateStr) {
    for (let i = 0; i < CALENDAR_WEEKS.length; i++) {
      if (CALENDAR_WEEKS[i].days.indexOf(dateStr) !== -1) return CALENDAR_WEEKS[i];
    }
    for (let i = 0; i < CALENDAR_WEEKS.length; i++) {
      const w = CALENDAR_WEEKS[i];
      if (dateStr >= w.sunday && dateStr <= addDaysUTC(w.sunday, 6)) return w;
    }
    return null;
  }

  function getCurrentWeekNumber() {
    const today = getRiyadhDateStr();
    const exact = getWeekForDate(today);
    if (exact) return exact.num;
    for (let i = CALENDAR_WEEKS.length - 1; i >= 0; i--) {
      if (today >= CALENDAR_WEEKS[i].start) return CALENDAR_WEEKS[i].num;
    }
    return 1;
  }

  function getAdjacentSchoolDay(dateStr, dir) {
    const idx = ALL_SCHOOL_DAYS.indexOf(dateStr);
    if (idx !== -1) {
      const nextIdx = idx + dir;
      if (nextIdx >= 0 && nextIdx < ALL_SCHOOL_DAYS.length) return ALL_SCHOOL_DAYS[nextIdx];
      return dateStr;
    }
    if (dir < 0) {
      for (let i = ALL_SCHOOL_DAYS.length - 1; i >= 0; i--) {
        if (ALL_SCHOOL_DAYS[i] < dateStr) return ALL_SCHOOL_DAYS[i];
      }
      return ALL_SCHOOL_DAYS[0];
    } else {
      for (let i = 0; i < ALL_SCHOOL_DAYS.length; i++) {
        if (ALL_SCHOOL_DAYS[i] > dateStr) return ALL_SCHOOL_DAYS[i];
      }
      return ALL_SCHOOL_DAYS[ALL_SCHOOL_DAYS.length - 1];
    }
  }

  // Fast indexes
  const schoolById = new Map();
  const memberByCode = new Map();
  const schoolsByMember = new Map();

  DATA.members.forEach((m) => {
    memberByCode.set(m.code.toUpperCase(), m);
    schoolsByMember.set(m.code.toUpperCase(), []);
  });
  DATA.schools.forEach((s) => {
    schoolById.set(s.id.toUpperCase(), s);
    const list = schoolsByMember.get(s.memberCode.toUpperCase());
    if (list) list.push(s);
  });

  // ====== UTILITIES ======
  function loadJSON(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (_) {
      return fallback;
    }
  }

  function normalizeDigits(str) {
    return String(str || '')
      .replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d))
      .replace(/[۰-۹]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d))
      .trim();
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function normalizeTimeHHMM(val, fallback) {
    if (!val) return fallback || '';
    const s = String(val).replace(/^'+/, '').trim();
    const m = s.match(/(?:^|\s|T)(\d{1,2}):(\d{2})(?::\d{2})?(?:\s|$|Z)/);
    if (m) return String(parseInt(m[1], 10)).padStart(2, '0') + ':' + m[2];
    return fallback || '';
  }

  function getRiyadhParts(dateObj) {
    const d = dateObj || new Date();
    const fmt = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Riyadh',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false
    });
    const parts = {};
    fmt.formatToParts(d).forEach((p) => { parts[p.type] = p.value; });
    const hh = parts.hour === '24' ? '00' : parts.hour;
    return {
      dateStr: parts.year + '-' + parts.month + '-' + parts.day,
      timeStr: hh + ':' + parts.minute,
      fullTimeStr: hh + ':' + parts.minute + ':' + parts.second
    };
  }

  function getRiyadhDateStr() {
    return getRiyadhParts().dateStr;
  }

  function formatTimeArabic(hhmm) {
    const clean = normalizeTimeHHMM(hhmm, '');
    if (!clean) return '—';
    const p = clean.split(':').map(Number);
    const h = p[0], m = p[1];
    const period = h >= 12 ? 'م' : 'ص';
    const h12 = h % 12 === 0 ? 12 : h % 12;
    return '<span class="num">' + h12 + ':' + String(m).padStart(2, '0') + '</span> ' + period;
  }

  function formatShortDate(dateStr) {
    if (!dateStr) return '—';
    const p = dateStr.split('-').map(Number);
    const d = new Date(Date.UTC(p[0], p[1] - 1, p[2], 12, 0, 0));
    return new Intl.DateTimeFormat('ar-SA-u-nu-latn', {
      timeZone: 'Asia/Riyadh',
      day: 'numeric',
      month: 'short'
    }).format(d);
  }

  function getArabicDateLabel(dateStr) {
    if (!dateStr) return '';
    const p = dateStr.split('-').map(Number);
    const d = new Date(Date.UTC(p[0], p[1] - 1, p[2], 12, 0, 0));
    return new Intl.DateTimeFormat('ar-SA-u-nu-latn', {
      timeZone: 'Asia/Riyadh',
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric'
    }).format(d);
  }

  function getShortDayName(dateStr) {
    const p = dateStr.split('-').map(Number);
    const d = new Date(Date.UTC(p[0], p[1] - 1, p[2], 12, 0, 0));
    return new Intl.DateTimeFormat('ar-SA', { timeZone: 'Asia/Riyadh', weekday: 'long' }).format(d);
  }

  function parseThanksMessages(raw) {
    try {
      if (Array.isArray(raw)) return raw;
      const arr = JSON.parse(String(raw || '[]'));
      return Array.isArray(arr) ? arr : [];
    } catch (_) {
      return [];
    }
  }

  function getThanksMessages() {
    return parseThanksMessages(state.settings.thanksMessages)
      .slice()
      .sort((a, b) => String(b.createdAt || b.date || '').localeCompare(String(a.createdAt || a.date || '')));
  }

  function timeToMinutes(hhmm) {
    const clean = normalizeTimeHHMM(hhmm, '');
    if (!clean) return null;
    const p = clean.split(':').map(Number);
    return p[0] * 60 + p[1];
  }

  // ====== STATE ======
  const initialToday = getRiyadhDateStr();
  const state = {
    session: loadJSON(STORAGE_KEYS.session, null),
    lastSchoolId: localStorage.getItem(STORAGE_KEYS.lastSchool) || '',
    settings: (function () {
      const raw = Object.assign({}, DEFAULT_SETTINGS, loadJSON(STORAGE_KEYS.settings, {}));
      raw.absenceDeadline = normalizeTimeHHMM(raw.absenceDeadline, DEFAULT_SETTINGS.absenceDeadline);
      raw.closeDeadline = normalizeTimeHHMM(raw.closeDeadline, DEFAULT_SETTINGS.closeDeadline);
      if (!raw.memberCode) raw.memberCode = DEFAULT_SETTINGS.memberCode;
      if (!raw.sectorChiefCode) raw.sectorChiefCode = DEFAULT_SETTINGS.sectorChiefCode;
      if (!raw.teamChairCode) raw.teamChairCode = DEFAULT_SETTINGS.teamChairCode;
      if (!raw.adminCode) raw.adminCode = DEFAULT_SETTINGS.adminCode;
      if (!raw.thanksMessages) raw.thanksMessages = '[]';
      return raw;
    })(),
    records: loadJSON(STORAGE_KEYS.records, {}),
    phones: loadJSON(STORAGE_KEYS.phones, {}),
    apiUrl: localStorage.getItem(STORAGE_KEYS.apiUrl) || DEFAULT_API_URL,
    activeTab: 'dashboard',
    lastKnownToday: initialToday,
    selectedDate: initialToday, // Always defaults to today («كل يوم بيومه»)
    principalWeekNum: getCurrentWeekNumber(),
    reportWeekMode: 'week_' + getCurrentWeekNumber(), // 'week_1'..'week_21' | 'all_21' | 'selected_day'
    statusFilter: 'all',
    memberFilter: 'mine',
    searchQuery: '',
    reportSearchQuery: '',
    genderFilter: 'all',
    stageFilter: 'all',
    reportScope: 'all',
    expandedMembers: new Set(),
    editingPhoneSchoolId: null,
    thanksSelectedSchoolIds: [],
    thanksSchoolSearch: '',
    deferredInstallPrompt: null
  };

  // Validate legacy session objects gracefully
  if (state.session && state.session.role === 'supervisor') {
    state.session = null;
  }

  // Check ?api= URL parameter
  try {
    const params = new URLSearchParams(window.location.search);
    const apiParam = params.get('api');
    if (apiParam && apiParam.startsWith('https://script.google.com/')) {
      state.apiUrl = apiParam.trim();
      localStorage.setItem(STORAGE_KEYS.apiUrl, state.apiUrl);
    }
  } catch (_) {}

  function saveState() {
    localStorage.setItem(STORAGE_KEYS.settings, JSON.stringify(state.settings));
    localStorage.setItem(STORAGE_KEYS.records, JSON.stringify(state.records));
    localStorage.setItem(STORAGE_KEYS.phones, JSON.stringify(state.phones));
    if (state.lastSchoolId) localStorage.setItem(STORAGE_KEYS.lastSchool, state.lastSchoolId);
    if (state.session) localStorage.setItem(STORAGE_KEYS.session, JSON.stringify(state.session));
    else localStorage.removeItem(STORAGE_KEYS.session);
  }

  function showToast(msg) {
    const el = document.getElementById('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => el.classList.remove('show'), 3200);
  }

  function getRecord(dateStr, schoolId) {
    const day = state.records[dateStr];
    return (day && day[schoolId]) ? day[schoolId] : null;
  }

  function computeSchoolStatus(schoolId, dateStr) {
    const rec = getRecord(dateStr, schoolId);
    const today = getRiyadhDateStr();
    const nowMin = timeToMinutes(getRiyadhParts().timeStr);
    const absDead = timeToMinutes(state.settings.absenceDeadline) || 480;
    const clsDead = timeToMinutes(state.settings.closeDeadline) || 780;
    const isToday = (dateStr === today);

    if (rec && rec.absenceDone && rec.closeDone) {
      return { color: 'green', label: 'مكتمل', detail: 'تم التثبيت والإغلاق', rec: rec };
    }
    if (rec && rec.absenceDone && !rec.closeDone) {
      const closeOverdue = !isToday ? (dateStr < today) : (nowMin > clsDead);
      return {
        color: closeOverdue ? 'yellow' : 'yellow',
        label: closeOverdue ? 'متأخر في الإغلاق' : 'بانتظار الإغلاق',
        detail: 'تم تثبيت الغياب فقط',
        rec: rec
      };
    }
    const absOverdue = !isToday ? (dateStr < today) : (nowMin > absDead);
    return {
      color: 'red',
      label: absOverdue ? 'لم يُسجّل' : 'لم يُثبّت بعد',
      detail: 'لم يتم التثبيت ولا الإغلاق',
      rec: rec
    };
  }

  function buildWhatsAppUrl(school, dateStr) {
    const rawPhone = normalizeDigits(state.phones[school.id] || '').replace(/[^\d]/g, '');
    let intl = '';
    if (rawPhone) {
      if (rawPhone.startsWith('05') && rawPhone.length === 10) intl = '966' + rawPhone.slice(1);
      else if (rawPhone.startsWith('5') && rawPhone.length === 9) intl = '966' + rawPhone;
      else if (rawPhone.startsWith('966')) intl = rawPhone;
      else intl = rawPhone;
    }
    const st = computeSchoolStatus(school.id, dateStr);
    const msg =
      'السلام عليكم ورحمة الله وبركاته\n' +
      'تذكير ودي من الفريق التنفيذي بمحافظة الدوادمي بخصوص مدرسة: ' + school.name + ' (' + school.id + ')\n' +
      'تاريخ: ' + getArabicDateLabel(dateStr) + '\n' +
      'الحالة الحالية: ' + st.label + ' (' + st.detail + ')\n' +
      'نأمل المبادرة بتثبيت الغياب وإغلاق اليوم الدراسي عبر منصة رصد، شاكرين تعاونكم.';
    const encoded = encodeURIComponent(msg);
    return intl ? ('https://wa.me/' + intl + '?text=' + encoded) : ('https://wa.me/?text=' + encoded);
  }

  // ====== CLOUD SYNC (Google Apps Script — 220 days for full 21 weeks) ======
  function updateSyncPill(statusText, isCloud) {
    const pill = document.getElementById('syncPill');
    const txt = document.getElementById('syncPillText');
    if (txt) txt.textContent = statusText;
    if (pill) pill.classList.toggle('cloud', !!isCloud);
  }

  async function syncFromCloud(silent) {
    if (!state.apiUrl) {
      updateSyncPill('وضع محلي', false);
      return false;
    }
    try {
      updateSyncPill('جاري المزامنة...', true);
      const res = await fetch(state.apiUrl + '?action=sync&days=220', { method: 'GET' });
      const json = await res.json();
      if (!json || !json.ok) throw new Error(json && json.error ? json.error : 'خطأ في الاستجابة');
      if (json.settings) {
        const merged = Object.assign({}, DEFAULT_SETTINGS, state.settings, json.settings);
        merged.absenceDeadline = normalizeTimeHHMM(merged.absenceDeadline, DEFAULT_SETTINGS.absenceDeadline);
        merged.closeDeadline = normalizeTimeHHMM(merged.closeDeadline, DEFAULT_SETTINGS.closeDeadline);
        if (!merged.memberCode) merged.memberCode = DEFAULT_SETTINGS.memberCode;
        if (!merged.sectorChiefCode) merged.sectorChiefCode = DEFAULT_SETTINGS.sectorChiefCode;
        if (!merged.teamChairCode) merged.teamChairCode = DEFAULT_SETTINGS.teamChairCode;
        if (!merged.adminCode) merged.adminCode = DEFAULT_SETTINGS.adminCode;
        if (!merged.thanksMessages) merged.thanksMessages = '[]';
        state.settings = merged;
      }
      if (json.phones) {
        if (json.phones.__THANKS__ !== undefined) {
          state.settings.thanksMessages = String(json.phones.__THANKS__ || '[]');
        }
        if (json.phones.__CODES__) {
          try {
            const c = JSON.parse(String(json.phones.__CODES__));
            if (c.memberCode) state.settings.memberCode = c.memberCode;
            if (c.sectorChiefCode) state.settings.sectorChiefCode = c.sectorChiefCode;
            if (c.teamChairCode) state.settings.teamChairCode = c.teamChairCode;
            if (c.adminCode) state.settings.adminCode = c.adminCode;
          } catch (_) {}
        }
        const cleanPhones = {};
        Object.keys(json.phones).forEach((k) => {
          if (!k.startsWith('__')) cleanPhones[k] = json.phones[k];
        });
        state.phones = Object.assign({}, state.phones, cleanPhones);
      }
      if (json.records) {
        Object.keys(json.records).forEach((d) => {
          if (!state.records[d]) state.records[d] = {};
          Object.keys(json.records[d]).forEach((sid) => {
            const r = Object.assign({}, json.records[d][sid]);
            r.absenceTime = normalizeTimeHHMM(r.absenceTime, '');
            r.closeTime = normalizeTimeHHMM(r.closeTime, '');
            state.records[d][sid] = r;
          });
        });
      }
      saveState();
      updateSyncPill('متصل سحابيًا', true);
      if (!silent) showToast('تمت المزامنة مع السحابة بنجاح');
      renderApp();
      return true;
    } catch (err) {
      updateSyncPill('تعذر الاتصال', false);
      if (!silent) showToast('تعذر الاتصال بالسحابة — تم استخدام البيانات المحلية');
      return false;
    }
  }

  async function postToCloud(payload) {
    if (!state.apiUrl) return false;
    try {
      const res = await fetch(state.apiUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(payload)
      });
      const json = await res.json();
      if (json && json.ok) {
        updateSyncPill('متصل سحابيًا', true);
        return true;
      }
      return false;
    } catch (_) {
      updateSyncPill('محفوظ محليًا', false);
      return false;
    }
  }

  // ====== CLOCK & AUTO DAILY RESET («كل يوم بيومه») ======
  function updateClock() {
    const now = getRiyadhParts();
    // Auto-reset to new day if midnight rolled over while user was viewing today
    if (now.dateStr !== state.lastKnownToday) {
      const wasOnOldToday = (state.selectedDate === state.lastKnownToday);
      state.lastKnownToday = now.dateStr;
      if (wasOnOldToday) {
        state.selectedDate = now.dateStr;
        state.principalWeekNum = getCurrentWeekNumber();
        renderApp();
      }
    }
    const clk = document.getElementById('loginClock');
    const dt = document.getElementById('loginDate');
    if (clk) clk.innerHTML = formatTimeArabic(now.timeStr);
    if (dt) dt.textContent = getArabicDateLabel(now.dateStr);
    const heroClk = document.getElementById('heroClock');
    if (heroClk) heroClk.innerHTML = formatTimeArabic(now.timeStr);
  }
  setInterval(updateClock, 15000);

  // ====== TOP GLOBAL ACHIEVEMENT INDICATORS (Day-by-Day) ======
  function renderGlobalProgress() {
    const total = DATA.schools.length || 1;
    const dateStr = state.selectedDate;
    const today = getRiyadhDateStr();
    let absCount = 0;
    let closeCount = 0;
    DATA.schools.forEach((s) => {
      const r = getRecord(dateStr, s.id);
      if (r && r.absenceDone) absCount++;
      if (r && r.closeDone) closeCount++;
    });
    const absPct = Math.round((absCount / total) * 100);
    const closePct = Math.round((closeCount / total) * 100);

    const wk = getWeekForDate(dateStr);
    const wkText = wk ? (' • الأسبوع ' + wk.num + ' (' + wk.term + ')') : '';
    const dayTag = (dateStr === today) ? ' — إحصائيات اليوم' : ' — يوم محدد من السجل';

    document.getElementById('gpTotalSchools').textContent = String(DATA.schools.length);
    document.getElementById('gpDateLabel').textContent = getArabicDateLabel(dateStr) + wkText + dayTag;

    const dp = document.getElementById('gpDatePicker');
    if (dp) {
      dp.min = CALENDAR_MIN_DATE;
      dp.max = CALENDAR_MAX_DATE;
      if (dp.value !== dateStr) dp.value = dateStr;
    }

    const todayBtn = document.getElementById('gpTodayBtn');
    if (todayBtn) todayBtn.classList.toggle('hidden', dateStr === today);

    document.getElementById('gpAbsPct').textContent = absPct + '%';
    document.getElementById('gpAbsBar').style.width = absPct + '%';
    document.getElementById('gpAbsBarWrap').setAttribute('aria-valuenow', String(absPct));
    document.getElementById('gpAbsMeta').innerHTML =
      '<span class="num">' + absCount + '</span> من <span class="num">' + DATA.schools.length + '</span> مدرسة قامت بتثبيت الغياب';

    document.getElementById('gpClosePct').textContent = closePct + '%';
    document.getElementById('gpCloseBar').style.width = closePct + '%';
    document.getElementById('gpCloseBarWrap').setAttribute('aria-valuenow', String(closePct));
    document.getElementById('gpCloseMeta').innerHTML =
      '<span class="num">' + closeCount + '</span> من <span class="num">' + DATA.schools.length + '</span> مدرسة أغلقت اليوم الدراسي';
  }

  function setSelectedDate(newDate) {
    if (!newDate) return;
    state.selectedDate = newDate;
    renderApp();
  }

  // ====== PUBLIC APPRECIATION BOARD (Dr. Gharib) ======
  function renderPublicThanksBoard() {
    const sec = document.getElementById('publicThanksSection');
    if (!sec) return;
    const msgs = getThanksMessages();
    if (!msgs.length) {
      sec.classList.add('hidden');
      sec.innerHTML = '';
      return;
    }
    sec.classList.remove('hidden');
    sec.innerHTML =
      '<div class="thanks-board-header">' +
        '<div>' +
          '<h2 class="thanks-board-title">🏅 لوحة الشكر والتقدير للمدارس المنجزة</h2>' +
          '<p class="thanks-board-signer">' + TEAM_CHAIR_TITLE + ' — ' + TEAM_CHAIR_NAME + '</p>' +
        '</div>' +
        '<span class="status-badge badge-green num">' + msgs.length + ' رسالة</span>' +
      '</div>' +
      '<div class="thanks-list">' +
        msgs.slice(0, 5).map((m) => {
          const chips = (m.schools && m.schools.length)
            ? '<div class="thanks-school-chips">' + m.schools.map((sc) =>
                '<span class="thanks-school-chip">🏫 ' + escapeHtml(sc.name) + ' (<span class="num">' + escapeHtml(sc.id) + '</span>)</span>'
              ).join('') + '</div>'
            : '';
          return '<article class="thanks-card">' +
            '<div class="thanks-card-top">' +
              '<div class="thanks-card-title">' + escapeHtml(m.title || 'شكر وتقدير') + '</div>' +
              '<div class="thanks-card-date">' + escapeHtml(m.dateLabel || getArabicDateLabel(m.date || getRiyadhDateStr())) + '</div>' +
            '</div>' +
            '<p class="thanks-card-body">' + escapeHtml(m.text) + '</p>' +
            chips +
          '</article>';
        }).join('') +
      '</div>';
  }

  // ====== LOGIN & GLOBAL CONTROLS ======
  function loginAsPrincipal(school) {
    state.session = { role: 'principal', schoolId: school.id };
    state.lastSchoolId = school.id;
    state.principalWeekNum = getCurrentWeekNumber();
    saveState();
    const sugg = document.getElementById('schoolSuggestions');
    if (sugg) sugg.classList.add('hidden');
    renderApp();
    showToast('مرحبًا بك في صفحة ' + school.name);
  }

  function renderLastSchoolQuick() {
    const box = document.getElementById('lastSchoolQuick');
    if (!box) return;
    if (!state.lastSchoolId) {
      box.classList.add('hidden');
      return;
    }
    const sc = schoolById.get(state.lastSchoolId.toUpperCase());
    if (!sc) {
      box.classList.add('hidden');
      return;
    }
    box.classList.remove('hidden');
    box.innerHTML =
      '<div>' +
        '<div style="font-size:0.92rem;color:var(--green-text);font-weight:700;">الدخول السريع لمدرستك المحفوظة</div>' +
        '<div style="font-weight:700;color:var(--navy-950);font-size:1.06rem;">' + escapeHtml(sc.name) + ' (<span class="num">' + escapeHtml(sc.id) + '</span>)</div>' +
      '</div>' +
      '<button type="button" id="btnResumeLastSchool" class="btn btn-green btn-sm">دخول مباشر</button>';
    document.getElementById('btnResumeLastSchool').addEventListener('click', () => loginAsPrincipal(sc));
  }

  function searchSchoolsInstant(rawQuery) {
    const q = normalizeDigits(rawQuery).toLowerCase();
    if (!q) return [];
    const exactId = [], startsId = [], containsId = [], nameMatches = [];
    for (let i = 0; i < DATA.schools.length; i++) {
      const s = DATA.schools[i];
      const idLow = s.id.toLowerCase();
      const nameLow = s.name.toLowerCase();
      if (idLow === q) exactId.push(s);
      else if (idLow.startsWith(q)) startsId.push(s);
      else if (idLow.includes(q)) containsId.push(s);
      else if (nameLow.includes(q)) nameMatches.push(s);
    }
    return exactId.concat(startsId, containsId, nameMatches).slice(0, 8);
  }

  function initGlobalAndLoginHandlers() {
    // Top day navigation bar
    document.getElementById('gpRefreshBtn').addEventListener('click', () => syncFromCloud(false));
    document.getElementById('gpPrevDayBtn').addEventListener('click', () => {
      setSelectedDate(getAdjacentSchoolDay(state.selectedDate, -1));
    });
    document.getElementById('gpNextDayBtn').addEventListener('click', () => {
      setSelectedDate(getAdjacentSchoolDay(state.selectedDate, 1));
    });
    document.getElementById('gpTodayBtn').addEventListener('click', () => {
      setSelectedDate(getRiyadhDateStr());
    });
    document.getElementById('gpDatePicker').addEventListener('change', (e) => {
      if (e.target.value) setSelectedDate(e.target.value);
    });

    // Populate member dropdown
    const mSel = document.getElementById('memberSelect');
    mSel.innerHTML =
      '<option value="">— اختر اسم عضو الفريق التنفيذي —</option>' +
      '<option value="__ALL__">جميع أعضاء الفريق (عرض عام للقطاع)</option>' +
      DATA.members.map((m) =>
        '<option value="' + escapeHtml(m.code) + '">' + escapeHtml(m.name) + ' (' + m.schoolCount + ' مدرسة)</option>'
      ).join('');

    // Principal instant suggestions
    const scInput = document.getElementById('schoolCodeInput');
    const suggBox = document.getElementById('schoolSuggestions');

    function renderSuggestions(val) {
      const matches = searchSchoolsInstant(val);
      if (!matches.length) {
        suggBox.classList.add('hidden');
        suggBox.innerHTML = '';
        return;
      }
      suggBox.innerHTML = matches.map((s) =>
        '<button type="button" class="suggestion-item" data-school-pick="' + escapeHtml(s.id) + '">' +
          '<div>' +
            '<div class="suggestion-name">' + escapeHtml(s.name) + '</div>' +
            '<div class="suggestion-meta">' + escapeHtml(s.stage) + ' • ' + escapeHtml(s.gender) + ' • ' + escapeHtml(s.member) + '</div>' +
          '</div>' +
          '<span class="suggestion-id">' + escapeHtml(s.id) + '</span>' +
        '</button>'
      ).join('');
      suggBox.classList.remove('hidden');
      suggBox.querySelectorAll('[data-school-pick]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const picked = schoolById.get(btn.dataset.schoolPick.toUpperCase());
          if (picked) loginAsPrincipal(picked);
        });
      });
    }

    scInput.addEventListener('input', (e) => { hideLoginError(); renderSuggestions(e.target.value); });
    scInput.addEventListener('focus', (e) => { if (e.target.value.trim()) renderSuggestions(e.target.value); });
    document.addEventListener('click', (e) => {
      if (!e.target.closest('.search-wrap')) suggBox.classList.add('hidden');
    });

    // Role tab switching
    document.querySelectorAll('.role-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        const role = btn.dataset.role;
        document.querySelectorAll('.role-tab').forEach((b) => b.classList.toggle('active', b === btn));
        document.getElementById('formPrincipal').classList.toggle('hidden', role !== 'principal');
        document.getElementById('formMember').classList.toggle('hidden', role !== 'member');
        document.getElementById('formSectorChief').classList.toggle('hidden', role !== 'sector_chief');
        document.getElementById('formTeamChair').classList.toggle('hidden', role !== 'team_chair');
        hideLoginError();
      });
    });

    // Principal submit
    document.getElementById('formPrincipal').addEventListener('submit', (e) => {
      e.preventDefault();
      const raw = normalizeDigits(scInput.value).toUpperCase();
      const exact = schoolById.get(raw);
      if (exact) { loginAsPrincipal(exact); return; }
      const matches = searchSchoolsInstant(raw);
      if (matches.length === 1) { loginAsPrincipal(matches[0]); return; }
      if (matches.length > 1) {
        renderSuggestions(raw);
        showLoginError('توجد أكثر من مدرسة مطابقة — اختر مدرستك مباشرة من قائمة الاقتراحات أدناه.');
        return;
      }
      showLoginError('لم يتم العثور على مدرسة بهذا الرقم الوزاري أو الاسم. تأكد وحاول مجددًا.');
    });

    // Member submit (Unified code 1448)
    document.getElementById('formMember').addEventListener('submit', (e) => {
      e.preventDefault();
      const pin = normalizeDigits(document.getElementById('memberPinInput').value).toUpperCase();
      const expected = String(state.settings.memberCode || '1448').toUpperCase();
      if (pin !== expected) {
        showLoginError('رمز دخول أعضاء الفريق التنفيذي غير صحيح.');
        return;
      }
      const selected = document.getElementById('memberSelect').value;
      if (!selected) {
        showLoginError('يرجى اختيار اسمك من قائمة أعضاء الفريق التنفيذي.');
        return;
      }
      if (selected === '__ALL__') {
        state.session = { role: 'member', memberCode: '__ALL__', memberName: 'عرض عام للفريق' };
        state.memberFilter = 'all';
      } else {
        const m = memberByCode.get(selected.toUpperCase());
        if (!m) { showLoginError('العضو المختار غير موجود.'); return; }
        state.session = { role: 'member', memberCode: m.code, memberName: m.name };
        state.memberFilter = 'mine';
      }
      state.activeTab = 'dashboard';
      state.statusFilter = 'all';
      state.searchQuery = '';
      state.reportScope = 'all';
      document.getElementById('memberPinInput').value = '';
      saveState();
      renderApp();
      showToast('مرحبًا بك في لوحة عضو الفريق التنفيذي');
    });

    // Sector Chief submit (رئيس النطاق)
    document.getElementById('formSectorChief').addEventListener('submit', (e) => {
      e.preventDefault();
      const name = document.getElementById('sectorChiefSelect').value;
      const code = normalizeDigits(document.getElementById('sectorChiefCodeInput').value).toUpperCase();
      const expected = String(state.settings.sectorChiefCode || 'NTQ1448').toUpperCase();
      if (!name) { showLoginError('يرجى اختيار اسم رئيس النطاق.'); return; }
      if (code !== expected) { showLoginError('رمز دخول رئيس النطاق غير صحيح.'); return; }
      state.session = { role: 'sector_chief', name: name };
      state.activeTab = 'dashboard';
      state.statusFilter = 'all';
      state.searchQuery = '';
      state.reportScope = 'all';
      document.getElementById('sectorChiefCodeInput').value = '';
      saveState();
      renderApp();
      showToast('مرحبًا برئيس النطاق: ' + name);
    });

    // Team Chair submit (د. غريب العضياني)
    document.getElementById('formTeamChair').addEventListener('submit', (e) => {
      e.preventDefault();
      const code = normalizeDigits(document.getElementById('teamChairCodeInput').value).toUpperCase();
      const expected = String(state.settings.teamChairCode || 'GH1448').toUpperCase();
      if (code !== expected) { showLoginError('رمز دخول رئيس الفريق التنفيذي غير صحيح.'); return; }
      state.session = { role: 'team_chair', name: TEAM_CHAIR_NAME };
      state.activeTab = 'thanks';
      state.statusFilter = 'all';
      state.searchQuery = '';
      state.reportScope = 'all';
      document.getElementById('teamChairCodeInput').value = '';
      saveState();
      renderApp();
      showToast('مرحبًا بسعادة ' + TEAM_CHAIR_NAME);
    });

    // Admin Modal (Abdullah only)
    const adminModal = document.getElementById('adminModal');
    const adminErr = document.getElementById('adminLoginError');
    document.getElementById('adminLoginOpenBtn').addEventListener('click', () => {
      if (state.session && state.session.role === 'admin') {
        state.activeTab = 'settings';
        renderApp();
        return;
      }
      adminErr.classList.add('hidden');
      document.getElementById('adminCodeInput').value = '';
      adminModal.classList.remove('hidden');
      document.getElementById('adminCodeInput').focus();
    });
    document.getElementById('adminModalCancel').addEventListener('click', () => adminModal.classList.add('hidden'));
    adminModal.addEventListener('click', (e) => { if (e.target.id === 'adminModal') adminModal.classList.add('hidden'); });
    document.getElementById('formAdminLogin').addEventListener('submit', (e) => {
      e.preventDefault();
      const code = normalizeDigits(document.getElementById('adminCodeInput').value).toUpperCase();
      const expected = String(state.settings.adminCode || 'AKO-1448').toUpperCase();
      if (code !== expected) {
        adminErr.textContent = 'رمز مسؤول المنصة غير صحيح.';
        adminErr.classList.remove('hidden');
        return;
      }
      adminModal.classList.add('hidden');
      state.session = { role: 'admin', name: 'عبدالله خالد العتيبي' };
      state.activeTab = 'settings';
      state.statusFilter = 'all';
      state.searchQuery = '';
      saveState();
      renderApp();
      showToast('مرحبًا بك في إدارة المنصة والإعدادات');
    });

    // Logout
    document.getElementById('logoutBtn').addEventListener('click', () => {
      state.session = null;
      saveState();
      renderApp();
      showToast('تم تسجيل الخروج');
    });

    // Phone modal
    document.getElementById('phoneModalCancel').addEventListener('click', closePhoneModal);
    document.getElementById('phoneModal').addEventListener('click', (e) => {
      if (e.target.id === 'phoneModal') closePhoneModal();
    });
    document.getElementById('phoneModalSave').addEventListener('click', async () => {
      const sid = state.editingPhoneSchoolId;
      if (!sid) return;
      const phone = normalizeDigits(document.getElementById('phoneModalInput').value);
      if (phone) state.phones[sid] = phone;
      else delete state.phones[sid];
      saveState();
      closePhoneModal();
      renderApp();
      showToast('تم حفظ رقم الجوال');
      await postToCloud({ action: 'savePhone', schoolId: sid, phone: phone });
    });
  }

  function showLoginError(msg) {
    const el = document.getElementById('loginError');
    el.textContent = msg;
    el.classList.remove('hidden');
  }

  function hideLoginError() {
    document.getElementById('loginError').classList.add('hidden');
  }

  function openPhoneModal(schoolId) {
    const school = schoolById.get(schoolId.toUpperCase());
    if (!school) return;
    state.editingPhoneSchoolId = school.id;
    document.getElementById('phoneModalSchool').textContent = school.name + ' (' + school.id + ')';
    document.getElementById('phoneModalInput').value = state.phones[school.id] || '';
    document.getElementById('phoneModal').classList.remove('hidden');
    document.getElementById('phoneModalInput').focus();
  }

  function closePhoneModal() {
    state.editingPhoneSchoolId = null;
    document.getElementById('phoneModal').classList.add('hidden');
  }

  // ====== MAIN RENDER ROUTER ======
  function renderApp() {
    updateClock();
    renderGlobalProgress();
    renderPublicThanksBoard();

    const vLogin = document.getElementById('viewLogin');
    const vPrincipal = document.getElementById('viewPrincipal');
    const vWorkspace = document.getElementById('viewWorkspace');
    const logoutBtn = document.getElementById('logoutBtn');
    const adminBtn = document.getElementById('adminLoginOpenBtn');

    if (!state.session) {
      vLogin.classList.remove('hidden');
      vPrincipal.classList.add('hidden');
      vWorkspace.classList.add('hidden');
      logoutBtn.classList.add('hidden');
      adminBtn.classList.remove('hidden');
      renderLastSchoolQuick();
      return;
    }

    vLogin.classList.add('hidden');
    logoutBtn.classList.remove('hidden');
    adminBtn.classList.toggle('hidden', state.session.role === 'admin');

    if (state.session.role === 'principal') {
      vPrincipal.classList.remove('hidden');
      vWorkspace.classList.add('hidden');
      renderPrincipalView();
    } else {
      vPrincipal.classList.add('hidden');
      vWorkspace.classList.remove('hidden');
      renderWorkspaceView();
    }
  }

  // ====== 1) PRINCIPAL VIEW (Today's Entry + 21-Week MOE Riyadh Log) ======
  function renderPrincipalView() {
    const school = schoolById.get(String(state.session.schoolId || '').toUpperCase());
    if (!school) { state.session = null; saveState(); renderApp(); return; }

    const today = getRiyadhDateStr();
    const st = computeSchoolStatus(school.id, today);
    const rec = st.rec || { absenceDone: false, absentCount: 0, absenceTime: '', closeDone: false, closeTime: '', notes: '' };
    const badgeCls = st.color === 'green' ? 'badge-green' : (st.color === 'yellow' ? 'badge-yellow' : 'badge-red');

    // Compute 21-week overall summary for this school
    let semAbs = 0, semClose = 0, semFull = 0, semTotalAbsent = 0;
    const elapsedDays = ALL_SCHOOL_DAYS.filter((d) => d <= today);
    const denomDays = Math.max(elapsedDays.length, 1);
    ALL_SCHOOL_DAYS.forEach((d) => {
      const r = getRecord(d, school.id);
      if (r && r.absenceDone) { semAbs++; semTotalAbsent += Number(r.absentCount || 0); }
      if (r && r.closeDone) semClose++;
      if (r && r.absenceDone && r.closeDone) semFull++;
    });

    const selectedWeek = CALENDAR_WEEKS.find((w) => w.num === state.principalWeekNum) || CALENDAR_WEEKS[0];
    const weekOptions = CALENDAR_WEEKS.map((w) =>
      '<option value="' + w.num + '" ' + (w.num === selectedWeek.num ? 'selected' : '') + '>' +
        'الأسبوع ' + w.num + ' — ' + w.term + ' (' + formatShortDate(w.start) + ' إلى ' + formatShortDate(w.end) + ')' +
      '</option>'
    ).join('');

    const weekRows = selectedWeek.days.map((d) => {
      const r = getRecord(d, school.id);
      const s = computeSchoolStatus(school.id, d);
      const b = s.color === 'green' ? 'badge-green' : (s.color === 'yellow' ? 'badge-yellow' : 'badge-red');
      const isFuture = d > today;
      return '<tr>' +
        '<td class="text-right">' + escapeHtml(getShortDayName(d)) + ' <span class="num" style="font-size:0.9rem;color:var(--text-muted);">(' + d + ')</span></td>' +
        '<td>' + (r && r.absenceDone ? '✅ ' + formatTimeArabic(r.absenceTime) : (isFuture ? '—' : '❌')) + '</td>' +
        '<td class="num">' + (r && r.absenceDone ? Number(r.absentCount || 0) : '—') + '</td>' +
        '<td>' + (r && r.closeDone ? '✅ ' + formatTimeArabic(r.closeTime) : (isFuture ? '—' : '❌')) + '</td>' +
        '<td>' + (isFuture ? '<span style="color:var(--text-muted);font-weight:700;">قادم</span>' : '<span class="status-badge ' + b + '">' + s.label + '</span>') + '</td>' +
      '</tr>';
    }).join('');

    const el = document.getElementById('viewPrincipal');
    el.innerHTML =
      '<div class="hero-card">' +
        '<div class="hero-top">' +
          '<div>' +
            '<h2 class="hero-title">' + escapeHtml(school.name) + '</h2>' +
            '<p class="hero-sub">الرقم الوزاري: <strong class="num">' + escapeHtml(school.id) + '</strong> &nbsp;|&nbsp; ' +
              escapeHtml(school.stage) + ' (' + escapeHtml(school.gender) + ') &nbsp;|&nbsp; عضو الفريق: ' + escapeHtml(school.member) + '</p>' +
          '</div>' +
          '<div class="clock-box">' +
            '<div class="clock-time" id="heroClock">' + formatTimeArabic(getRiyadhParts().timeStr) + '</div>' +
            '<div class="clock-date">' + getArabicDateLabel(today) + '</div>' +
          '</div>' +
        '</div>' +
      '</div>' +

      '<div class="glass-card" style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px;">' +
        '<div style="font-size:1.05rem;"><strong>حالة المدرسة اليوم:</strong> <span class="status-badge ' + badgeCls + '">' + st.label + '</span></div>' +
        '<button type="button" id="btnPrincipalSwitch" class="btn btn-outline btn-sm">تغيير المدرسة</button>' +
      '</div>' +

      '<div class="action-panels">' +
        '<div class="action-card ' + (rec.absenceDone ? 'done' : '') + '">' +
          '<h3>1️⃣ تثبيت الغياب اليومي</h3>' +
          '<span class="deadline-tag">الموعد المستهدف: قبل ' + formatTimeArabic(state.settings.absenceDeadline) + '</span>' +
          '<div class="form-group">' +
            '<label class="form-label" for="absentCountInput">عدد الطلاب / الطالبات الغائبين اليوم</label>' +
            '<input id="absentCountInput" class="form-input num" type="number" inputmode="numeric" min="0" value="' + Number(rec.absentCount || 0) + '">' +
          '</div>' +
          '<div class="form-group">' +
            '<label class="form-label" for="principalNotesInput">ملاحظات (اختياري)</label>' +
            '<input id="principalNotesInput" class="form-input" type="text" placeholder="مثال: تعطل مؤقت في نظام نور أو لا يوجد غياب" value="' + escapeHtml(rec.notes || '') + '">' +
          '</div>' +
          '<button type="button" id="btnConfirmAbsence" class="btn btn-green btn-block">' +
            (rec.absenceDone ? '✅ تحديث تثبيت الغياب (' + formatTimeArabic(rec.absenceTime) + ')' : '✅ تأكيد تثبيت الغياب الآن') +
          '</button>' +
        '</div>' +

        '<div class="action-card ' + (rec.closeDone ? 'done' : '') + '">' +
          '<h3>2️⃣ إغلاق اليوم الدراسي</h3>' +
          '<span class="deadline-tag">الموعد المستهدف: قبل ' + formatTimeArabic(state.settings.closeDeadline) + '</span>' +
          '<p style="color:var(--text-muted);font-size:1rem;font-weight:500;line-height:1.7;margin:0 0 18px;">' +
            'بعد التأكد من رصد جميع الحصص وتثبيت الغياب في نظام نور ومنصة مدرستي، اضغط الزر أدناه لتوثيق إغلاق اليوم الدراسي.' +
          '</p>' +
          '<button type="button" id="btnCloseDay" class="btn btn-primary btn-block">' +
            (rec.closeDone ? '🔒 تم إغلاق اليوم (' + formatTimeArabic(rec.closeTime) + ') — إعادة التحديث' : '🔒 تأكيد إغلاق اليوم الدراسي') +
          '</button>' +
        '</div>' +
      '</div>' +

      '<div class="glass-card">' +
        '<h3 class="section-title">' +
          '<span>📅 سجل المدرسة — التقويم الدراسي (21 أسبوعًا)</span>' +
          '<span class="status-badge badge-green num">التزام مكتمل: ' + semFull + ' يوم</span>' +
        '</h3>' +
        '<div class="kpi-grid">' +
          '<div class="kpi-card kpi-gold"><div class="kpi-value num">21</div><div class="kpi-label">إجمالي الأسابيع الدراسية</div></div>' +
          '<div class="kpi-card kpi-green"><div class="kpi-value num">' + semAbs + '</div><div class="kpi-label">أيام تثبيت الغياب</div></div>' +
          '<div class="kpi-card kpi-green"><div class="kpi-value num">' + semClose + '</div><div class="kpi-label">أيام إغلاق اليوم</div></div>' +
          '<div class="kpi-card"><div class="kpi-value num">' + Math.round(((semAbs + semClose) / (denomDays * 2)) * 100) + '%</div><div class="kpi-label">نسبة الالتزام حتى اليوم</div></div>' +
        '</div>' +
        '<div class="form-group">' +
          '<label class="form-label" for="principalWeekSelect">اختر الأسبوع الدراسي (حسب تقويم وزارة التعليم — تعليم الرياض 1448–1449هـ)</label>' +
          '<select id="principalWeekSelect" class="form-select">' + weekOptions + '</select>' +
        '</div>' +
        (selectedWeek.note ? '<div class="cal-note">ℹ️ ' + escapeHtml(selectedWeek.note) + '</div>' : '') +
        '<div class="table-wrap">' +
          '<table class="data-table">' +
            '<thead><tr><th>اليوم والتاريخ</th><th>تثبيت الغياب</th><th>عدد الغائبين</th><th>إغلاق اليوم</th><th>الحالة</th></tr></thead>' +
            '<tbody>' + weekRows + '</tbody>' +
          '</table>' +
        '</div>' +
      '</div>';

    document.getElementById('btnPrincipalSwitch').addEventListener('click', () => {
      state.session = null;
      saveState();
      renderApp();
    });

    document.getElementById('principalWeekSelect').addEventListener('change', (e) => {
      state.principalWeekNum = parseInt(e.target.value, 10) || 1;
      renderPrincipalView();
    });

    const countInput = document.getElementById('absentCountInput');
    document.getElementById('btnConfirmAbsence').addEventListener('click', async () => {
      const now = getRiyadhParts();
      const count = Math.max(0, parseInt(normalizeDigits(countInput.value), 10) || 0);
      const notes = document.getElementById('principalNotesInput').value.trim();
      if (!state.records[today]) state.records[today] = {};
      const existing = state.records[today][school.id] || {};
      const updated = {
        absenceDone: true,
        absentCount: count,
        absenceTime: now.timeStr,
        closeDone: !!existing.closeDone,
        closeTime: existing.closeTime || '',
        notes: notes,
        updatedAt: now.dateStr + ' ' + now.fullTimeStr
      };
      state.records[today][school.id] = updated;
      saveState();
      renderApp();
      showToast('تم حفظ تثبيت الغياب بنجاح');
      await postToCloud({
        action: 'saveRecord',
        date: today,
        schoolId: school.id,
        schoolName: school.name,
        memberCode: school.memberCode,
        record: Object.assign({}, updated, {
          absenceTime: updated.absenceTime ? ("'" + updated.absenceTime) : '',
          closeTime: updated.closeTime ? ("'" + updated.closeTime) : ''
        })
      });
    });

    document.getElementById('btnCloseDay').addEventListener('click', async () => {
      const now = getRiyadhParts();
      const count = Math.max(0, parseInt(normalizeDigits(countInput.value), 10) || 0);
      const notes = document.getElementById('principalNotesInput').value.trim();
      if (!state.records[today]) state.records[today] = {};
      const existing = state.records[today][school.id] || {};
      const updated = {
        absenceDone: true,
        absentCount: existing.absenceDone ? Number(existing.absentCount || 0) : count,
        absenceTime: existing.absenceTime || now.timeStr,
        closeDone: true,
        closeTime: now.timeStr,
        notes: notes || existing.notes || '',
        updatedAt: now.dateStr + ' ' + now.fullTimeStr
      };
      state.records[today][school.id] = updated;
      saveState();
      renderApp();
      showToast('تم إغلاق اليوم الدراسي بنجاح');
      await postToCloud({
        action: 'saveRecord',
        date: today,
        schoolId: school.id,
        schoolName: school.name,
        memberCode: school.memberCode,
        record: Object.assign({}, updated, {
          absenceTime: updated.absenceTime ? ("'" + updated.absenceTime) : '',
          closeTime: updated.closeTime ? ("'" + updated.closeTime) : ''
        })
      });
    });
  }

  // ====== 2) WORKSPACE SHELL (Member / Sector Chief / Team Chair / Admin) ======
  function getOwnSchools() {
    if (state.session && state.session.role === 'member' && state.session.memberCode !== '__ALL__') {
      return schoolsByMember.get(state.session.memberCode.toUpperCase()) || [];
    }
    return DATA.schools;
  }

  function getScopeTitle() {
    const r = state.session.role;
    if (r === 'member') {
      if (state.session.memberCode === '__ALL__') return 'لوحة أعضاء الفريق التنفيذي — عرض جميع الأعضاء والمدارس';
      const m = memberByCode.get(state.session.memberCode.toUpperCase());
      return m ? ('لوحة عضو الفريق: ' + m.name) : 'لوحة عضو الفريق';
    }
    if (r === 'sector_chief') return 'لوحة رئيس النطاق: ' + (state.session.name || '');
    if (r === 'team_chair') return TEAM_CHAIR_TITLE + ' — ' + TEAM_CHAIR_NAME;
    if (r === 'admin') return 'إدارة منصة رصد — عبدالله خالد العتيبي';
    return 'منصة رصد';
  }

  function renderWorkspaceView() {
    const role = state.session.role;
    const isAdmin = role === 'admin';
    const isChair = role === 'team_chair';
    const isMember = role === 'member';
    const ownSchools = getOwnSchools();
    const today = getRiyadhDateStr();

    // Enforce settings access ONLY for Admin
    if (state.activeTab === 'settings' && !isAdmin) state.activeTab = 'dashboard';
    if (state.activeTab === 'thanks' && !isChair) state.activeTab = 'dashboard';

    document.getElementById('workspaceHero').innerHTML =
      '<div class="hero-card">' +
        '<div class="hero-top">' +
          '<div>' +
            '<h2 class="hero-title">' + escapeHtml(getScopeTitle()) + '</h2>' +
            '<p class="hero-sub">' +
              (isMember && state.session.memberCode !== '__ALL__'
                ? ('مدارسك: <span class="num">' + ownSchools.length + '</span> • القطاع: <span class="num">' + DATA.members.length + '</span> عضوًا / <span class="num">' + DATA.schools.length + '</span> مدرسة &nbsp;|&nbsp; ')
                : ('إجمالي <span class="num">' + DATA.members.length + '</span> عضوًا و <span class="num">' + DATA.schools.length + '</span> مدرسة &nbsp;|&nbsp; ')) +
              'التثبيت: ' + formatTimeArabic(state.settings.absenceDeadline) + ' &nbsp;|&nbsp; الإغلاق: ' + formatTimeArabic(state.settings.closeDeadline) +
            '</p>' +
          '</div>' +
          '<div class="clock-box">' +
            '<div class="clock-time" id="heroClock">' + formatTimeArabic(getRiyadhParts().timeStr) + '</div>' +
            '<div class="clock-date">' + getArabicDateLabel(today) + '</div>' +
          '</div>' +
        '</div>' +
      '</div>';

    const tabs = [];
    if (isChair) tabs.push({ id: 'thanks', label: '🏅 شكر وتقدير للمدارس المنجزة' });
    if (isAdmin) tabs.push({ id: 'settings', label: '⚙️ الإعدادات والربط السحابي' });
    tabs.push({ id: 'dashboard', label: isMember ? '📋 المتابعة اليومية' : '🛡️ متابعة القطاع اليومية' });
    tabs.push({ id: 'reports', label: '🏆 التقارير (21 أسبوعًا) ولوحة الشرف' });

    if (!tabs.some((t) => t.id === state.activeTab)) state.activeTab = tabs[0].id;

    document.getElementById('workspaceTabs').innerHTML = tabs.map((t) =>
      '<button type="button" class="nav-tab ' + (state.activeTab === t.id ? 'active' : '') + '" data-tab="' + t.id + '">' + t.label + '</button>'
    ).join('');

    document.querySelectorAll('#workspaceTabs .nav-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.activeTab = btn.dataset.tab;
        renderWorkspaceView();
      });
    });

    const body = document.getElementById('workspaceBody');
    if (state.activeTab === 'thanks' && isChair) {
      renderTeamChairThanksView(body);
    } else if (state.activeTab === 'settings' && isAdmin) {
      renderSettingsView(body);
    } else if (state.activeTab === 'reports') {
      renderReportsView(body);
    } else {
      if (isMember) renderMemberDashboard(body);
      else renderSectorDashboard(body);
    }
  }

  function summarizeSchools(schools, dateStr) {
    let green = 0, yellow = 0, red = 0, absDone = 0, closeDone = 0, absentTotal = 0;
    const items = schools.map((s) => {
      const st = computeSchoolStatus(s.id, dateStr);
      if (st.color === 'green') green++;
      else if (st.color === 'yellow') yellow++;
      else red++;
      if (st.rec && st.rec.absenceDone) { absDone++; absentTotal += Number(st.rec.absentCount || 0); }
      if (st.rec && st.rec.closeDone) closeDone++;
      return { school: s, status: st };
    });
    const pct = schools.length ? Math.round(((green + yellow * 0.5) / schools.length) * 100) : 0;
    return { total: schools.length, green, yellow, red, absDone, closeDone, absentTotal, pct, items };
  }

  function computeMembersDailyRanking(dateStr) {
    return DATA.members.map((m) => {
      const mschools = schoolsByMember.get(m.code.toUpperCase()) || [];
      return { member: m, sum: summarizeSchools(mschools, dateStr) };
    }).sort((a, b) => b.sum.pct - a.sum.pct || b.sum.green - a.sum.green || a.member.name.localeCompare(b.member.name, 'ar'));
  }

  function renderSchoolCardHtml(item, dateStr, showMemberName) {
    const s = item.school;
    const st = item.status;
    const rec = st.rec;
    const badgeCls = st.color === 'green' ? 'badge-green' : (st.color === 'yellow' ? 'badge-yellow' : 'badge-red');
    const waUrl = buildWhatsAppUrl(s, dateStr);
    const phone = state.phones[s.id] || '';
    return '<div class="school-card status-' + st.color + '">' +
      '<div class="school-head">' +
        '<div>' +
          '<h4 class="school-name">' + escapeHtml(s.name) + '</h4>' +
          '<div class="school-meta">' +
            '<span class="num">' + escapeHtml(s.id) + '</span> • ' + escapeHtml(s.stage) + ' • ' + escapeHtml(s.gender) +
            (showMemberName ? (' • ' + escapeHtml(s.member)) : '') +
          '</div>' +
        '</div>' +
        '<span class="status-badge ' + badgeCls + '">' + st.label + '</span>' +
      '</div>' +
      '<div class="school-times">' +
        '<div><span>تثبيت الغياب</span><strong>' + (rec && rec.absenceDone ? ('✅ ' + formatTimeArabic(rec.absenceTime) + ' (<span class="num">' + Number(rec.absentCount || 0) + '</span>)') : '❌ لم يُثبّت') + '</strong></div>' +
        '<div><span>إغلاق اليوم</span><strong>' + (rec && rec.closeDone ? ('🔒 ' + formatTimeArabic(rec.closeTime)) : '❌ لم يُغلق') + '</strong></div>' +
      '</div>' +
      (rec && rec.notes ? '<div style="font-size:0.94rem;color:var(--navy-900);background:#edf5ff;padding:8px 10px;border-radius:8px;font-weight:700;">📝 ' + escapeHtml(rec.notes) + '</div>' : '') +
      '<div class="school-actions">' +
        '<a class="btn btn-wa btn-sm" style="flex:1;" href="' + waUrl + '" target="_blank" rel="noopener">💬 تذكير واتساب</a>' +
        '<button type="button" class="btn btn-outline btn-sm btn-edit-phone" data-school-id="' + escapeHtml(s.id) + '">' + (phone ? '📞 تعديل الرقم' : '📞 إضافة رقم') + '</button>' +
      '</div>' +
    '</div>';
  }

  // ====== MEMBER DASHBOARD ======
  function renderMemberDashboard(container) {
    const dateStr = state.selectedDate;
    const isAllMode = state.session.memberCode === '__ALL__';
    const ownCode = isAllMode ? '' : state.session.memberCode.toUpperCase();
    const ownSchools = getOwnSchools();

    let scopeSchools = ownSchools;
    let scopeLabel = isAllMode ? 'جميع أعضاء الفريق (405 مدرسة)' : ('مدارسي (' + ownSchools.length + ' مدرسة)');
    if (state.memberFilter === 'all' || isAllMode) {
      scopeSchools = DATA.schools;
      scopeLabel = 'جميع أعضاء الفريق (' + DATA.schools.length + ' مدرسة)';
    } else if (state.memberFilter !== 'mine') {
      const m = memberByCode.get(state.memberFilter.toUpperCase());
      if (m) {
        scopeSchools = schoolsByMember.get(m.code.toUpperCase()) || [];
        scopeLabel = 'مدارس أ. ' + m.name + ' (' + scopeSchools.length + ' مدرسة)';
      }
    }

    const sum = summarizeSchools(scopeSchools, dateStr);
    const allRanking = computeMembersDailyRanking(dateStr);

    const q = normalizeDigits(state.searchQuery).toLowerCase();
    const filtered = sum.items.filter((x) => {
      if (state.statusFilter !== 'all' && x.status.color !== state.statusFilter) return false;
      if (state.genderFilter !== 'all' && x.school.gender !== state.genderFilter) return false;
      if (state.stageFilter !== 'all' && x.school.stage !== state.stageFilter) return false;
      if (q && !(x.school.id + ' ' + x.school.name + ' ' + x.school.member).toLowerCase().includes(q)) return false;
      return true;
    });

    const memberOptions =
      (!isAllMode ? '<option value="mine" ' + (state.memberFilter === 'mine' ? 'selected' : '') + '>مدارسي فقط (' + ownSchools.length + ' مدرسة)</option>' : '') +
      '<option value="all" ' + ((state.memberFilter === 'all' || isAllMode) ? 'selected' : '') + '>جميع الأعضاء (' + DATA.schools.length + ' مدرسة)</option>' +
      DATA.members.map((m) =>
        '<option value="' + escapeHtml(m.code) + '" ' + (state.memberFilter === m.code ? 'selected' : '') + '>' +
          escapeHtml(m.name) + ' (' + m.schoolCount + ' مدرسة)' +
        '</option>'
      ).join('');

    const rankingRows = allRanking.map((r, idx) => {
      const isMe = ownCode && r.member.code.toUpperCase() === ownCode;
      return '<tr class="' + (isMe ? 'member-own-row' : '') + '">' +
        '<td class="num">' + (idx + 1) + '</td>' +
        '<td class="text-right">' + escapeHtml(r.member.name) + (isMe ? ' ⭐' : '') + '</td>' +
        '<td class="num">' + r.sum.total + '</td>' +
        '<td class="num" style="color:var(--green-text);font-weight:800;">' + r.sum.green + '</td>' +
        '<td class="num" style="color:var(--yellow-text);font-weight:800;">' + r.sum.yellow + '</td>' +
        '<td class="num" style="color:var(--red-text);font-weight:800;">' + r.sum.red + '</td>' +
        '<td><strong class="num">' + r.sum.pct + '%</strong></td>' +
        '<td><button type="button" class="btn btn-outline btn-sm" data-pick-member="' + escapeHtml(r.member.code) + '">عرض</button></td>' +
      '</tr>';
    }).join('');

    const showMemberOnCard = (state.memberFilter === 'all' || isAllMode);

    container.innerHTML =
      '<div class="glass-card">' +
        '<h3 class="section-title"><span>👥 نطاق العرض — ' + escapeHtml(scopeLabel) + '</span></h3>' +
        '<div class="filter-bar">' +
          '<select id="memberScopeSelect" class="form-select" style="flex:1;min-width:240px;">' + memberOptions + '</select>' +
          '<input id="searchSchoolInput" class="form-input" style="flex:1;min-width:210px;" type="search" placeholder="ابحث برقم المدرسة أو اسمها أو اسم العضو..." value="' + escapeHtml(state.searchQuery) + '">' +
        '</div>' +
        '<div class="filter-pills">' +
          '<button type="button" class="pill-btn ' + (state.statusFilter === 'all' ? 'active' : '') + '" data-filter="all">الكل (<span class="num">' + sum.total + '</span>)</button>' +
          '<button type="button" class="pill-btn ' + (state.statusFilter === 'green' ? 'active' : '') + '" data-filter="green">🟢 مكتمل (<span class="num">' + sum.green + '</span>)</button>' +
          '<button type="button" class="pill-btn ' + (state.statusFilter === 'yellow' ? 'active' : '') + '" data-filter="yellow">🟡 بانتظار الإغلاق (<span class="num">' + sum.yellow + '</span>)</button>' +
          '<button type="button" class="pill-btn ' + (state.statusFilter === 'red' ? 'active' : '') + '" data-filter="red">🔴 لم يُسجّل (<span class="num">' + sum.red + '</span>)</button>' +
        '</div>' +
      '</div>' +

      '<div class="kpi-grid">' +
        '<div class="kpi-card kpi-gold"><div class="kpi-value num">' + sum.pct + '%</div><div class="kpi-label">نسبة الالتزام (' + formatShortDate(dateStr) + ')</div></div>' +
        '<div class="kpi-card kpi-green"><div class="kpi-value num">' + sum.green + '</div><div class="kpi-label">مكتمل (تثبيت + إغلاق)</div></div>' +
        '<div class="kpi-card kpi-yellow"><div class="kpi-value num">' + sum.yellow + '</div><div class="kpi-label">ثبّت الغياب فقط</div></div>' +
        '<div class="kpi-card kpi-red"><div class="kpi-value num">' + sum.red + '</div><div class="kpi-label">لم يُسجّل بعد</div></div>' +
      '</div>' +

      '<div class="glass-card">' +
        '<details class="ranking-details">' +
          '<summary>' +
            '<span>🏆 ترتيب جميع أعضاء الفريق التنفيذي (' + DATA.members.length + ' عضوًا) — ' + formatShortDate(dateStr) + '</span>' +
            '<span class="btn btn-outline btn-sm">فتح / إغلاق الجدول</span>' +
          '</summary>' +
          '<div class="table-wrap" style="margin-top:12px;">' +
            '<table class="data-table">' +
              '<thead><tr><th>#</th><th>عضو الفريق</th><th>المدارس</th><th>🟢</th><th>🟡</th><th>🔴</th><th>النسبة</th><th>المدارس</th></tr></thead>' +
              '<tbody>' + rankingRows + '</tbody>' +
            '</table>' +
          '</div>' +
        '</details>' +
      '</div>' +

      '<div class="schools-grid">' +
        (filtered.length
          ? filtered.slice(0, 120).map((item) => renderSchoolCardHtml(item, dateStr, showMemberOnCard)).join('')
          : '<div class="glass-card" style="grid-column:1/-1;text-align:center;font-weight:700;">لا توجد مدارس مطابقة لخيارات البحث الحالية.</div>') +
      '</div>' +
      (filtered.length > 120 ? '<div class="cal-note" style="margin-top:14px;">تم عرض أول 120 مدرسة — استخدم خانة البحث أو اختر عضوًا محددًا للتضييق.</div>' : '');

    document.getElementById('memberScopeSelect').addEventListener('change', (e) => {
      state.memberFilter = e.target.value;
      renderMemberDashboard(container);
    });
    document.getElementById('searchSchoolInput').addEventListener('input', (e) => {
      state.searchQuery = e.target.value;
      renderMemberDashboard(container);
    });
    container.querySelectorAll('[data-pick-member]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.memberFilter = btn.dataset.pickMember;
        renderMemberDashboard(container);
        window.scrollTo({ top: 0, behavior: 'smooth' });
      });
    });
    bindDashboardCommonEvents(container);
  }

  // ====== SECTOR DASHBOARD (رئيس النطاق / رئيس الفريق / Admin) ======
  function renderSectorDashboard(container) {
    const dateStr = state.selectedDate;
    const sum = summarizeSchools(DATA.schools, dateStr);
    const ranking = computeMembersDailyRanking(dateStr);
    const q = normalizeDigits(state.searchQuery).toLowerCase();

    const memberAccordions = ranking.map((r, idx) => {
      const m = r.member;
      const ms = r.sum;
      const matchingItems = ms.items.filter((x) => {
        if (state.statusFilter !== 'all' && x.status.color !== state.statusFilter) return false;
        if (q && !(x.school.id + ' ' + x.school.name + ' ' + m.name).toLowerCase().includes(q)) return false;
        return true;
      });
      if (q && !matchingItems.length && !m.name.toLowerCase().includes(q)) return '';
      if (state.statusFilter !== 'all' && !matchingItems.length) return '';

      const expanded = state.expandedMembers.has(m.code) || !!q;
      return '<div class="member-row">' +
        '<button type="button" class="member-row-head" data-member-toggle="' + escapeHtml(m.code) + '">' +
          '<div>' +
            '<div style="font-size:1.08rem;font-weight:700;">' + (idx + 1) + '. ' + escapeHtml(m.name) + '</div>' +
            '<div style="font-size:0.94rem;color:var(--text-muted);font-weight:700;">' +
              'المدارس: <span class="num">' + ms.total + '</span> &nbsp;|&nbsp; 🟢 <span class="num">' + ms.green + '</span> &nbsp;|&nbsp; 🟡 <span class="num">' + ms.yellow + '</span> &nbsp;|&nbsp; 🔴 <span class="num">' + ms.red + '</span>' +
            '</div>' +
          '</div>' +
          '<div style="display:flex;align-items:center;gap:12px;">' +
            '<div class="progress-track"><div class="progress-fill" style="width:' + ms.pct + '%;"></div></div>' +
            '<strong class="num" style="font-size:1.1rem;min-width:48px;">' + ms.pct + '%</strong>' +
            '<span>' + (expanded ? '▲' : '▼') + '</span>' +
          '</div>' +
        '</button>' +
        (expanded ? '<div class="member-row-body"><div class="schools-grid" style="margin-top:12px;">' +
          matchingItems.map((item) => renderSchoolCardHtml(item, dateStr, false)).join('') +
        '</div></div>' : '') +
      '</div>';
    }).join('');

    container.innerHTML =
      '<div class="kpi-grid">' +
        '<div class="kpi-card kpi-gold"><div class="kpi-value num">' + sum.pct + '%</div><div class="kpi-label">إجمالي الالتزام (' + formatShortDate(dateStr) + ')</div></div>' +
        '<div class="kpi-card kpi-green"><div class="kpi-value num">' + sum.green + '</div><div class="kpi-label">مدارس مكتملة</div></div>' +
        '<div class="kpi-card kpi-yellow"><div class="kpi-value num">' + sum.yellow + '</div><div class="kpi-label">بانتظار الإغلاق</div></div>' +
        '<div class="kpi-card kpi-red"><div class="kpi-value num">' + sum.red + '</div><div class="kpi-label">لم تُسجّل بعد</div></div>' +
      '</div>' +

      '<div class="glass-card">' +
        '<div class="filter-bar">' +
          '<input id="sectorSearchInput" class="form-input" style="flex:1;min-width:220px;" type="search" placeholder="ابحث باسم العضو أو اسم المدرسة أو الرقم الوزاري..." value="' + escapeHtml(state.searchQuery) + '">' +
        '</div>' +
        '<div class="filter-pills">' +
          '<button type="button" class="pill-btn ' + (state.statusFilter === 'all' ? 'active' : '') + '" data-filter="all">الكل (<span class="num">' + sum.total + '</span>)</button>' +
          '<button type="button" class="pill-btn ' + (state.statusFilter === 'green' ? 'active' : '') + '" data-filter="green">🟢 مكتمل (<span class="num">' + sum.green + '</span>)</button>' +
          '<button type="button" class="pill-btn ' + (state.statusFilter === 'yellow' ? 'active' : '') + '" data-filter="yellow">🟡 بانتظار الإغلاق (<span class="num">' + sum.yellow + '</span>)</button>' +
          '<button type="button" class="pill-btn ' + (state.statusFilter === 'red' ? 'active' : '') + '" data-filter="red">🔴 لم يُسجّل (<span class="num">' + sum.red + '</span>)</button>' +
        '</div>' +
      '</div>' +

      '<div>' + (memberAccordions || '<div class="glass-card" style="text-align:center;font-weight:700;">لا توجد نتائج مطابقة.</div>') + '</div>';

    document.getElementById('sectorSearchInput').addEventListener('input', (e) => {
      state.searchQuery = e.target.value;
      renderSectorDashboard(container);
    });
    container.querySelectorAll('[data-member-toggle]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const code = btn.dataset.memberToggle;
        if (state.expandedMembers.has(code)) state.expandedMembers.delete(code);
        else state.expandedMembers.add(code);
        renderSectorDashboard(container);
      });
    });
    bindDashboardCommonEvents(container);
  }

  function bindDashboardCommonEvents(container) {
    container.querySelectorAll('[data-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.statusFilter = btn.dataset.filter;
        renderWorkspaceView();
      });
    });
    container.querySelectorAll('.btn-edit-phone').forEach((btn) => {
      btn.addEventListener('click', () => openPhoneModal(btn.dataset.schoolId));
    });
  }

  // ====== 3) DR. GHARIB THANKS & APPRECIATION COMPOSER ======
  function renderTeamChairThanksView(container) {
    const msgs = getThanksMessages();
    const selectedSchools = state.thanksSelectedSchoolIds
      .map((id) => schoolById.get(id.toUpperCase()))
      .filter(Boolean);

    const searchMatches = state.thanksSchoolSearch.trim()
      ? searchSchoolsInstant(state.thanksSchoolSearch)
      : [];

    container.innerHTML =
      '<div class="glass-card">' +
        '<h3 class="section-title"><span>🏅 كتابة شكر وتقدير للمدارس المنجزة</span></h3>' +
        '<p style="margin:0 0 14px;color:var(--text-muted);font-weight:700;font-size:1rem;">تظهر رسائل الشكر والتقدير مباشرة في أعلى المنصة لجميع المديرين وأعضاء الفريق التنفيذي ورؤساء النطاقات.</p>' +

        '<div class="form-group">' +
          '<label class="form-label" for="thanksTitleInput">عنوان الشكر والتقدير</label>' +
          '<input id="thanksTitleInput" class="form-input" type="text" placeholder="مثال: شكر وتقدير للمدارس المتميزة في الانضباط والالتزام اليومي">' +
        '</div>' +

        '<div class="form-group">' +
          '<label class="form-label" for="thanksBodyInput">نص رسالة الشكر والتقدير</label>' +
          '<textarea id="thanksBodyInput" class="form-textarea" placeholder="اكتب عبارة الشكر والتقدير للمدارس المنجزة..."></textarea>' +
          '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px;">' +
            '<button type="button" class="btn btn-outline btn-sm" data-tpl="1">✨ قالب: تميز في التثبيت والإغلاق</button>' +
            '<button type="button" class="btn btn-outline btn-sm" data-tpl="2">✨ قالب: شكر أسبوعي شامل</button>' +
          '</div>' +
        '</div>' +

        '<div class="form-group">' +
          '<label class="form-label" for="thanksSchoolSearchInput">تحديد المدارس المنجزة (اختياري)</label>' +
          '<div style="display:flex;gap:8px;flex-wrap:wrap;">' +
            '<input id="thanksSchoolSearchInput" class="form-input" style="flex:1;min-width:200px;" type="search" placeholder="ابحث برقم المدرسة أو اسمها لإضافتها..." value="' + escapeHtml(state.thanksSchoolSearch) + '">' +
            '<button type="button" id="btnPickTopToday" class="btn btn-outline btn-sm">⭐ اختيار المدارس المكتملة اليوم</button>' +
          '</div>' +
          (searchMatches.length ? '<div class="suggestions-box">' + searchMatches.map((s) =>
            '<button type="button" class="suggestion-item" data-add-thanks-school="' + escapeHtml(s.id) + '">' +
              '<div><div class="suggestion-name">' + escapeHtml(s.name) + '</div><div class="suggestion-meta">' + escapeHtml(s.stage) + ' • ' + escapeHtml(s.member) + '</div></div>' +
              '<span class="suggestion-id">' + escapeHtml(s.id) + '</span>' +
            '</button>'
          ).join('') + '</div>' : '') +
          (selectedSchools.length ? '<div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:10px;">' + selectedSchools.map((s) =>
            '<span class="thanks-selected-chip">' + escapeHtml(s.name) + ' (<span class="num">' + escapeHtml(s.id) + '</span>)' +
              '<button type="button" data-remove-thanks-school="' + escapeHtml(s.id) + '" aria-label="إزالة">×</button>' +
            '</span>'
          ).join('') + '</div>' : '') +
        '</div>' +

        '<button type="button" id="btnPublishThanks" class="btn btn-gold btn-block">📢 نشر رسالة الشكر والتقدير للجميع</button>' +
      '</div>' +

      '<div class="glass-card">' +
        '<h3 class="section-title"><span>📜 رسائل الشكر والتقدير المنشورة (<span class="num">' + msgs.length + '</span>)</span></h3>' +
        (msgs.length ? msgs.map((m) =>
          '<div class="school-card" style="margin-bottom:12px;">' +
            '<div class="school-head">' +
              '<div>' +
                '<h4 class="school-name">' + escapeHtml(m.title || 'شكر وتقدير') + '</h4>' +
                '<div class="school-meta">' + escapeHtml(m.dateLabel || m.date || '') + '</div>' +
              '</div>' +
              '<button type="button" class="btn btn-danger btn-sm" data-delete-thanks="' + escapeHtml(m.id) + '">حذف</button>' +
            '</div>' +
            '<p style="margin:0;font-size:1rem;line-height:1.7;white-space:pre-wrap;">' + escapeHtml(m.text) + '</p>' +
            (m.schools && m.schools.length ? '<div style="display:flex;flex-wrap:wrap;gap:6px;">' + m.schools.map((sc) =>
              '<span class="status-badge badge-green">🏫 ' + escapeHtml(sc.name) + '</span>'
            ).join('') + '</div>' : '') +
          '</div>'
        ).join('') : '<p style="color:var(--text-muted);font-weight:700;margin:0;">لا توجد رسائل منشورة بعد.</p>') +
      '</div>';

    // Keep text inputs preserved across school selection re-renders
    const titleEl = document.getElementById('thanksTitleInput');
    const bodyEl = document.getElementById('thanksBodyInput');
    if (renderTeamChairThanksView._draftTitle) titleEl.value = renderTeamChairThanksView._draftTitle;
    if (renderTeamChairThanksView._draftBody) bodyEl.value = renderTeamChairThanksView._draftBody;
    titleEl.addEventListener('input', () => { renderTeamChairThanksView._draftTitle = titleEl.value; });
    bodyEl.addEventListener('input', () => { renderTeamChairThanksView._draftBody = bodyEl.value; });

    container.querySelectorAll('[data-tpl]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (btn.dataset.tpl === '1') {
          titleEl.value = 'شكر وتقدير للمدارس المنجزة والمتميزة في الالتزام اليومي';
          bodyEl.value = 'يتقدم الفريق التنفيذي بمحافظة الدوادمي بجزيل الشكر والتقدير لإدارات المدارس المتميزة في تثبيت الحضور والغياب وإغلاق اليوم الدراسي في موعده، مثمّنين جهودهم المباركة في تجويد العمل والانضباط المدرسي.';
        } else {
          titleEl.value = 'إشادة وتقدير بجهود مديري ومديرات المدارس المتميزة';
          bodyEl.value = 'نُشيد بالتزامكم الرائع وانضباطكم اليومي في متابعة الحضور وإغلاق اليوم الدراسي عبر منصة رصد، ونسأل الله لكم دوام التوفيق والتميّز في خدمة أبنائنا وبناتنا الطلاب.';
        }
        renderTeamChairThanksView._draftTitle = titleEl.value;
        renderTeamChairThanksView._draftBody = bodyEl.value;
      });
    });

    document.getElementById('thanksSchoolSearchInput').addEventListener('input', (e) => {
      state.thanksSchoolSearch = e.target.value;
      renderTeamChairThanksView(container);
      const inp = document.getElementById('thanksSchoolSearchInput');
      if (inp) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }
    });

    document.getElementById('btnPickTopToday').addEventListener('click', () => {
      const dateStr = state.selectedDate;
      const done = DATA.schools.filter((s) => {
        const r = getRecord(dateStr, s.id);
        return r && r.absenceDone && r.closeDone;
      }).slice(0, 10);
      if (!done.length) { showToast('لا توجد مدارس مكتملة في هذا اليوم بعد'); return; }
      done.forEach((s) => {
        if (state.thanksSelectedSchoolIds.indexOf(s.id) === -1) state.thanksSelectedSchoolIds.push(s.id);
      });
      renderTeamChairThanksView(container);
      showToast('تمت إضافة ' + done.length + ' مدرسة منجزة');
    });

    container.querySelectorAll('[data-add-thanks-school]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.addThanksSchool;
        if (state.thanksSelectedSchoolIds.indexOf(id) === -1) state.thanksSelectedSchoolIds.push(id);
        state.thanksSchoolSearch = '';
        renderTeamChairThanksView(container);
      });
    });

    container.querySelectorAll('[data-remove-thanks-school]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.removeThanksSchool;
        state.thanksSelectedSchoolIds = state.thanksSelectedSchoolIds.filter((x) => x !== id);
        renderTeamChairThanksView(container);
      });
    });

    document.getElementById('btnPublishThanks').addEventListener('click', async () => {
      const title = titleEl.value.trim() || 'شكر وتقدير للمدارس المنجزة';
      const text = bodyEl.value.trim();
      if (!text) { showToast('يرجى كتابة نص الشكر والتقدير أولًا'); return; }
      const now = getRiyadhParts();
      const newMsg = {
        id: 'thk_' + Date.now(),
        title: title,
        text: text,
        date: now.dateStr,
        dateLabel: getArabicDateLabel(now.dateStr),
        createdAt: now.dateStr + ' ' + now.fullTimeStr,
        author: TEAM_CHAIR_NAME,
        schools: selectedSchools.map((s) => ({ id: s.id, name: s.name }))
      };
      const updatedList = [newMsg].concat(msgs).slice(0, 20);
      state.settings.thanksMessages = JSON.stringify(updatedList);
      renderTeamChairThanksView._draftTitle = '';
      renderTeamChairThanksView._draftBody = '';
      state.thanksSelectedSchoolIds = [];
      state.thanksSchoolSearch = '';
      saveState();
      renderApp();
      showToast('تم نشر رسالة الشكر والتقدير للجميع');
      await postToCloud({
        action: 'savePhone',
        schoolId: '__THANKS__',
        phone: state.settings.thanksMessages
      });
    });

    container.querySelectorAll('[data-delete-thanks]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = btn.dataset.deleteThanks;
        const updatedList = msgs.filter((m) => m.id !== id);
        state.settings.thanksMessages = JSON.stringify(updatedList);
        saveState();
        renderApp();
        showToast('تم حذف الرسالة');
        await postToCloud({
          action: 'savePhone',
          schoolId: '__THANKS__',
          phone: state.settings.thanksMessages
        });
      });
    });
  }

  // ====== 4) REPORTS (21-Week Calendar + Daily Breakdown + Honor Board) ======
  function computeStatsForDays(schools, days) {
    return schools.map((s) => {
      let absDays = 0, closeDays = 0, fullDays = 0, totalAbsent = 0;
      days.forEach((d) => {
        const r = getRecord(d, s.id);
        if (r && r.absenceDone) { absDays++; totalAbsent += Number(r.absentCount || 0); }
        if (r && r.closeDone) closeDays++;
        if (r && r.absenceDone && r.closeDone) fullDays++;
      });
      const score = days.length ? Math.round(((absDays + closeDays) / (days.length * 2)) * 100) : 0;
      return { school: s, days: days.length, absDays, closeDays, fullDays, totalAbsent, score };
    }).sort((a, b) => b.score - a.score || b.fullDays - a.fullDays || a.school.name.localeCompare(b.school.name, 'ar'));
  }

  function computeMembersPeriodRanking(allStats) {
    const map = new Map();
    allStats.forEach((x) => {
      const code = x.school.memberCode;
      if (!map.has(code)) map.set(code, { code, name: x.school.member, schools: 0, scoreSum: 0, absSum: 0, closeSum: 0, maxDays: 0 });
      const g = map.get(code);
      g.schools++;
      g.scoreSum += x.score;
      g.absSum += x.absDays;
      g.closeSum += x.closeDays;
      g.maxDays += x.days;
    });
    return Array.from(map.values()).map((g) => ({
      code: g.code,
      name: g.name,
      schools: g.schools,
      avgPct: g.schools ? Math.round(g.scoreSum / g.schools) : 0,
      absPct: g.maxDays ? Math.round((g.absSum / g.maxDays) * 100) : 0,
      closePct: g.maxDays ? Math.round((g.closeSum / g.maxDays) * 100) : 0
    })).sort((a, b) => b.avgPct - a.avgPct || b.schools - a.schools || a.name.localeCompare(b.name, 'ar'));
  }

  function renderReportsView(container) {
    const isMember = state.session.role === 'member' && state.session.memberCode !== '__ALL__';
    const ownCode = isMember ? state.session.memberCode.toUpperCase() : null;
    const ownSchools = getOwnSchools();
    const scopeSchools = (isMember && state.reportScope === 'mine') ? ownSchools : DATA.schools;

    let reportDays = [];
    let periodLabel = '';
    let selectedWeekObj = null;

    if (state.reportWeekMode === 'all_21') {
      const today = getRiyadhDateStr();
      const elapsed = ALL_SCHOOL_DAYS.filter((d) => d <= today);
      reportDays = elapsed.length ? elapsed : [ALL_SCHOOL_DAYS[0]];
      periodLabel = 'التقرير التراكمي للعام (21 أسبوعًا — ' + reportDays.length + ' يومًا دراسيًا حتى اليوم)';
    } else if (state.reportWeekMode === 'selected_day') {
      reportDays = [state.selectedDate];
      periodLabel = 'التقرير اليومي: ' + getArabicDateLabel(state.selectedDate);
    } else {
      const wNum = parseInt(state.reportWeekMode.replace('week_', ''), 10) || getCurrentWeekNumber();
      selectedWeekObj = CALENDAR_WEEKS.find((w) => w.num === wNum) || CALENDAR_WEEKS[0];
      reportDays = selectedWeekObj.days;
      periodLabel = 'تقرير الأسبوع ' + selectedWeekObj.num + ' (' + selectedWeekObj.term + ': ' + formatShortDate(selectedWeekObj.start) + ' – ' + formatShortDate(selectedWeekObj.end) + ')';
    }

    const stats = computeStatsForDays(scopeSchools, reportDays);
    const allStats = (scopeSchools.length === DATA.schools.length) ? stats : computeStatsForDays(DATA.schools, reportDays);
    const memberRanking = computeMembersPeriodRanking(allStats);
    const avgPct = stats.length ? Math.round(stats.reduce((acc, x) => acc + x.score, 0) / stats.length) : 0;
    const topHonor = stats.filter((x) => x.score > 0).slice(0, 9);

    const rq = normalizeDigits(state.reportSearchQuery).toLowerCase();
    const visibleStats = rq
      ? stats.filter((x) => (x.school.id + ' ' + x.school.name + ' ' + x.school.member).toLowerCase().includes(rq))
      : stats;

    // Daily breakdown table when a specific week is chosen («كل يوم بيومه»)
    let dailyBreakdownHtml = '';
    if (selectedWeekObj) {
      const dayRows = selectedWeekObj.days.map((d) => {
        const ds = summarizeSchools(scopeSchools, d);
        const absP = ds.total ? Math.round((ds.absDone / ds.total) * 100) : 0;
        const clsP = ds.total ? Math.round((ds.closeDone / ds.total) * 100) : 0;
        return '<tr>' +
          '<td class="text-right">' + escapeHtml(getShortDayName(d)) + ' <span class="num" style="color:var(--text-muted);">(' + d + ')</span></td>' +
          '<td class="num">' + ds.absDone + ' / ' + ds.total + ' (<strong>' + absP + '%</strong>)</td>' +
          '<td class="num">' + ds.closeDone + ' / ' + ds.total + ' (<strong>' + clsP + '%</strong>)</td>' +
          '<td class="num">' + ds.absentTotal + '</td>' +
          '<td><strong class="num">' + ds.pct + '%</strong></td>' +
          '<td><button type="button" class="btn btn-outline btn-sm" data-jump-day="' + d + '">عرض هذا اليوم</button></td>' +
        '</tr>';
      }).join('');
      dailyBreakdownHtml =
        '<div class="glass-card">' +
          '<h3 class="section-title"><span>📆 التفصيل اليومي للأسبوع ' + selectedWeekObj.num + ' (كل يوم بيومه)</span></h3>' +
          (selectedWeekObj.note ? '<div class="cal-note">ℹ️ ' + escapeHtml(selectedWeekObj.note) + '</div>' : '') +
          '<div class="table-wrap">' +
            '<table class="data-table">' +
              '<thead><tr><th>اليوم والتاريخ</th><th>تثبيت الغياب</th><th>إغلاق اليوم</th><th>إجمالي الغائبين</th><th>الالتزام</th><th>انتقال</th></tr></thead>' +
              '<tbody>' + dayRows + '</tbody>' +
            '</table>' +
          '</div>' +
        '</div>';
    }

    const weekSelectOptions =
      '<option value="selected_day" ' + (state.reportWeekMode === 'selected_day' ? 'selected' : '') + '>اليوم المحدد فقط (' + state.selectedDate + ')</option>' +
      '<option value="all_21" ' + (state.reportWeekMode === 'all_21' ? 'selected' : '') + '>كل الـ 21 أسبوعًا (التقرير التراكمي للعام)</option>' +
      CALENDAR_WEEKS.map((w) =>
        '<option value="week_' + w.num + '" ' + (state.reportWeekMode === ('week_' + w.num) ? 'selected' : '') + '>' +
          'الأسبوع ' + w.num + ' — ' + w.term + ' (' + formatShortDate(w.start) + ' إلى ' + formatShortDate(w.end) + ' • ' + w.days.length + ' أيام)' +
        '</option>'
      ).join('');

    const honorHtml = topHonor.length
      ? '<div class="honor-grid">' + topHonor.map((x, idx) =>
          '<div class="honor-item">' +
            '<div style="display:flex;align-items:center;gap:10px;min-width:0;">' +
              '<div class="honor-rank">' + (idx + 1) + '</div>' +
              '<div style="min-width:0;">' +
                '<div style="font-weight:700;font-size:1rem;color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">' + escapeHtml(x.school.name) + '</div>' +
                '<div style="font-size:0.9rem;color:#fae49c;font-weight:700;">إدارة المدرسة • <span class="num">' + escapeHtml(x.school.id) + '</span></div>' +
              '</div>' +
            '</div>' +
            '<span class="status-badge badge-green num">' + x.score + '%</span>' +
          '</div>'
        ).join('') + '</div>'
      : '<p style="text-align:center;color:#f8fafc;font-size:1rem;font-weight:700;margin:8px 0 0;">ستظهر المدارس المتميزة هنا فور بدء تسجيل الالتزام اليومي.</p>';

    const memberRankRows = memberRanking.map((mr, idx) => {
      const isMe = ownCode && mr.code.toUpperCase() === ownCode;
      return '<tr class="' + (isMe ? 'member-own-row' : '') + '">' +
        '<td class="num">' + (idx + 1) + '</td>' +
        '<td class="text-right">' + escapeHtml(mr.name) + (isMe ? ' ⭐' : '') + '</td>' +
        '<td class="num">' + mr.schools + '</td>' +
        '<td class="num">' + mr.absPct + '%</td>' +
        '<td class="num">' + mr.closePct + '%</td>' +
        '<td><strong class="num">' + mr.avgPct + '%</strong></td>' +
      '</tr>';
    }).join('');

    const schoolRows = visibleStats.slice(0, 120).map((x, idx) =>
      '<tr>' +
        '<td class="num">' + (idx + 1) + '</td>' +
        '<td class="text-right">' + escapeHtml(x.school.name) + '</td>' +
        '<td class="num">' + escapeHtml(x.school.id) + '</td>' +
        '<td class="text-right">' + escapeHtml(x.school.member) + '</td>' +
        '<td class="num">' + x.absDays + '/' + x.days + '</td>' +
        '<td class="num">' + x.closeDays + '/' + x.days + '</td>' +
        '<td class="num">' + x.totalAbsent + '</td>' +
        '<td><strong class="num">' + x.score + '%</strong></td>' +
      '</tr>'
    ).join('');

    container.innerHTML =
      '<div class="glass-card">' +
        '<h3 class="section-title">' +
          '<span>📊 تقارير الالتزام — التقويم الدراسي (21 أسبوعًا)</span>' +
          '<button type="button" id="btnPrintReport" class="btn btn-gold btn-sm">🖨️ طباعة التقرير (PDF)</button>' +
        '</h3>' +
        '<div class="cal-note">📅 مبني على التقويم الدراسي الرسمي لوزارة التعليم — تعليم الرياض 1448–1449هـ (21 أسبوعًا دراسيًا من 27 ديسمبر 2026 إلى 24 يونيو 2027 مع استثناء الإجازات الرسمية).</div>' +
        '<div class="filter-bar">' +
          '<select id="reportWeekSelect" class="form-select" style="flex:1;min-width:260px;">' + weekSelectOptions + '</select>' +
          (isMember
            ? '<div class="filter-pills">' +
                '<button type="button" class="pill-btn ' + (state.reportScope === 'all' ? 'active' : '') + '" data-rscope="all">جميع المدارس (405)</button>' +
                '<button type="button" class="pill-btn ' + (state.reportScope === 'mine' ? 'active' : '') + '" data-rscope="mine">مدارسي فقط (' + ownSchools.length + ')</button>' +
              '</div>'
            : '') +
        '</div>' +
      '</div>' +

      dailyBreakdownHtml +

      '<div class="honor-board">' +
        '<h3>🏆 لوحة الشرف — ' + escapeHtml(periodLabel) + '</h3>' +
        honorHtml +
      '</div>' +

      '<div class="glass-card">' +
        '<h3 class="section-title"><span>👥 ترتيب أعضاء الفريق التنفيذي (' + DATA.members.length + ' عضوًا)</span><span class="status-badge badge-green num">متوسط الالتزام: ' + avgPct + '%</span></h3>' +
        '<div class="table-wrap">' +
          '<table class="data-table">' +
            '<thead><tr><th>#</th><th>عضو الفريق</th><th>المدارس</th><th>نسبة التثبيت</th><th>نسبة الإغلاق</th><th>المتوسط</th></tr></thead>' +
            '<tbody>' + memberRankRows + '</tbody>' +
          '</table>' +
        '</div>' +
      '</div>' +

      '<div class="glass-card">' +
        '<h3 class="section-title"><span>🏫 تفاصيل التزام المدارس (<span class="num">' + visibleStats.length + '</span>)</span></h3>' +
        '<div class="form-group">' +
          '<input id="reportSearchInput" class="form-input" type="search" placeholder="ابحث برقم المدرسة أو اسمها أو اسم العضو..." value="' + escapeHtml(state.reportSearchQuery) + '">' +
        '</div>' +
        '<div class="table-wrap">' +
          '<table class="data-table">' +
            '<thead><tr><th>#</th><th>المدرسة</th><th>الرقم الوزاري</th><th>عضو الفريق</th><th>التثبيت</th><th>الإغلاق</th><th>الغائبين</th><th>النسبة</th></tr></thead>' +
            '<tbody>' + schoolRows + '</tbody>' +
          '</table>' +
        '</div>' +
      '</div>';

    document.getElementById('reportWeekSelect').addEventListener('change', (e) => {
      state.reportWeekMode = e.target.value;
      renderReportsView(container);
    });
    container.querySelectorAll('[data-rscope]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.reportScope = btn.dataset.rscope;
        renderReportsView(container);
      });
    });
    container.querySelectorAll('[data-jump-day]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.selectedDate = btn.dataset.jumpDay;
        state.activeTab = 'dashboard';
        renderApp();
        window.scrollTo({ top: 0, behavior: 'smooth' });
      });
    });
    document.getElementById('reportSearchInput').addEventListener('input', (e) => {
      state.reportSearchQuery = e.target.value;
      renderReportsView(container);
    });
    document.getElementById('btnPrintReport').addEventListener('click', () => {
      buildPrintReport(periodLabel, stats, avgPct);
      window.print();
    });
  }

  function buildPrintReport(periodLabel, stats, avgPct) {
    const today = getRiyadhDateStr();
    const totalAbsent = stats.reduce((a, x) => a + x.totalAbsent, 0);
    const fullSchools = stats.filter((x) => x.score === 100).length;
    const rows = stats.slice(0, 60).map((x, idx) =>
      '<tr>' +
        '<td>' + (idx + 1) + '</td>' +
        '<td class="text-right">' + escapeHtml(x.school.name) + '</td>' +
        '<td>' + escapeHtml(x.school.id) + '</td>' +
        '<td class="text-right">' + escapeHtml(x.school.member) + '</td>' +
        '<td>' + x.absDays + '/' + x.days + '</td>' +
        '<td>' + x.closeDays + '/' + x.days + '</td>' +
        '<td><strong>' + x.score + '%</strong></td>' +
      '</tr>'
    ).join('');

    document.getElementById('printReportArea').innerHTML =
      '<div class="print-header">' +
        '<div><h2>منصة رصد — ' + escapeHtml(periodLabel) + '</h2><p>الفريق التنفيذي بمحافظة الدوادمي • تاريخ الطباعة: ' + getArabicDateLabel(today) + '</p></div>' +
        '<img src="./assets/logo_gold.png" alt="شعار وزارة التعليم">' +
      '</div>' +
      '<div class="print-kpis">' +
        '<div class="print-kpi"><strong>' + stats.length + '</strong><span>عدد المدارس</span></div>' +
        '<div class="print-kpi"><strong>' + avgPct + '%</strong><span>متوسط الالتزام</span></div>' +
        '<div class="print-kpi"><strong>' + fullSchools + '</strong><span>مدارس التزام 100%</span></div>' +
        '<div class="print-kpi"><strong>' + totalAbsent + '</strong><span>إجمالي الغائبين</span></div>' +
      '</div>' +
      '<table class="print-table">' +
        '<thead><tr><th>#</th><th>المدرسة</th><th>الرقم الوزاري</th><th>عضو الفريق</th><th>التثبيت</th><th>الإغلاق</th><th>النسبة</th></tr></thead>' +
        '<tbody>' + rows + '</tbody>' +
      '</table>' +
      '<div class="print-footer">' +
        '<p>«الانضباطُ بدايةُ الإنجاز، والإتقانُ عنوانُ التميّز.. فلنجعل كلَّ يومٍ دراسيٍّ شاهدًا على عطائنا»</p>' +
        '<p>© ١٤٤٨هـ عبدالله خالد العتيبي – جميع الحقوق محفوظة</p>' +
      '</div>';
  }

  // ====== 5) ADMIN-ONLY SETTINGS & CLOUD SYNC VIEW (Exclusive to Abdullah) ======
  function renderSettingsView(container) {
    const shareableUrl = state.apiUrl
      ? (window.location.origin + window.location.pathname + '?api=' + encodeURIComponent(state.apiUrl))
      : '';

    container.innerHTML =
      '<div class="glass-card">' +
        '<h3 class="section-title"><span>⏰ إعدادات المواعيد ورموز الدخول (خاصة بمسؤول المنصة)</span></h3>' +
        '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:14px;">' +
          '<div class="form-group">' +
            '<label class="form-label" for="setAbsDeadline">موعد تثبيت الغياب</label>' +
            '<input id="setAbsDeadline" class="form-input code-ltr" type="time" value="' + escapeHtml(state.settings.absenceDeadline) + '">' +
          '</div>' +
          '<div class="form-group">' +
            '<label class="form-label" for="setCloseDeadline">موعد إغلاق اليوم الدراسي</label>' +
            '<input id="setCloseDeadline" class="form-input code-ltr" type="time" value="' + escapeHtml(state.settings.closeDeadline) + '">' +
          '</div>' +
          '<div class="form-group">' +
            '<label class="form-label" for="setMemberCode">رمز أعضاء الفريق الموحد</label>' +
            '<input id="setMemberCode" class="form-input code-ltr" type="text" value="' + escapeHtml(state.settings.memberCode) + '">' +
          '</div>' +
          '<div class="form-group">' +
            '<label class="form-label" for="setSectorChiefCode">رمز رئيس النطاق</label>' +
            '<input id="setSectorChiefCode" class="form-input code-ltr" type="text" value="' + escapeHtml(state.settings.sectorChiefCode) + '">' +
          '</div>' +
          '<div class="form-group">' +
            '<label class="form-label" for="setTeamChairCode">رمز رئيس الفريق (د. غريب)</label>' +
            '<input id="setTeamChairCode" class="form-input code-ltr" type="text" value="' + escapeHtml(state.settings.teamChairCode) + '">' +
          '</div>' +
          '<div class="form-group">' +
            '<label class="form-label" for="setAdminCode">رمز مسؤول المنصة (أنت فقط)</label>' +
            '<input id="setAdminCode" class="form-input code-ltr" type="text" value="' + escapeHtml(state.settings.adminCode) + '">' +
          '</div>' +
        '</div>' +
        '<button type="button" id="btnSaveSettings" class="btn btn-primary">💾 حفظ الإعدادات ومزامنتها</button>' +
      '</div>' +

      '<div class="glass-card">' +
        '<h3 class="section-title"><span>☁️ التحكم بالربط السحابي (Google Sheets)</span></h3>' +
        '<div class="form-group">' +
          '<label class="form-label" for="setApiUrl">رابط Google Apps Script السحابي</label>' +
          '<input id="setApiUrl" class="form-input code-ltr" type="url" placeholder="https://script.google.com/macros/s/.../exec" value="' + escapeHtml(state.apiUrl) + '">' +
          '<div class="helper-hint">هذا الحقل مخفي عن جميع المستخدمين ولا يظهر إلا لك بصفتك مسؤول المنصة.</div>' +
        '</div>' +
        '<div style="display:flex;gap:10px;flex-wrap:wrap;">' +
          '<button type="button" id="btnSaveApi" class="btn btn-green">🔗 حفظ واختبار الربط</button>' +
          '<button type="button" id="btnSyncNow" class="btn btn-outline">🔄 مزامنة الآن</button>' +
          (shareableUrl ? '<button type="button" id="btnCopyLinkedUrl" class="btn btn-gold">📋 نسخ رابط المنصة</button>' : '') +
        '</div>' +
      '</div>';

    document.getElementById('btnSaveSettings').addEventListener('click', async () => {
      state.settings.absenceDeadline = normalizeTimeHHMM(document.getElementById('setAbsDeadline').value, '08:00');
      state.settings.closeDeadline = normalizeTimeHHMM(document.getElementById('setCloseDeadline').value, '13:00');
      const mc = normalizeDigits(document.getElementById('setMemberCode').value).toUpperCase();
      const scc = normalizeDigits(document.getElementById('setSectorChiefCode').value).toUpperCase();
      const tcc = normalizeDigits(document.getElementById('setTeamChairCode').value).toUpperCase();
      const ac = normalizeDigits(document.getElementById('setAdminCode').value).toUpperCase();
      if (mc) state.settings.memberCode = mc;
      if (scc) state.settings.sectorChiefCode = scc;
      if (tcc) state.settings.teamChairCode = tcc;
      if (ac) state.settings.adminCode = ac;
      saveState();
      renderWorkspaceView();
      showToast('تم حفظ الإعدادات بنجاح');
      await Promise.all([
        postToCloud({
          action: 'saveSettings',
          settings: {
            absenceDeadline: "'" + state.settings.absenceDeadline,
            closeDeadline: "'" + state.settings.closeDeadline,
            memberCode: state.settings.memberCode,
            sectorChiefCode: state.settings.sectorChiefCode,
            teamChairCode: state.settings.teamChairCode,
            adminCode: state.settings.adminCode
          }
        }),
        postToCloud({
          action: 'savePhone',
          schoolId: '__CODES__',
          phone: JSON.stringify({
            memberCode: state.settings.memberCode,
            sectorChiefCode: state.settings.sectorChiefCode,
            teamChairCode: state.settings.teamChairCode,
            adminCode: state.settings.adminCode
          })
        })
      ]);
    });

    document.getElementById('btnSaveApi').addEventListener('click', async () => {
      const url = document.getElementById('setApiUrl').value.trim();
      state.apiUrl = url;
      if (url) localStorage.setItem(STORAGE_KEYS.apiUrl, url);
      else localStorage.removeItem(STORAGE_KEYS.apiUrl);
      if (!url) {
        updateSyncPill('وضع محلي', false);
        showToast('تم العودة إلى الوضع المحلي');
        renderSettingsView(container);
        return;
      }
      const ok = await syncFromCloud(false);
      if (ok) renderSettingsView(container);
    });

    document.getElementById('btnSyncNow').addEventListener('click', () => {
      if (!state.apiUrl) { showToast('أضف رابط Google Apps Script أولًا'); return; }
      syncFromCloud(false);
    });

    const copyBtn = document.getElementById('btnCopyLinkedUrl');
    if (copyBtn) {
      copyBtn.addEventListener('click', async () => {
        try {
          await navigator.clipboard.writeText(window.location.origin + window.location.pathname);
          showToast('تم نسخ رابط المنصة بنجاح');
        } catch (_) {
          prompt('انسخ الرابط التالي:', window.location.origin + window.location.pathname);
        }
      });
    }
  }

  // ====== PWA INSTALL (iOS Safari + Android Chrome) ======
  function initPwaInstall() {
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    }
    const banner = document.getElementById('installBanner');
    const txt = document.getElementById('installText');
    const actionBtn = document.getElementById('installActionBtn');
    const dismissBtn = document.getElementById('installDismissBtn');

    dismissBtn.addEventListener('click', () => {
      banner.classList.add('hidden');
      localStorage.setItem(STORAGE_KEYS.installDismissed, '1');
    });

    const isStandalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
    const dismissed = localStorage.getItem(STORAGE_KEYS.installDismissed) === '1';
    if (isStandalone || dismissed) return;

    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      state.deferredInstallPrompt = e;
      txt.textContent = 'ثبّت «منصة رصد» على الشاشة الرئيسية لجوالك للوصول السريع كالتطبيقات.';
      actionBtn.classList.remove('hidden');
      banner.classList.remove('hidden');
    });

    actionBtn.addEventListener('click', async () => {
      if (!state.deferredInstallPrompt) return;
      state.deferredInstallPrompt.prompt();
      await state.deferredInstallPrompt.userChoice;
      state.deferredInstallPrompt = null;
      banner.classList.add('hidden');
    });

    const ua = window.navigator.userAgent || '';
    const isIOS = /iPhone|iPad|iPod/i.test(ua);
    const isSafari = /Safari/i.test(ua) && !/CriOS|FxiOS|EdgiOS/i.test(ua);
    if (isIOS && isSafari) {
      txt.textContent = 'لتثبيت «منصة رصد» على الآيفون: اضغط زر المشاركة (⬆️) أسفل الشاشة ثم اختر «إضافة إلى الشاشة الرئيسية».';
      actionBtn.classList.add('hidden');
      banner.classList.remove('hidden');
    }
  }

  // ====== BOOT ======
  initGlobalAndLoginHandlers();
  initPwaInstall();
  renderApp();
  if (state.apiUrl) {
    syncFromCloud(true);
  }
})();
