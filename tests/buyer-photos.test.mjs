import assert from "node:assert/strict";
import test from "node:test";
import { buyerProjection, manageBuyerShare, openBuyerShare } from "../server/buyer-shares.mjs";
import { buyerPhotoPrefix, sanitizeBuyerJpeg } from "../shared/buyer-photos.mjs";
import { buildQuoteSnapshot } from "../shared/quote-pricing.mjs";
import { photo } from "./browser/local-fixture.mjs";

const ref = number => "/api/photos/" + number.toString(16).padStart(64, "0");
const variant = (id, overridePhoto = "", extra = {}) => ({
  id, variant: id, unit: "Piece", overridePhoto, ready: true, purchase: "10", rate: "25", history: [], ...extra,
});
const family = (id, main, collections, variants) => ({
  id, name: id, category: "Samples", photo: main, collections, gallery: [ref(6)], variants,
});
const workspace = {
  schema: 3, departments: { Test: ["Samples"] }, collections: ["Selected", "Elsewhere"],
  collectionOrder: [{ name: "Selected", familyIds: ["Second", "First"] }],
  families: [
    { ...family("First", ref(1), ["Selected"], [
      variant("main"), variant("branded", "", { brand: "Sample" }),
      variant("override", ref(2), { brand: "Sample" }), variant("draft", ref(4), { ready: false }),
    ]), brandImages: [{ brand: "Sample", pictures: [ref(3), ref(7)] }] },
    family("Second", ref(1), ["Selected"], [variant("reused")]),
    family("Outside", ref(5), ["Elsewhere"], [variant("outside")]),
  ],
  customers: [{ id: "test", name: "Synthetic Contact", phone: "12025550123", collection: "Full catalog", consent: true }],
};
const jpeg = photo.toString("base64");
const clean = sanitizeBuyerJpeg(jpeg);
const photos = { [ref(1)]: jpeg, [ref(2)]: jpeg, [ref(3)]: jpeg };
const project = (photos, doc = workspace) => buyerProjection(doc, "Fixture", { collection: "Selected", photos }).payload;

function withComment(length) {
  const segment = Buffer.alloc(length + 4, 65);
  segment[0] = 0xff;
  segment[1] = 0xfe;
  segment.writeUInt16BE(length + 2, 2);
  return Buffer.concat([photo.subarray(0, 2), segment, photo.subarray(2)]).toString("base64");
}

test("photo projection keeps collection order, uses effective photos and strips metadata and private fields", () => {
  assert.ok(clean);
  assert.notEqual(clean, jpeg);
  const different = Buffer.from(photo);
  different[different.length - 3] ^= 1;
  const brandPhoto = sanitizeBuyerJpeg(different.toString("base64"));
  assert.ok(brandPhoto);
  assert.notEqual(brandPhoto, clean);
  const payload = project({ ...photos, [ref(1)]: withComment(50), [ref(3)]: different.toString("base64") });
  const text = project(undefined);
  assert.deepEqual(payload, { businessName: "Fixture", title: "Selected", photos: [buyerPhotoPrefix + clean, buyerPhotoPrefix + brandPhoto], items: [
    { name: "Second", category: "Samples", variant: "reused", unit: "Piece", photoIndex: 0 },
    { group: 1, name: "First", category: "Samples", variant: "main", unit: "Piece", photoIndex: 0 },
    { group: 1, name: "First", category: "Samples", variant: "branded", unit: "Piece", brand: "Sample", photoIndex: 1 },
    { group: 1, name: "First", category: "Samples", variant: "override", unit: "Piece", brand: "Sample", photoIndex: 0 },
  ] });
  assert.deepEqual(text, { businessName: payload.businessName, title: payload.title,
    items: payload.items.map(({ photoIndex, ...item }) => item) });
});

test("photo projection rejects missing, extra, draft-only, outside and non-effective refs", () => {
  for (const input of [null, [], {}, { [ref(1)]: jpeg },
    ...[4, 5, 6, 7, 8].map(number => ({ ...photos, [ref(number)]: jpeg })),
    { [ref(1)]: jpeg, [ref(2)]: jpeg, [ref(4)]: jpeg }]) {
    assert.throws(() => project(input), /must match the verified sizes/);
  }
  const missing = structuredClone(workspace);
  missing.families[0].photo = "";
  assert.throws(() => project(photos, missing), /needs a saved product photo/);
  assert.ok(project(undefined, missing).items.length);
});

test("photo projection rejects malformed JPEGs and enforces per-image, aggregate and count limits", () => {
  for (const invalid of [42, "https://example.invalid/photo.jpg", buyerPhotoPrefix + jpeg, jpeg + "\n",
    "/9j/2Q==", jpeg.slice(0, -4), jpeg.slice(0, -1) + "!", withComment(24_000)]) {
    assert.throws(() => project({ ...photos, [ref(1)]: invalid }), /thumbnail is invalid/);
  }
  const doc = structuredClone(workspace);
  const inputs = Object.fromEntries(Array.from({ length: 61 }, (_, index) => [ref(index + 20), withComment(23_000)]));
  doc.families = [family("Many", "", ["Selected"], Object.keys(inputs).map((source, index) =>
    variant("Size" + index, source)))];
  assert.throws(() => project(inputs, doc), /photo limit/);
  doc.families[0].variants.length = 7;
  assert.throws(() => project(Object.fromEntries(Object.entries(inputs).slice(0, 7)), doc), /photo limit/);
});

test("confirmed quotations keep their text payload and reject photos", () => {
  const quote = buildQuoteSnapshot(workspace, { id: "quote", customerId: "test",
    lines: [{ variantId: "main", quantity: "1", rateOverride: "" }] }, "2026-12-02T00:00:00.000Z");
  const doc = { ...workspace, quoteSnapshots: [quote] };
  assert.equal(buyerProjection(doc, "Fixture", { quoteId: quote.id }).payload.total, "25.00");
  assert.throws(() => buyerProjection(doc, "Fixture", { quoteId: quote.id, photos }), /collection links only/);
});

test("only photo preparation accepts a larger body and still uses the current revision", async () => {
  const revision = "c0000000-0000-4000-8000-000000000001";
  const request = (body, path = "shares") => new Request("https://example.invalid/api/" + path, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
  const args = { action: "prepare", collection: "Selected", days: 7,
    photos: { ...photos, [ref(1)]: withComment(5_000) } };
  const calls = [];
  const rpc = async (path, { body }) => {
    calls.push(path.split("/").at(-1));
    if (calls.length === 1) return Response.json({ document: workspace, revision, active: true });
    const { command, args } = JSON.parse(body);
    assert.equal(command, "prepare");
    assert.equal(args.revision, revision);
    assert.deepEqual(args.payload, project(photos));
    return Response.json({ code: "40001" }, { status: 409 });
  };
  const manage = (body, upstream = rpc) =>
    manageBuyerShare(request(body), upstream, { profile: { business_name: "Fixture" } });
  const conflict = await manage(args);
  assert.equal(conflict.status, 409);
  assert.equal(conflict.headers.get("Cache-Control"), "no-store");
  assert.deepEqual(calls, ["read_catalogue_records_document", "manage_catalogue_buyer_shares"]);
  const unexpected = async () => assert.fail("Oversized request reached the RPC");
  for (const action of ["sent", "revoke", "prepare"]) {
    assert.equal((await manage({ action, id: revision, collection: "Selected", days: 7, filler: "x".repeat(5000) }, unexpected)).status, 400);
  }
  assert.equal((await manage({ ...args, filler: "x".repeat(220_000) }, unexpected)).status, 400);
  assert.equal((await openBuyerShare(request({ token: "a".repeat(64), filler: "x".repeat(5000) }, "shared"), unexpected)).status, 404);
});

test("owner preparation returns the actual revision and content scope without changing buyer payload", async () => {
  const revision = "c0000000-0000-4000-8000-000000000001";
  const owner = { profile: { business_name: "Fixture" } };
  let preparations = 0;
  const rpc = async (url, { body }) => {
    if (url.endsWith("read_catalogue_records_document")) return Response.json({ document: workspace, revision, active: true });
    const { command, args } = JSON.parse(body);
    assert.equal(command, "prepare");
    assert.equal(args.revision, revision);
    assert.deepEqual(args.payload, project(photos));
    preparations++;
    return Response.json({ id: revision, expiresAt: "2026-12-04T00:00:00Z" });
  };
  const prepare = expectedRevision => manageBuyerShare(new Request("https://example.invalid/api/shares", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "prepare", collection: "Selected", days: 7, photos, expectedRevision }),
  }), rpc, owner);
  assert.equal((await prepare("earlier-revision")).status, 409);
  assert.equal(preparations, 0);
  const response = await prepare(revision);
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.equal(preparations, 1);
  assert.match(result.token, /^[a-f0-9]{64}$/);
  assert.deepEqual(result.preparation, { revision, content: "collection:Selected", days: 7, photos: true });
});

test("customer catalogue projection uses exact saved order and excludes Draft, missing and unrelated variants", async () => {
  const { customerCatalogueProjection } = await import("../shared/buyer-projection.mjs");
  const doc = structuredClone(workspace);
  doc.customers[0].buyingVariantIds = ["override", "draft", "missing", "main"];
  const before = JSON.stringify(doc);
  const result = customerCatalogueProjection(doc, "Fixture", "test");
  assert.deepEqual(result.payload.items.map(item => item.variant), ["override","main"]);
  assert.equal(result.customerId, "test");
  assert.equal(result.recipientPhone, doc.customers[0].phone);
  assert.equal(result.payload.title, "Selected catalogue");
  assert.doesNotMatch(JSON.stringify(result.payload), /Synthetic Contact|12025550123|purchase|rate|sku|\/api\/photos|customerId|recipientPhone/);
  assert.equal(JSON.stringify(doc), before);
  assert.throws(() => customerCatalogueProjection(doc, "Fixture", "foreign"), /active customer/);
  doc.customers[0].consent = false;
  assert.throws(() => customerCatalogueProjection(doc, "Fixture", "test"), /current WhatsApp consent/);
  doc.customers[0].consent = true;
  doc.customers[0].archive = { at: "2026-12-01T00:00:00.000Z", previousConsent: true };
  assert.throws(() => customerCatalogueProjection(doc, "Fixture", "test"), /active customer/);
  delete doc.customers[0].archive;
  doc.customers[0].buyingVariantIds = ["draft","missing"];
  assert.throws(() => customerCatalogueProjection(doc, "Fixture", "test"), /Verify at least one/);
});

test("selected customer preparation requires current revision and narrow request, binds private recipient and never trusts client payload", async () => {
  const revision = "c0000000-0000-4000-8000-000000000001";
  const doc = structuredClone(workspace);
  doc.customers[0].buyingVariantIds = ["override","draft","main"];
  const owner = { profile: { business_name: "Fixture" } };
  let prepared = 0;
  const upstream = async (url, { body }) => {
    if (url.endsWith("read_catalogue_records_document")) return Response.json({ document: doc, revision, active: true });
    assert.ok(url.endsWith("manage_catalogue_buyer_shares"));
    const { command, args } = JSON.parse(body);
    assert.equal(command, "prepare");
    assert.equal(args.customerId, "test");
    assert.equal(args.revision, revision);
    assert.equal(args.recipientDigest, Buffer.from(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(doc.customers[0].phone))).toString("hex"));
    assert.deepEqual(args.payload.items.map(item => item.variant), ["override","main"]);
    assert.equal(args.payload.items.some(item => Object.hasOwn(item,"rate")), false);
    assert.equal(Object.hasOwn(args.payload,"customerId"),false);
    prepared++;
    return Response.json({ id: revision, expiresAt: "2026-12-07T00:00:00Z" });
  };
  const base = {action:"prepare",days:3,customerId:"test",expectedRevision:revision};
  const manage = body => manageBuyerShare(new Request("https://example.invalid/api/shares", {
    method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)
  }),upstream,owner);
  assert.equal((await manage({...base,expectedRevision:undefined})).status,400);
  assert.equal((await manage({...base,expectedRevision:"c0000000-0000-4000-8000-000000000002"})).status,409);
  assert.equal((await manage({...base,collection:"Full catalog"})).status,400);
  assert.equal((await manage({...base,photos:{}})).status,400);
  assert.equal((await manage({...base,payload:{items:[]}})).status,400);
  assert.equal((await manage({...base,customerId:"foreign"})).status,422);
  assert.equal(prepared,0);
  const response=await manage(base);
  assert.equal(response.status,200);
  assert.deepEqual((await response.json()).preparation,{revision,content:"customer:test",days:3,photos:false});
  assert.equal(prepared,1);
  doc.customers[0].consent=false;
  assert.equal((await manage(base)).status,422);
  assert.equal(prepared,1);
});

test("customer history scopes the private list before the limit and rejects malformed filters", async () => {
  const owner = { profile: { business_name: "Fixture" } };
  const upstream = async (url, { body }) => {
    assert.ok(url.endsWith("manage_catalogue_buyer_shares"));
    assert.deepEqual(JSON.parse(body), { command: "list", args: { customerId: "buyer-a" } });
    return Response.json([{ id: "fixture", customerId: "buyer-a", sourceKind: "customer", itemCount: 2 }]);
  };
  const get = (query, rpc = upstream) => manageBuyerShare(new Request("https://example.invalid/api/shares" + query), rpc, owner);
  const result = await get("?customerId=buyer-a");
  assert.equal(result.status, 200);
  assert.equal(result.headers.get("Cache-Control"), "no-store");
  assert.equal((await result.json())[0].itemCount, 2);
  for (const query of ["?customerId=", "?customerId=bad%20id", "?customerId=a&customerId=b"])
    assert.equal((await get(query, async () => assert.fail("Invalid filter reached RPC"))).status, 400);
});
test("targeted WhatsApp handoff verifies fresh owner revision, exact recipient and bound capability without sending", async () => {
  const revision = "c0000000-0000-4000-8000-000000000001";
  const owner = { profile: { business_name: "Fixture" } };
  const doc = structuredClone(workspace);
  const token = "a".repeat(64);
  let checks = 0, permitted = true;
  const rpc = async (url, { body }) => {
    if (url.endsWith("read_catalogue_records_document")) return Response.json({document:doc,revision,active:true});
    const { command, args } = JSON.parse(body);
    assert.equal(command,"handoff");
    assert.equal(args.customerId,"test");
    assert.equal(args.revision,revision);
    assert.equal(args.sourceKind,"customer");
    assert.equal(args.digest,Buffer.from(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(token))).toString("hex"));
    assert.equal(args.recipientDigest,Buffer.from(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(doc.customers[0].phone))).toString("hex"));
    checks++;
    return Response.json(permitted ? {id:revision,expiresAt:new Date(Date.now()+60000).toISOString(),revokedAt:null,sentAt:null,openedAt:null} : null);
  };
  const base = {action:"handoff",id:revision,token,expectedRevision:revision,customerId:"test",
    sourceKind:"customer",dialing:"1",destination:doc.customers[0].phone};
  const send = body => manageBuyerShare(new Request("https://example.invalid/api/shares",{
    method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)
  }),rpc,owner);
  assert.equal((await send({...base,destination:"12025550124"})).status,422);
  assert.equal((await send({...base,expectedRevision:"c0000000-0000-4000-8000-000000000002"})).status,409);
  assert.equal((await send({...base,sourceKind:"collection"})).status,400);
  assert.equal((await send({...base,token:"invalid"})).status,400);
  doc.customers[0].consent=false;
  assert.equal((await send(base)).status,422);
  doc.customers[0].consent=true;
  assert.equal(checks,0);
  const response=await send(base);
  assert.equal(response.status,200);
  const value=await response.json();
  const url=new URL(value.url);
  assert.equal(url.origin,"https://wa.me");
  assert.equal(url.pathname,"/"+base.destination);
  assert.equal(url.searchParams.get("text"),"View your selected catalogue: https://example.invalid/share#"+token);
  assert.deepEqual(Object.keys(value),["url"]);
  permitted=false;
  assert.equal((await send(base)).status,404);
  assert.equal(checks,2);
});