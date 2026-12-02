import { buyerProducts, valid } from "./worker.mjs";
import { quoteRecipientAllowed } from "../shared/quote-pricing.mjs";
import { buyerPhotoLimit, buyerPhotoPrefix, buyerPhotoRefs, maxBuyerPhotoChars, sanitizeBuyerJpeg } from "../shared/buyer-photos.mjs";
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

function projectPhotos(products, photos) {
  const refs = buyerPhotoRefs(products.map(product => product.photo));
  if (!photos || typeof photos !== "object" || Array.isArray(photos) ||
      Object.keys(photos).length !== refs.length || !refs.every(ref => Object.hasOwn(photos, ref)))
    throw Error("Photos must match the verified sizes in this collection. Refresh the workspace and try again.");
  const thumbnails = [];
  const indices = new Map();
  const byJpeg = new Map();
  let total = 0;
  // The owner supplies the image content. These checks verify its format and
  // the authorized source-ref set, without attesting to pixel derivation.
  for (const ref of refs) {
    const jpeg = sanitizeBuyerJpeg(photos[ref]);
    if (!jpeg) throw Error("A product thumbnail is invalid. Prepare the link again.");
    total += buyerPhotoPrefix.length + photos[ref].length;
    if (total > maxBuyerPhotoChars) throw Error(buyerPhotoLimit);
    const uri = buyerPhotoPrefix + jpeg;
    if (!byJpeg.has(uri)) {
      byJpeg.set(uri, thumbnails.length);
      thumbnails.push(uri);
    }
    indices.set(ref, byJpeg.get(uri));
  }
  return { thumbnails, indices };
}

export function buyerProjection(doc, businessName, { collection, quoteId, photos }) {
  if (quoteId !== undefined && photos !== undefined)
    throw Error("Product photos are available for collection links only.");
  if (quoteId) {
    const quote = doc.quoteSnapshots?.find(item => item.id === quoteId);
    const ready = new Set(buyerProducts(doc, "Full catalog").map(item => item.id));
    if (!quote || !quoteRecipientAllowed(doc, quote) || !quote.lines.every(line => ready.has(line.variantId)))
      throw Error("Select a confirmed quotation with current consent and verified products.");
    return { payload: { businessName, title: "Quotation", date: quote.confirmedAt, total: quote.total,
      items: quote.lines.map(({ name, variant, unit, quantity, rate, subtotal,brand }) =>
        ({ name, variant, unit, quantity, rate, subtotal,...(brand?{brand}:{}) })) }, customerId: quote.customerId,
      recipientPhone: quote.customerPhone };
  }
  if (collection !== "Full catalog" && !doc.collections.includes(collection)) throw Error("Choose a collection.");
  const products = buyerProducts(doc, collection);
  if (!products.length) throw Error("Verify at least one product in this collection before sharing.");
  const photoProjection = photos === undefined ? null : projectPhotos(products, photos);
  const items = products.map(({ name, category, variant, unit, brand, photo }) =>
    ({ name, category, variant, unit, ...(brand ? { brand } : {}),
      ...(photoProjection ? { photoIndex: photoProjection.indices.get(photo) } : {}) }));
  return { payload: { businessName, title: collection, items,
    ...(photoProjection ? { photos: photoProjection.thumbnails } : {}) } };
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
    const data = await requestJson(request, true);
    command = data?.action;
    if (command === "prepare") {
      if (![1, 3, 7, 30].includes(data.days) || (typeof data.collection !== "string" && typeof data.quoteId !== "string"))
        return failure("Choose a saved collection or quotation and an expiry.", 400);
      if (Object.hasOwn(data, "photos") && Object.hasOwn(data, "quoteId"))
        return failure("Product photos are available for collection links only.", 422);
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
  return reply(buyerToken ? { ...payload, token: buyerToken } : payload);
}
