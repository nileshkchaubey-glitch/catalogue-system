import assert from "node:assert/strict";
import test from "node:test";
import { buyerProducts, buyerProjection, collectionEligibility, testCatalogueContact, testCatalogueMessage, testCataloguePayload } from "../shared/buyer-projection.mjs";
import { quotableProducts } from "../shared/quote-pricing.mjs";

const photo = "/api/photos/" + "f".repeat(64);
const variant = { id: "draft", variant: "Sample", ready: false, unit: "Box", overridePhoto: "", purchase: "1", rate: "", history: [] };
const family = { id: "sample", name: "Synthetic Tray", category: "Tray", collections: ["Member"], photo: "", gallery: [], variants: [variant] };
const workspace = { schema: 3, departments: { Packaging: ["Tray"] }, customers: [], families: [family], collections: ["Member", "Empty"] };

test("collection diagnostics distinguish membership from missing readiness", () => {
  assert.deepEqual(collectionEligibility(workspace, "Empty"), {
    members: 0, ready: 0, draft: 0, missingPhoto: 0, photoReview: 0, review: [],
  });
  const { members, ready, draft, missingPhoto, photoReview } = collectionEligibility(workspace, "Member");
  assert.deepEqual({ members, ready, draft, missingPhoto, photoReview }, { members: 1, ready: 0, draft: 1, missingPhoto: 1, photoReview: 0 });
  const withPhoto = { ...workspace, families: [{ ...family, photo }] };
  assert.equal(collectionEligibility(withPhoto, "Member").photoReview, 1);
  assert.deepEqual(buyerProducts(withPhoto, "Member"), []);
  assert.deepEqual(quotableProducts(withPhoto), []);
  assert.throws(() => buyerProjection(withPhoto, "Synthetic", { collection: "Member" }), /Verify at least one/);
  const reviewed = { ...workspace, families: [{ ...family, photo, variants: [{ ...variant, ready: true }] }] };
  assert.equal(collectionEligibility(reviewed, "Member").ready, 1);
  assert.equal(collectionEligibility(reviewed, "Empty").ready, 0);
  assert.equal(quotableProducts(reviewed).length, 1, "quote picker uses all Ready sizes even before pricing");
  const { payload } = buyerProjection(reviewed, "Synthetic", { collection: "Member" });
  assert.deepEqual(payload.items, [{ name: "Synthetic Tray", category: "Tray", variant: "Sample", unit: "Box" }]);
  assert.equal(payload.photos, undefined);
});

test("TEST contact, preview and message are synthetic and rate-free", () => {
  assert.match(testCatalogueContact.destination, /0100$/);
  assert.doesNotMatch(testCatalogueContact.destination, /\d{8,}/);
  assert.ok(testCataloguePayload().items.every(item => item.name.startsWith("TEST ") && !item.rate && !item.photoIndex));
  assert.doesNotMatch(JSON.stringify(testCataloguePayload()), /purchase|phone|customers|\/api\/photos/);
  assert.match(testCatalogueMessage, /^TEST ONLY/);
  assert.doesNotMatch(testCatalogueMessage, /https?:/);
});
