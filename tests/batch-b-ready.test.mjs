import assert from "node:assert/strict";
import test from "node:test";
import { readyMissing, needsReadyReview, buyerPhoto, validPhotoTypeMap } from "../shared/ready-gate.mjs";
import { matchPhotoName, nameTokens } from "../src/features/product-entry/photo-name-match.ts";

const P1 = "/api/photos/" + "1".repeat(64), P2 = "/api/photos/" + "2".repeat(64);
const v = (o = {}) => ({ id: "v1", variant: "250 ml", unit: "Piece", purchase: "", rate: "4.50", ready: false, history: [], overridePhoto: "", ...o });
const fam = (o = {}, variants = [v()]) => ({ id: "f1", name: "Aluminium Foil Container with Lid", category: "Aluminium Foil Containers", photo: P1, gallery: [], collections: [], variants, ...o });

test("ready gate lists what is missing", () => {
  assert.deepEqual(readyMissing(fam(), v()), []);
  assert.deepEqual(readyMissing(fam({ photo: "" }), v({ variant: "", rate: "" })), ["Photo (real or stock, not AI sample)", "Size", "Selling rate or Ask for quote"]);
  assert.deepEqual(readyMissing(fam(), v({ rate: "", askForQuote: true })), []);
  assert.deepEqual(readyMissing(fam({ photoTypes: { [P1]: "AI sample" } }), v()), ["Photo (real or stock, not AI sample)"]);
  assert.equal(needsReadyReview(fam(), v({ ready: true, rate: "" })), true);
  assert.equal(needsReadyReview(fam(), v({ ready: true })), false);
});

test("buyer photo skips AI samples", () => {
  const f = fam({ gallery: [P2], photoTypes: { [P1]: "AI sample", [P2]: "Real product" } });
  assert.deepEqual(buyerPhoto(f, v()), { photo: P2, gallery: [P2] });
  assert.equal(validPhotoTypeMap({ [P1]: "Real product" }), true);
  assert.equal(validPhotoTypeMap({ [P1]: "Fake" }), false);
  assert.equal(validPhotoTypeMap({ "x": "Real product" }), false);
});

test("photo file names match product and size", () => {
  assert.deepEqual([...nameTokens("450ml_Aluminum_Container_(_1500_pcs_).png").measures], ["450ml"]);
  assert.deepEqual([...nameTokens("5X7_SILVER_POUCH_(_10_KG_).jpeg").measures].sort(), ["10kg", "5x7"]);
  const families = [
    fam({}, [v(), v({ id: "v2", variant: "450 ml | 100 pcs/pack" })]),
    { ...fam({ id: "f2", name: "Silver Pouch", category: "Silver & Laminated Pouches" }, [v({ id: "s1", variant: "5x7" }), v({ id: "s2", variant: "4x6" })]) },
  ];
  assert.deepEqual(matchPhotoName("450ml_Aluminum_Container_(_1500_pcs_).png", families), { familyId: "f1", variantId: "v2", confidence: "High", score: 6 });
  const pouch = matchPhotoName("5X7_SILVER_POUCH_(_10_KG_).jpeg", families);
  assert.equal(pouch.familyId, "f2"); assert.equal(pouch.variantId, "s1"); assert.equal(pouch.confidence, "High");
  assert.equal(matchPhotoName("IMG_20261212_101010.jpg", families), null);
  const numbered = [fam({ id: "n1", name: "Synthetic product 1" }, [v({ id: "a", variant: "100 ml" })]), fam({ id: "n2", name: "Synthetic product 2" }, [v({ id: "b", variant: "200 ml" })])];
  assert.equal(matchPhotoName("200ml_Synthetic_Product_1.png", numbered).familyId, "n1");
});
