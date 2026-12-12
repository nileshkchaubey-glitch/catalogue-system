import assert from "node:assert/strict";
import test from "node:test";
import { buyerProjection, validBuyerContact } from "../shared/buyer-projection.mjs";

const P = "/api/photos/" + "1".repeat(64);
const doc = (contact) => ({ departments: { "Food Packaging": ["Paper Cups"] }, collections: [], customers: [], quoteSnapshots: [], ...(contact ? { buyerContact: contact } : {}),
  families: [{ id: "f1", name: "Paper Cup", category: "Paper Cups", photo: P, gallery: [], collections: [],
    variants: [{ id: "a", variant: "150 ml", unit: "Pack", purchase: "", rate: "", ready: true, history: [], overridePhoto: "" }] }] });

test("buyer contact is validated and added to collection links", () => {
  assert.equal(validBuyerContact({ whatsapp: "919876543210", city: "Surat" }), true);
  assert.equal(validBuyerContact({ whatsapp: "09876" }), false);
  assert.equal(validBuyerContact({ whatsapp: "919876543210", email: "x" }), false);
  assert.deepEqual(buyerProjection(doc({ whatsapp: "919876543210", city: " Surat " }), "XL Traders", { collection: "Full catalog" }).payload.contact,
    { whatsapp: "919876543210", city: "Surat" });
  assert.equal(buyerProjection(doc(), "XL Traders", { collection: "Full catalog" }).payload.contact, undefined);
});
