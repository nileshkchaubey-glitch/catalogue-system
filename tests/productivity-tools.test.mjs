import assert from "node:assert/strict";
import test from "node:test";
import { parseCustomers } from "../src/features/customer-import.ts";
import { buyerProjection } from "../server/buyer-shares.mjs";
import { validExtractionProposal, validPrivateProductivity } from "../shared/extraction-proposal.mjs";

test("customer import is consent-free, validates collections and rejects ambiguous duplicate phones", () => {
  const workspace = { customers: [{ phone: "00000000001" }], collections: ["Samples"] };
  const [newCustomer] = parseCustomers("Name\tPhone\tCollection\nSynthetic Contact\t+00 (000) 000002\tSamples", workspace);
  assert.equal(newCustomer.phone, "00000000002");
  assert.equal(newCustomer.consent, false);
  assert.throws(() => parseCustomers("Another\t00000000001", workspace), /repeats/);
  assert.throws(() => parseCustomers("Another\t00000000003\tUnknown", workspace), /unknown collection/);
});

test("buyer shares project verified fields without internal records, media or workspace rates", () => {
  const workspace = { collections: [], families: [{ id: "product", name: "Synthetic Item", category: "Samples", photo: "private",
    collections: [], gallery: ["private"], variants: [
      { id: "ready", variant: "Pack", unit: "Pack", ready: true, purchase: "4", rate: "9", overridePhoto: "secret" },
      { id: "draft", variant: "Hidden", unit: "Piece", ready: false },
    ] }] };
  assert.deepEqual(buyerProjection(workspace, "Synthetic testing", { collection: "Full catalog" }).payload.items,
    [{ name: "Synthetic Item", category: "Samples", variant: "Pack", unit: "Pack" }]);
  assert.throws(() => buyerProjection(workspace, "Synthetic testing", { quoteId: "fake" }), /current consent/);
});

test("private extraction jobs retain explicit unknowns and reject unsupported evidence or repeated source checksums", () => {
  const unknown = { value: null, evidence: [], confidence: null };
  const proposal = { schemaVersion: 1, proposalId: "proposal", source: { id: "file-a", kind: "invoice", sha256: "a".repeat(64) },
    products: [{ name: unknown, category: unknown, variants: [{ size: unknown, unit: unknown, purchase: unknown, selling: unknown }] }] };
  assert.equal(validExtractionProposal(proposal), true);
  const invalid = structuredClone(proposal);
  invalid.products[0].name.evidence = [{ sourceId: "different-file", locator: "A2" }];
  assert.equal(validExtractionProposal(invalid), false);
  const job = { id: "job-a", version: 1, proposal, createdAt: "2026-11-29T00:00:00.000Z", state: "review" };
  assert.equal(validPrivateProductivity({ extractionJobs: [job] }), true);
  assert.equal(validPrivateProductivity({ extractionJobs: [job, { ...job, id: "job-b" }] }), false);
});
