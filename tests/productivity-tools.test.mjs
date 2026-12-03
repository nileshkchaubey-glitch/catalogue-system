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

test("customer business fields are optional, validated, and survive import and record persistence", async()=>{
  const {valid}=await import("../server/worker.mjs");
  const {recordChanges,applyRecordChanges}=await import("../shared/workspace-records.mjs");
  const ws={schema:3,departments:{Samples:["Sample category"]},collections:[],families:[],customers:[]};
  const [customer]=parseCustomers("Name\tPhone\tCollection\tCity\tArea\tBusiness Type\tCustomer Status\nSynthetic Cafe\t000000001\t\tSurat\tVesu\tcafe\trunning customer",ws);
  assert.deepEqual([customer.city,customer.area,customer.businessType,customer.customerStatus,customer.consent],["Surat","Vesu","Cafe","Running Customer",false]);
  const next={...ws,customers:[customer]};
  assert.equal(valid(next),true);
  assert.deepEqual(applyRecordChanges(ws,recordChanges(ws,next)),next);
  assert.equal(valid({...ws,customers:[{...customer,businessType:"Unknown"}]}),false);
  assert.equal(valid({...ws,customers:[{...customer,city:123}]}),false);
  assert.equal(valid({...ws,customers:[{...customer,customerStatus:"fake"}]}),false);
  assert.throws(()=>parseCustomers("Another\t000000002\t\tSurat\tVesu\tUnknown",ws),/invalid city, area or business type/);
  const [legacy]=parseCustomers("Legacy\t000000003",ws);
  assert.equal(valid({...ws,customers:[legacy]}),true);
});
