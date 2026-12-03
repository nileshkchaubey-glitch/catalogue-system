import { valid } from "./worker.mjs";
import { buyerProjection } from "../shared/buyer-projection.mjs";
export { buyerProjection };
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
  let preparation;
  if (request.method === "POST") {
    const data = await requestJson(request, true);
    command = data?.action;
    if (command === "prepare") {
      if (![1, 3, 7, 30].includes(data.days) || (typeof data.collection !== "string" && typeof data.quoteId !== "string"))
        return failure("Choose a saved collection or quotation and an expiry.", 400);
      if (Object.hasOwn(data, "photos") && Object.hasOwn(data, "quoteId"))
        return failure("Product photos are available for collection links only.", 422);
      const current = await supabaseWorkspace(supabase, result, token, valid, undefined, true).get("");
      if (!current?.active) return failure("Save a catalogue record before preparing a link.", 409);
      if (data.expectedRevision !== undefined && data.expectedRevision !== current.etag)
        return failure("The catalogue changed. Review the current buyer preview before preparing.", 409);
      try {
        const { payload, customerId, recipientPhone } = buyerProjection(await current.json(), result.profile.business_name, data);
        if (new TextEncoder().encode(JSON.stringify(payload)).byteLength > 270000)
          return failure("Choose a smaller collection to prepare this link.", 422);
        buyerToken = Array.from(crypto.getRandomValues(new Uint8Array(32)), b => b.toString(16).padStart(2, "0")).join("");
        const encoder = new TextEncoder();
        const [digest, recipientDigest] = await Promise.all([sha256Hex(encoder.encode(buyerToken)),
          recipientPhone && sha256Hex(encoder.encode(recipientPhone))]);
        args = { payload, customerId, recipientDigest, digest, days: data.days, revision: current.etag };
        preparation = { revision: args.revision, content: data.quoteId ? "quote:" + data.quoteId : "collection:" + data.collection,
          days: args.days, photos: Object.hasOwn(data, "photos") };
      } catch (issue) {
        return failure(issue.message, 422);
      }
    } else if (["sent", "revoke"].includes(command) && uuid(data?.id) && !Object.hasOwn(data, "photos")) {
      args = { id: data.id };
    } else return failure("Invalid share action.", 400);
  } else if (request.method !== "GET") return failure("Method unavailable.", 405);

  const response = await catalogueRpc(supabase, token, "manage_catalogue_buyer_shares", { command, args }, writeKey);
  if (!response.ok) {
    const details = await response.json().catch(() => null);
    if (details?.code === "40001") return failure("The catalogue changed. Review the current products and retry.", 409);
    if (details?.code === "23514") return failure("Choose a smaller collection to prepare this link.", 422);
    throw Error("Share management unavailable");
  }
  const payload = await response.json();
  if (!payload) return failure("This link is unavailable.", 404);
  return reply(buyerToken ? { ...payload, token: buyerToken, preparation } : payload);
}
