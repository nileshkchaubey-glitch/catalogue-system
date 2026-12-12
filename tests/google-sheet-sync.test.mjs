import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { previewSheetImport } from "../src/features/import/sheet-import.ts";
import { parseConnectionCode, readSheet, rowCheck, sendToSheet, syncHeaders, syncRows } from "../src/features/import/sheet-sync.ts";

const P = "/api/photos/" + "1".repeat(64);
const now = "2026-12-13T00:00:00.000Z";
const base = () => ({
  schema: 3,
  departments: { "Food Packaging": ["Aluminium Foil Containers", "Silver & Laminated Pouches"], "Disposable Tableware & Catering": ["Paper Cups"] },
  collections: [], customers: [], quoteDrafts: [], quoteSnapshots: [],
  families: [
    { id: "f1", name: "Silver Pouch", category: "Silver & Laminated Pouches", photo: P, gallery: [], collections: [],
      variants: [{ id: "v1", variant: "4x6", unit: "Pack", purchase: "40.00", rate: "55", ready: true, overridePhoto: "", history: [], itemsPerPack: 100 },
                 { id: "v2", variant: "6x9", unit: "Pack", purchase: "", rate: "", ready: false, overridePhoto: "", history: [] }] },
    { id: "f2", name: "Paper Cup", category: "Paper Cups", photo: "", gallery: [], collections: [],
      variants: [{ id: "v3", variant: "150 ml", unit: "Pack", purchase: "12.00", rate: "1200.00", mrp: "1500.00", ready: false, overridePhoto: "", history: [], stockStatus: "In stock" }] },
  ],
});

test("Sheet rows: no purchase price, status, photo flag, row check", () => {
  const rows = syncRows(base());
  assert.deepEqual(rows[0], syncHeaders);
  assert.ok(!rows[0].some(h => /purchase/i.test(h)));
  assert.ok(!rows.flat().includes("40.00") && !rows.flat().includes("12.00"));
  const byId = Object.fromEntries(rows.slice(1).map(r => [r[syncHeaders.indexOf("Variant ID")], r]));
  assert.equal(byId.v1[0], "Ready");
  assert.equal(byId.v2[0], "Draft");
  assert.equal(byId.v3[syncHeaders.indexOf("Has photo")], "No");
  assert.equal(rowCheck(["a", "120"]), rowCheck(["a", "120.00"]));
  assert.notEqual(rowCheck(["a", "120"]), rowCheck(["a", "121"]));
  // Department order: Food Packaging first.
  assert.equal(byId.v1[syncHeaders.indexOf("Department")], "Food Packaging");
  assert.equal(rows[1][syncHeaders.indexOf("Product name")], "Silver Pouch");
});

test("Unchanged sheet gives no changes; edits, renames and conflicts are reviewed", () => {
  const ws = base();
  const rows = syncRows(ws);
  const col = h => syncHeaders.indexOf(h);
  let p = previewSheetImport(ws, rows, now);
  assert.equal(p.counts.unchanged, 3);
  assert.deepEqual(p.ignoredColumns, []);
  // Sheet shows money with ₹ and commas; equal values stay unchanged.
  const shown = rows.map((r, i) => i ? r.map((v, j) => j === col("Selling price") && v ? "₹" + Number(v).toLocaleString("en-IN", { minimumFractionDigits: 2 }) : v) : r);
  assert.equal(previewSheetImport(ws, shown, now).counts.unchanged, 3);

  const edited = rows.map(r => [...r]);
  const v2 = edited.findIndex(r => r[col("Variant ID")] === "v2");
  edited[v2][col("Selling price")] = "70";
  const v3 = edited.findIndex(r => r[col("Variant ID")] === "v3");
  edited[v3][col("Product name")] = "Paper Cup Plain";
  p = previewSheetImport(ws, edited, now);
  assert.equal(p.counts.updated, 2);
  const f1 = p.workspace.families.find(f => f.id === "f1");
  assert.equal(f1.variants.find(v => v.id === "v2").rate, "70.00");
  assert.equal(f1.variants.find(v => v.id === "v1").ready, true, "untouched Ready size stays Ready");
  assert.equal(p.workspace.families.find(f => f.id === "f2").name, "Paper Cup Plain");
  assert.equal(f1.variants.find(v => v.id === "v1").purchase, "40.00", "purchase price is kept");

  // Changed in the app after sending: held for review, not saved.
  const later = base();
  later.families[0].variants[1].rate = "65.00";
  p = previewSheetImport(later, edited, now);
  assert.equal(p.rows.find(r => r.source === v2 + 1).status, "review");
  assert.equal(p.workspace.families.find(f => f.id === "f1").variants.find(v => v.id === "v2").rate, "65.00");
  assert.equal(p.workspace.families.find(f => f.id === "f2").name, "Paper Cup Plain");

  // Renaming one row renames the whole product; two different new names are blocked.
  const one = rows.map(r => [...r]);
  one[one.findIndex(r => r[col("Variant ID")] === "v2")][col("Product name")] = "Silver Pouch Plain";
  assert.equal(previewSheetImport(ws, one, now).workspace.families.find(f => f.id === "f1").name, "Silver Pouch Plain");
  const split = one.map(r => [...r]);
  split[split.findIndex(r => r[col("Variant ID")] === "v1")][col("Product name")] = "Other Name";
  assert.equal(previewSheetImport(ws, split, now).counts.blocked, 1);
  // Unknown category for an existing product is blocked.
  const moved = rows.map(r => [...r]);
  moved[v3][col("Category")] = "Paper Plates";
  assert.equal(previewSheetImport(ws, moved, now).counts.blocked, 1);
});

test("Connection code is validated", () => {
  const url = "https://script.google.com/macros/s/AKfycb" + "x".repeat(40) + "/exec";
  const key = "a1".repeat(32);
  assert.deepEqual(parseConnectionCode(" " + url + "#key=" + key + " "), { url, key });
  assert.throws(() => parseConnectionCode(url.replace("/exec", "/dev") + "#key=" + key), /test \(\/dev\) link/);
  assert.throws(() => parseConnectionCode("https://evil.example/exec#key=" + key), /connection code/);
  assert.throws(() => parseConnectionCode(url), /no key/);
});

// ---- Apps Script run in a small mock of SpreadsheetApp ----
function loadScript() {
  const props = new Map();
  const sheets = [];
  const chain = () => new Proxy(function () {}, { get: (_t, k) => k === "build" ? () => ({}) : () => chain(), apply: () => chain() });
  function makeSheet(name) {
    const s = { name, values: [], bg: [], formats: {}, maxRows: 1000, maxCols: 26 };
    const cell = (r, c) => (s.values[r - 1] ?? [])[c - 1] ?? "";
    const a1 = t => { const m = /^([A-Z]+)(\d+)/.exec(t); return [Number(m[2]), [...m[1]].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0)]; };
    function range(r, c, nr = 1, nc = 1) {
      if (typeof r === "string") { const [a, b] = r.split(":"); const [r1, c1] = a1(a); const [r2, c2] = b ? a1(b) : [r1, c1]; return range(r1, c1, r2 - r1 + 1, c2 - c1 + 1); }
      const each = f => { for (let i = 0; i < nr; i++) for (let j = 0; j < nc; j++) f(r + i, c + j, i, j); };
      const api = {
        setValues(v) { each((y, x, i, j) => { (s.values[y - 1] ??= [])[x - 1] = v[i][j]; }); return proxy; },
        setValue(v) { (s.values[r - 1] ??= [])[c - 1] = v; return proxy; },
        setFormula(v) { return api.setValue(v); },
        getValues() { return Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => cell(r + i, c + j))); },
        getDisplayValues() {
          return api.getValues().map((row, i) => row.map((v, j) => {
            const f = s.formats[c + j];
            if (typeof v === "number" && f === "[$₹]#,##0.00" && r + i > 1) return "₹" + v.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
            return String(v);
          }));
        },
        setNumberFormat(f) { if (nr > 1) for (let j = 0; j < nc; j++) s.formats[c + j] = f; return proxy; },
        setBackground(color) { each((y, x) => { (s.bg[y - 1] ??= [])[x - 1] = color; }); return proxy; },
        getBackgrounds() { return Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => (s.bg[r + i - 1] ?? [])[c + j - 1] ?? "#ffffff")); },
        clear() { each((y, x) => { if (s.values[y - 1]) s.values[y - 1][x - 1] = ""; if (s.bg[y - 1]) s.bg[y - 1][x - 1] = "#ffffff"; }); return proxy; },
        getRow: () => r, getColumn: () => c, getLastRow: () => r + nr - 1, getNumColumns: () => nc, getSheet: () => sheet,
        applyRowBanding: () => chain(), createFilter: () => chain(), protect: () => chain(),
      };
      const proxy = new Proxy(api, { get: (t, k) => k in t ? t[k] : () => proxy });
      return proxy;
    }
    const lastRow = () => s.values.reduce((n, row, i) => row?.some(v => v !== "" && v != null) ? i + 1 : n, 0);
    const sheet = new Proxy({
      getName: () => name, getRange: range, getLastRow: lastRow,
      getLastColumn: () => s.values.reduce((n, row) => Math.max(n, row ? row.reduce((m, v, j) => v !== "" && v != null ? j + 1 : m, 0) : 0), 0),
      getMaxRows: () => s.maxRows, getMaxColumns: () => s.maxCols, getFilter: () => null, getBandings: () => [], getProtections: () => [],
      insertRowsAfter: (_a, n) => { s.maxRows += n; }, insertColumnsAfter: (_a, n) => { s.maxCols += n; }, _s: s,
    }, { get: (t, k) => k in t ? t[k] : () => undefined });
    return sheet;
  }
  const ss = {
    getSheetByName: n => sheets.find(x => x.getName() === n) ?? null,
    insertSheet: n => { const x = makeSheet(n); sheets.push(x); return x; },
    setActiveSheet: () => {}, moveActiveSheet: () => {}, getNumSheets: () => sheets.length,
  };
  const context = {
    SpreadsheetApp: { getActive: () => ss, getUi: () => chain(), newDataValidation: chain, newConditionalFormatRule: chain,
      BandingTheme: {}, ProtectionType: {}, InterpolationType: {} },
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => props.get(k) ?? null, setProperty: (k, v) => props.set(k, v), deleteProperty: k => props.delete(k) }) },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock: () => {} }) },
    Utilities: { getUuid: () => crypto.randomUUID(), formatDate: () => "13 Dec 2026, 1:00 AM" },
    ContentService: { createTextOutput: text => ({ setMimeType: () => ({ text }) }), MimeType: { JSON: "json" } },
    ScriptApp: { getService: () => ({ getUrl: () => "https://script.google.com/macros/s/x/exec" }) },
    HtmlService: { createHtmlOutput: chain },
  };
  vm.createContext(context);
  vm.runInContext(readFileSync(new URL("../tools/google-sheet/Code.gs", import.meta.url), "utf8"), context);
  return { context, ss };
}

test("Apps Script: send, edit in Sheet, read back, pending guard", async () => {
  const { context, ss } = loadScript();
  const key = context.key_();
  assert.match(key, /^[a-f0-9]{64}$/);
  const url = "https://script.google.com/macros/s/AKfycb" + "x".repeat(40) + "/exec";
  const connection = { url, key };
  const fetcher = async (_u, init) => ({ text: async () => context.doPost({ postData: { contents: init.body } }).text });

  await assert.rejects(readSheet({ url, key: "b".repeat(64) }, fetcher), /Wrong key/);
  const ws = base();
  assert.deepEqual(await sendToSheet(connection, ws, false, fetcher), { written: 3 });
  const products = ss.getSheetByName("Products");
  assert.ok(ss.getSheetByName("Summary") && ss.getSheetByName("Lists") && ss.getSheetByName("Help"));
  assert.equal(typeof products._s.values[1][syncHeaders.indexOf("Selling price")], "number", "prices are numbers in the Sheet");

  // Round trip with no edits: nothing changes.
  let rows = await readSheet(connection, fetcher);
  assert.equal(previewSheetImport(ws, rows, now).counts.unchanged, 3);

  // Owner edits a price in the Sheet (onEdit marks it yellow).
  const row = products._s.values.findIndex(r => r?.[syncHeaders.indexOf("Variant ID")] === "v2") + 1;
  const priceCol = syncHeaders.indexOf("Selling price") + 1;
  products.getRange(row, priceCol).setValue(72.5);
  context.onEdit({ range: products.getRange(row, priceCol) });
  rows = await readSheet(connection, fetcher);
  const p = previewSheetImport(ws, rows, now);
  assert.equal(p.counts.updated, 1);
  assert.equal(p.workspace.families[0].variants[1].rate, "72.50");

  // Sending again would wipe that edit: the script asks first.
  assert.deepEqual(await sendToSheet(connection, ws, false, fetcher), { pending: 1 });
  assert.deepEqual(await sendToSheet(connection, p.workspace, true, fetcher), { written: 3 });
  assert.equal(previewSheetImport(p.workspace, await readSheet(connection, fetcher), now).counts.unchanged, 3);
});
