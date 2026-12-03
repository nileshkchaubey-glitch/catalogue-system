import assert from "node:assert/strict";
import test from "node:test";
import { parseProposal, planProposal } from "../shared/ai-exchange.mjs";
import { applyRecordChanges } from "../shared/workspace-records.mjs";
import { buyerProjection } from "../server/buyer-shares.mjs";
import { handleProtectedAPI } from "../server/gateway.mjs";
import { valid } from "../server/worker.mjs";

const revision = "10000000-0000-4000-8000-000000000001";
const nextRevision = "10000000-0000-4000-8000-000000000002";
const batchId = "20000000-0000-4000-8000-000000000001";
const ownerId = "30000000-0000-4000-8000-000000000001";
const otherId = "30000000-0000-4000-8000-000000000002";
const origin = "http://localhost:8181";
const writeKey = "a".repeat(64);
const photo = "/api/photos/" + "f".repeat(64);
const workspace = {
  schema: 3, departments: { Packaging: ["Trays", "Bowls"] }, collections: ["Spring"], customers: [],
  families: [
    { id: "ready", name: "Synthetic verified tray", category: "Trays", photo, gallery: [], collections: ["Spring"],
      variants: [{ id: "ready-variant", variant: "Small", unit: "Box", purchase: "1", rate: "2",
        history: [{ rate: "2", at: "2026-01-01" }], ready: true, overridePhoto: "" }] },
    { id: "draft", name: "synthetic draft bowl", category: "Trays", photo: "", gallery: [], collections: [],
      variants: [{ id: "draft-variant", variant: "Small", unit: "Box", brand: "Synthetic Brand", purchase: "3", rate: "5",
        history: [{ rate: "5", at: "2026-01-01" }], ready: false, overridePhoto: "", itemsPerPack: 9, sku: "QA-private" }] },
  ],
};
const fields = values => Object.fromEntries(Object.entries(values).map(([name, value]) => [name, {
  value, evidence: value === null ? [] : [{ url: "https://supplier.example.invalid/catalogue", page: "4", date: "2026-12-01" }],
}]));
const operation = (id, type, values, refs = {}) => ({ id, type, fields: fields(values), ...refs });
const proposal = operations => ({ schemaVersion: 1, kind: "catalogue-ai-proposal", proposalId: batchId, workspaceRevision: revision, operations });
const small = proposal([
  operation("department", "create-department", { name: "Synthetic Department", firstCategory: "New Category" }),
  operation("depmap", "map-department", { alias: "Supplier section", department: "Synthetic Department" }),
  operation("category", "create-category", { name: "Example Bowls", department: "Supplier section" }),
  operation("map", "map-category", { alias: "Supplier Bowl", category: "Example Bowls" }),
  operation("rename", "normalize-name", { name: "Synthetic Draft Bowl" }, { familyId: "draft" }),
  operation("move", "reclassify", { category: "Supplier Bowl" }, { familyId: "draft" }),
  operation("size", "update-variant", { size: "Large", brand: null, unit: null }, { familyId: "draft", variantId: "draft-variant" }),
  operation("collection", "assign-collection", { collection: "Spring" }, { familyId: "draft" }),
  operation("flag", "flag", { reason: "missing photo" }, { familyId: "draft" }),
  operation("ready", "normalize-name", { name: "Disallowed" }, { familyId: "ready" }),
  operation("reprice", "update-variant", { size: null, brand: null, unit: "Piece" }, { familyId: "draft", variantId: "draft-variant" }),
]);

test("strict proposals preserve current buyer projection and private fields", () => {
  const review = planProposal(workspace, parseProposal(JSON.stringify(small)), small.operations.map(op => op.id)).review;
  assert.match(review.find(row => row.id === "ready").issue, /buyer visibility/);
  assert.match(review.find(row => row.id === "reprice").issue, /recorded price/);
  const { workspace: next } = planProposal(workspace, small, review.filter(row => !row.issue).map(row => row.id));
  assert.equal(valid(next), true);
  assert.deepEqual(next.departments["Synthetic Department"], ["New Category", "Example Bowls"]);
  const draft = next.families[1];
  assert.equal(draft.name, "Synthetic Draft Bowl");
  assert.equal(draft.category, "Example Bowls");
  assert.deepEqual(draft.collections, ["Spring"]);
  assert.deepEqual(draft.variants[0], { ...workspace.families[1].variants[0], variant: "Large" });
  assert.deepEqual(buyerProjection(next, "Synthetic Shop", { collection: "Spring" }),
    buyerProjection(workspace, "Synthetic Shop", { collection: "Spring" }));
  const removed = planProposal(next, proposal([operation("remove", "remove-collection", { collection: "Spring" }, { familyId: "draft" })]), ["remove"]);
  assert.deepEqual(removed.workspace.families[1].collections, []);
  assert.match(planProposal(workspace, small, ["move"]).review.find(row => row.id === "move").issue, /category/);
  const duplicate = proposal([...small.operations, operation("rename2", "normalize-name", { name: "Another Name" }, { familyId: "draft" })]);
  assert.match(planProposal(workspace, duplicate, ["rename", "rename2"]).review.at(-1).issue, /same product field/);
  for (const invalid of [{ ...small, ownerId }, { ...small, schemaVersion: 2 },
    proposal([operation("bad", "update-variant", { size: null, brand: null, unit: null, rate: "9" }, { familyId: "draft", variantId: "draft-variant" })]),
    proposal([operation("bad", "delete", { name: "Draft" })]),
    proposal([{ ...small.operations[0], fields: { ...small.operations[0].fields,
      name: { value: "Unsupported", evidence: [{ url: "http://unsafe.example.invalid", page: null, date: "2026-02-31" }] } } }]),
  ]) assert.throws(() => parseProposal(JSON.stringify(invalid)), /version 1/);
});

test("30 synthetic families and 120 variants use stable IDs and blank prices", () => {
  const operations = Array.from({ length: 30 }, (_, index) => {
    const id = "family" + index;
    return [
      operation(id, "create-family", { name: "Synthetic Bowl " + index, category: "Bowls", brand: null, size: "Small", unit: "Box" }),
      ...["Medium", "Large", "XL"].map((size, number) =>
        operation("size" + index + "n" + number, "add-variant", { brand: null, size, unit: "Box" }, { familyId: "@" + id })),
    ];
  }).flat();
  const input = parseProposal(JSON.stringify(proposal(operations)));
  const planned = planProposal(workspace, input, operations.map(op => op.id));
  assert.ok(planned.review.every(row => !row.issue));
  assert.equal(valid(planned.workspace), true);
  assert.equal(planned.workspace.families.length - workspace.families.length, 30);
  const variants = planned.workspace.families.slice(2).flatMap(family => family.variants);
  assert.equal(variants.length, 120);
  assert.equal(new Set(variants.map(variant => variant.id)).size, 120);
  assert.ok(variants.every(variant => !variant.ready && variant.purchase === "" && variant.rate === "" && !variant.overridePhoto));
  assert.deepEqual(planProposal(workspace, input, operations.map(op => op.id)).workspace, planned.workspace);
});

test("audit evidence keeps resolved targets across categories and renames", () => {
  const original = workspace.families[1];
  const sibling = { ...original, id: "other-draft", category: "Bowls", variants: [{ ...original.variants[0], id: "other-size" }] };
  const before = { ...workspace, families: [...workspace.families, sibling] };
  const input = proposal([
    operation("rename", "normalize-name", { name: "Renamed synthetic bowl" }, { familyId: original.id }),
    operation("direct", "update-variant", { size: "Medium", brand: null, unit: null }, { familyId: sibling.id, variantId: "other-size" }),
    operation("new", "create-family", { name: "Another synthetic bowl", category: "Bowls", brand: null, size: "Small", unit: "Box" }),
    operation("extra", "add-variant", { size: "Large", unit: "Box", brand: null }, { familyId: "@new" }),
    operation("initial", "update-variant", { size: "Mini", brand: null, unit: null }, { familyId: "@new", variantId: "@new" }),
    operation("alias", "update-variant", { size: "XL", brand: null, unit: null }, { familyId: "@new", variantId: "@extra" }),
    operation("flag", "flag", { reason: "missing photo" }, { familyId: "@new" }),
  ]);
  const { review } = planProposal(before, input, input.operations.map(op => op.id));
  assert.ok(review.every(row => !row.issue));
  const newId = `${batchId}-new`;
  assert.deepEqual(review.map(({ product, category, familyId, variantId }) => [product, category, familyId, variantId]), [
    [original.name, "Trays", original.id, undefined], [original.name, "Bowls", sibling.id, "other-size"],
    ["Another synthetic bowl", "Bowls", newId, `${newId}-v`], ["Another synthetic bowl", "Bowls", newId, `${batchId}-extra`],
    ["Another synthetic bowl", "Bowls", newId, `${newId}-v`], ["Another synthetic bowl", "Bowls", newId, `${batchId}-extra`],
    ["Another synthetic bowl", "Bowls", newId, undefined],
  ]);
  assert.equal(review[0].after.name, "Renamed synthetic bowl");
  assert.doesNotMatch(JSON.stringify(review), /QA-private|purchase|overridePhoto|\/api\/photos/);
});

const sourceProposal = (url, page) => {
  const rename = operation("rename", "normalize-name", { name: "Synthetic Draft Bowl" }, { familyId: "draft" });
  rename.fields.name.evidence = [{ url, page, date: null }];
  return proposal([rename]);
};

test("evidence accepts clean HTTPS and page citations and rejects sensitive URL components", () => {
  for (const input of [sourceProposal("https://supplier.example.invalid/catalogue", null), sourceProposal(null, "Page 4")])
    assert.deepEqual(parseProposal(JSON.stringify(input)), input);
  for (const url of ["https://user:secret@supplier.example.invalid/catalogue", "https://@supplier.example.invalid/catalogue",
    "https://supplier.example.invalid/catalogue?token=synthetic", "https://supplier.example.invalid/catalogue#synthetic",
    "https://supplier.example.invalid/catalogue?", "https://supplier.example.invalid/catalogue#"])
    assert.throws(() => parseProposal(JSON.stringify(sourceProposal(url, "Page 4"))), /durable HTTPS.*credentials.*query string.*fragment.*cite a page/);
});

// In-process fake Data API tests real gateway and planner wiring. PostgreSQL
// RLS and atomicity still require the pinned integration runtime.
test("gateway rejects stale and cross-owner requests and detects replay", async () => {
  let document = workspace, head = revision, audit, changesWritten = 0, reversal, workspaceReads = 0;
  const conflict = () => Response.json({ code: "PT409" }, { status: 409 });
  const env = { SUPABASE_URL: "http://localhost:54321", SUPABASE_PUBLISHABLE_KEY: "sb_publishable_synthetic",
    CATALOGUE_RELATIONAL_ENABLED: "true", CATALOGUE_WORKSPACE_WRITE_KEY: writeKey };
  async function upstream(address, options) {
    const url = new URL(address), signedIn = options.headers.get("Authorization") === "Bearer synthetic-other" ? otherId : ownerId;
    if (url.pathname === "/auth/v1/user") return Response.json({ id: signedIn, role: "authenticated", is_anonymous: false });
    if (url.pathname === "/rest/v1/business_profiles") return Response.json([{ owner_id: signedIn, id: signedIn, business_name: "Synthetic Shop", currency: "INR" }]);
    if (url.pathname.endsWith("/read_catalogue_records_document")) {
      workspaceReads++;
      return Response.json({ revision: head, document: signedIn === ownerId ? document : { ...workspace, families: [] }, active: true });
    }
    assert.equal(url.pathname, "/rest/v1/rpc/manage_catalogue_ai_exchange");
    assert.equal(options.headers.get("X-Catalogue-Workspace-Write-Key"), writeKey);
    const { command, args } = JSON.parse(options.body);
    if (command === "inspect") return Response.json(signedIn === ownerId && audit ? audit.review : null);
    const saved = signedIn === ownerId && args.id === batchId ? audit : undefined;
    if (command === "replay") {
      assert.deepEqual(Object.keys(args).sort(), ["digest", "id", "revision"]);
      if (!saved) return Response.json(null);
      if (saved.digest !== args.digest || saved.revision !== args.revision) return conflict();
      return Response.json({ id: batchId, revision: reversal?.revision ?? nextRevision, replayed: true, reversed: !!reversal });
    }
    if (command === "reverse") {
      if (!saved || args.revision !== nextRevision) return conflict();
      if (reversal) return Response.json(reversal);
      if (args.revision !== head) return conflict();
      document = applyRecordChanges(document, audit.inverse);
      head = "10000000-0000-4000-8000-000000000003";
      changesWritten++;
      reversal = { id: args.id, revision: head, reversed: true };
      return Response.json(reversal);
    }
    if (args.revision !== head) return conflict();
    assert.equal(command, "apply");
    assert.ok(args.changes.every(({ kind, remove }) => ["family", "variant", "settings"].includes(kind) && !remove));
    assert.doesNotMatch(JSON.stringify(args.review), /QA-private|purchase|overridePhoto|\/api\/photos/);
    document = applyRecordChanges(document, args.changes);
    audit = args; changesWritten++;
    head = nextRevision;
    return Response.json({ id: args.id, revision: head });
  }
  function send(body, profile = ownerId, cookie = "synthetic-owner", suffix = "") {
    const headers = { Origin: origin, "Content-Type": "application/json" };
    if (profile) headers["X-Owner-Profile"] = profile;
    if (cookie) headers.Cookie = "catalogue_access=" + cookie;
    return handleProtectedAPI(new Request(origin + "/api/ai/exchange" + suffix, {
      method: body ? "POST" : "GET", headers, body: body ? JSON.stringify(body) : undefined,
    }), env, upstream);
  }
  const selectedIds = ["rename", "size", "flag"];
  const request = { action: "apply", proposal: small, selectedIds };
  const lookup = { ...request, action: "replay" };
  assert.equal((await send(request, ownerId, "")).status, 401);
  assert.equal((await send(request, "", "synthetic-owner")).status, 403);
  assert.equal((await send(request, ownerId, "synthetic-other")).status, 403);
  assert.equal((await send(request, otherId, "synthetic-other")).status, 422);
  assert.equal((await send({ ...request, selectedIds: ["ready"] })).status, 422);
  const initialReads = workspaceReads;
  assert.equal((await send(lookup)).status, 404);
  assert.equal((await send({ ...lookup, selectedIds: ["rename", "rename"] })).status, 422);
  const unsafe = await send({ ...lookup, proposal: sourceProposal("https://supplier.example.invalid/catalogue?token=synthetic", "4"), selectedIds: ["rename"] });
  assert.equal(unsafe.status, 422);
  assert.match((await unsafe.json()).error, /durable HTTPS/);
  assert.equal(workspaceReads, initialReads);
  assert.equal(changesWritten, 0);
  assert.equal((await send({ action: "reverse", proposalId: batchId, revision })).status, 409);
  assert.equal((await send(request)).status, 200);
  assert.equal(changesWritten, 1);
  assert.equal(document.families[1].name, "Synthetic Draft Bowl");
  assert.equal((await (await send({ ...request, selectedIds: [...selectedIds].reverse() })).json()).replayed, true);
  assert.equal((await send({ ...request, selectedIds: ["rename"] })).status, 409);
  const readsAfterApply = workspaceReads;
  assert.deepEqual(await (await send(lookup)).json(), { id: batchId, revision: nextRevision, replayed: true, reversed: false });
  const changed = await send({ ...lookup, selectedIds: ["rename"] });
  assert.equal(changed.status, 409);
  assert.match((await changed.json()).error, /different proposal content or selected operations/);
  assert.equal((await send(lookup, otherId, "synthetic-other")).status, 404);
  assert.equal(workspaceReads, readsAfterApply);
  assert.equal(changesWritten, 1);
  assert.equal((await send(undefined, otherId, "synthetic-other", "?batch=" + batchId)).status, 404);
  assert.equal((await send({ action: "reverse", proposalId: batchId, revision })).status, 409);
  const reverse = { action: "reverse", proposalId: batchId, revision: nextRevision };
  assert.equal((await send(reverse, otherId, "synthetic-other")).status, 409);
  assert.equal((await (await send(reverse)).json()).reversed, true);
  assert.deepEqual(document, workspace);
  head = "10000000-0000-4000-8000-000000000004";
  assert.deepEqual(await (await send(reverse)).json(), reversal);
  assert.deepEqual(await (await send(lookup)).json(), { ...reversal, replayed: true });
  assert.equal((await send({ ...reverse, revision: reversal.revision })).status, 409);
  assert.equal(changesWritten, 2);
  assert.equal(head, "10000000-0000-4000-8000-000000000004");
});
