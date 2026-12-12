/**
 * Catalogue Studio — Google Sheet bridge.
 * Paste this whole file into Extensions > Apps Script of the owner's own Google Sheet.
 * Setup steps: docs/GOOGLE-SHEET.md in the catalogue-system repo.
 *
 * The app sends all sizes here ("Send to Google Sheet") and reads them back for review
 * ("Get updates from Google Sheet"). This script never saves anything into the app.
 *
 * @OnlyCurrentDoc
 */

var PRODUCTS = "Products", SUMMARY = "Summary", LISTS = "Lists", HELP = "Help";
var CHANGED = "#fff2cc";
var MONEY = ["Selling price", "MRP"];
var WHOLE = ["Items per Pack", "Packs per Carton", "Minimum order"];
var READ_ONLY = ["Status", "Has photo", "Product ID", "Variant ID", "Row check"];
var HIDDEN = ["Product ID", "Variant ID", "Row check"];
var COLORS = { header: "#12464f", headerText: "#ffffff", band: "#f5f8fa", ready: "#d9f2e3", readyText: "#1b5e20",
  draft: "#eef1f5", draftText: "#4a5560", review: "#fde2e1", reviewText: "#b3261e", missing: "#fdecea", muted: "#7a8691" };
var WIDTHS = { "Status": 105, "Product name": 230, "Size": 110, "Brand": 110, "Unit": 80, "Selling price": 105, "MRP": 95,
  "Items per Pack": 90, "Packs per Carton": 95, "Minimum order": 90, "Minimum order unit": 105, "Lid included": 85,
  "Stock status": 110, "Category": 210, "Department": 180, "SKU": 100, "Has photo": 80 };
var NOTES = {
  "Status": "Set Ready only in the app. Ready needs a real photo, size, unit and a rate (or Ask for quote).",
  "Product name": "Changing it renames the product for all its sizes.",
  "Selling price": "Blank cells keep the app value. To clear a value, do it in the app.",
  "Category": "Pick from the list. Changing it moves the whole product.",
  "Has photo": "Add photos in the app."
};

// ---------- Menu ----------
function onOpen() {
  SpreadsheetApp.getUi().createMenu("Catalogue Studio")
    .addItem("Show connection code", "showConnectionCode")
    .addItem("Clear change marks", "clearChangeMarks")
    .addSeparator()
    .addItem("Change connection key", "changeConnectionKey")
    .addToUi();
}

function showConnectionCode() {
  var ui = SpreadsheetApp.getUi();
  var url = ScriptApp.getService().getUrl();
  if (!url) {
    ui.alert("Deploy first", "In Apps Script choose Deploy > New deployment > Web app.\nExecute as: Me. Who has access: Anyone.\nThen open this menu again.", ui.ButtonSet.OK);
    return;
  }
  var code = url + "#key=" + key_();
  var html = HtmlService.createHtmlOutput(
    '<div style="font:14px Arial,sans-serif;color:#222">' +
    '<p>Copy this code. In Catalogue Studio open <b>Products &gt; More (⋯) &gt; Catalogue Excel &gt; Google Sheets or CSV</b> and paste it in <b>Connection code</b>.</p>' +
    '<textarea readonly onclick="this.select()" style="width:100%;height:110px;font:12px monospace">' + escapeHtml_(code) + '</textarea>' +
    '<p style="font-size:12px;color:#666">Keep it private. Anyone with this code can read and replace the Products tab. ' +
    'Use Change connection key if it was shared by mistake.</p></div>').setWidth(480).setHeight(280);
  ui.showModalDialog(html, "Connection code");
}

function changeConnectionKey() {
  var ui = SpreadsheetApp.getUi();
  if (ui.alert("Change connection key?", "The app will need the new code on every device.", ui.ButtonSet.OK_CANCEL) !== ui.Button.OK) return;
  PropertiesService.getScriptProperties().deleteProperty("KEY");
  showConnectionCode();
}

function clearChangeMarks() {
  var sh = SpreadsheetApp.getActive().getSheetByName(PRODUCTS);
  if (!sh || sh.getLastRow() < 2) return;
  var range = sh.getRange(2, 1, sh.getLastRow() - 1, sh.getLastColumn());
  var bg = range.getBackgrounds().map(function (row) { return row.map(function (c) { return c.toLowerCase() === CHANGED ? null : c; }); });
  range.setBackgrounds(bg);
}

// Yellow mark on every cell the owner edits in Products, so it is easy to see what will go to the app.
function onEdit(e) {
  var r = e && e.range;
  if (!r) return;
  var sh = r.getSheet();
  if (sh.getName() !== PRODUCTS || r.getLastRow() < 2) return;
  var top = Math.max(r.getRow(), 2);
  sh.getRange(top, r.getColumn(), r.getLastRow() - top + 1, r.getNumColumns()).setBackground(CHANGED);
}

// ---------- Web app ----------
function doGet() {
  return json_({ ok: false, error: "Use the Catalogue Studio app." });
}

function doPost(e) {
  var req;
  try { req = JSON.parse(e.postData.contents); } catch (err) { return json_({ ok: false, error: "Bad request." }); }
  if (!validKey_(req.key)) return json_({ ok: false, error: "Wrong key. Copy the connection code again from the Sheet menu." });
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) return json_({ ok: false, error: "The Sheet is busy. Try again in a minute." });
  try {
    if (req.action === "read") return json_(read_());
    if (req.action === "write") return json_(write_(req));
    return json_({ ok: false, error: "Unknown action." });
  } catch (err) {
    return json_({ ok: false, error: String((err && err.message) || err) });
  } finally {
    lock.releaseLock();
  }
}

function read_() {
  var sh = SpreadsheetApp.getActive().getSheetByName(PRODUCTS);
  if (!sh || sh.getLastRow() < 1) return { ok: true, rows: [] };
  var values = sh.getRange(1, 1, sh.getLastRow(), sh.getLastColumn()).getDisplayValues();
  var rows = values.filter(function (r, i) { return i === 0 || r.some(function (c) { return String(c).trim() !== ""; }); });
  return { ok: true, rows: rows, sentAt: PropertiesService.getScriptProperties().getProperty("SENT_AT") || "" };
}

function write_(req) {
  var rows = req.rows, lists = req.lists || {};
  if (!Array.isArray(rows) || !Array.isArray(rows[0]) || rows.length > 5001) throw new Error("Bad rows.");
  var header = rows[0], cols = header.length;
  if (header.indexOf("Variant ID") < 0 || header.indexOf("Product name") < 0) throw new Error("Bad header.");
  rows.forEach(function (r) { if (!Array.isArray(r) || r.length !== cols) throw new Error("Bad row length."); });

  var ss = SpreadsheetApp.getActive();
  var sh = ss.getSheetByName(PRODUCTS);
  if (sh && !req.force) {
    var pending = pendingMarks_(sh);
    if (pending) return { ok: false, pending: pending };
  }
  if (!sh) sh = ss.insertSheet(PRODUCTS, 0);
  var listInfo = writeLists_(ss, lists);
  writeProducts_(sh, rows, listInfo);
  var sentAt = Utilities.formatDate(new Date(), "Asia/Kolkata", "d MMM yyyy, h:mm a");
  PropertiesService.getScriptProperties().setProperty("SENT_AT", sentAt);
  writeSummary_(ss, header, sentAt);
  writeHelp_(ss);
  ss.setActiveSheet(sh);
  return { ok: true, written: rows.length - 1 };
}

// ---------- Products tab ----------
function writeProducts_(sh, rows, listInfo) {
  var header = rows[0], cols = header.length, n = rows.length;
  resetSheet_(sh);
  var maxRows = Math.max(n + 200, 300);
  ensureSize_(sh, maxRows, cols);
  var col = function (name) { return header.indexOf(name) + 1; };

  // Plain text everywhere first, so sizes like 1/2 or 10-12 never turn into dates.
  sh.getRange(1, 1, maxRows, cols).setNumberFormat("@").setFontSize(10).setVerticalAlignment("middle");
  MONEY.forEach(function (h) { if (col(h)) sh.getRange(2, col(h), maxRows - 1, 1).setNumberFormat('[$₹]#,##0.00'); });
  WHOLE.forEach(function (h) { if (col(h)) sh.getRange(2, col(h), maxRows - 1, 1).setNumberFormat("0"); });

  var data = rows.map(function (r, i) {
    if (i === 0) return r;
    return r.map(function (v, j) {
      var h = header[j], s = v == null ? "" : String(v);
      return (MONEY.indexOf(h) >= 0 || WHOLE.indexOf(h) >= 0) && s !== "" && !isNaN(Number(s)) ? Number(s) : s;
    });
  });
  sh.getRange(1, 1, n, cols).setValues(data);

  // Header, freeze, banding, filter, widths.
  sh.getRange(1, 1, 1, cols).setFontWeight("bold").setFontColor(COLORS.headerText).setWrap(true).setHorizontalAlignment("center");
  sh.setRowHeight(1, 38);
  sh.setFrozenRows(1);
  sh.setFrozenColumns(2);
  var banding = sh.getRange(1, 1, maxRows, cols).applyRowBanding(SpreadsheetApp.BandingTheme.LIGHT_GREY, true, false);
  banding.setHeaderRowColor(COLORS.header).setFirstRowColor("#ffffff").setSecondRowColor(COLORS.band);
  sh.getRange(1, 1, Math.max(n, 2), cols).createFilter();
  header.forEach(function (h, j) { if (WIDTHS[h]) sh.setColumnWidth(j + 1, WIDTHS[h]); });
  Object.keys(NOTES).forEach(function (h) { if (col(h)) sh.getRange(1, col(h)).setNote(NOTES[h]); });
  [col("Status"), col("Has photo"), col("Unit"), col("Lid included"), col("Minimum order unit")].forEach(function (c) {
    if (c) sh.getRange(2, c, maxRows - 1, 1).setHorizontalAlignment("center");
  });
  if (col("Has photo")) sh.getRange(2, col("Has photo"), maxRows - 1, 1).setFontColor(COLORS.muted);

  // Dropdowns and number checks.
  var list = function (values, help) {
    return SpreadsheetApp.newDataValidation().requireValueInList(values, true).setAllowInvalid(false).setHelpText(help).build();
  };
  var units = listInfo.units.length ? listInfo.units : ["Piece"];
  if (col("Unit")) sh.getRange(2, col("Unit"), maxRows - 1, 1).setDataValidation(list(units, "Pick a unit from the list."));
  if (col("Minimum order unit")) sh.getRange(2, col("Minimum order unit"), maxRows - 1, 1).setDataValidation(list(units, "Pick a unit from the list."));
  if (col("Stock status") && listInfo.stock.length) sh.getRange(2, col("Stock status"), maxRows - 1, 1).setDataValidation(list(listInfo.stock, "Pick a stock status."));
  if (col("Lid included")) sh.getRange(2, col("Lid included"), maxRows - 1, 1).setDataValidation(list(["Yes", "No"], "Yes or No."));
  if (col("Category") && listInfo.categoryRange) sh.getRange(2, col("Category"), maxRows - 1, 1).setDataValidation(
    SpreadsheetApp.newDataValidation().requireValueInRange(listInfo.categoryRange, true).setAllowInvalid(false).setHelpText("Pick a category from your master.").build());
  if (col("Department") && listInfo.departmentRange) sh.getRange(2, col("Department"), maxRows - 1, 1).setDataValidation(
    SpreadsheetApp.newDataValidation().requireValueInRange(listInfo.departmentRange, true).setAllowInvalid(false).setHelpText("Pick a department.").build());
  MONEY.forEach(function (h) {
    if (col(h)) sh.getRange(2, col(h), maxRows - 1, 1).setDataValidation(SpreadsheetApp.newDataValidation()
      .requireNumberBetween(0, 10000000).setAllowInvalid(false).setHelpText("Enter a price like 120 or 120.50.").build());
  });
  WHOLE.forEach(function (h) {
    if (col(h)) sh.getRange(2, col(h), maxRows - 1, 1).setDataValidation(SpreadsheetApp.newDataValidation()
      .requireNumberBetween(1, 1000000).setAllowInvalid(false).setHelpText("Enter a whole number, for example 50.").build());
  });

  // Colours: status, MRP below selling price, missing selling price.
  var rules = [];
  var L = function (name) { return letter_(col(name)); };
  if (col("Status")) {
    var s = sh.getRange(2, col("Status"), maxRows - 1, 1);
    rules.push(SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo("Ready").setBackground(COLORS.ready).setFontColor(COLORS.readyText).setBold(true).setRanges([s]).build());
    rules.push(SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo("Needs review").setBackground(COLORS.review).setFontColor(COLORS.reviewText).setBold(true).setRanges([s]).build());
    rules.push(SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo("Draft").setBackground(COLORS.draft).setFontColor(COLORS.draftText).setRanges([s]).build());
  }
  if (col("MRP") && col("Selling price")) {
    rules.push(SpreadsheetApp.newConditionalFormatRule()
      .whenFormulaSatisfied("=AND(ISNUMBER($" + L("MRP") + "2),ISNUMBER($" + L("Selling price") + "2),$" + L("MRP") + "2<$" + L("Selling price") + "2)")
      .setBackground(COLORS.review).setFontColor(COLORS.reviewText).setBold(true).setRanges([sh.getRange(2, col("MRP"), maxRows - 1, 1)]).build());
    rules.push(SpreadsheetApp.newConditionalFormatRule()
      .whenFormulaSatisfied("=AND($" + L("Product name") + "2<>\"\",$" + L("Selling price") + "2=\"\")")
      .setBackground(COLORS.missing).setRanges([sh.getRange(2, col("Selling price"), maxRows - 1, 1)]).build());
  }
  sh.setConditionalFormatRules(rules);

  // Read-only columns: warning if edited; IDs hidden.
  READ_ONLY.forEach(function (h) {
    if (col(h)) sh.getRange(1, col(h), maxRows, 1).protect().setDescription("Catalogue Studio: set in the app").setWarningOnly(true);
  });
  sh.getRange(1, 1, 1, cols).protect().setDescription("Catalogue Studio: header").setWarningOnly(true);
  HIDDEN.forEach(function (h) { if (col(h)) sh.hideColumns(col(h)); });
}

function resetSheet_(sh) {
  var filter = sh.getFilter();
  if (filter) filter.remove();
  sh.getBandings().forEach(function (b) { b.remove(); });
  sh.setConditionalFormatRules([]);
  sh.getProtections(SpreadsheetApp.ProtectionType.RANGE).forEach(function (p) {
    if (String(p.getDescription()).indexOf("Catalogue Studio") === 0) p.remove();
  });
  sh.showColumns(1, sh.getMaxColumns());
  var all = sh.getRange(1, 1, sh.getMaxRows(), sh.getMaxColumns());
  all.clearDataValidations();
  all.clearNote();
  all.clear();
  sh.setFrozenRows(0);
  sh.setFrozenColumns(0);
}

function pendingMarks_(sh) {
  if (sh.getLastRow() < 2) return 0;
  var n = 0;
  sh.getRange(2, 1, sh.getLastRow() - 1, sh.getLastColumn()).getBackgrounds().forEach(function (row) {
    row.forEach(function (c) { if (c.toLowerCase() === CHANGED) n++; });
  });
  return n;
}

// ---------- Lists tab (dropdown sources) ----------
function writeLists_(ss, lists) {
  var sh = ss.getSheetByName(LISTS) || ss.insertSheet(LISTS);
  resetSheet_(sh);
  var pairs = [], departments = [];
  (lists.departments || []).forEach(function (d) {
    var name = String(d[0]); departments.push([name]);
    (d[1] || []).forEach(function (c) { pairs.push([name, String(c)]); });
  });
  var units = (lists.units || []).map(String), stock = (lists.stock || []).map(String);
  var height = Math.max(pairs.length, departments.length, units.length, stock.length) + 1;
  ensureSize_(sh, height + 5, 6);
  sh.getRange(1, 1, height + 5, 6).setNumberFormat("@");
  sh.getRange(1, 1, 1, 6).setValues([["Department", "Category", "", "Departments", "Units", "Stock status"]])
    .setFontWeight("bold").setFontColor(COLORS.headerText).setBackground(COLORS.header);
  if (pairs.length) sh.getRange(2, 1, pairs.length, 2).setValues(pairs);
  if (departments.length) sh.getRange(2, 4, departments.length, 1).setValues(departments);
  if (units.length) sh.getRange(2, 5, units.length, 1).setValues(units.map(function (u) { return [u]; }));
  if (stock.length) sh.getRange(2, 6, stock.length, 1).setValues(stock.map(function (s) { return [s]; }));
  sh.setFrozenRows(1);
  [180, 230, 30, 190, 110, 120].forEach(function (w, i) { sh.setColumnWidth(i + 1, w); });
  sh.getRange(1, 1, height + 5, 6).protect().setDescription("Catalogue Studio: lists come from the app").setWarningOnly(true);
  ss.setActiveSheet(sh); ss.moveActiveSheet(ss.getNumSheets());
  return {
    categoryRange: pairs.length ? sh.getRange(2, 2, pairs.length, 1) : null,
    departmentRange: departments.length ? sh.getRange(2, 4, departments.length, 1) : null,
    units: units, stock: stock
  };
}

// ---------- Summary tab (live formulas) ----------
function writeSummary_(ss, header, sentAt) {
  var sh = ss.getSheetByName(SUMMARY) || ss.insertSheet(SUMMARY);
  resetSheet_(sh);
  ensureSize_(sh, 200, 6);
  var c = function (name) { return "Products!" + letter_(header.indexOf(name) + 1) + "2:" + letter_(header.indexOf(name) + 1); };
  var id = c("Variant ID"), status = c("Status"), photo = c("Has photo"), price = c("Selling price"), category = c("Category");
  sh.getRange("A1").setValue("Catalogue summary").setFontSize(16).setFontWeight("bold").setFontColor(COLORS.header);
  sh.getRange("A2").setValue("Last sent from the app: " + sentAt).setFontColor(COLORS.muted);
  var cards = [
    ["Sizes", "=COUNTA(" + id + ")"],
    ["Ready", "=COUNTIF(" + status + ",\"Ready\")"],
    ["Draft", "=COUNTIF(" + status + ",\"Draft\")"],
    ["Needs review", "=COUNTIF(" + status + ",\"Needs review\")"],
    ["Without photo", "=COUNTIFS(" + id + ",\"<>\"," + photo + ",\"No\")"],
    ["Without selling price", "=COUNTIFS(" + id + ",\"<>\"," + price + ",\"\")"],
    ["Ready %", "=IFERROR(B5/B4,0)"]
  ];
  sh.getRange(4, 1, cards.length, 2).setValues(cards);
  sh.getRange(4, 1, cards.length, 1).setFontWeight("bold");
  sh.getRange(4, 2, cards.length, 1).setFontSize(12).setHorizontalAlignment("right");
  sh.getRange("B10").setNumberFormat("0%");
  sh.getRange("A12:F12").setValues([["Category", "Sizes", "Ready", "Without photo", "Without price", "Ready %"]])
    .setFontWeight("bold").setFontColor(COLORS.headerText).setBackground(COLORS.header);
  sh.getRange("A13").setFormula("=IFERROR(SORT(UNIQUE(FILTER(" + category + "," + id + "<>\"\"))),\"\")");
  sh.getRange("B13").setFormula("=ARRAYFORMULA(IF(A13:A=\"\",\"\",COUNTIFS(" + category + ",A13:A," + id + ",\"<>\")))");
  sh.getRange("C13").setFormula("=ARRAYFORMULA(IF(A13:A=\"\",\"\",COUNTIFS(" + category + ",A13:A," + status + ",\"Ready\")))");
  sh.getRange("D13").setFormula("=ARRAYFORMULA(IF(A13:A=\"\",\"\",COUNTIFS(" + category + ",A13:A," + id + ",\"<>\"," + photo + ",\"No\")))");
  sh.getRange("E13").setFormula("=ARRAYFORMULA(IF(A13:A=\"\",\"\",COUNTIFS(" + category + ",A13:A," + id + ",\"<>\"," + price + ",\"\")))");
  sh.getRange("F13").setFormula("=ARRAYFORMULA(IF(A13:A=\"\",\"\",IFERROR(C13:C/B13:B,0)))");
  sh.getRange("F13:F200").setNumberFormat("0%");
  sh.setConditionalFormatRules([
    SpreadsheetApp.newConditionalFormatRule().setGradientMinpointWithValue("#f8d7da", SpreadsheetApp.InterpolationType.NUMBER, "0")
      .setGradientMidpointWithValue("#fff3cd", SpreadsheetApp.InterpolationType.NUMBER, "0.5")
      .setGradientMaxpointWithValue("#d9f2e3", SpreadsheetApp.InterpolationType.NUMBER, "1")
      .setRanges([sh.getRange("F13:F200")]).build()
  ]);
  sh.setFrozenRows(12);
  [230, 80, 80, 110, 110, 80].forEach(function (w, i) { sh.setColumnWidth(i + 1, w); });
  sh.getRange(1, 1, 200, 6).protect().setDescription("Catalogue Studio: summary formulas").setWarningOnly(true);
  ss.setActiveSheet(sh); ss.moveActiveSheet(2);
}

// ---------- Help tab ----------
function writeHelp_(ss) {
  var sh = ss.getSheetByName(HELP) || ss.insertSheet(HELP);
  resetSheet_(sh);
  var lines = [
    ["How this Sheet works"],
    ["1. In the app, Send to Google Sheet fills the Products tab with every size."],
    ["2. Edit here: names, sizes, brand, unit, prices, packing, minimum order, stock, category, SKU. Edited cells turn yellow."],
    ["3. Add a new product or size on an empty row at the bottom (leave the hidden ID columns blank). It is saved as Draft."],
    ["4. In the app, Get updates from Google Sheet shows every change. Nothing is saved until you press Save."],
    ["5. After saving, the app sends fresh data back here and the yellow marks go away."],
    [""],
    ["Rules"],
    ["• Status, Has photo and the hidden ID columns are set by the app. Mark Ready and add photos only in the app."],
    ["• Blank cells keep the app value. To clear a value, do it in the app."],
    ["• Rows are never deleted from the app through this Sheet. Delete or archive in the app."],
    ["• If a size was also changed in the app after sending, the app shows it as Check so nothing is overwritten by mistake."],
    ["• Purchase prices, private notes and photos are not in this Sheet. Do not share this Sheet with customers."],
    ["• Red MRP means MRP is lower than the selling price. Pink selling price means it is missing."]
  ];
  ensureSize_(sh, lines.length + 2, 1);
  sh.getRange(1, 1, lines.length, 1).setValues(lines).setWrap(true).setFontSize(11);
  sh.getRange("A1").setFontSize(16).setFontWeight("bold").setFontColor(COLORS.header);
  sh.getRange("A8").setFontWeight("bold").setFontColor(COLORS.header);
  sh.setColumnWidth(1, 760);
  ss.setActiveSheet(sh); ss.moveActiveSheet(ss.getNumSheets() - 1);
}

// ---------- Helpers ----------
function key_() {
  var props = PropertiesService.getScriptProperties();
  var key = props.getProperty("KEY");
  if (!key) {
    key = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, "").toLowerCase();
    props.setProperty("KEY", key);
  }
  return key;
}

function validKey_(given) {
  var key = PropertiesService.getScriptProperties().getProperty("KEY");
  if (!key || typeof given !== "string" || given.length !== key.length) return false;
  var diff = 0;
  for (var i = 0; i < key.length; i++) diff |= key.charCodeAt(i) ^ given.charCodeAt(i);
  return diff === 0;
}

function ensureSize_(sh, rows, cols) {
  if (sh.getMaxRows() < rows) sh.insertRowsAfter(sh.getMaxRows(), rows - sh.getMaxRows());
  if (sh.getMaxColumns() < cols) sh.insertColumnsAfter(sh.getMaxColumns(), cols - sh.getMaxColumns());
}

function letter_(n) {
  var s = "";
  while (n > 0) { var m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); }
  return s;
}

function escapeHtml_(s) {
  return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
