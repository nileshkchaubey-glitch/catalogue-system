import { buyerProducts, valid } from "./worker.mjs";
import { quoteRecipientAllowed } from "../shared/quote-pricing.mjs";
import { catalogueRpc, readBody, sha256Hex, supabaseWorkspace, uuid } from "./supabase.mjs";

const privateHeaders = { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" };
const reply = (value, status = 200) => Response.json(value, { status, headers: privateHeaders });
const failure = (error, status) => reply({ error }, status);

async function requestJson(request) {
  if (request.headers.get("Content-Type")?.split(";")[0] !== "application/json") return null;
  const bytes = await readBody(request.body, 4096);
  if (!bytes) return null;
  try { return JSON.parse(new TextDecoder().decode(bytes)); } catch { return null; }
}

export function buyerProjection(doc, businessName, { collection, quoteId }) {
  const verified = buyerProducts(doc, "Full catalog");
  if (quoteId) {
    const quote = doc.quoteSnapshots?.find(item => item.id === quoteId);
    const ready = new Set(verified.map(item => item.id));
    if (!quote || !quoteRecipientAllowed(doc, quote) || !quote.lines.every(line => ready.has(line.variantId)))
      throw Error("Select a confirmed quotation with current consent and verified products.");
    return { payload: { businessName, title: "Quotation", date: quote.confirmedAt, total: quote.total,
      items: quote.lines.map(({ name, variant, unit, quantity, rate, subtotal,brand }) =>
        ({ name, variant, unit, quantity, rate, subtotal,...(brand?{brand}:{}) })) }, customerId: quote.customerId,
      recipientPhone: quote.customerPhone };
  }
  if (collection !== "Full catalog" && !doc.collections.includes(collection)) throw Error("Choose a collection.");
  const items = (collection === "Full catalog" ? verified : buyerProducts(doc, collection))
    .map(({ name, category, variant, unit,brand }) => ({ name, category, variant, unit,...(brand?{brand}:{}) }));
  if (!items.length) throw Error("Verify at least one product in this collection before sharing.");
  return { payload: { businessName, title: collection, items } };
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
  if (request.method === "POST") {
    const data = await requestJson(request);
    command = data?.action;
    if (command === "prepare") {
      if (![1, 3, 7, 30].includes(data.days) || (typeof data.collection !== "string" && typeof data.quoteId !== "string"))
        return failure("Choose a saved collection or quotation and an expiry.", 400);
      const current = await supabaseWorkspace(supabase, result, token, valid, undefined, true).get("");
      if (!current?.active) return failure("Save a catalogue record before preparing a link.", 409);
      try {
        const { payload, customerId, recipientPhone } = buyerProjection(await current.json(), result.profile.business_name, data);
        if (new TextEncoder().encode(JSON.stringify(payload)).byteLength > 270000)
          return failure("Choose a smaller collection to prepare this link.", 422);
        buyerToken = Array.from(crypto.getRandomValues(new Uint8Array(32)), b => b.toString(16).padStart(2, "0")).join("");
        const encoder = new TextEncoder();
        const [digest, recipientDigest] = await Promise.all([sha256Hex(encoder.encode(buyerToken)),
          recipientPhone && sha256Hex(encoder.encode(recipientPhone))]);
        args = { payload, customerId, recipientDigest, digest, days: data.days, revision: current.etag };
      } catch (issue) {
        return failure(issue.message, 422);
      }
    } else if (["sent", "revoke"].includes(command) && uuid(data?.id)) {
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
  return reply(buyerToken ? { ...payload, token: buyerToken } : payload);
}
