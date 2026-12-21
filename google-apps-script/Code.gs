/**
 * Google Apps Script Web App สำหรับเชื่อมต่อระบบจัดการเบิกจ่ายวัสดุ
 * สำนักงานปศุสัตว์อำเภอบ้านโฮ่ง กับ Google Sheets (Disbursement)
 *
 * วิธีติดตั้ง:
 * 1. เปิดไฟล์ Google Sheets ของคุณ -> เมนู "ส่วนขยาย (Extensions)" -> "Apps Script"
 * 2. ลบโค้ดเดิมออกทั้งหมด แล้ววางโค้ดไฟล์นี้ลงไป -> กดบันทึก (Ctrl+S)
 * 3. กด "ทำให้ใช้งานได้ (Deploy)" -> "การทำให้ใช้งานได้รายการใหม่ (New deployment)"
 * 4. เลือกประเภท: "เว็บแอป (Web app)"
 *    - เรียกใช้ในฐานะ: ฉัน (Me)
 *    - ผู้ที่มีสิทธิ์เข้าถึง: ทุกคน (Anyone)
 * 5. คัดลอก Web App URL ไปใส่ใน Environment Variable ชื่อ GOOGLE_APPS_SCRIPT_URL บน Vercel / AI Studio
 */

// (ไม่บังคับ) หากต้องการตั้งรหัสผ่านลับ ให้ใส่ค่าเดียวกันใน GOOGLE_APPS_SCRIPT_SECRET
var EXPECTED_SECRET = '';

function jsonResponse(payload) {
  return ContentService
    .createTextOutput(JSON.stringify(payload))
    .setMimeType(ContentService.MimeType.JSON);
}

function getSpreadsheet(body) {
  if (body && body.spreadsheetId) {
    try {
      return SpreadsheetApp.openById(body.spreadsheetId);
    } catch (e) {
      return SpreadsheetApp.getActiveSpreadsheet();
    }
  }
  return SpreadsheetApp.getActiveSpreadsheet();
}

function doGet() {
  return jsonResponse({
    ok: true,
    message: 'Ban Hong Livestock Office Google Sheets Bridge is running.',
  });
}

function doPost(e) {
  try {
    var body = JSON.parse(e.postData.contents || '{}');

    if (EXPECTED_SECRET && body.secret !== EXPECTED_SECRET) {
      return jsonResponse({ ok: false, error: 'Unauthorized secret' });
    }

    var ss = getSpreadsheet(body);
    var action = body.action;

    if (action === 'readAll') {
      var sheets = ss.getSheets();
      var tabs = [];
      var data = {};
      for (var i = 0; i < sheets.length; i++) {
        var sh = sheets[i];
        var title = sh.getName();
        tabs.push({ sheetId: sh.getSheetId(), title: title });
        var values = sh.getDataRange().getDisplayValues();
        data[title] = values;
      }
      return jsonResponse({
        ok: true,
        title: ss.getName(),
        tabs: tabs,
        data: data,
      });
    }

    if (action === 'initTabs') {
      var defs = body.tabs || [];
      for (var j = 0; j < defs.length; j++) {
        var def = defs[j];
        var existing = ss.getSheetByName(def.title);
        if (!existing) {
          existing = ss.insertSheet(def.title);
        }
        var firstRow = existing.getRange(1, 1, 1, def.headers.length).getValues()[0];
        var isEmpty = firstRow.every(function (c) { return String(c || '').trim() === ''; });
        if (isEmpty && def.headers && def.headers.length > 0) {
          existing.getRange(1, 1, 1, def.headers.length).setValues([def.headers]);
          existing.getRange(1, 1, 1, def.headers.length).setFontWeight('bold');
        }
      }
      return jsonResponse({ ok: true });
    }

    if (action === 'appendRows') {
      var targetAppend = ss.getSheetByName(body.sheetName);
      if (!targetAppend) {
        return jsonResponse({ ok: false, error: 'ไม่พบแผ่นงาน ' + body.sheetName });
      }
      var rows = body.rows || [];
      for (var r = 0; r < rows.length; r++) {
        targetAppend.appendRow(rows[r]);
      }
      return jsonResponse({ ok: true });
    }

    if (action === 'updateRow') {
      var targetUpdate = ss.getSheetByName(body.sheetName);
      if (!targetUpdate) {
        return jsonResponse({ ok: false, error: 'ไม่พบแผ่นงาน ' + body.sheetName });
      }
      var rowIndex = Number(body.rowIndex);
      var vals = body.values || [];
      if (rowIndex < 2 || vals.length === 0) {
        return jsonResponse({ ok: false, error: 'ข้อมูลแถวไม่ถูกต้อง' });
      }
      targetUpdate.getRange(rowIndex, 1, 1, vals.length).setValues([vals]);
      return jsonResponse({ ok: true });
    }

    if (action === 'deleteRow') {
      var targetDelete = ss.getSheetByName(body.sheetName);
      if (!targetDelete) {
        return jsonResponse({ ok: false, error: 'ไม่พบแผ่นงาน ' + body.sheetName });
      }
      var delIndex = Number(body.rowIndex);
      if (delIndex < 2) {
        return jsonResponse({ ok: false, error: 'ไม่สามารถลบแถวหัวตารางได้' });
      }
      targetDelete.deleteRow(delIndex);
      return jsonResponse({ ok: true });
    }

    return jsonResponse({ ok: false, error: 'Unknown action: ' + action });
  } catch (err) {
    return jsonResponse({
      ok: false,
      error: err && err.message ? err.message : String(err),
    });
  }
}
