/* منصة رصد — المنطق التفاعلي والربط السحابي */
(function () {
  'use strict';

  const DATA = window.RASD_DATA || { members: [], schools: [] };
  const STORAGE_KEYS = {
    session: 'rasd_session_v1',
    lastSchool: 'rasd_last_school_v1',
    settings: 'rasd_settings_v1',
    records: 'rasd_records_v1',
    phones: 'rasd_phones_v1',
    apiUrl: 'rasd_api_url_v1',
    installDismissed: 'rasd_install_dismissed_v1'
  };

  const DEFAULT_API_URL = 'https://script.google.com/macros/s/AKfycbzX7TwIqyd4Dft0xFJmJDLoOjuESE7CLXrdLwiM2uLA7TRXwKUy_0N484D-Wnj8x7AD/exec';

  const DEFAULT_SETTINGS = {
    absenceDeadline: '08:00',
    closeDeadline: '13:00',
    supervisorCode: 'SUP2026'
  };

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

  // State
  const state = {
    session: loadJSON(STORAGE_KEYS.session, null),
    lastSchoolId: localStorage.getItem(STORAGE_KEYS.lastSchool) || '',
    settings: (function () {
      const raw = Object.assign({}, DEFAULT_SETTINGS, loadJSON(STORAGE_KEYS.settings, {}));
      const mAbs = String(raw.absenceDeadline || '').match(/(?:^|\s)(\d{1,2}):(\d{2})(?::\d{2})?(?:\s|$)/);
      const mCls = String(raw.closeDeadline || '').match(/(?:^|\s)(\d{1,2}):(\d{2})(?::\d{2})?(?:\s|$)/);
      raw.absenceDeadline = mAbs ? (String(parseInt(mAbs[1], 10)).padStart(2, '0') + ':' + mAbs[2]) : '08:00';
      raw.closeDeadline = mCls ? (String(parseInt(mCls[1], 10)).padStart(2, '0') + ':' + mCls[2]) : '13:00';
      return raw;
    })(),
    records: loadJSON(STORAGE_KEYS.records, {}),
    phones: loadJSON(STORAGE_KEYS.phones, {}),
    apiUrl: localStorage.getItem(STORAGE_KEYS.apiUrl) || DEFAULT_API_URL,
    activeTab: 'dashboard',
    selectedDate: getRiyadhDateStr(),
    statusFilter: 'all',
    memberFilter: 'mine', // 'mine' | 'all' | memberCode (M01..M42)
    searchQuery: '',
    reportSearchQuery: '',
    genderFilter: 'all',
    stageFilter: 'all',
    reportPeriod: 'weekly',
    reportScope: 'all', // 'all' (405 schools / 42 members) | 'mine'
    expandedMembers: new Set(),
    editingPhoneSchoolId: null,
    deferredInstallPrompt: null
  };

  // Check ?api= URL parameter for instant zero-config cloud linking
  try {
    const params = new URLSearchParams(window.location.search);
    const apiParam = params.get('api');
    if (apiParam && apiParam.startsWith('https://script.google.com/')) {
      state.apiUrl = apiParam.trim();
      localStorage.setItem(STORAGE_KEYS.apiUrl, state.apiUrl);
    }
  } catch (_) {}

  // ====== UTILITIES ======
  function loadJSON(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (_) {
      return fallback;
    }
  }

  function saveState() {
    localStorage.setItem(STORAGE_KEYS.settings, JSON.stringify(state.settings));
    localStorage.setItem(STORAGE_KEYS.records, JSON.stringify(state.records));
    localStorage.setItem(STORAGE_KEYS.phones, JSON.stringify(state.phones));
    if (state.lastSchoolId) {
      localStorage.setItem(STORAGE_KEYS.lastSchool, state.lastSchoolId);
    }
    if (state.session) {
      localStorage.setItem(STORAGE_KEYS.session, JSON.stringify(state.session));
    } else {
      localStorage.removeItem(STORAGE_KEYS.session);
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
      .replace(/"/g, '&quot;');
  }

  function getRiyadhParts(dateObj) {
    const d = dateObj || new Date();
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Riyadh',
      year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit',
      hour12: false
    }).formatToParts(d);
    const map = {};
    parts.forEach((p) => { map[p.type] = p.value; });
    const hh = map.hour === '24' ? '00' : map.hour;
    return {
      dateStr: map.year + '-' + map.month + '-' + map.day,
      timeStr: hh + ':' + map.minute,
      fullTimeStr: hh + ':' + map.minute + ':' + map.second
    };
  }

  function getRiyadhDateStr(offsetDays) {
    const d = new Date();
    if (offsetDays) d.setDate(d.getDate() + offsetDays);
    return getRiyadhParts(d).dateStr;
  }

  function getArabicDateLabel(dateStr) {
    try {
      const parts = dateStr.split('-').map(Number);
      const d = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2], 9, 0, 0));
      const hijri = new Intl.DateTimeFormat('ar-SA-u-ca-islamic-umalqura', {
        timeZone: 'Asia/Riyadh', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric'
      }).format(d);
      const greg = new Intl.DateTimeFormat('ar-SA', {
        timeZone: 'Asia/Riyadh', day: 'numeric', month: 'numeric', year: 'numeric'
      }).format(d);
      return hijri + ' (' + greg + ')';
    } catch (_) {
      return dateStr;
    }
  }

  function normalizeTimeHHMM(val, fallback) {
    const fb = fallback !== undefined ? fallback : '';
    if (val === null || val === undefined) return fb;
    const s = normalizeDigits(String(val)).replace(/^'+/, '').trim();
    if (!s) return fb;
    // Matches "08:00", "8:00", "08:00:00", or "Sat Dec 30 1899 08:00:00 GMT+0306 (...)"
    const m = s.match(/(?:^|\s)(\d{1,2}):(\d{2})(?::\d{2})?(?:\s|$)/);
    if (m) {
      const hh = String(parseInt(m[1], 10)).padStart(2, '0');
      const mm = m[2];
      return hh + ':' + mm;
    }
    return fb;
  }

  function formatTimeArabic(hhmm) {
    hhmm = normalizeTimeHHMM(hhmm, '');
    if (!hhmm) return '—';
    const [hStr, mStr] = hhmm.split(':');
    const h = parseInt(hStr, 10);
    if (isNaN(h)) return hhmm;
    const period = h < 12 ? 'ص' : 'م';
    const h12 = h === 0 ? 12 : (h > 12 ? h - 12 : h);
    return h12 + ':' + (mStr || '00') + ' ' + period;
  }

  function getRecentSchoolDays(count) {
    const days = [];
    const cur = new Date();
    let guard = 0;
    while (days.length < count && guard < 60) {
      const ds = getRiyadhParts(cur).dateStr;
      const parts = ds.split('-').map(Number);
      const dow = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2], 9, 0, 0)).getUTCDay();
      if (dow >= 0 && dow <= 4) {
        days.push(ds);
      }
      cur.setDate(cur.getDate() - 1);
      guard++;
    }
    return days;
  }

  function getRecord(dateStr, schoolId) {
    return (state.records[dateStr] && state.records[dateStr][schoolId]) || null;
  }

  function computeSchoolStatus(schoolId, dateStr) {
    const rec = getRecord(dateStr, schoolId);
    const now = getRiyadhParts();
    const isToday = dateStr === now.dateStr;
    const isPast = dateStr < now.dateStr;
    const afterAbsence = isPast || (isToday && now.timeStr > state.settings.absenceDeadline);
    const afterClose = isPast || (isToday && now.timeStr > state.settings.closeDeadline);

    if (rec && rec.absenceDone && rec.closeDone) {
      return { color: 'green', label: 'مكتمل', subLabel: 'تم التثبيت والإغلاق', isLate: false, rec: rec };
    }
    if (rec && rec.absenceDone && !rec.closeDone) {
      if (afterClose) {
        return { color: 'red', label: 'متأخر في الإغلاق', subLabel: 'ثبّت الغياب ولم يُغلق اليوم', isLate: true, rec: rec };
      }
      return { color: 'yellow', label: 'بانتظار الإغلاق', subLabel: 'تم تثبيت الغياب فقط', isLate: false, rec: rec };
    }
    return {
      color: 'red',
      label: afterAbsence ? 'متأخر' : 'لم يبدأ بعد',
      subLabel: afterAbsence ? 'تجاوز موعد تثبيت الغياب' : 'بانتظار تثبيت الغياب',
      isLate: afterAbsence,
      rec: rec
    };
  }

  function normalizeSaudiPhone(phone) {
    let p = normalizeDigits(phone).replace(/[^0-9]/g, '');
    if (!p) return '';
    if (p.startsWith('00966')) p = p.slice(2);
    else if (p.startsWith('05') && p.length === 10) p = '966' + p.slice(1);
    else if (p.startsWith('5') && p.length === 9) p = '966' + p;
    return p;
  }

  function buildWhatsAppUrl(school, statusInfo, dateStr) {
    const phone = normalizeSaudiPhone(state.phones[school.id] || '');
    let needed = 'تثبيت الغياب وإغلاق اليوم الدراسي';
    if (statusInfo.rec && statusInfo.rec.absenceDone && !statusInfo.rec.closeDone) {
      needed = 'إغلاق اليوم الدراسي في نظام نور ومدرستي';
    } else if (!statusInfo.rec || !statusInfo.rec.absenceDone) {
      needed = 'تثبيت الغياب اليومي';
    }
    const msg =
      'السلام عليكم ورحمة الله وبركاته\n' +
      'المكرم مدير مدرسة: ' + school.name + '\n' +
      'تذكير ودي عبر منصة رصد بضرورة ' + needed + ' لهذا اليوم (' + dateStr + ').\n' +
      'شاكرين لكم تعاونكم وحرصكم الدائم.';
    const encoded = encodeURIComponent(msg);
    return phone ? ('https://wa.me/' + phone + '?text=' + encoded) : ('https://wa.me/?text=' + encoded);
  }

  let toastTimer = null;
  function showToast(msg) {
    const el = document.getElementById('toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 3000);
  }

  // ====== CLOUD SYNC (Google Apps Script) ======
  function updateSyncPill(statusText, isCloud) {
    const pill = document.getElementById('syncPill');
    const txt = document.getElementById('syncPillText');
    txt.textContent = statusText;
    pill.classList.toggle('cloud', !!isCloud);
  }

  async function syncFromCloud(silent) {
    if (!state.apiUrl) {
      updateSyncPill('وضع محلي', false);
      return false;
    }
    try {
      updateSyncPill('جاري المزامنة...', true);
      const res = await fetch(state.apiUrl + '?action=sync&days=40', { method: 'GET' });
      const json = await res.json();
      if (!json || !json.ok) throw new Error(json && json.error ? json.error : 'خطأ في الاستجابة');
      if (json.settings) {
        const merged = Object.assign({}, DEFAULT_SETTINGS, json.settings);
        merged.absenceDeadline = normalizeTimeHHMM(merged.absenceDeadline, DEFAULT_SETTINGS.absenceDeadline);
        merged.closeDeadline = normalizeTimeHHMM(merged.closeDeadline, DEFAULT_SETTINGS.closeDeadline);
        state.settings = merged;
      }
      if (json.phones) {
        state.phones = Object.assign({}, state.phones, json.phones);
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
      if (!silent) showToast('تمت المزامنة مع Google Sheets بنجاح');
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

  // ====== CLOCK ======
  function updateClock() {
    const now = getRiyadhParts();
    const clk = document.getElementById('loginClock');
    const dt = document.getElementById('loginDate');
    if (clk) clk.textContent = formatTimeArabic(now.timeStr);
    if (dt) dt.textContent = getArabicDateLabel(now.dateStr);
    const heroClk = document.getElementById('heroClock');
    if (heroClk) heroClk.textContent = formatTimeArabic(now.timeStr);
  }
  setInterval(updateClock, 15000);

  // ====== PRINCIPAL LOGIN HELPERS (Instant Suggestions + Remember Last School) ======
  function loginAsPrincipal(school) {
    state.session = { role: 'principal', schoolId: school.id };
    state.lastSchoolId = school.id;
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
        '<div style="font-size:0.78rem;color:var(--green-text);font-weight:700;">الدخول السريع لمدرستك المحفوظة</div>' +
        '<div style="font-weight:700;color:var(--navy-900);font-size:0.96rem;">' + escapeHtml(sc.name) + ' (<span class="num">' + escapeHtml(sc.id) + '</span>)</div>' +
      '</div>' +
      '<button type="button" id="btnResumeLastSchool" class="btn btn-green btn-sm">دخول مباشر</button>';
    document.getElementById('btnResumeLastSchool').addEventListener('click', () => loginAsPrincipal(sc));
  }

  function searchSchoolsInstant(rawQuery) {
    const q = normalizeDigits(rawQuery).toLowerCase();
    if (!q) return [];
    const exactId = [];
    const startsId = [];
    const containsId = [];
    const nameMatches = [];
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

  function initLoginHelpers() {
    const mSel = document.getElementById('memberSelect');
    mSel.innerHTML = '<option value="">— اختر اسم عضو الفريق التنفيذي —</option>' +
      DATA.members.map((m) =>
        '<option value="' + escapeHtml(m.code) + '">' + escapeHtml(m.name) + ' (' + m.schoolCount + ' مدرسة)</option>'
      ).join('');

    mSel.addEventListener('change', (e) => {
      if (e.target.value) {
        document.getElementById('memberCodeInput').value = e.target.value;
      }
    });

    // Instant suggestions for Principal school number/name search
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

    scInput.addEventListener('input', (e) => {
      hideLoginError();
      renderSuggestions(e.target.value);
    });
    scInput.addEventListener('focus', (e) => {
      if (e.target.value.trim()) renderSuggestions(e.target.value);
    });
    document.addEventListener('click', (e) => {
      if (!e.target.closest('.search-wrap')) {
        suggBox.classList.add('hidden');
      }
    });

    // Role tab switching
    document.querySelectorAll('.role-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        const role = btn.dataset.role;
        document.querySelectorAll('.role-tab').forEach((b) => b.classList.toggle('active', b === btn));
        document.getElementById('formPrincipal').classList.toggle('hidden', role !== 'principal');
        document.getElementById('formMember').classList.toggle('hidden', role !== 'member');
        document.getElementById('formSupervisor').classList.toggle('hidden', role !== 'supervisor');
        hideLoginError();
      });
    });

    document.getElementById('formPrincipal').addEventListener('submit', (e) => {
      e.preventDefault();
      const raw = normalizeDigits(scInput.value).toUpperCase();
      const exact = schoolById.get(raw);
      if (exact) {
        loginAsPrincipal(exact);
        return;
      }
      const matches = searchSchoolsInstant(raw);
      if (matches.length === 1) {
        loginAsPrincipal(matches[0]);
        return;
      }
      if (matches.length > 1) {
        renderSuggestions(raw);
        showLoginError('توجد أكثر من مدرسة مطابقة — اختر مدرستك مباشرة من قائمة الاقتراحات أدناه.');
        return;
      }
      showLoginError('لم يتم العثور على مدرسة بهذا الرقم الوزاري أو الاسم. تأكد وحاول مجددًا.');
    });

    document.getElementById('formMember').addEventListener('submit', (e) => {
      e.preventDefault();
      let raw = normalizeDigits(document.getElementById('memberCodeInput').value).toUpperCase();
      if (/^\d{1,2}$/.test(raw)) raw = 'M' + raw.padStart(2, '0');
      const member = memberByCode.get(raw);
      if (!member) {
        showLoginError('رمز عضو الفريق غير صحيح. استخدم الرمز من M01 إلى M42 أو اختر الاسم من القائمة.');
        return;
      }
      state.session = { role: 'member', memberCode: member.code };
      state.activeTab = 'dashboard';
      state.statusFilter = 'all';
      state.memberFilter = 'mine';
      state.searchQuery = '';
      state.reportScope = 'all';
      saveState();
      renderApp();
      showToast('مرحبًا أ. ' + member.name);
    });

    document.getElementById('formSupervisor').addEventListener('submit', (e) => {
      e.preventDefault();
      const raw = normalizeDigits(document.getElementById('supervisorCodeInput').value).toUpperCase();
      if (raw !== String(state.settings.supervisorCode || 'SUP2026').toUpperCase()) {
        showLoginError('رمز مشرف القطاع غير صحيح.');
        return;
      }
      state.session = { role: 'supervisor' };
      state.activeTab = 'dashboard';
      state.statusFilter = 'all';
      state.searchQuery = '';
      state.reportScope = 'all';
      saveState();
      renderApp();
      showToast('مرحبًا بك في لوحة مشرف القطاع');
    });

    document.getElementById('logoutBtn').addEventListener('click', () => {
      state.session = null;
      saveState();
      renderApp();
      showToast('تم تسجيل الخروج');
    });

    // Phone modal listeners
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
    updateSyncPill(state.apiUrl ? 'متصل سحابيًا' : 'وضع محلي', !!state.apiUrl);

    const viewLogin = document.getElementById('viewLogin');
    const viewPrincipal = document.getElementById('viewPrincipal');
    const viewWorkspace = document.getElementById('viewWorkspace');
    const logoutBtn = document.getElementById('logoutBtn');

    if (!state.session) {
      viewLogin.classList.remove('hidden');
      viewPrincipal.classList.add('hidden');
      viewWorkspace.classList.add('hidden');
      logoutBtn.classList.add('hidden');
      renderLastSchoolQuick();
      return;
    }

    viewLogin.classList.add('hidden');
    logoutBtn.classList.remove('hidden');

    if (state.session.role === 'principal') {
      viewPrincipal.classList.remove('hidden');
      viewWorkspace.classList.add('hidden');
      renderPrincipalView();
    } else {
      viewPrincipal.classList.add('hidden');
      viewWorkspace.classList.remove('hidden');
      renderWorkspaceView();
    }
  }

  // ====== 1) PRINCIPAL VIEW ======
  function renderPrincipalView() {
    const container = document.getElementById('viewPrincipal');
    const school = schoolById.get(state.session.schoolId.toUpperCase());
    if (!school) { state.session = null; saveState(); renderApp(); return; }

    const today = getRiyadhDateStr();
    const st = computeSchoolStatus(school.id, today);
    const rec = st.rec || { absenceDone: false, absentCount: 0, absenceTime: '', closeDone: false, closeTime: '', notes: '' };
    const badgeClass = st.color === 'green' ? 'badge-green' : (st.color === 'yellow' ? 'badge-yellow' : 'badge-red');

    const days = getRecentSchoolDays(5);
    const historyRows = days.map((d) => {
      const ds = computeSchoolStatus(school.id, d);
      const r = ds.rec;
      const bc = ds.color === 'green' ? 'badge-green' : (ds.color === 'yellow' ? 'badge-yellow' : 'badge-red');
      return '<tr>' +
        '<td class="num">' + d + '</td>' +
        '<td>' + (r && r.absenceDone ? ('نعم (' + formatTimeArabic(r.absenceTime) + ')') : 'لا') + '</td>' +
        '<td class="num">' + (r && r.absenceDone ? r.absentCount : '—') + '</td>' +
        '<td>' + (r && r.closeDone ? ('نعم (' + formatTimeArabic(r.closeTime) + ')') : 'لا') + '</td>' +
        '<td><span class="status-badge ' + bc + '">' + ds.label + '</span></td>' +
        '</tr>';
    }).join('');

    container.innerHTML =
      '<div class="hero-card">' +
        '<div class="hero-top">' +
          '<div>' +
            '<h2 class="hero-title">' + escapeHtml(school.name) + '</h2>' +
            '<p class="hero-sub">الرقم الوزاري: <span class="num">' + escapeHtml(school.id) + '</span> &nbsp;|&nbsp; ' + escapeHtml(school.stage) + ' (' + escapeHtml(school.gender) + ')<br>عضو الفريق التنفيذي: ' + escapeHtml(school.member) + '</p>' +
          '</div>' +
          '<div class="clock-box">' +
            '<div class="clock-time" id="heroClock">' + formatTimeArabic(getRiyadhParts().timeStr) + '</div>' +
            '<div class="clock-date">' + getArabicDateLabel(today) + '</div>' +
          '</div>' +
        '</div>' +
        '<div style="margin-top:12px;display:flex;flex-wrap:wrap;gap:8px;align-items:center;">' +
          '<span class="status-badge ' + badgeClass + '">حالة اليوم: ' + st.label + '</span>' +
          '<span style="font-size:0.84rem;color:#e2e8f0;">موعد التثبيت: ' + formatTimeArabic(state.settings.absenceDeadline) + ' &nbsp;|&nbsp; موعد الإغلاق: ' + formatTimeArabic(state.settings.closeDeadline) + '</span>' +
        '</div>' +
      '</div>' +

      '<div class="principal-grid">' +
        '<div class="glass-card">' +
          '<h3 style="margin:0 0 12px;color:var(--navy-900);">أولًا: تثبيت الغياب اليومي</h3>' +
          (rec.absenceDone
            ? '<div class="done-stamp"><span>✅ تم تثبيت الغياب اليوم</span><span class="num">' + formatTimeArabic(rec.absenceTime) + '</span></div>'
            : '') +
          '<div class="form-group">' +
            '<label class="form-label" for="absentCountInput">عدد الطلاب / الطالبات الغائبين اليوم</label>' +
            '<div class="counter-row">' +
              '<button type="button" class="counter-btn" id="btnMinus" aria-label="إنقاص">−</button>' +
              '<input id="absentCountInput" class="form-input counter-input" type="number" min="0" max="2000" inputmode="numeric" value="' + Number(rec.absentCount || 0) + '">' +
              '<button type="button" class="counter-btn" id="btnPlus" aria-label="زيادة">+</button>' +
            '</div>' +
          '</div>' +
          '<div class="form-group">' +
            '<label class="form-label" for="principalNotesInput">ملاحظات اختيارية (مثل تعطل النظام أو تعليق الدراسة)</label>' +
            '<textarea id="principalNotesInput" class="form-textarea" placeholder="اكتب أي ملاحظة إن وجدت...">' + escapeHtml(rec.notes || '') + '</textarea>' +
          '</div>' +
          '<button type="button" id="btnRecordAbsence" class="btn btn-primary btn-block big-action-btn">' +
            (rec.absenceDone ? '🔄 تحديث بيانات تثبيت الغياب' : '✅ تم تثبيت الغياب') +
          '</button>' +
        '</div>' +

        '<div class="glass-card" style="display:flex;flex-direction:column;justify-content:space-between;">' +
          '<div>' +
            '<h3 style="margin:0 0 12px;color:var(--navy-900);">ثانيًا: إغلاق اليوم الدراسي</h3>' +
            '<p style="margin:0 0 14px;color:var(--text-muted);font-size:0.92rem;line-height:1.6;">يُضغط هذا الزر بعد التأكد من إغلاق اليوم الدراسي في نظام نور ومنصة مدرستي قبل الساعة ' + formatTimeArabic(state.settings.closeDeadline) + '.</p>' +
            (rec.closeDone
              ? '<div class="done-stamp"><span>✅ تم إغلاق اليوم الدراسي</span><span class="num">' + formatTimeArabic(rec.closeTime) + '</span></div>'
              : '<div style="background:var(--yellow-bg);border:1px solid var(--yellow-border);color:var(--yellow-text);border-radius:12px;padding:12px;font-weight:700;margin-bottom:14px;">⏳ لم يتم إغلاق اليوم الدراسي بعد</div>') +
          '</div>' +
          '<button type="button" id="btnCloseDay" class="btn btn-green btn-block big-action-btn">' +
            (rec.closeDone ? '✅ تم إغلاق اليوم الدراسي (تحديث الوقت)' : '🔒 تم إغلاق اليوم الدراسي') +
          '</button>' +
        '</div>' +
      '</div>' +

      '<div class="glass-card" style="margin-top:16px;">' +
        '<h3 style="margin:0 0 12px;color:var(--navy-900);">سجل المدرسة خلال آخر 5 أيام دراسية</h3>' +
        '<div class="table-wrap">' +
          '<table class="data-table">' +
            '<thead><tr><th>التاريخ</th><th>تثبيت الغياب</th><th>عدد الغائبين</th><th>إغلاق اليوم</th><th>الحالة</th></tr></thead>' +
            '<tbody>' + historyRows + '</tbody>' +
          '</table>' +
        '</div>' +
      '</div>';

    const countInput = document.getElementById('absentCountInput');
    document.getElementById('btnMinus').addEventListener('click', () => {
      const v = Math.max(0, (parseInt(countInput.value, 10) || 0) - 1);
      countInput.value = v;
    });
    document.getElementById('btnPlus').addEventListener('click', () => {
      const v = Math.min(2000, (parseInt(countInput.value, 10) || 0) + 1);
      countInput.value = v;
    });

    document.getElementById('btnRecordAbsence').addEventListener('click', async () => {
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
      renderPrincipalView();
      showToast('تم حفظ تثبيت الغياب بنجاح الساعة ' + formatTimeArabic(now.timeStr));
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
      renderPrincipalView();
      showToast('تم إغلاق اليوم الدراسي بنجاح الساعة ' + formatTimeArabic(now.timeStr));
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

  // ====== 2) MEMBER & SUPERVISOR WORKSPACE ======
  function getOwnSchools() {
    if (state.session && state.session.role === 'member') {
      return schoolsByMember.get(state.session.memberCode.toUpperCase()) || [];
    }
    return DATA.schools;
  }

  function getScopeTitle() {
    if (state.session.role === 'member') {
      const m = memberByCode.get(state.session.memberCode.toUpperCase());
      return m ? ('لوحة عضو الفريق: ' + m.name) : 'لوحة عضو الفريق';
    }
    return 'لوحة مشرف القطاع (الرئيس) — جميع الأعضاء والمدارس';
  }

  function renderWorkspaceView() {
    const isSup = state.session.role === 'supervisor';
    const ownSchools = getOwnSchools();
    const today = getRiyadhDateStr();

    document.getElementById('workspaceHero').innerHTML =
      '<div class="hero-card">' +
        '<div class="hero-top">' +
          '<div>' +
            '<h2 class="hero-title">' + escapeHtml(getScopeTitle()) + '</h2>' +
            '<p class="hero-sub">' +
              (isSup
                ? ('إجمالي <span class="num">' + DATA.members.length + '</span> عضوًا و <span class="num">' + DATA.schools.length + '</span> مدرسة &nbsp;|&nbsp; ')
                : ('مدارسك: <span class="num">' + ownSchools.length + '</span> • القطاع: <span class="num">' + DATA.members.length + '</span> عضوًا / <span class="num">' + DATA.schools.length + '</span> مدرسة &nbsp;|&nbsp; ')) +
              'التثبيت: ' + formatTimeArabic(state.settings.absenceDeadline) + ' &nbsp;|&nbsp; الإغلاق: ' + formatTimeArabic(state.settings.closeDeadline) +
            '</p>' +
          '</div>' +
          '<div class="clock-box">' +
            '<div class="clock-time" id="heroClock">' + formatTimeArabic(getRiyadhParts().timeStr) + '</div>' +
            '<div class="clock-date">' + getArabicDateLabel(today) + '</div>' +
          '</div>' +
        '</div>' +
      '</div>';

    const tabs = [
      { id: 'dashboard', label: isSup ? '🛡️ لوحة القطاع اليومية' : '📋 المتابعة اليومية' },
      { id: 'reports', label: '🏆 التقارير ولوحة الشرف' },
      { id: 'settings', label: '⚙️ الإعدادات والربط السحابي' }
    ];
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
    if (state.activeTab === 'dashboard') {
      if (isSup) renderSupervisorDashboard(body);
      else renderMemberDashboard(body);
    } else if (state.activeTab === 'reports') {
      renderReportsView(body);
    } else {
      renderSettingsView(body);
    }
  }

  function summarizeSchools(schools, dateStr) {
    let green = 0, yellow = 0, red = 0, absentTotal = 0;
    const items = schools.map((s) => {
      const st = computeSchoolStatus(s.id, dateStr);
      if (st.color === 'green') green++;
      else if (st.color === 'yellow') yellow++;
      else red++;
      if (st.rec && st.rec.absenceDone) absentTotal += Number(st.rec.absentCount || 0);
      return { school: s, status: st };
    });
    const pct = schools.length ? Math.round(((green + yellow * 0.5) / schools.length) * 100) : 0;
    return { total: schools.length, green, yellow, red, absentTotal, pct, items };
  }

  function computeMembersDailyRanking(dateStr) {
    return DATA.members.map((m) => {
      const mschools = schoolsByMember.get(m.code.toUpperCase()) || [];
      const sum = summarizeSchools(mschools, dateStr);
      return { member: m, sum: sum };
    }).sort((a, b) => b.sum.pct - a.sum.pct || b.sum.green - a.sum.green || a.member.name.localeCompare(b.member.name, 'ar'));
  }

  function renderMembersRankingCard(dateStr, ownCode, isMemberView) {
    const ranking = computeMembersDailyRanking(dateStr);
    const rows = ranking.map((row, idx) => {
      const m = row.member;
      const s = row.sum;
      const isOwn = ownCode && m.code.toUpperCase() === ownCode.toUpperCase();
      const bc = s.pct >= 85 ? 'badge-green' : (s.pct >= 50 ? 'badge-yellow' : 'badge-red');
      return '<tr class="' + (isOwn ? 'member-own-row' : '') + '">' +
        '<td class="num">' + (idx + 1) + '</td>' +
        '<td class="text-right">' + escapeHtml(m.name) + (isOwn ? ' <span class="status-badge badge-green" style="font-size:0.7rem;">أنت</span>' : '') + '</td>' +
        '<td class="num">' + s.total + '</td>' +
        '<td class="num" style="color:var(--green-text);font-weight:700;">' + s.green + '</td>' +
        '<td class="num" style="color:var(--yellow-text);font-weight:700;">' + s.yellow + '</td>' +
        '<td class="num" style="color:var(--red-text);font-weight:700;">' + s.red + '</td>' +
        '<td><span class="status-badge ' + bc + ' num">' + s.pct + '%</span></td>' +
        '<td><button type="button" class="btn btn-outline btn-sm btn-jump-member" data-jump-member="' + m.code + '">عرض</button></td>' +
      '</tr>';
    }).join('');

    return '<div class="glass-card" style="margin-top:16px;">' +
      '<details class="ranking-details" open>' +
        '<summary>' +
          '<span>📊 ترتيب أعضاء الفريق التنفيذي حسب الالتزام اليومي (<span class="num">' + DATA.members.length + '</span> عضوًا)</span>' +
          '<span style="font-size:0.82rem;color:var(--text-muted);">اضغط للطي / العرض</span>' +
        '</summary>' +
        '<div class="table-wrap" style="margin-top:12px;">' +
          '<table class="data-table">' +
            '<thead><tr><th>الترتيب</th><th>عضو الفريق التنفيذي</th><th>المدارس</th><th>مكتمل</th><th>بانتظار الإغلاق</th><th>متأخر</th><th>الالتزام</th><th>استعراض</th></tr></thead>' +
            '<tbody>' + rows + '</tbody>' +
          '</table>' +
        '</div>' +
      '</details>' +
    '</div>';
  }

  function renderKpiStrip(sum) {
    return '<div class="kpi-grid">' +
      '<div class="kpi-card"><div class="kpi-val">' + sum.total + '</div><div class="kpi-lbl">إجمالي المدارس</div></div>' +
      '<div class="kpi-card green"><div class="kpi-val">' + sum.green + '</div><div class="kpi-lbl">مكتمل (أخضر)</div></div>' +
      '<div class="kpi-card yellow"><div class="kpi-val">' + sum.yellow + '</div><div class="kpi-lbl">بانتظار الإغلاق (أصفر)</div></div>' +
      '<div class="kpi-card red"><div class="kpi-val">' + sum.red + '</div><div class="kpi-lbl">متأخر / لم يبدأ (أحمر)</div></div>' +
      '<div class="kpi-card gold"><div class="kpi-val">' + sum.pct + '%</div><div class="kpi-lbl">نسبة الالتزام اليومي</div></div>' +
    '</div>';
  }

  function renderSchoolCardHtml(item, dateStr, showMemberName) {
    const s = item.school;
    const st = item.status;
    const r = st.rec;
    const badgeCls = st.color === 'green' ? 'badge-green' : (st.color === 'yellow' ? 'badge-yellow' : 'badge-red');
    const waUrl = buildWhatsAppUrl(s, st, dateStr);
    const hasPhone = !!state.phones[s.id];

    return '<article class="school-card status-' + st.color + '">' +
      '<div class="school-head">' +
        '<div>' +
          '<h3 class="school-name">' + escapeHtml(s.name) + '</h3>' +
          '<div class="school-meta"><span class="num">' + escapeHtml(s.id) + '</span> • ' + escapeHtml(s.stage) + ' • ' + escapeHtml(s.gender) + (showMemberName ? (' • ' + escapeHtml(s.member)) : '') + '</div>' +
        '</div>' +
        '<span class="status-badge ' + badgeCls + '">' + st.label + '</span>' +
      '</div>' +
      '<div class="school-details">' +
        '<div>تثبيت الغياب: <strong>' + (r && r.absenceDone ? formatTimeArabic(r.absenceTime) : 'لم يُثبَّت') + '</strong></div>' +
        '<div>عدد الغائبين: <strong class="num">' + (r && r.absenceDone ? r.absentCount : '—') + '</strong></div>' +
        '<div>إغلاق اليوم: <strong>' + (r && r.closeDone ? formatTimeArabic(r.closeTime) : 'لم يُغلق') + '</strong></div>' +
        '<div>الحالة: <strong>' + st.subLabel + '</strong></div>' +
      '</div>' +
      (r && r.notes ? '<div class="school-note">ملاحظة: ' + escapeHtml(r.notes) + '</div>' : '') +
      '<div class="school-actions">' +
        (st.color !== 'green'
          ? '<a class="btn btn-wa" href="' + waUrl + '" target="_blank" rel="noopener">💬 تذكير واتساب</a>'
          : '') +
        '<button type="button" class="btn btn-outline btn-sm btn-edit-phone" data-school-id="' + escapeHtml(s.id) + '">' +
          (hasPhone ? '📱 تعديل الجوال' : '📱 إضافة جوال') +
        '</button>' +
      '</div>' +
    '</article>';
  }

  function renderMemberAccordionHtml(filteredSchools, dateStr, q) {
    const byMember = new Map();
    filteredSchools.forEach((s) => {
      if (!byMember.has(s.memberCode)) byMember.set(s.memberCode, []);
      byMember.get(s.memberCode).push(s);
    });

    const cards = DATA.members
      .filter((m) => byMember.has(m.code))
      .map((m) => {
        const mschools = byMember.get(m.code);
        const msum = summarizeSchools(mschools, dateStr);
        const isOpen = state.expandedMembers.has(m.code) || !!q;
        const gW = msum.total ? (msum.green / msum.total) * 100 : 0;
        const yW = msum.total ? (msum.yellow / msum.total) * 100 : 0;
        const rW = Math.max(0, 100 - gW - yW);
        return '<div class="member-row-card">' +
          '<button type="button" class="member-row-head" data-member-toggle="' + m.code + '">' +
            '<div>' +
              '<strong style="font-size:1rem;color:var(--navy-900);">' + escapeHtml(m.name) + '</strong>' +
              '<div style="font-size:0.82rem;color:var(--text-muted);margin-top:2px;">الرمز: <span class="num">' + m.code + '</span> • المدارس: <span class="num">' + msum.total + '</span> • مكتمل: <span class="num" style="color:var(--green-text);font-weight:700;">' + msum.green + '</span> • بانتظار الإغلاق: <span class="num" style="color:var(--yellow-text);font-weight:700;">' + msum.yellow + '</span> • متأخر: <span class="num" style="color:var(--red-text);font-weight:700;">' + msum.red + '</span></div>' +
            '</div>' +
            '<div style="display:flex;align-items:center;gap:10px;">' +
              '<div class="progress-bar">' +
                '<div class="prog-green" style="width:' + gW + '%"></div>' +
                '<div class="prog-yellow" style="width:' + yW + '%"></div>' +
                '<div class="prog-red" style="width:' + rW + '%"></div>' +
              '</div>' +
              '<strong class="num" style="min-width:42px;color:var(--navy-900);">' + msum.pct + '%</strong>' +
              '<span>' + (isOpen ? '▲' : '▼') + '</span>' +
            '</div>' +
          '</button>' +
          (isOpen
            ? '<div class="member-row-body"><div class="schools-grid" style="margin-top:12px;">' +
                msum.items.map((it) => renderSchoolCardHtml(it, dateStr, false)).join('') +
              '</div></div>'
            : '') +
        '</div>';
      }).join('');

    return '<div class="member-accordion">' +
      (cards || '<div class="glass-card" style="text-align:center;color:var(--text-muted);">لا توجد نتائج مطابقة للبحث أو التصفية.</div>') +
    '</div>';
  }

  // ====== MEMBER DASHBOARD (Sees own schools by default + ALL 42 members / 405 schools + Ranking) ======
  function renderMemberDashboard(container) {
    const ownCode = state.session.memberCode.toUpperCase();
    const ownSchools = schoolsByMember.get(ownCode) || [];
    const q = normalizeDigits(state.searchQuery).toLowerCase();

    // Determine base schools from memberFilter (unless quick search is active, which searches across all 405 schools!)
    let baseSchools = ownSchools;
    let isAllView = false;
    let activeTitle = 'مدارسي';

    if (q) {
      baseSchools = DATA.schools;
      isAllView = false;
      activeTitle = 'نتائج البحث في جميع مدارس القطاع';
    } else if (state.memberFilter === 'all') {
      baseSchools = DATA.schools;
      isAllView = true;
      activeTitle = 'جميع الأعضاء والمدارس';
    } else if (state.memberFilter !== 'mine') {
      baseSchools = schoolsByMember.get(state.memberFilter.toUpperCase()) || [];
      const mObj = memberByCode.get(state.memberFilter.toUpperCase());
      activeTitle = mObj ? ('مدارس: ' + mObj.name) : 'مدارس العضو';
    }

    const baseSum = summarizeSchools(baseSchools, state.selectedDate);

    // Filter schools by quick search, gender, stage, status
    const filteredSchools = baseSchools.filter((s) => {
      if (state.genderFilter !== 'all' && s.gender !== state.genderFilter) return false;
      if (state.stageFilter !== 'all' && s.stage !== state.stageFilter) return false;
      if (q) {
        const hay = (s.id + ' ' + s.name + ' ' + s.member + ' ' + s.memberCode).toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (state.statusFilter !== 'all') {
        const st = computeSchoolStatus(s.id, state.selectedDate);
        if (st.color !== state.statusFilter) return false;
      }
      return true;
    });

    const memberOptions =
      '<option value="mine"' + (state.memberFilter === 'mine' ? ' selected' : '') + '>مدارسي (' + ownSchools.length + ' مدرسة)</option>' +
      '<option value="all"' + (state.memberFilter === 'all' ? ' selected' : '') + '>جميع الأعضاء (' + DATA.members.length + ' عضوًا — ' + DATA.schools.length + ' مدرسة)</option>' +
      DATA.members.map((m) =>
        '<option value="' + escapeHtml(m.code) + '"' + (state.memberFilter === m.code ? ' selected' : '') + '>' + escapeHtml(m.name) + ' (' + m.schoolCount + ' مدرسة)</option>'
      ).join('');

    let mainListHtml = '';
    if (isAllView) {
      mainListHtml = renderMemberAccordionHtml(filteredSchools, state.selectedDate, q);
    } else {
      const fSum = summarizeSchools(filteredSchools, state.selectedDate);
      mainListHtml = fSum.items.length
        ? '<div class="schools-grid">' + fSum.items.map((it) => renderSchoolCardHtml(it, state.selectedDate, !!q)).join('') + '</div>'
        : '<div class="glass-card" style="text-align:center;color:var(--text-muted);">لا توجد مدارس مطابقة للبحث أو التصفية المختارة.</div>';
    }

    container.innerHTML =
      renderKpiStrip(baseSum) +
      '<div class="glass-card" style="margin-bottom:14px;padding:14px;">' +
        '<div class="toolbar" style="margin-bottom:10px;">' +
          '<select id="memberFilterSelect" class="form-select" style="flex:1;min-width:210px;" aria-label="تصفية حسب العضو">' +
            memberOptions +
          '</select>' +
          '<input type="search" id="memberQuickSearch" class="form-input" style="flex:1;min-width:210px;" placeholder="بحث سريع برقم المدرسة أو اسمها أو اسم العضو..." value="' + escapeHtml(state.searchQuery) + '">' +
          '<input type="date" id="datePicker" class="form-input code-ltr" style="width:auto;min-width:160px;" value="' + state.selectedDate + '">' +
        '</div>' +
        '<div class="toolbar" style="margin-bottom:10px;">' +
          '<select id="genderSelect" class="form-select" style="width:auto;min-width:120px;">' +
            '<option value="all"' + (state.genderFilter === 'all' ? ' selected' : '') + '>كل المدارس</option>' +
            '<option value="بنين"' + (state.genderFilter === 'بنين' ? ' selected' : '') + '>بنين</option>' +
            '<option value="بنات"' + (state.genderFilter === 'بنات' ? ' selected' : '') + '>بنات</option>' +
            '<option value="مستقلة"' + (state.genderFilter === 'مستقلة' ? ' selected' : '') + '>مستقلة</option>' +
          '</select>' +
          '<select id="stageSelect" class="form-select" style="width:auto;min-width:145px;">' +
            '<option value="all"' + (state.stageFilter === 'all' ? ' selected' : '') + '>كل المراحل</option>' +
            '<option value="المرحلة الإبتدائية"' + (state.stageFilter === 'المرحلة الإبتدائية' ? ' selected' : '') + '>الابتدائية</option>' +
            '<option value="المرحلة المتوسطة"' + (state.stageFilter === 'المرحلة المتوسطة' ? ' selected' : '') + '>المتوسطة</option>' +
            '<option value="المرحلة الثانوية"' + (state.stageFilter === 'المرحلة الثانوية' ? ' selected' : '') + '>الثانوية</option>' +
            '<option value="رياض الأطفال"' + (state.stageFilter === 'رياض الأطفال' ? ' selected' : '') + '>رياض الأطفال</option>' +
          '</select>' +
          '<div class="chip-row">' +
            '<button type="button" class="chip ' + (state.statusFilter === 'all' ? 'active' : '') + '" data-filter="all">الكل (' + baseSum.total + ')</button>' +
            '<button type="button" class="chip ' + (state.statusFilter === 'green' ? 'active' : '') + '" data-filter="green">مكتمل (' + baseSum.green + ')</button>' +
            '<button type="button" class="chip ' + (state.statusFilter === 'yellow' ? 'active' : '') + '" data-filter="yellow">بانتظار الإغلاق (' + baseSum.yellow + ')</button>' +
            '<button type="button" class="chip ' + (state.statusFilter === 'red' ? 'active' : '') + '" data-filter="red">متأخر / لم يبدأ (' + baseSum.red + ')</button>' +
          '</div>' +
          (state.apiUrl ? '<button type="button" id="btnRefreshNow" class="btn btn-outline btn-sm">🔄 تحديث</button>' : '') +
        '</div>' +
      '</div>' +
      mainListHtml +
      renderMembersRankingCard(state.selectedDate, ownCode, true);

    bindDashboardCommonEvents(container);

    const mf = document.getElementById('memberFilterSelect');
    if (mf) {
      mf.addEventListener('change', (e) => {
        state.memberFilter = e.target.value;
        state.searchQuery = '';
        renderMemberDashboard(container);
      });
    }
    const qs = document.getElementById('memberQuickSearch');
    if (qs) {
      qs.addEventListener('input', (e) => {
        state.searchQuery = e.target.value;
        renderMemberDashboard(container);
        const again = document.getElementById('memberQuickSearch');
        if (again) { again.focus(); again.setSelectionRange(again.value.length, again.value.length); }
      });
    }
    const gSel = document.getElementById('genderSelect');
    if (gSel) gSel.addEventListener('change', (e) => { state.genderFilter = e.target.value; renderMemberDashboard(container); });
    const stSel = document.getElementById('stageSelect');
    if (stSel) stSel.addEventListener('change', (e) => { state.stageFilter = e.target.value; renderMemberDashboard(container); });

    container.querySelectorAll('[data-member-toggle]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const code = btn.dataset.memberToggle;
        if (state.expandedMembers.has(code)) state.expandedMembers.delete(code);
        else state.expandedMembers.add(code);
        renderMemberDashboard(container);
      });
    });

    container.querySelectorAll('[data-jump-member]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const code = btn.dataset.jumpMember;
        state.memberFilter = (code.toUpperCase() === ownCode) ? 'mine' : code;
        state.searchQuery = '';
        renderMemberDashboard(container);
        window.scrollTo({ top: 0, behavior: 'smooth' });
      });
    });
  }

  // ====== SUPERVISOR DASHBOARD ======
  function renderSupervisorDashboard(container) {
    const q = normalizeDigits(state.searchQuery).toLowerCase();
    const filteredSchools = DATA.schools.filter((s) => {
      if (state.genderFilter !== 'all' && s.gender !== state.genderFilter) return false;
      if (state.stageFilter !== 'all' && s.stage !== state.stageFilter) return false;
      if (q) {
        const hay = (s.name + ' ' + s.id + ' ' + s.member + ' ' + s.memberCode).toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (state.statusFilter !== 'all') {
        const st = computeSchoolStatus(s.id, state.selectedDate);
        if (st.color !== state.statusFilter) return false;
      }
      return true;
    });

    const overallSum = summarizeSchools(DATA.schools, state.selectedDate);

    container.innerHTML =
      renderKpiStrip(overallSum) +
      '<div class="glass-card" style="margin-bottom:14px;padding:14px;">' +
        '<div class="toolbar" style="margin-bottom:10px;">' +
          '<input type="search" id="supSearch" class="form-input" style="flex:1;min-width:210px;" placeholder="بحث سريع برقم المدرسة أو اسمها أو اسم العضو..." value="' + escapeHtml(state.searchQuery) + '">' +
          '<input type="date" id="datePicker" class="form-input code-ltr" style="width:auto;min-width:160px;" value="' + state.selectedDate + '">' +
          '<select id="genderSelect" class="form-select" style="width:auto;min-width:120px;">' +
            '<option value="all"' + (state.genderFilter === 'all' ? ' selected' : '') + '>كل المدارس</option>' +
            '<option value="بنين"' + (state.genderFilter === 'بنين' ? ' selected' : '') + '>بنين</option>' +
            '<option value="بنات"' + (state.genderFilter === 'بنات' ? ' selected' : '') + '>بنات</option>' +
            '<option value="مستقلة"' + (state.genderFilter === 'مستقلة' ? ' selected' : '') + '>مستقلة</option>' +
          '</select>' +
          '<select id="stageSelect" class="form-select" style="width:auto;min-width:145px;">' +
            '<option value="all"' + (state.stageFilter === 'all' ? ' selected' : '') + '>كل المراحل</option>' +
            '<option value="المرحلة الإبتدائية"' + (state.stageFilter === 'المرحلة الإبتدائية' ? ' selected' : '') + '>الابتدائية</option>' +
            '<option value="المرحلة المتوسطة"' + (state.stageFilter === 'المرحلة المتوسطة' ? ' selected' : '') + '>المتوسطة</option>' +
            '<option value="المرحلة الثانوية"' + (state.stageFilter === 'المرحلة الثانوية' ? ' selected' : '') + '>الثانوية</option>' +
            '<option value="رياض الأطفال"' + (state.stageFilter === 'رياض الأطفال' ? ' selected' : '') + '>رياض الأطفال</option>' +
          '</select>' +
        '</div>' +
        '<div class="chip-row">' +
          '<button type="button" class="chip ' + (state.statusFilter === 'all' ? 'active' : '') + '" data-filter="all">الكل (' + overallSum.total + ')</button>' +
          '<button type="button" class="chip ' + (state.statusFilter === 'green' ? 'active' : '') + '" data-filter="green">مكتمل (' + overallSum.green + ')</button>' +
          '<button type="button" class="chip ' + (state.statusFilter === 'yellow' ? 'active' : '') + '" data-filter="yellow">بانتظار الإغلاق (' + overallSum.yellow + ')</button>' +
          '<button type="button" class="chip ' + (state.statusFilter === 'red' ? 'active' : '') + '" data-filter="red">متأخر / لم يبدأ (' + overallSum.red + ')</button>' +
          (state.apiUrl ? '<button type="button" id="btnRefreshNow" class="btn btn-outline btn-sm">🔄 تحديث</button>' : '') +
        '</div>' +
      '</div>' +
      renderMemberAccordionHtml(filteredSchools, state.selectedDate, q) +
      renderMembersRankingCard(state.selectedDate, null, false);

    bindDashboardCommonEvents(container);

    const sInput = document.getElementById('supSearch');
    if (sInput) {
      sInput.addEventListener('input', (e) => {
        state.searchQuery = e.target.value;
        renderSupervisorDashboard(container);
        const again = document.getElementById('supSearch');
        if (again) { again.focus(); again.setSelectionRange(again.value.length, again.value.length); }
      });
    }
    const gSel = document.getElementById('genderSelect');
    if (gSel) gSel.addEventListener('change', (e) => { state.genderFilter = e.target.value; renderSupervisorDashboard(container); });
    const stSel = document.getElementById('stageSelect');
    if (stSel) stSel.addEventListener('change', (e) => { state.stageFilter = e.target.value; renderSupervisorDashboard(container); });

    container.querySelectorAll('[data-member-toggle]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const code = btn.dataset.memberToggle;
        if (state.expandedMembers.has(code)) state.expandedMembers.delete(code);
        else state.expandedMembers.add(code);
        renderSupervisorDashboard(container);
      });
    });

    container.querySelectorAll('[data-jump-member]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const code = btn.dataset.jumpMember;
        state.expandedMembers.add(code);
        const m = memberByCode.get(code.toUpperCase());
        state.searchQuery = m ? m.name : code;
        renderSupervisorDashboard(container);
        window.scrollTo({ top: 0, behavior: 'smooth' });
      });
    });
  }

  function bindDashboardCommonEvents(container) {
    const dp = document.getElementById('datePicker');
    if (dp) {
      dp.addEventListener('change', (e) => {
        state.selectedDate = e.target.value || getRiyadhDateStr();
        renderWorkspaceView();
      });
    }
    container.querySelectorAll('[data-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.statusFilter = btn.dataset.filter;
        renderWorkspaceView();
      });
    });
    container.querySelectorAll('.btn-edit-phone').forEach((btn) => {
      btn.addEventListener('click', () => openPhoneModal(btn.dataset.schoolId));
    });
    const refBtn = document.getElementById('btnRefreshNow');
    if (refBtn) refBtn.addEventListener('click', () => syncFromCloud(false));
  }

  // ====== 3) REPORTS & HONOR BOARD (Covers ALL 42 members / 405 schools for everyone) ======
  function computePeriodStats(schools, daysCount) {
    const days = getRecentSchoolDays(daysCount);
    return schools.map((s) => {
      let absDays = 0, closeDays = 0, fullDays = 0, totalAbsent = 0;
      days.forEach((d) => {
        const r = getRecord(d, s.id);
        if (r && r.absenceDone) {
          absDays++;
          totalAbsent += Number(r.absentCount || 0);
        }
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
    const isMember = state.session.role === 'member';
    const ownCode = isMember ? state.session.memberCode.toUpperCase() : null;
    const ownSchools = getOwnSchools();
    const scopeSchools = (isMember && state.reportScope === 'mine') ? ownSchools : DATA.schools;

    const isWeekly = state.reportPeriod === 'weekly';
    const daysCount = isWeekly ? 5 : 20;
    const periodLabel = isWeekly ? 'التقرير الأسبوعي (آخر 5 أيام دراسية)' : 'التقرير الشهري (آخر 20 يومًا دراسيًا)';
    const stats = computePeriodStats(scopeSchools, daysCount);
    const allStatsForMembers = (scopeSchools.length === DATA.schools.length) ? stats : computePeriodStats(DATA.schools, daysCount);
    const memberRanking = computeMembersPeriodRanking(allStatsForMembers);

    const avgPct = stats.length ? Math.round(stats.reduce((acc, x) => acc + x.score, 0) / stats.length) : 0;
    const topHonor = stats.filter((x) => x.score > 0).slice(0, 9);

    const rq = normalizeDigits(state.reportSearchQuery).toLowerCase();
    const visibleStats = rq
      ? stats.filter((x) => (x.school.id + ' ' + x.school.name + ' ' + x.school.member).toLowerCase().includes(rq))
      : stats;

    const honorHtml = topHonor.length
      ? '<div class="honor-grid">' + topHonor.map((x, idx) =>
          '<div class="honor-item">' +
            '<div style="display:flex;align-items:center;gap:10px;min-width:0;">' +
              '<div class="honor-rank">' + (idx + 1) + '</div>' +
              '<div style="min-width:0;">' +
                '<div style="font-weight:700;font-size:0.94rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">' + escapeHtml(x.school.name) + '</div>' +
                '<div style="font-size:0.78rem;color:#cbd5e1;">إدارة المدرسة • <span class="num">' + escapeHtml(x.school.id) + '</span></div>' +
              '</div>' +
            '</div>' +
            '<span class="status-badge badge-green num">' + x.score + '%</span>' +
          '</div>'
        ).join('') + '</div>'
      : '<p style="text-align:center;color:#cbd5e1;margin:8px 0 0;">ستظهر المدارس المتميزة هنا فور بدء تسجيل الالتزام اليومي (أو يمكنك تحميل بيانات تجريبية من الإعدادات للمعاينة).</p>';

    const memberRankRows = memberRanking.map((mr, idx) => {
      const isOwn = ownCode && mr.code.toUpperCase() === ownCode;
      const bc = mr.avgPct >= 85 ? 'badge-green' : (mr.avgPct >= 50 ? 'badge-yellow' : 'badge-red');
      return '<tr class="' + (isOwn ? 'member-own-row' : '') + '">' +
        '<td class="num">' + (idx + 1) + '</td>' +
        '<td class="text-right">' + escapeHtml(mr.name) + (isOwn ? ' <span class="status-badge badge-green" style="font-size:0.7rem;">أنت</span>' : '') + '</td>' +
        '<td class="num">' + mr.schools + '</td>' +
        '<td class="num">' + mr.absPct + '%</td>' +
        '<td class="num">' + mr.closePct + '%</td>' +
        '<td><span class="status-badge ' + bc + ' num">' + mr.avgPct + '%</span></td>' +
      '</tr>';
    }).join('');

    const rowsHtml = visibleStats.map((x, idx) => {
      const bc = x.score >= 85 ? 'badge-green' : (x.score >= 50 ? 'badge-yellow' : 'badge-red');
      return '<tr>' +
        '<td class="num">' + (idx + 1) + '</td>' +
        '<td class="num">' + escapeHtml(x.school.id) + '</td>' +
        '<td class="text-right">' + escapeHtml(x.school.name) + '</td>' +
        '<td class="text-right">' + escapeHtml(x.school.member) + '</td>' +
        '<td>' + escapeHtml(x.school.stage) + '</td>' +
        '<td class="num">' + x.absDays + ' / ' + x.days + '</td>' +
        '<td class="num">' + x.closeDays + ' / ' + x.days + '</td>' +
        '<td class="num">' + x.totalAbsent + '</td>' +
        '<td><span class="status-badge ' + bc + ' num">' + x.score + '%</span></td>' +
      '</tr>';
    }).join('');

    container.innerHTML =
      '<div class="toolbar" style="justify-content:space-between;">' +
        '<div class="chip-row">' +
          '<button type="button" class="chip ' + (isWeekly ? 'active' : '') + '" data-period="weekly">تقرير أسبوعي (5 أيام)</button>' +
          '<button type="button" class="chip ' + (!isWeekly ? 'active' : '') + '" data-period="monthly">تقرير شهري (20 يومًا)</button>' +
          (isMember
            ? ('<button type="button" class="chip ' + (state.reportScope === 'all' ? 'active' : '') + '" data-rscope="all">جميع مدارس القطاع (' + DATA.schools.length + ')</button>' +
               '<button type="button" class="chip ' + (state.reportScope === 'mine' ? 'active' : '') + '" data-rscope="mine">مدارسي فقط (' + ownSchools.length + ')</button>')
            : '') +
        '</div>' +
        '<div style="display:flex;gap:8px;flex-wrap:wrap;">' +
          '<button type="button" id="btnPrintReport" class="btn btn-gold btn-sm">🖨️ طباعة التقرير</button>' +
          '<button type="button" id="btnExportCsv" class="btn btn-outline btn-sm">📊 تصدير ملف إكسل</button>' +
        '</div>' +
      '</div>' +

      '<!-- Honor Board Card (NO فكرة وتصميم credit line here per user preference) -->' +
      '<div class="honor-card">' +
        '<h3 class="honor-title">🏆 لوحة الشرف للمدارس الملتزمة</h3>' +
        '<p class="honor-sub">' + periodLabel + ' — متوسط الالتزام العام: <strong class="num" style="color:var(--gold-400);">' + avgPct + '%</strong></p>' +
        honorHtml +
      '</div>' +

      '<!-- Members Period Ranking Table (All 42 members) -->' +
      '<div class="glass-card" style="margin-bottom:16px;">' +
        '<details class="ranking-details" open>' +
          '<summary>' +
            '<span>🏅 ترتيب أعضاء الفريق التنفيذي — ' + periodLabel + '</span>' +
            '<span style="font-size:0.82rem;color:var(--text-muted);">اضغط للطي / العرض</span>' +
          '</summary>' +
          '<div class="table-wrap" style="margin-top:12px;">' +
            '<table class="data-table">' +
              '<thead><tr><th>الترتيب</th><th>عضو الفريق التنفيذي</th><th>عدد المدارس</th><th>نسبة التثبيت</th><th>نسبة الإغلاق</th><th>الالتزام الكلي</th></tr></thead>' +
              '<tbody>' + memberRankRows + '</tbody>' +
            '</table>' +
          '</div>' +
        '</details>' +
      '</div>' +

      '<div class="glass-card">' +
        '<div class="toolbar" style="justify-content:space-between;margin-bottom:12px;">' +
          '<h3 style="margin:0;color:var(--navy-900);">تفاصيل نسبة الالتزام لكل مدرسة (<span class="num">' + visibleStats.length + '</span>)</h3>' +
          '<input type="search" id="reportSearch" class="form-input" style="max-width:320px;" placeholder="بحث برقم المدرسة أو اسمها أو العضو..." value="' + escapeHtml(state.reportSearchQuery) + '">' +
        '</div>' +
        '<div class="table-wrap">' +
          '<table class="data-table">' +
            '<thead><tr><th>م</th><th>الرقم الوزاري</th><th>اسم المدرسة</th><th>عضو الفريق</th><th>المرحلة</th><th>أيام التثبيت</th><th>أيام الإغلاق</th><th>مجموع الغائبين</th><th>نسبة الالتزام</th></tr></thead>' +
            '<tbody>' + rowsHtml + '</tbody>' +
          '</table>' +
        '</div>' +
      '</div>';

    container.querySelectorAll('[data-period]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.reportPeriod = btn.dataset.period;
        renderReportsView(container);
      });
    });

    container.querySelectorAll('[data-rscope]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.reportScope = btn.dataset.rscope;
        renderReportsView(container);
      });
    });

    const rs = document.getElementById('reportSearch');
    if (rs) {
      rs.addEventListener('input', (e) => {
        state.reportSearchQuery = e.target.value;
        renderReportsView(container);
        const again = document.getElementById('reportSearch');
        if (again) { again.focus(); again.setSelectionRange(again.value.length, again.value.length); }
      });
    }

    document.getElementById('btnPrintReport').addEventListener('click', () => {
      buildPrintReport(visibleStats, periodLabel, avgPct);
      window.print();
    });

    document.getElementById('btnExportCsv').addEventListener('click', () => exportStatsCsv(visibleStats, periodLabel));
  }

  function buildPrintReport(stats, periodLabel, avgPct) {
    const today = getRiyadhDateStr();
    const highCount = stats.filter((x) => x.score >= 85).length;
    const lowCount = stats.filter((x) => x.score < 50).length;

    const rows = stats.map((x, i) =>
      '<tr>' +
        '<td class="num">' + (i + 1) + '</td>' +
        '<td class="num">' + escapeHtml(x.school.id) + '</td>' +
        '<td class="text-right">' + escapeHtml(x.school.name) + '</td>' +
        '<td class="text-right">' + escapeHtml(x.school.member) + '</td>' +
        '<td class="num">' + x.absDays + '/' + x.days + '</td>' +
        '<td class="num">' + x.closeDays + '/' + x.days + '</td>' +
        '<td class="num">' + x.totalAbsent + '</td>' +
        '<td class="num"><strong>' + x.score + '%</strong></td>' +
      '</tr>'
    ).join('');

    document.getElementById('printReportArea').innerHTML =
      '<div class="print-header">' +
        '<div>' +
          '<h2>منصة رصد — ' + escapeHtml(periodLabel) + '</h2>' +
          '<p>' + escapeHtml(getScopeTitle()) + ' &nbsp;|&nbsp; التاريخ: ' + getArabicDateLabel(today) + '</p>' +
        '</div>' +
        '<img src="./assets/logo_gold.png" alt="شعار وزارة التعليم">' +
      '</div>' +
      '<div class="print-kpis">' +
        '<div class="print-kpi"><span>إجمالي المدارس</span><strong>' + stats.length + '</strong></div>' +
        '<div class="print-kpi"><span>متوسط الالتزام</span><strong>' + avgPct + '%</strong></div>' +
        '<div class="print-kpi"><span>التزام مرتفع (85%+)</span><strong>' + highCount + '</strong></div>' +
        '<div class="print-kpi"><span>تحتاج متابعة (&lt;50%)</span><strong>' + lowCount + '</strong></div>' +
      '</div>' +
      '<table class="print-table">' +
        '<thead><tr><th>م</th><th>الرقم الوزاري</th><th>اسم المدرسة</th><th>عضو الفريق</th><th>التثبيت</th><th>الإغلاق</th><th>الغائبون</th><th>الالتزام</th></tr></thead>' +
        '<tbody>' + rows + '</tbody>' +
      '</table>' +
      '<div class="print-footer">' +
        '<div>فكرة وتصميم: عضو الفريق التنفيذي بمحافظة الدوادمي - قطاع السر - عبدالله خالد العتيبي &nbsp;|&nbsp; للتواصل: 0504153442</div>' +
        '<div style="margin-top:4px;">© ١٤٤٨هـ عبدالله خالد العتيبي – جميع الحقوق محفوظة، يُمنع النسخ أو إعادة النشر دون إذن</div>' +
      '</div>';
  }

  function exportStatsCsv(stats) {
    const header = ['م', 'الرقم الوزاري', 'اسم المدرسة', 'عضو الفريق', 'المرحلة', 'الجنس', 'أيام التثبيت', 'أيام الإغلاق', 'مجموع الغائبين', 'نسبة الالتزام'];
    const lines = [header.join(',')];
    stats.forEach((x, idx) => {
      const row = [
        idx + 1,
        x.school.id,
        '"' + x.school.name.replace(/"/g, '""') + '"',
        '"' + x.school.member.replace(/"/g, '""') + '"',
        '"' + x.school.stage + '"',
        '"' + x.school.gender + '"',
        x.absDays,
        x.closeDays,
        x.totalAbsent,
        x.score + '%'
      ];
      lines.push(row.join(','));
    });
    const blob = new Blob(['\uFEFF' + lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'rasd_report_' + getRiyadhDateStr() + '.csv';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast('تم تصدير التقرير بنجاح');
  }

  // ====== 4) SETTINGS & CLOUD SYNC VIEW ======
  function renderSettingsView(container) {
    const isSup = state.session.role === 'supervisor';
    const basePageUrl = window.location.origin + window.location.pathname;
    const shareableUrl = state.apiUrl ? (basePageUrl + '?api=' + encodeURIComponent(state.apiUrl)) : '';

    container.innerHTML =
      '<div class="principal-grid">' +
        '<div class="glass-card">' +
          '<h3 style="margin:0 0 12px;color:var(--navy-900);">⏰ مواعيد التثبيت والإغلاق اليومي</h3>' +
          '<p style="margin:0 0 14px;font-size:0.88rem;color:var(--text-muted);">تتحول بطاقة المدرسة تلقائيًا إلى اللون الأحمر عند تجاوز الموعد المحدد دون إتمام الإجراء.</p>' +
          '<div class="form-group">' +
            '<label class="form-label" for="setAbsenceTime">الوقت النهائي لتثبيت الغياب</label>' +
            '<input id="setAbsenceTime" class="form-input code-ltr" type="time" value="' + escapeHtml(state.settings.absenceDeadline) + '">' +
          '</div>' +
          '<div class="form-group">' +
            '<label class="form-label" for="setCloseTime">الوقت النهائي لإغلاق اليوم الدراسي</label>' +
            '<input id="setCloseTime" class="form-input code-ltr" type="time" value="' + escapeHtml(state.settings.closeDeadline) + '">' +
          '</div>' +
          (isSup
            ? '<div class="form-group"><label class="form-label" for="setSupCode">تغيير رمز مشرف القطاع (اختياري)</label><input id="setSupCode" class="form-input code-ltr" type="password" autocomplete="new-password" placeholder="اتركه فارغًا للإبقاء على الرمز الحالي" value=""></div>'
            : '') +
          '<button type="button" id="btnSaveDeadlines" class="btn btn-primary btn-block">💾 حفظ المواعيد والإعدادات</button>' +
        '</div>' +

        '<div class="glass-card">' +
          '<h3 style="margin:0 0 12px;color:var(--navy-900);">☁️ الربط السحابي عبر Google Sheets</h3>' +
          '<p style="margin:0 0 12px;font-size:0.88rem;color:var(--text-muted);">لتمكين مشاركة البيانات لحظيًا بين جميع المدارس والأعضاء ومشرف القطاع، الصق رابط تطبيق الويب الخاص بـ Google Apps Script هنا.</p>' +
          '<div class="form-group">' +
            '<label class="form-label" for="setApiUrl">رابط Google Apps Script</label>' +
            '<input id="setApiUrl" class="form-input code-ltr" type="url" placeholder="https://script.google.com/macros/s/.../exec" value="' + escapeHtml(state.apiUrl) + '">' +
          '</div>' +
          '<div style="display:flex;flex-wrap:wrap;gap:8px;margin-bottom:12px;">' +
            '<button type="button" id="btnSaveApi" class="btn btn-gold btn-sm">🔗 حفظ واختبار الاتصال</button>' +
            '<button type="button" id="btnSyncNow" class="btn btn-outline btn-sm">🔄 مزامنة الآن</button>' +
            (shareableUrl ? '<button type="button" id="btnCopyLinkedUrl" class="btn btn-green btn-sm">📋 نسخ رابط المنصة المربوط</button>' : '') +
          '</div>' +
          '<details style="background:rgba(11,31,58,0.04);padding:10px 12px;border-radius:10px;font-size:0.86rem;line-height:1.7;">' +
            '<summary style="cursor:pointer;font-weight:700;color:var(--navy-900);">📖 خطوات الربط بملف Google Sheets (دقيقتان فقط)</summary>' +
            '<ol style="margin:8px 0 0;padding-right:18px;">' +
              '<li>أنشئ جدول بيانات Google جديد في حسابك.</li>' +
              '<li>افتح: الإضافات ← برمجة تطبيقات Google.</li>' +
              '<li>امسح الكود الموجود والصق محتوى ملف <strong>Code.gs</strong> ثم احفظه.</li>' +
              '<li>اضغط نشر ← نشر جديد ← تطبيق ويب ← الوصول: <strong>أي شخص</strong>.</li>' +
              '<li>انسخ الرابط والصقه هنا ثم اضغط «حفظ واختبار الاتصال».</li>' +
              '<li>اضغط «نسخ رابط المنصة المربوط» وأرسله للمدارس والأعضاء في الواتساب.</li>' +
            '</ol>' +
          '</details>' +
        '</div>' +
      '</div>' +

      '<div class="glass-card" style="margin-top:16px;">' +
        '<h3 style="margin:0 0 10px;color:var(--navy-900);">🧪 أدوات المعاينة والبيانات المحلية</h3>' +
        '<p style="margin:0 0 12px;font-size:0.88rem;color:var(--text-muted);">يمكنك تحميل بيانات تجريبية سريعة لمعاينة البطاقات الملونة وترتيب الأعضاء ولوحة الشرف، ثم مسحها قبل الإطلاق الفعلي.</p>' +
        '<div style="display:flex;flex-wrap:wrap;gap:10px;">' +
          '<button type="button" id="btnLoadDemo" class="btn btn-outline btn-sm">✨ تحميل بيانات تجريبية للمعاينة</button>' +
          '<button type="button" id="btnClearDemo" class="btn btn-outline btn-sm" style="color:var(--red-text);border-color:var(--red-border);">🗑️ مسح البيانات المحلية</button>' +
        '</div>' +
      '</div>';

    document.getElementById('btnSaveDeadlines').addEventListener('click', async () => {
      state.settings.absenceDeadline = document.getElementById('setAbsenceTime').value || '08:00';
      state.settings.closeDeadline = document.getElementById('setCloseTime').value || '13:00';
      if (isSup) {
        const sc = normalizeDigits(document.getElementById('setSupCode').value).toUpperCase();
        if (sc) state.settings.supervisorCode = sc;
      }
      saveState();
      renderWorkspaceView();
      showToast('تم حفظ المواعيد والإعدادات بنجاح');
      await postToCloud({
        action: 'saveSettings',
        settings: {
          absenceDeadline: "'" + state.settings.absenceDeadline,
          closeDeadline: "'" + state.settings.closeDeadline,
          supervisorCode: state.settings.supervisorCode
        }
      });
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
          await navigator.clipboard.writeText(shareableUrl);
          showToast('تم نسخ رابط المنصة المربوط جاهزًا للإرسال في الواتساب');
        } catch (_) {
          prompt('انسخ الرابط التالي:', shareableUrl);
        }
      });
    }

    document.getElementById('btnLoadDemo').addEventListener('click', () => {
      loadDemoData();
      showToast('تم تحميل بيانات تجريبية للمعاينة');
      state.activeTab = 'dashboard';
      renderWorkspaceView();
    });

    document.getElementById('btnClearDemo').addEventListener('click', () => {
      state.records = {};
      saveState();
      showToast('تم مسح البيانات المحلية بنجاح');
      renderWorkspaceView();
    });
  }

  function loadDemoData() {
    const days = getRecentSchoolDays(5);
    days.forEach((d, dIdx) => {
      if (!state.records[d]) state.records[d] = {};
      DATA.schools.forEach((s, idx) => {
        const seed = (idx * 7 + dIdx * 3) % 10;
        if (dIdx === 0) {
          if (seed <= 4) {
            state.records[d][s.id] = { absenceDone: true, absentCount: (idx % 5) + 1, absenceTime: '07:45', closeDone: true, closeTime: '12:40', notes: '' };
          } else if (seed <= 7) {
            state.records[d][s.id] = { absenceDone: true, absentCount: (idx % 4), absenceTime: '07:55', closeDone: false, closeTime: '', notes: '' };
          } else {
            delete state.records[d][s.id];
          }
        } else {
          if (seed <= 7) {
            state.records[d][s.id] = { absenceDone: true, absentCount: (idx % 6), absenceTime: '07:48', closeDone: true, closeTime: '12:50', notes: '' };
          } else {
            state.records[d][s.id] = { absenceDone: true, absentCount: 2, absenceTime: '08:12', closeDone: false, closeTime: '', notes: 'تحديث نظام نور' };
          }
        }
      });
    });
    saveState();
  }

  // ====== PWA INSTALL (iOS Safari + Android Chrome) ======
  function initPwaInstall() {
    if ('serviceWorker' in navigator) {
      window.addEventListener('load', () => {
        navigator.serviceWorker.register('./sw.js').catch(() => {});
      });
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
  initLoginHelpers();
  initPwaInstall();
  renderApp();
  if (state.apiUrl) {
    syncFromCloud(true);
  }
})();
