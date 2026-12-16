import { valid } from "./worker.mjs";
import { buyerProjection, customerCatalogueProjection, testHandoffDestination } from "../shared/buyer-projection.mjs";
export { buyerProjection };
import { isCustomerArchived } from "../shared/customer-archive.mjs";
import { catalogueRpc, readBody, sha256Hex, supabaseWorkspace, uuid } from "./supabase.mjs";

const privateHeaders = { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" };
const reply = (value, status = 200) => Response.json(value, { status, headers: privateHeaders });
const failure = (error, status) => reply({ error }, status);

const smallBodyLimit = 4096;
const prepareBodyLimit = 220_000;

async function requestJson(request, manage = false) {
  if (request.headers.get("Content-Type")?.split(";")[0] !== "application/json") return null;
  const bytes = await readBody(request.body, manage ? prepareBodyLimit : smallBodyLimit);
  if (!bytes) return null;
  try {
    const data = JSON.parse(new TextDecoder().decode(bytes));
    if (bytes.byteLength > smallBodyLimit &&
        (data?.action !== "prepare" || !Object.hasOwn(data, "photos"))) return null;
    return data;
  } catch { return null; }
}

export async function openBuyerShare(request, supabase) {
  if (request.method !== "POST") return failure("Method unavailable.", 405);
  const data = await requestJson(request);
  if (typeof data?.token !== "string" || !/^[a-f0-9]{64}$/.test(data.token))
    return failure("This link is unavailable.", 404);
  const response = await catalogueRpc(supabase, undefined, "open_catalogue_buyer_share", { buyer_token: data.token });
  if (!response.ok) throw Error("Buyer share unavailable");
  const payload = await response.json();
  return payload ? reply(payload) : failure("This link is unavailable or has expired.", 404);
}

export async function manageBuyerShare(request, supabase, result, token, writeKey) {
  let command = "list";
  let args = {};
  let buyerToken;
  let preparation, handoff;
  if (request.method === "POST") {
    const data = await requestJson(request, true);
    command = data?.action;
    if (command === "prepare") {
      const selectedCustomer = Object.hasOwn(data, "customerId");
      if (![1, 3, 7, 30].includes(data.days))
        return failure("Choose a supported link expiry.", 400);
      if (selectedCustomer) {
        const keys = ["action", "days", "expectedRevision", "customerId", "photos", "rates"];
        if (Object.keys(data).some(key => !keys.includes(key)) || typeof data.customerId !== "string" ||
            !/^[A-Za-z0-9-]{1,64}$/.test(data.customerId) || !uuid(data.expectedRevision) ||
            (Object.hasOwn(data, "photos") && (!data.photos || typeof data.photos !== "object" ||
              Array.isArray(data.photos) || !Object.keys(data.photos).length)))
          return failure("Review a saved customer buying list before preparing.", 400);
      } else if (typeof data.collection !== "string" && typeof data.quoteId !== "string")
        return failure("Choose a saved collection or quotation and an expiry.", 400);
      if (Object.hasOwn(data, "photos") && Object.hasOwn(data, "quoteId"))
        return failure("Product photos are available for collection links only.", 422);
      if (Object.hasOwn(data, "rates") && (data.rates !== true || (!selectedCustomer && typeof data.collection !== "string") || Object.hasOwn(data, "quoteId")))
        return failure("Approved rates are available for catalogue links only.", 422);
      const current = await supabaseWorkspace(supabase, result, token, valid, undefined, true).get("");
      if (!current?.active) return failure("Save a catalogue record before preparing a link.", 409);
      if (data.expectedRevision !== undefined && data.expectedRevision !== current.etag)
        return failure("The catalogue changed. Review the current buyer preview before preparing.", 409);
      try {
        const doc = await current.json();
        const { payload, customerId, recipientPhone } = selectedCustomer
          ? customerCatalogueProjection(doc, result.profile.business_name, data.customerId, data)
          : buyerProjection(doc, result.profile.business_name, data);
        if (new TextEncoder().encode(JSON.stringify(payload)).byteLength > 270000)
          return failure("Choose a smaller collection to prepare this link.", 422);
        buyerToken = Array.from(crypto.getRandomValues(new Uint8Array(32)), b => b.toString(16).padStart(2, "0")).join("");
        const encoder = new TextEncoder();
        const [digest, recipientDigest] = await Promise.all([sha256Hex(encoder.encode(buyerToken)),
          recipientPhone && sha256Hex(encoder.encode(recipientPhone))]);
        args = { payload, customerId, recipientDigest, digest, days: data.days, revision: current.etag, sourceKind: selectedCustomer ? "customer" : data.quoteId ? "quotation" : "collection" };
        preparation = { revision: args.revision, content: selectedCustomer ? "customer:" + data.customerId : data.quoteId ? "quote:" + data.quoteId : "collection:" + data.collection,
          days: args.days, photos: Object.hasOwn(data, "photos"), ...(data.rates === true ? { rates: true } : {}) };
      } catch (issue) {
        return failure(issue.message, 422);
      }
    } else if (command === "handoff") {
      if (Object.keys(data).length !== 8 || !uuid(data.id) || !uuid(data.expectedRevision) ||
          typeof data.customerId !== "string" || !/^[A-Za-z0-9-]{1,64}$/.test(data.customerId) ||
          typeof data.token !== "string" || !/^[a-f0-9]{64}$/.test(data.token) ||
          !["customer","quotation"].includes(data.sourceKind) || typeof data.destination !== "string")
        return failure("Review the exact recipient and current link.", 400);
      const current = await supabaseWorkspace(supabase, result, token, valid, undefined, true).get("");
      if (!current?.active || current.etag !== data.expectedRevision)
        return failure("The catalogue changed. Review and prepare a new link.", 409);
      const doc = await current.json();
      const customer = doc.customers.find(c => c.id === data.customerId);
      const destination = testHandoffDestination(customer?.phone, data.dialing);
      if (!customer || isCustomerArchived(customer) || customer.consent !== true ||
          !destination || destination !== data.destination)
        return failure("Review the current consent and recipient number.", 422);
      const encoder = new TextEncoder();
      const [digest, recipientDigest] = await Promise.all([
        sha256Hex(encoder.encode(data.token)), sha256Hex(encoder.encode(customer.phone))]);
      args = { id: data.id, revision: current.etag, customerId: customer.id, sourceKind: data.sourceKind, digest, recipientDigest };
      handoff = { destination, token: data.token, sourceKind: data.sourceKind };
    } else if (["sent", "revoke"].includes(command) && uuid(data?.id) && !Object.hasOwn(data, "photos")) {
      args = { id: data.id };
    } else return failure("Invalid share action.", 400);
  } else if (request.method === "GET") {
    const params = new URL(request.url).searchParams;
    if (params.has("customerId")) {
      const customerId = params.get("customerId");
      if (params.getAll("customerId").length !== 1 || !/^[A-Za-z0-9-]{1,64}$/.test(customerId))
        return failure("Invalid customer filter.", 400);
      args = { customerId };
    }
  } else return failure("Method unavailable.", 405);

  const response = await catalogueRpc(supabase, token, "manage_catalogue_buyer_shares", { command, args }, writeKey);
  if (!response.ok) {
    const details = await response.json().catch(() => null);
    if (details?.code === "40001") return failure("The catalogue changed. Review the current products and retry.", 409);
    if (details?.code === "23514") return failure("Choose a smaller collection to prepare this link.", 422);
    throw Error("Share management unavailable");
  }
  const payload = await response.json();
  if (!payload) return failure("This link is unavailable.", 404);
  if (handoff) {
    if (payload.id !== args.id || payload.revokedAt || !(Date.parse(payload.expiresAt) > Date.now()))
      return failure("This link is unavailable.", 404);
    const link = new URL("/share#" + handoff.token, request.url).href;
    const message = (handoff.sourceKind === "quotation" ? "View your quotation: " : "View your selected catalogue: ") + link;
    return reply({ url: "https://wa.me/" + handoff.destination + "?text=" + encodeURIComponent(message) });
  }
  return reply(buyerToken ? { ...payload, token: buyerToken, preparation } : payload);
}
