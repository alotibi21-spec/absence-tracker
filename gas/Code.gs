/**
 * منصة رصد — الخادم السحابي عبر Google Apps Script + Google Sheets
 * فكرة وتصميم: عضو الفريق التنفيذي بمحافظة الدوادمي - قطاع السر - عبدالله خالد العتيبي
 * © ١٤٤٨هـ جميع الحقوق محفوظة
 *
 * يُنشئ تلقائيًا 3 أوراق في ملف Google Sheets:
 * 1) السجلات: التاريخ | الرقم_الوزاري | اسم_المدرسة | رمز_العضو | تم_تثبيت_الغياب | عدد_الغائبين | وقت_التثبيت | تم_الإغلاق | وقت_الإغلاق | ملاحظات | آخر_تحديث
 * 2) الإعدادات: المفتاح | القيمة
 * 3) أرقام_المدارس: الرقم_الوزاري | رقم_الجوال
 */

const SHEET_RECORDS = 'السجلات';
const SHEET_SETTINGS = 'الإعدادات';
const SHEET_PHONES = 'أرقام_المدارس';

function ensureSheets_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();

  let sRec = ss.getSheetByName(SHEET_RECORDS);
  if (!sRec) {
    sRec = ss.insertSheet(SHEET_RECORDS);
    sRec.setRightToLeft(true);
    sRec.appendRow([
      'التاريخ', 'الرقم_الوزاري', 'اسم_المدرسة', 'رمز_العضو',
      'تم_تثبيت_الغياب', 'عدد_الغائبين', 'وقت_التثبيت',
      'تم_الإغلاق', 'وقت_الإغلاق', 'ملاحظات', 'آخر_تحديث'
    ]);
    sRec.getRange(1, 1, 1, 11).setFontWeight('bold').setBackground('#0b1f3a').setFontColor('#ffffff');
    sRec.setFrozenRows(1);
  }

  let sSet = ss.getSheetByName(SHEET_SETTINGS);
  if (!sSet) {
    sSet = ss.insertSheet(SHEET_SETTINGS);
    sSet.setRightToLeft(true);
    sSet.appendRow(['المفتاح', 'القيمة']);
    sSet.appendRow(['absenceDeadline', '08:00']);
    sSet.appendRow(['closeDeadline', '13:00']);
    sSet.appendRow(['supervisorCode', 'SUP2026']);
    sSet.getRange(1, 1, 1, 2).setFontWeight('bold').setBackground('#0b1f3a').setFontColor('#ffffff');
  }

  let sPh = ss.getSheetByName(SHEET_PHONES);
  if (!sPh) {
    sPh = ss.insertSheet(SHEET_PHONES);
    sPh.setRightToLeft(true);
    sPh.appendRow(['الرقم_الوزاري', 'رقم_الجوال']);
    sPh.getRange(1, 1, 1, 2).setFontWeight('bold').setBackground('#0b1f3a').setFontColor('#ffffff');
  }

  return { sRec, sSet, sPh };
}

function jsonOut_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function fmtDate_(v) {
  if (v instanceof Date) {
    return Utilities.formatDate(v, 'Asia/Riyadh', 'yyyy-MM-dd');
  }
  return String(v || '').trim();
}

function doGet(e) {
  try {
    const action = (e && e.parameter && e.parameter.action) ? e.parameter.action : 'sync';
    const { sRec, sSet, sPh } = ensureSheets_();

    if (action === 'ping') {
      return jsonOut_({ ok: true, message: 'متصل بنجاح بمنصة رصد', serverTime: new Date().toISOString() });
    }

    // Read settings
    const settings = { absenceDeadline: '08:00', closeDeadline: '13:00', supervisorCode: 'SUP2026' };
    const setRows = sSet.getDataRange().getDisplayValues();
    for (let i = 1; i < setRows.length; i++) {
      const k = String(setRows[i][0] || '').trim();
      const v = String(setRows[i][1] || '').trim();
      if (k) settings[k] = v;
    }

    // Read phones
    const phones = {};
    const phRows = sPh.getDataRange().getValues();
    for (let i = 1; i < phRows.length; i++) {
      const sid = String(phRows[i][0] || '').trim();
      const ph = String(phRows[i][1] || '').trim();
      if (sid && ph) phones[sid] = ph;
    }

    // Read records (optionally filtered by days back, default last 40 days)
    const daysBack = Number((e && e.parameter && e.parameter.days) || 220);
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - daysBack);
    const cutoffStr = Utilities.formatDate(cutoff, 'Asia/Riyadh', 'yyyy-MM-dd');

    const records = {};
    const recRows = sRec.getDataRange().getDisplayValues();
    for (let i = 1; i < recRows.length; i++) {
      const dateStr = fmtDate_(recRows[i][0]);
      const sid = String(recRows[i][1] || '').trim();
      if (!dateStr || !sid || dateStr < cutoffStr) continue;
      if (!records[dateStr]) records[dateStr] = {};
      records[dateStr][sid] = {
        absenceDone: recRows[i][4] === true || String(recRows[i][4]) === 'نعم' || String(recRows[i][4]) === 'true',
        absentCount: Number(recRows[i][5] || 0),
        absenceTime: String(recRows[i][6] || ''),
        closeDone: recRows[i][7] === true || String(recRows[i][7]) === 'نعم' || String(recRows[i][7]) === 'true',
        closeTime: String(recRows[i][8] || ''),
        notes: String(recRows[i][9] || ''),
        updatedAt: String(recRows[i][10] || '')
      };
    }

    return jsonOut_({ ok: true, settings, phones, records });
  } catch (err) {
    return jsonOut_({ ok: false, error: String(err) });
  }
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const body = JSON.parse((e && e.postData && e.postData.contents) ? e.postData.contents : '{}');
    const action = body.action || '';
    const { sRec, sSet, sPh } = ensureSheets_();
    const nowStr = Utilities.formatDate(new Date(), 'Asia/Riyadh', 'yyyy-MM-dd HH:mm:ss');

    if (action === 'saveRecord') {
      const dateStr = String(body.date || '').trim();
      const sid = String(body.schoolId || '').trim();
      const sname = String(body.schoolName || '').trim();
      const mcode = String(body.memberCode || '').trim();
      const rec = body.record || {};
      if (!dateStr || !sid) return jsonOut_({ ok: false, error: 'بيانات ناقصة' });

      const rows = sRec.getDataRange().getValues();
      let foundRow = -1;
      for (let i = 1; i < rows.length; i++) {
        if (fmtDate_(rows[i][0]) === dateStr && String(rows[i][1]).trim() === sid) {
          foundRow = i + 1;
          break;
        }
      }

      const rowValues = [
        dateStr,
        sid,
        sname,
        mcode,
        rec.absenceDone ? 'نعم' : 'لا',
        Number(rec.absentCount || 0),
        String(rec.absenceTime || ''),
        rec.closeDone ? 'نعم' : 'لا',
        String(rec.closeTime || ''),
        String(rec.notes || ''),
        nowStr
      ];

      if (foundRow > 0) {
        const rng = sRec.getRange(foundRow, 1, 1, 11);
        rng.setNumberFormat('@');
        rng.setValues([rowValues]);
      } else {
        sRec.appendRow(rowValues);
        const lastRow = sRec.getLastRow();
        sRec.getRange(lastRow, 7).setNumberFormat('@');
        sRec.getRange(lastRow, 9).setNumberFormat('@');
      }
      return jsonOut_({ ok: true, updatedAt: nowStr });
    }

    if (action === 'saveSettings') {
      const st = body.settings || {};
      const keys = ['absenceDeadline', 'closeDeadline', 'supervisorCode', 'memberCode', 'sectorChiefCode', 'teamChairCode', 'adminCode', 'thanksMessages'];
      const rows = sSet.getDataRange().getValues();
      keys.forEach((k) => {
        if (st[k] === undefined) return;
        let rowIdx = -1;
        for (let i = 1; i < rows.length; i++) {
          if (String(rows[i][0]).trim() === k) { rowIdx = i + 1; break; }
        }
        if (rowIdx > 0) {
          const cell = sSet.getRange(rowIdx, 2);
          cell.setNumberFormat('@');
          cell.setValue(String(st[k]).replace(/^'+/, ''));
        } else {
          sSet.appendRow([k, String(st[k]).replace(/^'+/, '')]);
          sSet.getRange(sSet.getLastRow(), 2).setNumberFormat('@');
        }
      });
      return jsonOut_({ ok: true });
    }

    if (action === 'savePhone') {
      const sid = String(body.schoolId || '').trim();
      const phone = String(body.phone || '').trim();
      if (!sid) return jsonOut_({ ok: false, error: 'رقم المدرسة مطلوب' });
      const rows = sPh.getDataRange().getValues();
      let rowIdx = -1;
      for (let i = 1; i < rows.length; i++) {
        if (String(rows[i][0]).trim() === sid) { rowIdx = i + 1; break; }
      }
      if (rowIdx > 0) sPh.getRange(rowIdx, 2).setValue(phone);
      else sPh.appendRow([sid, phone]);
      return jsonOut_({ ok: true });
    }

    return jsonOut_({ ok: false, error: 'إجراء غير معروف' });
  } catch (err) {
    return jsonOut_({ ok: false, error: String(err) });
  } finally {
    lock.releaseLock();
  }
}
