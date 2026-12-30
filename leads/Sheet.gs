const TAB_NAME = 'Лист1';

function doPost(event) {
  let lock;
  try {
    const properties = PropertiesService.getScriptProperties();
    const key = properties.getProperty('NEGRONI_SHEETS_KEY');
    if (!key || !event.postData || event.postData.length > 2048) return result(false);
    const body = JSON.parse(event.postData.contents);
    if (typeof body.payload !== 'string' || typeof body.signature !== 'string') return result(false);
    const expected = Utilities.computeHmacSha256Signature(body.payload, key)
      .map(value => ((value + 256) % 256).toString(16).padStart(2, '0')).join('');
    if (!sameSignature(expected, body.signature)) return result(false);
    const { ts, email, phone } = JSON.parse(body.payload);
    if (!Number.isInteger(ts) || Math.abs(Date.now() / 1000 - ts) > 300 ||
        typeof email !== 'string' || email.length > 254 || !/^[a-z0-9][^\s@]*@[^\s@]+\.[^\s@]+$/i.test(email) ||
        typeof phone !== 'string' || !/^\+7[0-9]{10}$/.test(phone)) return result(false);

    lock = LockService.getScriptLock();
    lock.waitLock(10000);
    const sheet = SpreadsheetApp.openById(properties.getProperty('NEGRONI_SHEET_ID')).getSheetByName(TAB_NAME);
    const [emailTitle, phoneTitle] = sheet.getRange(1, 1, 1, 2).getValues()[0];
    if (emailTitle !== 'E-mail' || phoneTitle !== 'Телефон') return result(false);

    // Check exactly these two columns so a retry doesn't duplicate a successful export.
    const last = sheet.getLastRow();
    const previous = last > 1 ? sheet.getRange(2, 1, last - 1, 2).getDisplayValues() : [];
    const exists = previous.some(([savedEmail, savedPhone]) =>
      savedEmail.toLowerCase() === email.toLowerCase() && savedPhone === phone);
    if (!exists) {
      sheet.getRange(last + 1, 1, 1, 2).setNumberFormat('@').setValues([[email, phone]]);
      SpreadsheetApp.flush();
    }
    return result(true);
  } catch (error) {
    return result(false);
  } finally {
    if (lock && lock.hasLock()) lock.releaseLock();
  }
}

function sameSignature(left, right) {
  if (left.length !== right.length) return false;
  let difference = 0;
  for (let index = 0; index < left.length; index++) {
    difference |= left.charCodeAt(index) ^ right.charCodeAt(index);
  }
  return difference === 0;
}

function result(ok) {
  return ContentService.createTextOutput(JSON.stringify({ ok }))
    .setMimeType(ContentService.MimeType.JSON);
}
