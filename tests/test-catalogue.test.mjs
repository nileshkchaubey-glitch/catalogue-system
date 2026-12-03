import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import test from "node:test";
import { handleProtectedAPI } from "../server/gateway.mjs";
import { testCatalogueLink, testCataloguePayload, testHandoffMessage } from "../shared/buyer-projection.mjs";

test("TEST routes use the owner boundary and return only the fixed guest catalogue", async () => {
  const origin = "https://catalogue.example.test";
  const profile = randomUUID();
  const owner = randomUUID();
  const revision = randomUUID();
  const id = randomUUID();
  const phone = "12025550123";
  const expiresAt = new Date(Date.now() + 900_000).toISOString();
  const env = { CATALOGUE_RELATIONAL_ENABLED: "true", SUPABASE_URL: "http://127.0.0.1:54321",
    SUPABASE_PUBLISHABLE_KEY: "sb_publishable_fixture", CATALOGUE_WORKSPACE_WRITE_KEY: "a".repeat(64) };
  const hash = token => createHash("sha256").update(token).digest("hex");
  let storedDigest, rpcCalls = 0;
  const upstream = async (url, { headers, body }) => {
    const { pathname } = new URL(url);
    if (pathname === "/auth/v1/user") return Response.json({ id: owner, role: "authenticated", is_anonymous: false });
    if (pathname === "/rest/v1/business_profiles") return Response.json([{ id: profile, owner_id: owner,
      currency: "INR", business_name: "Synthetic private business" }]);
    rpcCalls++;
    if (pathname === "/rest/v1/rpc/can_open_catalogue_test_link") {
      assert.equal(headers.has("Authorization"), false);
      return Response.json(hash(JSON.parse(body).bearer) === storedDigest);
    }
    assert.equal(pathname, "/rest/v1/rpc/manage_catalogue_test_link");
    const args = JSON.parse(body);
    assert.equal(headers.get("X-Catalogue-Workspace-Write-Key"), args.command === "status" ? null : env.CATALOGUE_WORKSPACE_WRITE_KEY);
    if (args.command === "prepare") {
      assert.equal(args.reviewed_revision, revision);
      assert.equal(args.contact_id, "fixture-contact");
      assert.equal(args.confirmed, true);
      storedDigest = args.link_digest;
      return Response.json({ id, expiresAt, destination: "+••• ••• 0123" });
    }
    if (args.command === "revoke") { storedDigest = undefined; return Response.json({ id, expiresAt }); }
    if (args.command === "status") return Response.json({ id, expiresAt });
    assert.equal(args.command, "handoff");
    assert.equal(args.link_id, id);
    return Response.json(storedDigest && args.link_digest === storedDigest ? { phone } : null);
  };
  const request = (path, { body, signedIn = true, expected = profile, from = origin } = {}) => handleProtectedAPI(
    new Request(origin + path, { method: body ? "POST" : "GET", headers: { Origin: from,
      "Content-Type": "application/json", ...(signedIn ? { Cookie: "catalogue_access=fixture", "X-Owner-Profile": expected } : {}) },
      body: body && JSON.stringify(body) }), env, upstream);
  const manage = (body, options) => request("/api/shares/test", { body, ...options });
  const prepare = { action: "prepare", contactId: "fixture-contact", revision, confirmed: true };
  assert.equal((await manage(prepare, { signedIn: false })).status, 401);
  assert.equal((await manage(prepare, { expected: randomUUID() })).status, 403);
  assert.equal((await manage(prepare, { from: "https://other.example.test" })).status, 403);
  assert.equal((await manage({ ...prepare, confirmed: false })).status, 400);
  assert.equal((await manage({ ...prepare, payload: {} })).status, 400);
  assert.equal(rpcCalls, 0);

  const response = await manage(prepare);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("Cache-Control"), "no-store");
  assert.equal(response.headers.get("Referrer-Policy"), "no-referrer");
  const link = await response.json();
  assert.deepEqual(Object.keys(link).sort(), ["destination", "expiresAt", "id", "token"]);
  assert.equal(link.destination, "+••• ••• 0123");
  assert.ok(/^[a-f0-9]{64}$/.test(link.token) && hash(link.token) === storedDigest && link.token !== storedDigest,
    "Expected a random bearer and a separate digest");
  assert.deepEqual(await (await manage()).json(), { id, expiresAt });
  const open = token => request("/api/shared/test", { body: { token } });
  assert.deepEqual(await (await open(link.token)).json(), testCataloguePayload());
  assert.equal((await open(storedDigest)).status, 404);
  const handoff = { action: "handoff", id, token: link.token };
  const launch = new URL((await (await manage(handoff)).json()).url);
  assert.ok(launch.origin === "https://wa.me" && launch.pathname === "/" + phone, "Unexpected TEST destination");
  assert.ok(launch.searchParams.get("text") === testHandoffMessage(testCatalogueLink(origin, link.token)), "Unexpected TEST message");
  assert.equal((await manage({ action: "revoke", id })).status, 200);
  assert.equal((await manage(handoff)).status, 404);
  assert.equal((await open(link.token)).status, 404);
});
