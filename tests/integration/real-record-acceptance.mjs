import assert from "node:assert/strict";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { buildQuoteSnapshot } from "../../shared/quote-pricing.mjs";
import { changeCustomerArchive } from "../../shared/customer-archive.mjs";
import { mrpFields } from "../../shared/mrp.mjs";
import { restoreArchivedVariant } from "../../shared/brands.mjs";
import { testCatalogueLink, testCataloguePayload, testHandoffMessage } from "../../shared/buyer-projection.mjs";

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

  await step("private notes isolate owners and protect revision-checked writes", async () => {
    const path = "/api/notes";
    const readNotes = (who, profile) => app(path, { headers: { ...active(who), "X-Owner-Profile": profile.id } });
    const putNotes = (who, profile, payload) => mutate(who, profile, path, payload, null, "PUT");
    const empty = { revision: null, notes: [] };
    const notes = [{ id: randomUUID(), text: "Synthetic owner-only note", pinned: true, task: "board" }];
    const update = { expectedRevision: null, newRevision: randomUUID(), notes };
    const second = { ...update, newRevision: randomUUID(), notes: [] };

    expectStatus(await app(path), 401);
    expectStatus(await readNotes(alice, profileB), 403);
    assert.deepEqual(await (await readNotes(alice, profileA)).json(), empty);
    expectStatus(await api("/rest/v1/rpc/manage_catalogue_private_notes", {
      ...jsonRequest("POST", { expected_revision: null, new_revision: update.newRevision, notes_document: notes }),
      token: alice.token,
    }), 403);
    expectStatus(await api("/rest/v1/rpc/manage_catalogue_private_notes", jsonRequest("POST", {
      expected_revision: null, new_revision: null, notes_document: null,
    })), [401, 403]);
    const writes = await Promise.all([putNotes(alice, profileA, update), putNotes(alice, profileA, second)]);
    assert.deepEqual(writes.map(response => response.status).sort(), [200, 409]);
    const winner = writes[0].ok ? update : second;
    const saved = { revision: winner.newRevision, notes: winner.notes };
    assert.deepEqual(await writes[1 - writes.findIndex(response => response.ok)].json(), saved);
    assert.deepEqual(await (await putNotes(alice, profileA, winner)).json(), saved);
    assert.deepEqual(await (await readNotes(bob, profileB)).json(), empty);
    const otherDevice = sessionCookies(await login(userA));
    const readback = await readNotes(otherDevice, profileA);
    assert.equal(readback.headers.get("Cache-Control"), "no-store");
    assert.deepEqual(await readback.json(), saved);
    expectStatus(await app("/api/session", { method: "DELETE", headers: {
      ...active(otherDevice), Origin: recordOrigin,
    } }), 204);
    expectStatus(await readNotes(otherDevice, profileA), 401);
    assert.deepEqual(await (await read(alice)).json(), current);
    assert.equal(Object.hasOwn(await (await read(alice, "/api/buyer")).json(), "notes"), false);
  });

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
    assert.equal(listed[0].customerId, snapshot.customerId);
    assert.equal(listed[0].sourceKind, "quotation");
    assert.equal(listed[0].itemCount, snapshot.lines.length);
    assert.equal(listed[0].recipientDigest, undefined);
    assert.equal(listed[0].payload, undefined);
    assert.deepEqual(await (await read(alice, "/api/shares?customerId=" + snapshot.customerId)).json(), listed);
    assert.deepEqual(await (await read(bob, "/api/shares?customerId=" + snapshot.customerId)).json(), []);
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

  await step("customer archive preserves quote history and revokes only recipient-bound links", async () => {
    const snapshot = document.quoteSnapshots.at(-1);
    const customerId = snapshot.customerId;
    const prepared = await mutate(alice, profileA, "/api/shares", { action: "prepare", quoteId: snapshot.id, days: 1 });
    expectStatus(prepared, 200);
    const quoteLink = await prepared.json();
    const collection = await mutate(alice, profileA, "/api/shares", { action: "prepare", collection: "Full catalog", days: 1 });
    expectStatus(collection, 200);
    const catalogueLink = await collection.json();
    const draft = { id: randomUUID(), customerId, lines: [{ variantId: snapshot.lines[0].variantId, quantity: "7", rateOverride: "" }] };
    const withDraft = { ...document, quoteDrafts: [...document.quoteDrafts, draft],
      quoteDraftCopies: [{ ...draft, id: randomUUID(), savedAt: new Date().toISOString() }] };
    const saveDraft = await patch(alice, profileA, revision, recordChanges(document, withDraft));
    expectStatus(saveDraft, 200);
    revision = (await saveDraft.json()).revision;
    const archived = changeCustomerArchive(withDraft, customerId, "archive", new Date().toISOString());
    const archiveResponse = await patch(alice, profileA, revision, recordChanges(withDraft, archived));
    expectStatus(archiveResponse, 200);
    revision = (await archiveResponse.json()).revision;
    assert.deepEqual(await (await read(alice)).json(), archived);
    expectStatus(await publicOpen(quoteLink.token), 404);
    expectStatus(await publicOpen(catalogueLink.token), 200);
    const shares = await (await read(alice, "/api/shares")).json();
    assert.ok(shares.find(share => share.id === quoteLink.id)?.revokedAt);
    expectStatus(await mutate(alice, profileA, "/api/shares", { action: "prepare", quoteId: snapshot.id, days: 1 }), 422);
    const downgraded = { ...archived, customers: archived.customers.map(customer => {
      if (customer.id !== customerId) return customer;
      const { archive, ...legacyCustomer } = customer;
      return legacyCustomer;
    }) };
    expectStatus(await patch(alice, profileA, revision, recordChanges(archived, downgraded)), 422);
    assert.deepEqual(await (await read(alice)).json(), archived);
    const restored = changeCustomerArchive(archived, customerId, "restore", new Date().toISOString());
    let response = await patch(alice, profileA, revision, recordChanges(archived, restored));
    expectStatus(response, 200);
    revision = (await response.json()).revision;
    assert.equal(restored.customers.find(customer => customer.id === customerId).consent, false);
    const consented = { ...restored, customers: restored.customers.map(customer => customer.id === customerId
      ? { ...customer, consent: true } : customer) };
    response = await patch(alice, profileA, revision, recordChanges(restored, consented));
    expectStatus(response, 200);
    revision = (await response.json()).revision;
    expectStatus(await publicOpen(quoteLink.token), 404);
    document = await (await read(alice)).json();
    assert.deepEqual(document, consented);
    // Remove this unconfirmed test draft so later scenarios can open their own.
    const cleaned = { ...document, quoteDrafts: withDraft.quoteDrafts.filter(item => item.id !== draft.id) };
    response = await patch(alice, profileA, revision, recordChanges(document, cleaned));
    expectStatus(response, 200);
    revision = (await response.json()).revision;
    document = cleaned;
  });

  await step("designated TEST links isolate owners, recheck recipients and expose only synthetic samples", async () => {
    const path = "/api/shares/test";
    const rpcPath = "/rest/v1/rpc/manage_catalogue_test_link";
    const writeTest = (body, who = alice, profile = profileA) => mutate(who, profile, path, body);
    const status = (who = alice, profile = profileA) => app(path, { headers: { ...active(who), "X-Owner-Profile": profile.id } });
    const guest = token => app("/api/shared/test", jsonRequest("POST", { token }, { Origin: recordOrigin }));
    const customer = document.customers.find(item => item.consent && (!item.archive || item.archive.restoredAt));
    assert.ok(customer, "Fixture needs a consented TEST contact");
    const start = structuredClone(document);
    const internationalPhone = "12025550123";
    const localPhone = "9876500123";
    let dialing = "1", destination = internationalPhone;
    const prepare = () => ({ action: "prepare", contactId: customer.id, confirmed: true, revision, dialing, destination });
    const handoff = link => ({ action: "handoff", id: link.id, token: link.token, revision, dialing, destination });
    const ageLink = () => query(`update catalogue_private.test_catalogue_links set prepared_at = now() - interval '16 minutes',
      expires_at = now() - interval '1 minute' where owner_id = '${userA.id}'`);
    const nextLink = async () => {
      ageLink();
      const response = await writeTest(prepare());
      expectStatus(response, 200);
      return response.json();
    };
    const editContact = async next => {
      const response = await patch(alice, profileA, revision, recordChanges(document, next));
      expectStatus(response, 200);
      revision = (await response.json()).revision;
      document = next;
    };
    const updateContact = changes => ({ ...document, customers: document.customers.map(item =>
      item.id === customer.id ? { ...item, ...changes } : item) });

    // A stale client cannot transfer consent to a changed phone number.
    if (customer.phone !== internationalPhone) {
      const unsafe = updateContact({ phone: internationalPhone, consent: true });
      expectStatus(await patch(alice, profileA, revision, recordChanges(document, unsafe)), 422);
      await editContact(updateContact({ phone: internationalPhone, consent: false }));
      expectStatus(await writeTest(prepare()), 422);
      await editContact(updateContact({ consent: true }));
    }
    const reviewedWorkspace = structuredClone(document);
    const reviewedRevision = revision;
    const normalShares = await (await read(alice, "/api/shares")).json();
    expectStatus(await app(path), 401);
    expectStatus(await status(alice, profileB), 403);
    expectStatus(await writeTest({ ...prepare(), confirmed: false }), 400);
    expectStatus(await writeTest({ ...prepare(), items: [] }), 400);
    expectStatus(await writeTest({ ...prepare(), revision: randomUUID() }), 409);
    expectStatus(await writeTest({ ...prepare(), contactId: randomUUID() }), 422);
    expectStatus(await writeTest({ ...prepare(), destination: "12025560123" }), 422);
    expectStatus(await writeTest(prepare(), bob, profileB), 409);
    const args = { command: "prepare", contact_id: customer.id, reviewed_revision: revision,
      link_id: null, link_digest: randomBytes(32).toString("hex"), confirmed: true,
      reviewed_dialing: dialing, reviewed_destination: destination };
    expectStatus(await api(rpcPath, jsonRequest("POST", args)), [401, 403]);
    expectStatus(await api(rpcPath, { ...jsonRequest("POST", args), token: alice.token }), 403);
    const otherDevice = sessionCookies(await login(userA));
    expectStatus(await app("/api/session", { method: "DELETE", headers: { ...active(otherDevice), Origin: recordOrigin } }), 204);
    expectStatus(await api(rpcPath, { ...jsonRequest("POST", args, { "X-Catalogue-Workspace-Write-Key": writeKey }),
      token: otherDevice.token }), 403);
    assert.equal(query("select has_table_privilege('anon', 'catalogue_private.test_catalogue_links', 'SELECT') or " +
      "has_table_privilege('authenticated', 'catalogue_private.test_catalogue_links', 'SELECT') or " +
      "has_table_privilege('service_role', 'catalogue_private.test_catalogue_links', 'SELECT') or " +
      "has_column_privilege('catalogue_test_link_reader', 'catalogue_private.relational_records', 'value', 'SELECT')"), "f");

    const racing = await Promise.all([writeTest(prepare()), writeTest(prepare())]);
    assert.deepEqual(racing.map(response => response.status).sort(), [200, 409]);
    const link = await racing.find(response => response.ok).json();
    assert.deepEqual(Object.keys(link).sort(), ["destination", "expiresAt", "id", "token"]);
    assert.ok(/^[a-f0-9]{64}$/.test(link.token), "Expected a 256-bit bearer encoding");
    assert.equal(link.destination, "+1 •••••• 0123");
    assert.ok(Date.parse(link.expiresAt) > Date.now() && Date.parse(link.expiresAt) <= Date.now() + 900_000);
    const digest = createHash("sha256").update(link.token).digest("hex");
    assert.equal(query(`select count(*) from catalogue_private.test_catalogue_links where id = '${link.id}' and token_digest = '${digest}'`), "1");
    const guestResponse = await guest(link.token);
    expectStatus(guestResponse, 200);
    assert.equal(guestResponse.headers.get("Cache-Control"), "no-store");
    assert.deepEqual(await guestResponse.json(), testCataloguePayload());
    expectStatus(await guest(digest), 404);
    expectStatus(await publicOpen(link.token), 404);
    assert.deepEqual(await (await status()).json(), { id: link.id, expiresAt: link.expiresAt });
    assert.equal(await (await status(bob, profileB)).json(), null);
    expectStatus(await writeTest(handoff(link), bob, profileB), 404);
    expectStatus(await writeTest({ action: "revoke", id: link.id }, bob, profileB), 404);
    expectStatus(await writeTest({ ...handoff(link), token: digest }), 404);
    expectStatus(await writeTest({ ...handoff(link), revision: randomUUID() }), 404);
    expectStatus(await writeTest({ ...handoff(link), dialing: "12" }), 404);
    expectStatus(await writeTest({ ...handoff(link), destination: "12025560123" }), 404);
    const handoffResponse = await writeTest(handoff(link));
    expectStatus(handoffResponse, 200);
    const result = await handoffResponse.json();
    assert.deepEqual(Object.keys(result), ["url"]);
    const whatsapp = new URL(result.url);
    assert.ok(whatsapp.origin === "https://wa.me" && whatsapp.pathname === "/" + internationalPhone, "Incorrect recipient");
    assert.ok(whatsapp.searchParams.get("text") === testHandoffMessage(testCatalogueLink(recordOrigin, link.token)), "Incorrect TEST message");
    expectStatus(await writeTest({ action: "revoke", id: link.id }), 200);
    expectStatus(await guest(link.token), 404);
    expectStatus(await writeTest(handoff(link)), 404);
    expectStatus(await writeTest(prepare()), 429);
    assert.deepEqual(await (await read(alice)).json(), reviewedWorkspace);
    assert.equal((await read(alice)).headers.get("X-Revision"), reviewedRevision);
    assert.deepEqual(await (await read(alice, "/api/shares")).json(), normalShares);

    await editContact(updateContact({ phone: localPhone, consent: false }));
    dialing = "india-local"; destination = "91" + localPhone;
    ageLink();
    expectStatus(await writeTest(prepare()), 422);
    await editContact(updateContact({ consent: true }));
    expectStatus(await writeTest({ ...prepare(), dialing: "91", destination: localPhone }), 422);
    dialing = "india-local"; destination = `91${localPhone}`;
    expectStatus(await writeTest({ ...prepare(), destination: localPhone }), 422);
    const expired = await nextLink();
    assert.equal(expired.destination, "+91 •••••• 0123");
    const localLaunch = await writeTest(handoff(expired));
    expectStatus(localLaunch, 200);
    assert.equal(new URL((await localLaunch.json()).url).pathname, `/${destination}`);
    ageLink();
    expectStatus(await guest(expired.token), 404);
    expectStatus(await writeTest(handoff(expired)), 404);
    const stale = await nextLink();
    const stalePrepare = prepare();
    await editContact(updateContact({ phone: "9876510123", consent: false }));
    expectStatus(await guest(stale.token), 404);
    expectStatus(await writeTest(handoff(stale)), 404);
    expectStatus(await writeTest(stalePrepare), 409);
    await editContact(updateContact({ phone: localPhone, consent: false }));
    expectStatus(await guest(stale.token), 404);
    expectStatus(await writeTest(prepare()), 422);
    await editContact(updateContact({ consent: true }));
    expectStatus(await guest(stale.token), 404);

    const withdrawn = await nextLink();
    await editContact(updateContact({ consent: false }));
    expectStatus(await writeTest(prepare()), 422);
    expectStatus(await guest(withdrawn.token), 404);
    expectStatus(await writeTest(handoff(withdrawn)), 404);
    await editContact(updateContact({ consent: true }));
    expectStatus(await guest(withdrawn.token), 404);

    const archived = await nextLink();
    await editContact(changeCustomerArchive(document, customer.id, "archive", new Date().toISOString()));
    expectStatus(await writeTest(prepare()), 422);
    expectStatus(await guest(archived.token), 404);
    expectStatus(await writeTest(handoff(archived)), 404);
    await editContact(changeCustomerArchive(document, customer.id, "restore", new Date().toISOString()));
    await editContact(updateContact({ consent: true }));
    expectStatus(await guest(archived.token), 404);
    if (document.customers.find(item => item.id === customer.id).phone !== customer.phone) {
      await editContact(updateContact({ phone: customer.phone, consent: false }));
      await editContact(updateContact({ consent: true }));
    }
    assert.deepEqual(document.families, start.families);
    assert.deepEqual(document.quoteDrafts, start.quoteDrafts);
    assert.deepEqual(document.quoteSnapshots, start.quoteSnapshots);
    assert.equal(query(`select count(*) from catalogue_private.test_catalogue_links where owner_id = '${userA.id}'`), "1");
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
    revision = (await switched.json()).revision;
    assert.deepEqual(await (await read(alice)).json(), document);
  });

  await step("branded records, MRP audit, private media, archive and quotation acceptance", async () => {
    const stamp = "2026-12-01T00:00:00.000Z";
    const idA=randomUUID(), idB=randomUUID(), familyId=randomUUID();
    const base={variant:"5 L",unit:"Piece",purchase:"30.00",rate:"50.00",ready:true,history:[],overridePhoto:""};
    const family={id:familyId,name:"Synthetic branded cleaner",category:document.families[0].category,
      photo:photoRoute,gallery:[],collections:[],brandImages:[{brand:"Synthetic A",pictures:[photoRoute]}],
      variants:[{...base,id:idA,brand:"Synthetic A",...mrpFields("70.00",undefined,stamp)},
        {...base,id:idB,brand:"Synthetic B",rate:"60.00",...mrpFields("80.00",undefined,stamp)}]};
    const next={...document,families:[...document.families,family]};
    const missing=structuredClone(next);
    missing.families.at(-1).brandImages[0].pictures=["/api/photos/"+"f".repeat(64)];
    expectStatus(await patch(alice,profileA,revision,recordChanges(document,missing)),422);
    const created=await patch(alice,profileA,revision,recordChanges(document,next));
    expectStatus(created,200);revision=(await created.json()).revision;document=await(await read(alice)).json();
    assert.deepEqual(document,next);
    const mrpUpdate=structuredClone(document);
    const target=mrpUpdate.families.at(-1).variants[1];
    Object.assign(target,mrpFields("85.00",target,"2026-12-01T00:05:00.000Z"));
    const changes=recordChanges(document,mrpUpdate);
    assert.equal(changes.length,1);
    const rated=await mutate(alice,profileA,"/api/workspace",{intent:"rates",changes},revision,"PATCH");
    expectStatus(rated,200);revision=(await rated.json()).revision;document=await(await read(alice)).json();
    assert.deepEqual(document,mrpUpdate);
    assert.equal(query("select count(*) from catalogue_private.relational_mrp_audit where owner_id = '"+userA.id+"'"),"3");
    const removed=structuredClone(document);removed.families.at(-1).variants.pop();
    const archived=await patch(alice,profileA,revision,recordChanges(document,removed));
    expectStatus(archived,200);revision=(await archived.json()).revision;document=await(await read(alice)).json();
    const rows=await page(alice,"kind=variant&archived=true&parent="+familyId+"&limit=100");
    assert.equal(rows.items.length,1);assert.equal(rows.items[0].id,idB);
    const old=rows.items[0].value;
    const restore=structuredClone(document);restore.families.at(-1).variants.push(old);
    expectStatus(await patch(alice,profileA,revision,recordChanges(document,restore)),422);
    restore.families.at(-1).variants[1]=restoreArchivedVariant(old);
    const restored=await patch(alice,profileA,revision,recordChanges(document,restore));
    expectStatus(restored,200);revision=(await restored.json()).revision;document=await(await read(alice)).json();
    assert.deepEqual(document,restore);assert.equal(query("select count(*) from catalogue_private.relational_mrp_audit where owner_id = '"+userA.id+"'"),"3");
    const review=structuredClone(document);review.families.at(-1).variants[1].ready=true;
    const ready=await patch(alice,profileA,revision,recordChanges(document,review));
    expectStatus(ready,200);revision=(await ready.json()).revision;document=await(await read(alice)).json();
    const draft={id:randomUUID(),customerId:document.customers[0].id,lines:[{variantId:idA,quantity:"1",rateOverride:""},{variantId:idB,quantity:"1",rateOverride:""}]};
    const prepared={...document,quoteDrafts:[...document.quoteDrafts,draft]};
    const savedDraft=await patch(alice,profileA,revision,recordChanges(document,prepared));
    expectStatus(savedDraft,200);revision=(await savedDraft.json()).revision;
    const quote=buildQuoteSnapshot(prepared,draft,stamp);
    assert.deepEqual(quote.lines.map(row=>row.brand),["Synthetic A","Synthetic B"]);
    assert.equal(quote.total,"110.00");
    const confirmed={...prepared,quoteDrafts:document.quoteDrafts,quoteSnapshots:[...document.quoteSnapshots,quote]};
    const confirm=await patch(alice,profileA,revision,recordChanges(prepared,confirmed));
    expectStatus(confirm,200);revision=(await confirm.json()).revision;document=await(await read(alice)).json();
    assert.deepEqual(document,confirmed);
    const response=await mutate(alice,profileA,"/api/shares",{action:"prepare",quoteId:quote.id,days:1});
    expectStatus(response,200);const link=await response.json();
    const buyer=await publicOpen(link.token);expectStatus(buyer,200);
    const payload=await buyer.json();assert.deepEqual(payload.items.map(row=>row.brand),["Synthetic A","Synthetic B"]);
    assert.ok(payload.items.every(row=>!("mrp" in row)&&!("purchase" in row)&&!("mrpHistory" in row)));
    expectStatus(await mutate(alice,profileA,"/api/shares",{action:"revoke",id:link.id}),200);
    assert.deepEqual((await page(bob,"kind=variant&archived=true&limit=100")).items,[]);
  });

  await step("AI Exchange applies, replays and reverses selected private operations", async () => {
    const path = "/api/ai/exchange";
    const before = document;
    const beforeRevision = revision;
    const proposalId = randomUUID();
    const fields = values => Object.fromEntries(Object.entries(values).map(([key, value]) =>
      [key, { value, evidence: value === null ? [] : [{ url: null, page: "Synthetic fixture", date: "2026-12-03" }] }]));
    const proposal = {
      schemaVersion: 1, kind: "catalogue-ai-proposal", proposalId, workspaceRevision: beforeRevision,
      operations: [
        { id: "draft", type: "create-family", fields: fields({ name: "Synthetic AI Exchange bowl",
          category: document.families[0].category, size: "Small", brand: null, unit: "Pack" }) },
        { id: "large", type: "add-variant", familyId: "@draft", fields: fields({ size: "Large", brand: null, unit: "Pack" }) },
        { id: "invalid", type: "normalize-name", familyId: "unknown-family", fields: fields({ name: "Invalid target" }) },
      ],
    };
    const request = { action: "apply", proposal, selectedIds: ["draft", "large"] };
    const lookup = { ...request, action: "replay" };
    const apply = (value, who = alice, profile = profileA) => mutate(who, profile, path, value);
    const history = (who, profile, suffix = "") => app(path + suffix, { headers: { ...active(who), "X-Owner-Profile": profile.id } });
    expectStatus(await app(path), 401);
    expectStatus(await apply(request, bob, profileA), 403);
    expectStatus(await apply(lookup), 404);
    expectStatus(await apply({ action: "reverse", proposalId, revision: beforeRevision }), 409);
    expectStatus(await apply({ ...request, selectedIds: ["draft", "invalid"] }), 422);
    assert.deepEqual(await (await read(alice)).json(), before);
    const buyerBefore = await (await read(alice, "/api/buyer")).json();

    const results = await Promise.all([apply(request), apply(request)]);
    results.forEach(result => expectStatus(result, 200));
    const receipts = await Promise.all(results.map(result => result.json()));
    assert.equal(receipts[0].revision, receipts[1].revision);
    assert.deepEqual(receipts.map(item => item.replayed).sort(), [false, true]);
    revision = receipts[0].revision;
    const appliedRevision = revision;
    document = await (await read(alice)).json();
    const added = document.families.at(-1);
    assert.equal(added.id, proposalId + "-draft");
    assert.equal(added.variants.length, 2);
    assert.ok(added.variants.every(item => !item.ready && item.rate === "" && item.purchase === "" && item.overridePhoto === ""));
    assert.deepEqual(document.quoteSnapshots, before.quoteSnapshots);
    assert.deepEqual(await (await read(alice, "/api/buyer")).json(), buyerBefore);
    assert.deepEqual(await (await history(bob, profileB)).json(), []);
    expectStatus(await history(bob, profileB, "?batch=" + proposalId), 404);
    expectStatus(await apply(lookup, bob, profileB), 404);
    expectStatus(await apply({ action: "reverse", proposalId, revision: appliedRevision }, bob, profileB), 409);
    assert.deepEqual(await (await apply(lookup)).json(), { id: proposalId, revision, replayed: true, reversed: false });
    const evidence = await (await history(alice, profileA, "?batch=" + proposalId)).json();
    assert.equal(evidence.length, 2);
    assert.deepEqual(evidence.map(({ familyId, variantId, category }) => ({ familyId, variantId, category })),
      added.variants.map(({ id }) => ({ familyId: added.id, variantId: id, category: added.category })));
    assert.doesNotMatch(JSON.stringify(evidence), /purchase|overridePhoto/);
    await step("AI Exchange changed-selection replay returns conflict without mutation", async () => {
      expectStatus(await apply({ ...lookup, selectedIds: ["draft"] }), 409);
      assert.deepEqual(await (await read(alice)).json(), document);
    });
    await step("AI Exchange stale reversal returns conflict without mutation", async () => {
      expectStatus(await apply({ action: "reverse", proposalId, revision: beforeRevision }), 409);
      assert.deepEqual(await (await read(alice)).json(), document);
    });
    await step("AI Exchange direct RPC requires write capability and returns typed conflict", async () => {
      const rpcPath = "/rest/v1/rpc/manage_catalogue_ai_exchange";
      const payload = { command: "reverse", args: { id: proposalId, revision: beforeRevision } };
      expectStatus(await api(rpcPath, { ...jsonRequest("POST", payload), token: alice.token }), 403);
      const replayPayload = { command: "replay", args: { id: proposalId, revision: beforeRevision, digest: "0".repeat(64) } };
      expectStatus(await api(rpcPath, { ...jsonRequest("POST", replayPayload), token: alice.token }), 403);
      expectStatus(await api(rpcPath, { ...jsonRequest("POST", { ...replayPayload, args: { ...replayPayload.args, changes: [] } },
        { "X-Catalogue-Workspace-Write-Key": writeKey }), token: alice.token }), 400);
      const rejected = await api(rpcPath, {
        ...jsonRequest("POST", payload, { "X-Catalogue-Workspace-Write-Key": writeKey }), token: alice.token,
      });
      const code = (await rejected.json().catch(() => ({})))?.code;
      console.log("START AI Exchange direct conflict diagnostic | HTTP " + rejected.status +
        " | code " + (["PT409","40001","42501","PGRST003","57014"].includes(code) ? code : "other"));
      expectStatus(rejected, 409);
      assert.equal(code, "PT409");
      assert.deepEqual(await (await read(alice)).json(), document);
    });
    const reverse = { action: "reverse", proposalId, revision: appliedRevision };
    const undone = await apply(reverse);
    expectStatus(undone, 200);
    const reversedReceipt = await undone.json();
    revision = reversedReceipt.revision;
    document = await (await read(alice)).json();
    assert.deepEqual(document, before);
    const archive = await page(alice, "kind=variant&archived=true&parent=" + added.id + "&limit=100");
    assert.equal(archive.items.length, 2);
    const batches = await (await history(alice, profileA)).json();
    assert.equal(batches.filter(row => row.id === proposalId).length, 1);
    assert.ok(batches[0].reversedAt);
    assert.deepEqual(await (await apply(reverse)).json(), reversedReceipt);

    await step("AI Exchange reversal retry after a later write keeps the original receipt, archive and head", async () => {
      const later = { ...document, collections: [...document.collections, "QA after AI reversal"] };
      expectStatus(await patch(alice, profileA, revision, recordChanges(document, later)), 200);
      const laterRead = await read(alice);
      revision = laterRead.headers.get("X-Revision");
      document = await laterRead.json();
      assert.notEqual(revision, reversedReceipt.revision);
      assert.deepEqual(document, later, "Later write round-trips exactly");
      assert.deepEqual(await (await apply(reverse)).json(), reversedReceipt, "Reversal retry returns original receipt");
      assert.deepEqual(await (await apply(lookup)).json(), { ...reversedReceipt, replayed: true }, "Read-only lookup returns original reversed receipt");
      for (const otherRevision of [beforeRevision, reversedReceipt.revision, revision])
        expectStatus(await apply({ ...reverse, revision: otherRevision }), 409);
      const unchanged = await read(alice);
      assert.equal(unchanged.headers.get("X-Revision"), revision);
      assert.deepEqual(await unchanged.json(), later);
      // The page envelope reports the current workspace head, not the archival revision.
      // Every archived record, including its own revision and archiveBatch, must be unchanged.
      assert.equal(archive.revision, reversedReceipt.revision, "Archive page at reversal head");
      assert.deepEqual(await page(alice, "kind=variant&archived=true&parent=" + added.id + "&limit=100"),
        { ...archive, revision }, "Archive rows and cursor unchanged at later workspace head");
      assert.deepEqual(await (await history(alice, profileA)).json(), batches, "Audit history unchanged");
    });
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
