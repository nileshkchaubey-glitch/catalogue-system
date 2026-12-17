import assert from "node:assert/strict";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { Readable } from "node:stream";
import { existsSync } from "node:fs";
import { access } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { Log, LogLevel, Miniflare, convertV4MiniflareOptions } from "miniflare";
import { applyRecordChanges, workspaceRecords } from "../../shared/workspace-records.mjs";
import { isCustomerArchived } from "../../shared/customer-archive.mjs";
import { testHandoffDestination } from "../../shared/buyer-projection.mjs";
import taxonomy from "../../shared/taxonomy.json" with { type: "json" };

const password = "browser-test-password";
const publishableKey = "sb_publishable_catalogue_browser_fixture";
export const owners = {
  desktop: {
    id: "a0000000-0000-4000-8000-000000000001",
    email: "desktop-owner@example.invalid",
    password,
  },
  mobile: {
    id: "a0000000-0000-4000-8000-000000000002",
    email: "mobile-owner@example.invalid",
    password,
  },
  unprovisioned: {
    id: "a0000000-0000-4000-8000-000000000003",
    email: "unprovisioned@example.invalid",
    password,
  },
};
export const photo = Buffer.from(
  "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAABv/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AaP/Z",
  "base64",
);
const digest = createHash("sha256").update(photo).digest("hex");
export const photoRoute = "/api/photos/" + digest;

function workspace(owner) {
  return {
    schema: 3,
    departments: taxonomy.departments,
    collections: Object.keys(taxonomy.legacyCollections),
    customers: [],
    families: [{
      id: owner === owners.desktop.id ? "test-family-desktop" : "test-family-mobile",
      name: owner === owners.desktop.id ? "Desktop fixture tray" : "Mobile fixture tray",
      category: "Silver foil containers",
      photo: photoRoute,
      gallery: [],
      collections: ["Restaurant & Takeaway"],
      variants: [{
        id: owner === owners.desktop.id ? "test-variant-desktop" : "test-variant-mobile",
        variant: "250 ml",
        unit: "Pack",
        overridePhoto: "",
        ready: true,
        purchase: "5.00",
        rate: "10.00",
        history: [{ at: "2026-01-01", rate: "10.00" }],
      }],
    }],
  };
}

async function serve(handle) {
  const server = createServer(async (incoming, outgoing) => {
    try {
      const headers = new Headers(incoming.headers);
      const init = { method: incoming.method, headers };
      if (!["GET", "HEAD"].includes(incoming.method)) {
        init.body = Readable.toWeb(incoming);
        init.duplex = "half";
      }
      const url = new URL(incoming.url, "http://127.0.0.1:" + server.address().port);
      const response = await handle(new Request(url, init), url);
      for (const [name, value] of response.headers) {
        if (name !== "set-cookie") outgoing.setHeader(name, value);
      }
      const cookies = response.headers.getSetCookie();
      if (cookies.length) outgoing.setHeader("Set-Cookie", cookies);
      outgoing.writeHead(response.status);
      outgoing.end(response.body ? Buffer.from(await response.arrayBuffer()) : undefined);
    } catch (error) {
      if (!outgoing.headersSent) outgoing.writeHead(500);
      outgoing.end(String(error));
    }
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  return {
    origin: "http://127.0.0.1:" + server.address().port,
    close: () => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())),
  };
}

function fakeSupabase(writeKey, logoutDelayMs = 0) {
  const audit = [];
  const profiles = new Map([
    [owners.desktop.id, {
      id: "b0000000-0000-4000-8000-000000000001",
      owner_id: owners.desktop.id,
      business_name: "Desktop Fixture Studio",
      currency: "INR",
    }],
    [owners.mobile.id, {
      id: "b0000000-0000-4000-8000-000000000002",
      owner_id: owners.mobile.id,
      business_name: "Mobile Fixture Studio",
      currency: "INR",
    }],
  ]);
  const rows = new Map([
    [owners.desktop.id, { owner_id: owners.desktop.id, revision: randomUUID(), document: workspace(owners.desktop.id) }],
  ]);
  const media = new Map([[owners.desktop.id + "/" + digest + ".jpg", photo]]);
  const shares = new Map();
  const proposals = new Map();
  const archivedFamilies = new Map();
  const privateNotes = new Map();
  const archivedVariants = new Map();
  const shareControl = { listUnavailable: false };
  const testLinks = new Map();
  const testContact = (ownerId, contactId) => rows.get(ownerId)?.document.customers.find(customer =>
    customer.id === contactId && customer.consent && !isCustomerArchived(customer) && /^\d{8,15}$/.test(customer.phone));
  const liveTestLink = (ownerId, link) => link && !link.revoked && Date.parse(link.expiresAt) > Date.now() &&
    testContact(ownerId, link.contactId)?.phone === link.savedPhone;
  const accessTokens = new Map();
  const refreshTokens = new Map();
  const unauthenticated = () => Response.json({ message: "Invalid fixture session" }, { status: 401 });
  const denied = () => Response.json({ code: "42501" }, { status: 403 });

  function writeRecords(ownerId, base, changes) {
    const document = applyRecordChanges(base, changes);
    const revision = randomUUID();
    const previous = new Map(workspaceRecords(base).map(row => [row.kind + ":" + row.id, row]));
    for (const [kind, archive] of [["family", archivedFamilies], ["variant", archivedVariants]]) {
      const archived = new Map((archive.get(ownerId) ?? []).map(row => [row.id, row]));
      for (const change of changes.filter(row => row.kind === kind)) {
        if (change.remove) archived.set(change.id, { ...previous.get(kind + ":" + change.id), archiveBatch: revision });
        else archived.delete(change.id);
      }
      archive.set(ownerId, [...archived.values()]);
    }
    const priorCustomers = new Map(base.customers.map(customer => [customer.id, customer]));
    const nextCustomers = new Map(document.customers.map(customer => [customer.id, customer]));
    for (const share of shares.get(ownerId) ?? []) {
      if (!share.customerId) continue;
      const before = priorCustomers.get(share.customerId);
      const after = nextCustomers.get(share.customerId);
      if (!after || isCustomerArchived(after) || !after.consent ||
          (before && (!before.consent || before.phone !== after.phone)))
        share.revokedAt ??= new Date().toISOString();
    }
    const testLink = testLinks.get(ownerId);
    if (testLink && changes.some(change => change.kind === "customer" && change.id === testLink.contactId)) testLink.revoked = true;
    rows.set(ownerId, { owner_id: ownerId, revision, document });
    return revision;
  }

  function issue(session) {
    const { owner } = session;
    const access = "fixture-access-" + randomUUID();
    const refresh = "fixture-refresh-" + randomUUID();
    accessTokens.set(access, session);
    refreshTokens.set(refresh, session);
    return Response.json({
      access_token: access,
      refresh_token: refresh,
      token_type: "bearer",
      expires_in: 3600,
      expires_at: Math.floor(Date.now() / 1000) + 3600,
      user: { id: owner.id, email: owner.email, is_anonymous: false, role: "authenticated" },
    });
  }

  async function handle(request, url) {
    assert.equal(request.headers.get("apikey"), publishableKey);
    const token = request.headers.get("authorization")?.replace(/^Bearer /, "");
    const session = accessTokens.get(token);
    const actor = session?.owner;
    const { pathname, searchParams } = url;
    const { method } = request;
    const event = { actor: actor?.id, method, pathname, ownerFilter: searchParams.get("owner_id") };
    audit.push(event);
    const capability = request.headers.get("X-Catalogue-Workspace-Write-Key");
    if (!["save_catalogue_workspace", "write_catalogue_records", "manage_catalogue_buyer_shares", "manage_catalogue_test_link", "manage_catalogue_private_notes", "manage_catalogue_ai_exchange"]
      .some(name => pathname === "/rest/v1/rpc/" + name)) assert.equal(capability, null);
    if (pathname === "/auth/v1/token" && method === "POST") {
      const body = await request.json();
      if (searchParams.get("grant_type") === "refresh_token") {
        const renewed = refreshTokens.get(body.refresh_token);
        if (!renewed?.active) return unauthenticated();
        refreshTokens.delete(body.refresh_token);
        return issue(renewed);
      }
      if (searchParams.get("grant_type") !== "password") return unauthenticated();
      const owner = Object.values(owners).find((item) => item.email === body.email && item.password === body.password);
      return owner ? issue({ owner, active: true }) : unauthenticated();
    }
    if (pathname === "/rest/v1/rpc/can_open_catalogue_test_link" && method === "POST") {
      assert.equal(actor, undefined);
      const { bearer } = await request.json();
      const digest = createHash("sha256").update(bearer).digest("hex");
      return Response.json([...testLinks].some(([ownerId, link]) => link.digest === digest && liveTestLink(ownerId, link)));
    }
    if (pathname === "/rest/v1/rpc/open_catalogue_buyer_share" && method === "POST") {
      const {buyer_token} = await request.json();
      if (typeof buyer_token !== "string" || !/^[a-f0-9]{64}$/.test(buyer_token)) return Response.json(null);
      const digest = createHash("sha256").update(buyer_token).digest("hex");
      for (const [ownerId, entries] of shares) {
        const share=entries.find(entry=>entry.digest===digest);
        if (!share || !rows.has(ownerId) || share.revokedAt || Date.parse(share.expiresAt)<=Date.now()) continue;
        if (share.customerId) {
          const customer=rows.get(ownerId).document.customers.find(c=>c.id===share.customerId);
          if (!customer?.consent || createHash("sha256").update(customer.phone).digest("hex")!==share.recipientDigest) continue;
        }
        share.openedAt??=new Date().toISOString();
        return Response.json(share.payload);
      }
      return Response.json(null);
    }
    if (!actor) return unauthenticated();
    if (pathname === "/auth/v1/user" && method === "GET")
      return Response.json({ id: actor.id, email: actor.email, is_anonymous: false, role: "authenticated" });
    if (pathname === "/auth/v1/logout" && method === "POST") {
      if (!session.active) return unauthenticated();
      if (logoutDelayMs) await new Promise(resolve => setTimeout(resolve, logoutDelayMs));
      session.active = false;
      return new Response(null, { status: 204 });
    }

    const ownFilter = searchParams.get("owner_id") === "eq." + actor.id;
    if (pathname === "/rest/v1/business_profiles" && method === "GET") {
      if (!ownFilter) return denied();
      const profile = profiles.get(actor.id);
      return Response.json(session.active && profile ? [profile] : []);
    }
    if (!session.active || !profiles.has(actor.id)) return denied();
    if (pathname === "/rest/v1/catalogue_workspaces") {
      if (method !== "GET" || !ownFilter) return denied();
      const row = rows.get(actor.id);
      return Response.json(row ? [row] : []);
    }
    if (pathname === "/rest/v1/rpc/save_catalogue_workspace") {
      if (method !== "POST" || capability !== writeKey) return denied();
      const body = await request.json();
      assert.deepEqual(Object.keys(body).sort(), ["expected_revision", "workspace_document"]);
      if (!session.active) return denied();
      const current = rows.get(actor.id);
      if (body.expected_revision !== (current?.revision ?? null)) return Response.json(null);
      const revision = randomUUID();
      rows.set(actor.id, { revision, document: body.workspace_document, owner_id: actor.id });
      return Response.json(revision);
    }

    if (pathname === "/rest/v1/rpc/read_catalogue_records_document" && method === "POST") {
      const current = rows.get(actor.id);
      return Response.json({
        active: !!current, revision: current?.revision ?? null, document: current?.document ?? null,
      });
    }
    if (pathname === "/rest/v1/rpc/read_catalogue_rate_basis" && method === "POST") {
      const { variant_ids: ids } = await request.json();
      const current = rows.get(actor.id);
      if (!current) return Response.json(null);
      const items = current.document.families.flatMap(family => family.variants
        .map((value, position) => ({ id: value.id, parent: family.id, position, value, revision: current.revision }))
        .filter(item => ids.includes(item.id)));
      return Response.json({ revision: current.revision, items });
    }
    if (pathname === "/rest/v1/rpc/write_catalogue_records" && method === "POST") {
      if (capability !== writeKey) return denied();
      const { expected_revision, initial_document, changes } = await request.json();
      const current = rows.get(actor.id);
      if (expected_revision !== (current?.revision ?? null)) return Response.json(null);
      return Response.json(writeRecords(actor.id, current?.document ?? initial_document, changes));
    }
    if (pathname === "/rest/v1/rpc/manage_catalogue_ai_exchange" && method === "POST") {
      if (capability !== writeKey) return denied();
      const { command, args } = await request.json();
      event.command = command;
      const ownerBatches = proposals.get(actor.id) ?? new Map();
      const batch = ownerBatches.get(args.id);
      const current = rows.get(actor.id);
      const conflict = () => Response.json({ code: "PT409" }, { status: 409 });
      if (command === "history") return Response.json([...ownerBatches.values()].reverse().slice(0, 30)
        .map(({ id, revision, appliedAt, reversedAt, review }) => ({ id, revision, appliedAt, reversedAt, count: review.length })));
      if (command === "inspect") return Response.json(batch?.review ?? null);
      if (command === "replay" || (command === "apply" && batch)) {
        if (!batch) return Response.json(null);
        if (batch.digest !== args.digest || batch.baseRevision !== args.revision) return conflict();
        return Response.json({ id: batch.id, revision: batch.reversedRevision ?? batch.revision, replayed: true, reversed: !!batch.reversedAt });
      }
      if (command === "reverse") {
        if (!batch || batch.revision !== args.revision) return conflict();
        if (!batch.reversedAt) {
          if (current?.revision !== args.revision) return conflict();
          batch.reversedRevision = batch.inverse.length ? writeRecords(actor.id, current.document, batch.inverse) : current.revision;
          batch.reversedAt = new Date().toISOString();
        }
        return Response.json({ id: batch.id, revision: batch.reversedRevision, reversed: true });
      }
      assert.equal(command, "apply");
      if (current?.revision !== args.revision) return conflict();
      assert.match(args.digest, /^[0-9a-f]{64}$/);
      const revision = writeRecords(actor.id, current.document, args.changes);
      ownerBatches.set(args.id, { id: args.id, revision, baseRevision: args.revision, digest: args.digest,
        review: args.review, inverse: args.inverse, appliedAt: new Date().toISOString(), reversedAt: null });
      proposals.set(actor.id, ownerBatches);
      return Response.json({ id: args.id, revision, replayed: false, reversed: false });
    }
    if (pathname === "/rest/v1/rpc/manage_catalogue_private_notes" && method === "POST") {
      const {expected_revision, new_revision, notes_document} = await request.json();
      const current = privateNotes.get(actor.id) ?? { revision: null, notes: [] };
      if (notes_document === null) {
        assert.equal(capability, null);
        return Response.json(current);
      }
      if (capability !== writeKey) return denied();
      if (current.revision !== expected_revision) return Response.json(current);
      const next = { revision: new_revision, notes: notes_document };
      privateNotes.set(actor.id, next);
      return Response.json(next);
    }
    if (pathname === "/rest/v1/rpc/page_catalogue_records" && method === "POST") {
      const {record_kind,after_id,page_size,archived,parent_filter} = await request.json();
      assert.ok(["family", "variant"].includes(record_kind)); assert.equal(archived,true);
      const archive = record_kind === "family" ? archivedFamilies : archivedVariants;
      const all=(archive.get(actor.id)??[]).filter(row=>(!after_id||row.id>after_id)&&(!parent_filter||row.parent===parent_filter)).sort((a,b)=>a.id.localeCompare(b.id));
      const items=all.slice(0,page_size);
      return Response.json({items,nextCursor:all.length>items.length?items.at(-1).id:null});
    }
    if (pathname === "/rest/v1/rpc/manage_catalogue_test_link" && method === "POST") {
      const args = await request.json();
      if (args.command === "status" ? capability !== null : capability !== writeKey) return denied();
      const link = testLinks.get(actor.id);
      const active = liveTestLink(actor.id, link);
      const summary = item => ({ id: item.id, expiresAt: item.expiresAt });
      if (args.command === "status") return Response.json(active ? summary(link) : null);
      if (args.command === "prepare") {
        assert.equal(args.confirmed, true);
        assert.match(args.link_digest, /^[a-f0-9]{64}$/);
        if (active || args.reviewed_revision !== rows.get(actor.id)?.revision) return new Response(null, { status: 409 });
        const contact = testContact(actor.id, args.contact_id);
        if (!contact || testHandoffDestination(contact.phone, args.reviewed_dialing) !== args.reviewed_destination) {
          return new Response(null, { status: 422 });
        }
        if (link && link.preparedAt > Date.now() - 60_000) return new Response(null, { status: 429 });
        const next = { id: randomUUID(), contactId: contact.id, digest: args.link_digest, preparedAt: Date.now(),
          dialing: args.reviewed_dialing, revision: args.reviewed_revision, savedPhone: contact.phone,
          expiresAt: new Date(Date.now() + 900_000).toISOString() };
        testLinks.set(actor.id, next);
        return Response.json(summary(next));
      }
      if (args.link_id !== link?.id) return Response.json(null);
      if (args.command === "revoke") {
        link.revoked = true;
        return Response.json(summary(link));
      }
      assert.equal(args.command, "handoff");
      const phone = testContact(actor.id, link.contactId)?.phone;
      const destination = testHandoffDestination(phone, args.reviewed_dialing);
      return Response.json(active && phone === link.savedPhone && args.link_digest === link.digest && args.reviewed_dialing === link.dialing &&
        args.reviewed_revision === link.revision && args.reviewed_revision === rows.get(actor.id)?.revision && destination === args.reviewed_destination
        ? { ...summary(link), destination } : null);
    }
    if (pathname === "/rest/v1/rpc/manage_catalogue_buyer_shares" && method === "POST") {
      const { command, args } = await request.json();
      if (command === "list" ? capability !== null : capability !== writeKey) return denied();
      const ownerShares = shares.get(actor.id) ?? [];
      if (command === "list") {
        if (shareControl.listUnavailable) return Response.json({ code: "fixture-unavailable" }, { status: 503 });
        return Response.json(ownerShares.filter(share => !args.customerId || share.customerId === args.customerId).slice(0, 100).map(({ payload, digest, recipientDigest, ...share }) => ({ ...share, customerId: share.customerId ?? null, sourceKind: share.sourceKind ?? null, itemCount: Array.isArray(payload?.items) ? payload.items.length : null })));
      }
      if (command === "prepare") {
        assert.equal(args.revision, rows.get(actor.id)?.revision);
        assert.match(args.digest, /^[a-f0-9]{64}$/);
        assert.ok([1, 3, 7, 30].includes(args.days));
        const share = {
          id: randomUUID(), title: args.payload.title, preparedAt: new Date().toISOString(),
          expiresAt: new Date(Date.now() + args.days * 86_400_000).toISOString(),
          sentAt: null, openedAt: null, revokedAt: null, payload: args.payload, digest: args.digest,
          customerId: args.customerId, recipientDigest: args.recipientDigest, sourceKind: args.sourceKind,
        };
        shares.set(actor.id, [share, ...ownerShares]);
        const { id, expiresAt, sentAt, openedAt, revokedAt } = share;
        return Response.json({ id, expiresAt, sentAt, openedAt, revokedAt });
      }
      const share = ownerShares.find(item => item.id === args.id);
      if (!share) return Response.json(null);
      if (command === "handoff") {
        const row = rows.get(actor.id);
        const customer = row?.document.customers.find(c => c.id === args.customerId);
        if (row?.revision !== args.revision) return Response.json({ code: "40001" }, {status:409});
        if (!customer || !customer.consent || isCustomerArchived(customer) || share.revokedAt ||
            Date.parse(share.expiresAt) <= Date.now() || share.customerId !== args.customerId ||
            share.sourceKind !== args.sourceKind || share.digest !== args.digest ||
            share.recipientDigest !== args.recipientDigest ||
            createHash("sha256").update(customer.phone).digest("hex") !== args.recipientDigest)
          return Response.json(null);
      } else if (command === "revoke") share.revokedAt ??= new Date().toISOString();
      else if (command === "sent") share.sentAt ??= new Date().toISOString();
      else assert.fail("Unexpected share command");
      const { id, expiresAt, sentAt, openedAt, revokedAt } = share;
      return Response.json({ id, expiresAt, sentAt, openedAt, revokedAt });
    }

    if(pathname==="/storage/v1/object/list/catalogue-media"&&method==="POST"){
      const {prefix,limit,offset}=await request.json();
      if(prefix!==actor.id)return denied();
      const names=[...media.keys()].filter(key=>key.startsWith(prefix+"/")).map(key=>({name:key.slice(prefix.length+1)})).sort((a,b)=>a.name.localeCompare(b.name));
      return Response.json(names.slice(offset,offset+limit));
    }
    const match = /^\/storage\/v1\/object\/(authenticated\/)?catalogue-media\/([^/]+)\/([0-9a-f]{64}\.jpg)$/.exec(pathname);
    if (match) {
      const [, privateRead, folder, filename] = match;
      if (folder !== actor.id) return denied();
      const key = folder + "/" + filename;
      if (method === "GET" && privateRead) {
        const bytes = media.get(key);
        return bytes ? new Response(bytes, { headers: { "Content-Type": "image/jpeg" } }) :
          Response.json({ statusCode: "404" }, { status: 404 });
      }
      if (method === "POST" && !privateRead && request.headers.get("x-upsert") === "false") {
        if (media.has(key)) return Response.json({ statusCode: "409" }, { status: 409 });
        media.set(key, Buffer.from(await request.arrayBuffer()));
        return Response.json({ Key: key });
      }
    }
    return new Response("Unexpected fixture route", { status: 404 });
  }
  return { handle, audit, rows, shares, shareControl, archivedFamilies, proposals, testLinks };
}

export async function createLocalFixture(t, { logoutDelayMs = 0, relational = false } = {}) {
  const bundle = new URL("../../dist/server/index.js", import.meta.url);
  const hostedAssets = new URL("../../dist/hosted-assets/", import.meta.url);
  await access(bundle).catch(() => { throw Error("Run npm run build before the browser suite."); });
  const writeKey = randomBytes(32).toString("hex");
  const supabase = fakeSupabase(writeKey, logoutDelayMs);
  const upstream = await serve(supabase.handle);
  t.after(() => upstream.close());
  const bindings = {
    SUPABASE_URL: upstream.origin,
    SUPABASE_PUBLISHABLE_KEY: publishableKey,
    CATALOGUE_WORKSPACE_WRITE_KEY: writeKey,
    CATALOGUE_RELATIONAL_ENABLED: relational ? "true" : "false",
  };
  let app;
  if (existsSync(hostedAssets)) {
    const runtime = new Miniflare(convertV4MiniflareOptions({
      modules: true,
      scriptPath: fileURLToPath(bundle),
      compatibilityDate: "2026-05-01",
      host: "127.0.0.1",
      port: 0,
      log: new Log(LogLevel.NONE),
      bindings,
      assets: {
        directory: fileURLToPath(hostedAssets),
        routerConfig: { has_user_worker: true, static_routing: { user_worker: ["/api/*"] } },
        assetConfig: { html_handling: "none", not_found_handling: "none" },
      },
    }));
    t.after(() => runtime.dispose());
    app = { origin: (await runtime.ready).origin };
  } else {
    const { default: worker } = await import(bundle.href);
    app = await serve((request) => worker.fetch(request, bindings));
    t.after(() => app.close());
  }
  return {
    ...app,
    rows: supabase.rows,
    audit: supabase.audit,
    shares: supabase.shares,
    testLinks: supabase.testLinks,
    proposals: supabase.proposals,
    shareControl: supabase.shareControl,
    archivedFamilies: supabase.archivedFamilies,
    async request(path, options = {}) {
      return fetch(app.origin + path, { redirect: "manual", ...options });
    },
  };
}
