import assert from "node:assert/strict";
import test from "node:test";
import { parseDelimited, previewSheetImport, sheetExportRows, toDelimited } from "../src/features/import/sheet-import.ts";

const P = "/api/photos/" + "1".repeat(64);
const workspace = {
  departments: { "Food Packaging": ["Aluminium Foil Containers", "Silver & Laminated Pouches"], "Disposable Tableware & Catering": ["Paper Cups", "Areca Tableware"] },
  collections: [], customers: [], quoteDrafts: [], quoteSnapshots: [],
  families: [{ id: "f1", name: "Silver Pouch", category: "Silver & Laminated Pouches", photo: P, gallery: [], collections: [],
    variants: [{ id: "v1", variant: "4x6", unit: "Pack", purchase: "", rate: "", ready: false, overridePhoto: "", history: [], itemsPerPack: 100 }] }],
};
const now = "2026-12-12T00:00:00.000Z";

function synthetic() {
  const lines = ["Product name,Category,Variant,Unit,Brand,Selling price,Price,Items per Pack,Stock status,Lid included"];
  for (let i = 1; i <= 112; i++) lines.push(`Paper Cup ${Math.ceil(i / 4)},Paper Cups,${50 + i} ml,Pack,Sample,${i % 3 ? (i + 0.5).toFixed(2) : ""},${i * 9},50,In stock,`);
  lines.push("Paper Cup 1,Paper Cups,51 ml,Pack,Sample,,,50,,");           // duplicate of row 2
  lines.push("Silver Pouch,Silver & Laminated Pouches,4x6,Pack,,,,100,,"); // already in catalogue
  lines.push("Silver Pouch,Silver & Laminated Pouches,9x12,Pack,,,,100,,"); // new size on existing product
  lines.push("Areca Plate,Areca Plates Round,10 inch,Piece,,,,,,");        // wrong category
  lines.push("Foil Box,Aluminium Foil Containers,450 ml,Dozen,,,,,,");     // bad unit
  lines.push('"Cup, Kraft",Paper Cups,"200 ml",Piece,,"1,250",,,,Yes');     // quoted CSV + price cleaning
  lines.push("Silver Pouch,Paper Cups,5x7,Pack,,,,,,");                     // same name in another category
  lines.push("Foil Box,Aluminium Foil Containers,600 ml,Piece,,abc,,,,");   // invalid price
  return lines.join("\n");
}

test("CSV and pasted sheet parsing", () => {
  assert.deepEqual(parseDelimited('a,b\n"x, y","say ""hi"""\n'), [["a", "b"], ["x, y", 'say "hi"']]);
  assert.deepEqual(parseDelimited("a\tb\n1\t\n"), [["a", "b"], ["1", ""]]);
});

test("120-row synthetic file: new, skipped, blocked and review rows", () => {
  const table = parseDelimited(synthetic());
  assert.equal(table.length - 1, 120);
  const p = previewSheetImport(workspace, table, now);
  assert.deepEqual({ new: p.counts.new, size: p.counts["new size"], skipped: p.counts.skipped, blocked: p.counts.blocked, review: p.counts.review },
    { new: 113, size: 1, skipped: 2, blocked: 3, review: 1 });
  assert.ok(p.ignoredColumns.includes("Price (price column not used)"));
  const cups = p.workspace.families.filter(f => f.name.startsWith("Paper Cup "));
  assert.equal(cups.length, 28);
  assert.ok(cups.every(f => f.variants.every(v => v.ready === false && v.purchase === "")));
  const third = cups[0].variants[2];
  assert.equal(third.rate, "", "blank selling price stays blank, other price columns ignored");
  assert.equal(cups[0].variants[0].stockStatus, "In stock");
  assert.equal(p.workspace.families.find(f => f.id === "f1").variants.length, 2);
  const kraft = p.workspace.families.find(f => f.name === "Cup, Kraft");
  assert.equal(kraft.variants[0].rate, "1250.00"); assert.equal(kraft.variants[0].lidIncluded, true);
  const wrong = p.rows.find(r => r.product === "Areca Plate");
  assert.match(wrong.note, /not in your master. Did you mean Areca Tableware/);
  assert.equal(p.workspace.families.some(f => f.category === "Paper Cups" && f.name === "Silver Pouch"), false, "review rows wait for owner");
  assert.equal(previewSheetImport(workspace, table, now, true).workspace.families.some(f => f.name === "Silver Pouch" && f.category === "Paper Cups"), true);
});

test("export round trip updates only filled cells", () => {
  const exported = sheetExportRows(workspace);
  assert.equal(exported[0][9], "Selling price");
  exported[1][9] = "12"; exported[1][16] = "On order";
  const p = previewSheetImport(workspace, parseDelimited(toDelimited(exported, "\t")), now);
  assert.equal(p.counts.updated, 1);
  const v = p.workspace.families[0].variants[0];
  assert.equal(v.rate, "12.00"); assert.equal(v.stockStatus, "On order"); assert.equal(v.itemsPerPack, 100); assert.equal(v.ready, false);
  assert.ok(!p.ignoredColumns.includes("Ready"), "Ready is a read-only info column");
});
