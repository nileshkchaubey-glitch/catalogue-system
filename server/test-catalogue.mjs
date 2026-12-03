import { testCatalogueLink, testCataloguePayload, testHandoffMessage } from "../shared/buyer-projection.mjs";
import { catalogueRpc, readBody, sha256Hex, uuid } from "./supabase.mjs";

const reply = (value, status = 200) => Response.json(value, { status,
  headers: { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" } });
const failure = (error, status) => reply({ error }, status);
const isBearer = value => typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
const digest = value => sha256Hex(new TextEncoder().encode(value));

async function readCommand(request) {
  if (request.headers.get("Content-Type")?.split(";")[0] !== "application/json") return null;
  const bytes = await readBody(request.body, 1024);
  if (!bytes) return null;
  try {
    const value = JSON.parse(new TextDecoder().decode(bytes));
    return value && Object.getPrototypeOf(value) === Object.prototype ? value : null;
  } catch { return null; }
}

const unavailable = () => failure("This TEST link is unavailable or has expired.", 404);

export async function openTestCatalogue(request, supabase) {
  if (request.method !== "POST") return failure("Method unavailable.", 405);
  const data = await readCommand(request);
  if (!isBearer(data?.token) || Object.keys(data).length !== 1) return unavailable();
  const response = await catalogueRpc(supabase, undefined, "can_open_catalogue_test_link", { bearer: data.token });
  if (!response.ok) throw Error("TEST link check unavailable");
  return await response.json() === true ? reply(testCataloguePayload()) : unavailable();
}

export async function manageTestCatalogue(request, supabase, token, writeKey) {
  const args = { command: "status", contact_id: null, reviewed_revision: null, link_id: null,
    link_digest: null, confirmed: false };
  let bearer;
  if (request.method === "POST") {
    const data = await readCommand(request);
    const fields = data ? Object.keys(data).length : 0;
    args.command = data?.action;
    if (args.command === "prepare" && fields === 4 && data.confirmed === true && uuid(data.revision) &&
        typeof data.contactId === "string" && /^[A-Za-z0-9-]{1,64}$/.test(data.contactId)) {
      bearer = Array.from(crypto.getRandomValues(new Uint8Array(32)), byte => byte.toString(16).padStart(2, "0")).join("");
      Object.assign(args, { contact_id: data.contactId, reviewed_revision: data.revision,
        link_digest: await digest(bearer), confirmed: true });
    } else if (args.command === "handoff" && fields === 3 && uuid(data.id) && isBearer(data.token)) {
      bearer = data.token;
      Object.assign(args, { link_id: data.id, link_digest: await digest(bearer) });
    } else if (args.command === "revoke" && fields === 2 && uuid(data.id)) {
      args.link_id = data.id;
    } else return failure("Choose a TEST contact and confirm the designated number before preparing.", 400);
  } else if (request.method !== "GET") return failure("Method unavailable.", 405);

  const response = await catalogueRpc(supabase, token, "manage_catalogue_test_link", args, writeKey);
  if (!response.ok) {
    if (response.status === 409) return failure("The workspace changed or an active TEST link exists. Reload the workspace to review.", 409);
    if (response.status === 422) return failure("Choose an active customer with current consent and a valid number.", 422);
    if (response.status === 429) return failure("Wait one minute between TEST link preparations.", 429);
    if ([401, 403].includes(response.status)) return failure("An active owner session is required.", response.status);
    throw Error("TEST link management unavailable");
  }
  const result = await response.json();
  if (!result) return args.command === "status" ? reply(null) : unavailable();
  const { id, expiresAt } = result;
  if (args.command === "prepare") return reply({ id, expiresAt, token: bearer, destination: result.destination });
  if (args.command === "handoff") {
    if (typeof result.phone !== "string" || !/^[0-9]{8,15}$/.test(result.phone)) return unavailable();
    const link = testCatalogueLink(new URL(request.url).origin, bearer);
    return reply({ url: `https://wa.me/${result.phone}?text=${encodeURIComponent(testHandoffMessage(link))}` });
  }
  return reply({ id, expiresAt });
}
