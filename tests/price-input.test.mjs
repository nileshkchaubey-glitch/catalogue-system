import assert from "node:assert/strict";
import test from "node:test";
import { prepareFamily } from "../src/editor.ts";
import { belowCost, cleanPriceInput, validPrice } from "../src/pricing.ts";
import { previewRateGrid } from "../src/features/pricing/rate-grid.ts";

const at = "2026-02-01T00:00:00.000Z";
const photo = "/api/photos/" + "1".repeat(64);
const variant = (over = {}) => ({ id: "v1", variant: "Small", unit: "Box", purchase: "", rate: "10", ready: false, history: [], ...over });
const family = (over = {}) => ({ id: "f1", name: "Sample tray", category: "Sample category", photo, gallery: [], collections: [], variants: [variant(over)] });

test("cleanPriceInput accepts only clearly safe price formats", () => {
  const cases = [
    ["1,250", "1250"], ["12,500", "12500"], ["1,00,000", "100000"], ["1,250.50", "1250.50"],
    ["₹12", "12"], ["₹ 12.50", "12.50"], ["Rs. 99", "99"], ["rs99", "99"], ["INR 40", "40"],
    ["150/-", "150"], ["₹1,250/-", "1250"], [" 12 ", "12"], ["12.50", "12.50"], ["", ""],
  ];
  for (const [input, expected] of cases) assert.equal(cleanPriceInput(input), expected, input);
});

test("cleanPriceInput leaves unclear input alone so it is still rejected", () => {
  for (const input of ["12,50", "1 250", "1,25", "abc", "-5", "12.345", "1,2500", "1,,250", "0"]) {
    assert.equal(cleanPriceInput(input), input.trim(), input);
    assert.ok(!validPrice(cleanPriceInput(input)), input);
  }
});

test("prepareFamily stores cleaned prices and still rejects unclear ones", () => {
  const ok = prepareFamily(family({ rate: "₹1,250/-", purchase: "Rs 900", mrp: "1,500" }), undefined, at);
  assert.equal(ok.error, undefined);
  const saved = ok.family.variants[0];
  assert.deepEqual([saved.rate, saved.purchase, saved.mrp], ["1250.00", "900.00", "1500.00"]);
  for (const rate of ["12,50", "abc", "12.345", "-5", "0"]) {
    assert.match(prepareFamily(family({ rate }), undefined, at).error, /Selling rate must be a positive amount/, rate);
  }
});

test("bulk rate preview cleans typed prices and rejects unclear ones", () => {
  const workspace = { departments: {}, collections: [], families: [family({ rate: "10.00", purchase: "6.00" })] };
  const [change] = previewRateGrid(workspace, [{ id: "v1", purchase: "", rate: "₹1,250", mrp: "" }]);
  assert.equal(change.rate, "1250.00");
  assert.throws(() => previewRateGrid(workspace, [{ id: "v1", purchase: "", rate: "12,50", mrp: "" }]), /positive price/);
});

test("belowCost warns only when both prices are valid and rate is lower", () => {
  assert.equal(belowCost("8", "10"), true);
  assert.equal(belowCost("9.99", "10.00"), true);
  assert.equal(belowCost("10", "10"), false);
  assert.equal(belowCost("12", "10"), false);
  assert.equal(belowCost("", "10"), false);
  assert.equal(belowCost("8", ""), false);
  assert.equal(belowCost("abc", "10"), false);
  assert.equal(belowCost(undefined, undefined), false);
});
