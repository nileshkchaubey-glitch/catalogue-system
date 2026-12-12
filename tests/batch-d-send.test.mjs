import assert from "node:assert/strict";
import test from "node:test";
import { buyerProjection } from "../shared/buyer-projection.mjs";
import { hasIssue } from "../src/features/catalogue-browser/view.mjs";

const P = "/api/photos/" + "1".repeat(64);
const v = (o) => ({ unit: "Pack", purchase: "3.00", mrp: "9.00", history: [], overridePhoto: "", ready: true, rate: "", ...o });
const doc = { departments: { "Food Packaging": ["Paper Cups"] }, collections: ["Tea & Café"], customers: [], quoteSnapshots: [],
  families: [{ id: "f1", name: "Paper Cup", category: "Paper Cups", photo: P, gallery: [], collections: ["Tea & Café"],
    variants: [v({ id: "a", variant: "150 ml", rate: "1.20", itemsPerPack: 50, stockStatus: "In stock" }), v({ id: "b", variant: "200 ml", rate: "1.50", askForQuote: true }),
      v({ id: "c", variant: "250 ml" }), v({ id: "d", variant: "300 ml", rate: "2.00", ready: false })] }] };

test("collection link rates: only approved selling rates, never cost or MRP", () => {
  const plain = buyerProjection(doc, "XL", { collection: "Tea & Café" }).payload;
  assert.equal(plain.items.length, 3);
  assert.ok(plain.items.every(i => !("price" in i) && !("askForRate" in i)));
  const priced = buyerProjection(doc, "XL", { collection: "Tea & Café", rates: true }).payload;
  assert.equal(priced.rates, true);
  assert.deepEqual(priced.items.map(i => i.price ?? (i.askForRate ? "ask" : "")), ["1.20", "ask", "ask"]);
  assert.equal(priced.items[0].itemsPerPack, 50); assert.equal(priced.items[0].stockStatus, "In stock");
  const text = JSON.stringify(priced);
  assert.ok(!text.includes("3.00") && !text.includes("9.00") && !text.includes("purchase") && !text.includes("mrp"));
});

test("size issue filters for Send counters", () => {
  const f = doc.families[0];
  assert.equal(hasIssue(f, "draft"), true);
  assert.equal(hasIssue({ ...f, photo: "" }, "missing-photo"), true);
  assert.equal(hasIssue(f, "missing-photo"), false);
  assert.equal(hasIssue(f, "review"), true);
});
