import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { buildQuoteSnapshot } from "../../shared/quote-pricing.mjs";

export async function acceptRelationalRecords({ step, recordOrigin, app, api, login, sessionCookies, expectStatus,
  expectNoRows, jsonRequest, active, userA, userB, bob, profileA, profileB, current, writeKey, query,
  photoRoute, legacyWrite, recordChanges, newOwner }) {
  const refreshed = await login(userA);
  expectStatus(refreshed, 200);
  const alice = sessionCookies(refreshed);
  const read = (who, path = "/api/workspace") => app(path, { headers: active(who) });
  const mutate = (who, profile, path, payload, revision, method = "POST") => app(path, jsonRequest(method, payload, {
    ...active(who), Origin: recordOrigin, "X-Owner-Profile": profile.id, ...(revision && { "X-Revision": revision }),
  }));
  const patch = (who, profile, revision, changes) => mutate(who, profile, "/api/workspace", { changes }, revision, "PATCH");
  const page = async (who, query = "kind=variant&limit=1") => {
    const response = await read(who, "/api/records?" + query);
    expectStatus(response, 200);
    return response.json();
  };
  const publicOpen = (token) => app("/api/shared", jsonRequest("POST", { token }, { Origin: recordOrigin }));
  let revision, document;

  await step("record cutover reconciles legacy document including media, rates, customers and immutable quotes", async () => {
    const legacy = await read(alice);
    expectStatus(legacy, 200);
    assert.equal(legacy.headers.get("X-Workspace-Transport"), "records");
    assert.deepEqual(await legacy.json(), current);
    const old = legacy.headers.get("X-Revision");
    const bogus = structuredClone(current);
    bogus.families[0].gallery.push("/api/photos/" + "1".repeat(64));
    expectStatus(await patch(alice, profileA, old, recordChanges(current, bogus)), 422);
    const saved = await patch(alice, profileA, old, []);
    expectStatus(saved, 200);
    revision = (await saved.json()).revision;
    assert.notEqual(revision, old);
    const readback = await read(alice);
    document = await readback.json();
    assert.deepEqual(document, current);
    await expectNoRows(await api("/rest/v1/catalogue_workspaces?owner_id=eq." + userA.id, { token: alice.token }));
    const oldWrite = await legacyWrite(current, old, alice.token, writeKey);
    expectStatus(oldWrite, 200); assert.equal(await oldWrite.json(), null);
    const media = await read(alice, "/api/media");
    expectStatus(media, 200); assert.ok((await media.json()).photos.includes(photoRoute));
  });

  await step("record pagination, active owner isolation and atomic concurrent record/rate CAS", async () => {
    const first = await page(alice);
    assert.equal(first.items.length, 1);
    assert.equal(first.nextCursor, first.items[0].id);
    const second = await page(alice, "kind=variant&limit=1&after=" + first.nextCursor);
    assert.equal(second.items.length, 1); assert.notEqual(second.items[0].id, first.items[0].id);
    assert.deepEqual((await page(bob)).items, []);
    expectStatus(await app("/api/records?kind=variant"), 401);
    expectStatus(await mutate(alice, profileB, "/api/workspace", { changes: [] }, revision, "PATCH"), 403);
    const path = "/rest/v1/rpc/write_catalogue_records";
    const rpcArgs = { expected_revision: revision, initial_document: null, changes: [] };
    expectStatus(await api(path, { ...jsonRequest("POST", rpcArgs), token: alice.token }), 403);
    expectStatus(await api(path, jsonRequest("POST", rpcArgs)), [401, 403]);

    const changeRate = (rate) => {
      const next = structuredClone(document);
      const variant = next.families[0].variants.find(item => item.id === first.items[0].id);
      variant.rate = rate;
      variant.history.push({ rate, at: "2026-11-29T00:00:00.000Z" });
      const [change] = recordChanges(document, next);
      return { ...change, expected: first.items[0].revision };
    };
    const choices = [changeRate("71.50"), changeRate("72.50")];
    const start = performance.now();
    const rates = (changes, stamp) => mutate(alice, profileA, "/api/workspace", { intent: "rates", changes }, stamp, "PATCH");
    const results = await Promise.all(choices.map(change => rates([change], revision)));
    assert.deepEqual(results.map(result => result.status).sort(), [200, 409]);
    const saved = await results.find(result => result.ok).json();
    revision = saved.revision;
    assert.equal(saved.changes.length, 1);
    const conflicting = changeRate("73.50");
    expectStatus(await rates([conflicting], revision), 409);
    document = await (await read(alice)).json();
    assert.equal(query(`select count(*) from catalogue_private.relational_rate_audit where owner_id = '${userA.id}'`), "1");
    assert.deepEqual(document.quoteSnapshots, current.quoteSnapshots);
    console.log(`Record API concurrent write and read fixture measured ${Math.round(performance.now() - start)} ms (local runner, synthetic data).`);
  });

  await step("relational quote confirmation, buyer allowlist, private event tracking and revocation", async () => {
    const savedDraft = { id: randomUUID(), customerId: document.customers[0].id,
      lines: [{ variantId: document.families[0].variants[0].id, quantity: "2", rateOverride: "4.25" }] };
    const withDraft = { ...document, quoteDrafts: [...document.quoteDrafts, savedDraft] };
    const draftResponse = await patch(alice, profileA, revision, recordChanges(document, withDraft));
    expectStatus(draftResponse, 200); revision = (await draftResponse.json()).revision;
    const snapshot = buildQuoteSnapshot(withDraft, savedDraft, "2026-11-28T00:00:00.000Z");
    const confirmed = { ...withDraft, quoteDrafts: document.quoteDrafts, quoteSnapshots: [...document.quoteSnapshots, snapshot] };
    const confirmation = await patch(alice, profileA, revision, recordChanges(withDraft, confirmed));
    expectStatus(confirmation, 200); revision = (await confirmation.json()).revision;
    document = await (await read(alice)).json();
    assert.deepEqual(document, confirmed);
    const changed = structuredClone(document);
    changed.quoteSnapshots.pop();
    expectStatus(await patch(alice, profileA, revision, recordChanges(document, changed)), 422);

    const prepared = await mutate(alice, profileA, "/api/shares", { action: "prepare", quoteId: snapshot.id, days: 1 });
    expectStatus(prepared, 200);
    const link = await prepared.json();
    assert.match(link.token, /^[a-f0-9]{64}$/);
    const listed = await (await read(alice, "/api/shares")).json();
    assert.equal(listed.length, 1); assert.ok(listed[0].preparedAt);
    assert.equal(listed[0].sentAt, null); assert.equal(listed[0].openedAt, null);
    assert.equal(listed[0].token, undefined); assert.equal(listed[0].token_digest, undefined);
    assert.deepEqual(await (await read(bob, "/api/shares")).json(), []);
    expectStatus(await mutate(bob, profileB, "/api/shares", { action: "revoke", id: link.id }), 404);
    const sent = await mutate(alice, profileA, "/api/shares", { action: "sent", id: link.id });
    expectStatus(sent, 200); assert.ok((await sent.json()).sentAt);
    const opened = await publicOpen(link.token);
    expectStatus(opened, 200);
    assert.equal(opened.headers.get("Cache-Control"), "no-store");
    const buyer = await opened.json();
    assert.deepEqual(Object.keys(buyer).sort(), ["businessName", "date", "items", "title", "total"]);
    assert.deepEqual(Object.keys(buyer.items[0]).sort(), ["name", "quantity", "rate", "subtotal", "unit", "variant"]);
    assert.equal(buyer.total, "8.50");
    const events = await (await read(alice, "/api/shares")).json();
    assert.ok(events[0].openedAt);
    expectStatus(await mutate(alice, profileA, "/api/shares", { action: "revoke", id: link.id }), 200);
    expectStatus(await publicOpen(link.token), 404);
    const expiredResponse = await mutate(alice, profileA, "/api/shares", { action: "prepare", collection: "Full catalog", days: 1 });
    expectStatus(expiredResponse, 200);
    const expired = await expiredResponse.json();
    assert.match(expired.id, /^[a-f0-9-]{36}$/);
    query(`update catalogue_private.buyer_shares set expires_at = now() - interval '1 second' where id = '${expired.id}'`);
    expectStatus(await publicOpen(expired.token), 404);
  });

  await step("rollback reconstructs post-cutover records and permits verified reactivation", async () => {
    assert.match(revision, /^[a-f0-9-]{36}$/);
    const restored = query(`select catalogue_private.rollback_record_workspace('${userA.id}', '${revision}')`);
    assert.match(restored, /^[a-f0-9-]{36}$/);
    const legacy = await api("/rest/v1/catalogue_workspaces?owner_id=eq." + userA.id, { token: alice.token });
    expectStatus(legacy, 200);
    assert.deepEqual((await legacy.json())[0].document, document);
    const switched = await patch(alice, profileA, restored, []);
    expectStatus(switched, 200);
    assert.deepEqual(await (await read(alice)).json(), document);
  });

  await step("new owner's first record save without a legacy document", async () => {
    const owner = await newOwner();
    const signedIn = await login(owner); expectStatus(signedIn, 200);
    const session = sessionCookies(signedIn);
    const { profile } = await signedIn.json();
    const empty = await read(session); expectStatus(empty, 200);
    assert.equal(empty.headers.get("X-Revision"), "new");
    const prior = await empty.json();
    const next = { ...prior, customers: [{ id: randomUUID(), name: "Synthetic initial customer", phone: "00000000008",
      collection: "Full catalog", consent: false }] };
    expectStatus(await patch(session, profile, "new", recordChanges(prior, next)), 200);
    assert.deepEqual(await (await read(session)).json(), next);
    expectStatus(await patch(session, profile, "new", []), 409);
    assert.equal((await page(session, "kind=customer")).items.length, 1);
    assert.equal(userB.id === owner.id, false);
  });
}
