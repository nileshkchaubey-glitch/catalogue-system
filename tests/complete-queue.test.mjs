import assert from "node:assert/strict";
import test from "node:test";
import { needsWork, nextInQueue } from "../src/features/complete-queue.ts";

const photo = "/api/photos/" + "1".repeat(64);
const v = (over = {}) => ({ id: "v", variant: "S", unit: "Pack", purchase: "", rate: "10.00", ready: true, history: [], overridePhoto: "", ...over });
const fam = (id, variants, p = photo) => ({ id, name: id, category: "Areca Tableware", photo: p, gallery: [], collections: [], variants });

test("needsWork flags missing photo, rate or Ready", () => {
  assert.equal(needsWork(fam("a", [v()])), false);
  assert.equal(needsWork(fam("b", [v()], "")), true);
  assert.equal(needsWork(fam("c", [v({ rate: "" })])), true);
  assert.equal(needsWork(fam("d", [v({ ready: false })])), true);
  assert.equal(needsWork(fam("e", [v(), v({ id: "v2", rate: "abc" })])), true);
});

test("nextInQueue skips done and missing products, keeps order", () => {
  const families = [fam("done", [v()]), fam("x", [v({ ready: false })]), fam("y", [v({ rate: "" })])];
  assert.deepEqual(nextInQueue(families, ["done", "gone", "x", "y"]).family.id, "x");
  assert.deepEqual(nextInQueue(families, ["done", "gone", "x", "y"]).rest, ["y"]);
  assert.equal(nextInQueue(families, ["done", "gone"]), null);
});
