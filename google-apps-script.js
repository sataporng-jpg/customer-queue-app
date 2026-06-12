const SHEET_NAME = "CustomerQueue";

function doPost(e) {
  const body = JSON.parse(e.postData.contents || "{}");
  const sheet = getSheet_();

  if (body.action === "ping") {
    return json_({ ok: true, message: "pong" });
  }

  if (body.action === "bulkUpsert") {
    (body.payload || []).forEach((item) => upsertRow_(sheet, item));
    return json_({ ok: true });
  }

  if (body.action === "upsert") {
    upsertRow_(sheet, body.payload);
    return json_({ ok: true });
  }

  return json_({ ok: false, message: "Unknown action" });
}

function getSheet_() {
  const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = spreadsheet.getSheetByName(SHEET_NAME);
  if (!sheet) sheet = spreadsheet.insertSheet(SHEET_NAME);

  const headers = [
    "id",
    "date",
    "queueNo",
    "name",
    "gender",
    "description",
    "woodCount",
    "price",
    "status",
    "note",
    "createdAt",
    "finishedAt"
  ];

  if (sheet.getLastRow() === 0) {
    sheet.appendRow(headers);
  }
  return sheet;
}

function upsertRow_(sheet, item) {
  if (!item || !item.id) return;
  const values = [
    item.id,
    item.date,
    item.queueNo,
    item.name,
    item.gender,
    item.description,
    item.woodCount,
    item.price,
    item.status,
    item.note,
    item.createdAt,
    item.finishedAt
  ];

  const data = sheet.getDataRange().getValues();
  const idColumn = 0;
  for (let row = 1; row < data.length; row += 1) {
    if (data[row][idColumn] === item.id) {
      sheet.getRange(row + 1, 1, 1, values.length).setValues([values]);
      return;
    }
  }
  sheet.appendRow(values);
}

function json_(value) {
  return ContentService
    .createTextOutput(JSON.stringify(value))
    .setMimeType(ContentService.MimeType.JSON);
}
