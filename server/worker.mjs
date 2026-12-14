import { validCatalogueRules } from "../shared/catalogue-rules.mjs";
import taxonomy from "../shared/taxonomy.json" with { type: "json" };
import { validCustomerBusiness } from "../shared/customer-business.mjs";
import { validCustomerArchive } from "../shared/customer-archive.mjs";
import { validBuyingList, validBuyingListTransition } from "../shared/customer-buying-list.mjs";
import { validQuoteTransition, validQuoteWorkspace } from "../shared/quote-pricing.mjs";
import { applyRecordChanges, recordChanges, sameValue } from "../shared/workspace-records.mjs";
import { packingQuantityError, variantExtrasError } from "../shared/packing.mjs";
import { validPhotoTypeMap } from "../shared/ready-gate.mjs";
import { validPrivateProductivity } from "../shared/extraction-proposal.mjs";
import { workspaceMediaReferences } from "../shared/workspace-media.mjs";
import { validCollectionOrder, validCollectionDrafts } from "../shared/collection-order.mjs";
import { validMrp, validMrpTransition, validWorkspaceMrpTransition } from "../shared/mrp.mjs";
import { validBrand, variantKey, effectiveMedia, validBrandImages, validBrandTransition } from "../shared/brands.mjs";
import { jpegBytes, readBody, sha256Hex, uuid } from "./supabase.mjs";
import { buyerProducts } from "../shared/buyer-projection.mjs";
import { validUnit } from "../shared/units.mjs";
import { validBuyerContact } from "../shared/buyer-projection.mjs";
export { buyerProducts };
const KEY = "catalog-studio/preview-v1.json";
const FULL = "Full catalog";
const eligibleName = (s) =>
  typeof s === "string" &&
  s.length <= 100 &&
  [...s].every((c) => !/\p{L}/u.test(c) || /\p{Script=Latin}/u.test(c));
const name = (s) => eligibleName(s) && s.trim().length > 0;
const id = (s) => typeof s === "string" && /^[a-zA-Z0-9-]{1,64}$/.test(s);
const rate = (s) =>
  s === "" ||
  (typeof s === "string" && /^\d{1,8}(\.\d{1,2})?$/.test(s) && Number(s) > 0);
const unique = (a) => new Set(a).size === a.length;
const urlPattern = /^\/api\/photos\/[0-9a-f]{64}$/;
const jpegPattern = /^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/;
const photo = (s) =>
  typeof s === "string" &&
  (s === "" || urlPattern.test(s) || jpegPattern.test(s));
const error = (message, status) =>
  Response.json(
    { error: message },
    { status, headers: { "Cache-Control": "no-store" } },
  );
function previous(doc) {
  if (doc.schema === 2) return doc;
  if (
    doc.schema != null ||
    !Array.isArray(doc.products) ||
    !Array.isArray(doc.customers)
  )
    throw Error("Unsupported workspace format");
  return {
    schema: 2,
    collections: Object.keys(taxonomy.legacyCollections),
    customers: doc.customers,
    families: doc.products.map((p) => ({
      id: p.id,
      name: p.name,
      category: p.category,
      photo: p.photo,
      collections: Object.entries(taxonomy.legacyCollections)
        .filter(([, cats]) => cats.includes(p.category))
        .map(([g]) => g),
      variants: [
        {
          id: p.id,
          variant: p.variant,
          unit: p.unit,
          rate: p.rate,
          history: p.history,
          ready: p.ready,
          overridePhoto: "",
        },
      ],
    })),
  };
}
export function upgrade(doc) {
  if (doc.schema === 3) return doc;
  const legacy = previous(doc);
  return {
    ...legacy,
    schema: 3,
    departments: structuredClone(taxonomy.departments),
    families: legacy.families.map((family) => ({
      ...family,
      gallery: [],
      variants: family.variants.map((variant) => ({ ...variant, purchase: "" })),
    })),
  };
}
const safeName=s=>name(s)&&s===s.trim()&&!["__proto__","constructor","prototype"].includes(s.toLowerCase());
export function valid(doc) {
  if (
    doc?.schema !== 3 ||
    !Array.isArray(doc.families) ||
    !Array.isArray(doc.collections) ||
    !Array.isArray(doc.customers)
  )
    return false;
  if(!doc.departments||typeof doc.departments!=="object"||Array.isArray(doc.departments))return false;
  const entries=Object.entries(doc.departments);if(!entries.length||!entries.every(([dept,cats])=>safeName(dept)&&Array.isArray(cats)&&cats.length&&cats.every(safeName)))return false;
  const categories=Object.values(doc.departments).flat();if(!unique(categories.map(c=>c.toLowerCase()))||!unique(Object.keys(doc.departments).map(c=>c.toLowerCase())))return false;
  if (!validBuyerContact(doc.buyerContact)) return false;
  if (Object.hasOwn(doc, "departmentOrder")) {
    const order = doc.departmentOrder;
    if (!Array.isArray(order) || order.length !== entries.length || !unique(order) ||
        !order.every(key => typeof key === "string" && Object.hasOwn(doc.departments, key))) return false;
  }
  const groups = doc.collections;
  if (
    !groups.every(
      (g) =>
        name(g) && g === g.trim() && g.toLowerCase() !== FULL.toLowerCase(),
    ) ||
    !unique(groups.map((g) => g.toLowerCase()))
  )
    return false;
  if (
    !doc.families.every(
      (f) =>
        f &&
        id(f.id) &&
        name(f.name) &&
        categories.includes(f.category) &&
        photo(f.photo) && Array.isArray(f.gallery) && f.gallery.every(pic=>pic&&photo(pic)) && unique(f.gallery) &&
        validBrandImages(f, s=>urlPattern.test(s)) && validPhotoTypeMap(f.photoTypes) &&
        Array.isArray(f.collections) &&
        unique(f.collections) &&
        f.collections.every((g) => groups.includes(g)) &&
        Array.isArray(f.variants) &&
        f.variants.length > 0 &&
        f.variants.every(
          (v) =>
            v &&
            id(v.id) &&
            eligibleName(v.variant) &&
            (v.brand === undefined || validBrand(v.brand) && !!v.brand) &&
            (f.variants.length === 1 || v.variant.trim()) &&
            validUnit(v.unit) && !variantExtrasError(v) &&
            typeof v.ready === "boolean" &&
            (v.sku === undefined || typeof v.sku === "string" && /^[A-Za-z0-9][A-Za-z0-9._/-]{0,63}$/.test(v.sku)) &&
            (v.piecesPerUnit === undefined || v.unit !== "Piece" && Number.isInteger(v.piecesPerUnit) &&
              v.piecesPerUnit >= 1 && v.piecesPerUnit <= 999999) &&
            !packingQuantityError(v) && photo(v.overridePhoto) &&
            (!v.ready || effectiveMedia(f,v).photo) &&
            rate(v.rate) && rate(v.purchase) && validMrp(v) &&
            Array.isArray(v.history) &&
            v.history.every(
              (h) => h && Number.isFinite(Date.parse(h.at)) && rate(h.rate),
            ),
        ) &&
        unique(f.variants.map(variantKey)),
    )
  )
    return false;
  return (
    unique(doc.families.map((f) => f.id)) &&
    unique(doc.families.flatMap((f) => f.variants.map((v) => v.id))) &&
    unique(doc.families.flatMap(f => f.variants.filter(v => v.sku).map(v => v.sku.toLowerCase()))) &&
    doc.customers.every(
      (c) =>
        c &&
        id(c.id) &&
        name(c.name) &&
        /^\d{8,15}$/.test(c.phone) &&
        (c.collection === FULL || groups.includes(c.collection)) &&
        typeof c.consent === "boolean" && validCustomerBusiness(c) && validCustomerArchive(c) && validBuyingList(c.buyingVariantIds),
    ) &&
    unique(doc.customers.map((c) => c.id)) &&
    unique(doc.customers.map((c) => c.phone)) &&
    validQuoteWorkspace(doc) && validPrivateProductivity(doc) && validCollectionOrder(doc) && validCatalogueRules(doc) && validCollectionDrafts(doc)
  );
}
async function persistPhotos(doc, bucket) {
  const cached = new Map();
  async function store(value) {
    if (!value || urlPattern.test(value)) return value;
    if (cached.has(value)) return cached.get(value);
    const bytes = Uint8Array.from(
      atob(value.slice(value.indexOf(",") + 1)),
      (c) => c.charCodeAt(0),
    );
    const digest = Array.from(
      new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)),
      (n) => n.toString(16).padStart(2, "0"),
    ).join("");
    await bucket.put("catalog-studio/photos/" + digest, bytes, {
      onlyIf: { etagDoesNotMatch: "*" },
      httpMetadata: { contentType: "image/jpeg" },
    });
    const ref = "/api/photos/" + digest;
    cached.set(value, ref);
    return ref;
  }
  for (const family of doc.families) {
    family.photo = await store(family.photo);
    const gallery = await Promise.all(family.gallery.map(store));
    family.gallery = [...new Set(gallery.filter((picture) => picture !== family.photo))];
    for (const v of family.variants)
      v.overridePhoto = await store(v.overridePhoto);
  }
}

function photoReferences(doc) {
  return new Set(workspaceMediaReferences(doc));
}

async function verifyPhotoReferences(previous, next, bucket, active) {
  const known = active ? photoReferences(previous) : new Set();
  const toVerify = [...new Set([...photoReferences(previous), ...photoReferences(next)])]
    .filter(ref => !known.has(ref));
  for (let index = 0; index < toVerify.length; index += 4) {
    const verified = await Promise.all(toVerify.slice(index, index + 4).map(ref =>
      urlPattern.test(ref) && bucket.verifyPhoto(ref.slice(-64))));
    if (verified.includes(false)) return false;
  }
  return true;
}

async function saveRatePatch(bucket, revision, changes) {
  if (!Array.isArray(changes) || !changes.length || changes.length > 1000) return null;
  if (!changes.every(change => change?.kind === "variant" && !change.remove &&
    id(change.id) && change.value?.id === change.id && (change.expected === undefined || uuid(change.expected))))
    return error("Invalid rate changes.", 422);
  const ids = changes.map(change => change.id);
  if (!unique(ids)) return error("Choose distinct variants.", 422);
  const basis = await bucket.rateBasis(ids);
  if (!basis) return null;
  if (basis.revision !== revision) return error("The workspace changed. Refresh before saving.", 409);
  const prior = new Map(basis.items.map(row => [row.id, row]));
  const accepted = [];
  for (const { id, parent, position, value, expected } of changes) {
    const row = prior.get(id);
    if (!row || (expected !== undefined && expected !== row.revision))
      return error("A variant changed. Review the rates again.", 409);
    const { rate: nextRate, purchase, history, mrp, mrpHistory, ...details } = value;
    const { rate: lastRate, purchase: lastPurchase, history: lastHistory, mrp: lastMrp, mrpHistory: lastMrpHistory, ...lastDetails } = row.value;
    if (parent !== row.parent || position !== row.position || !sameValue(details, lastDetails) ||
        !rate(nextRate) || !rate(purchase) || !validMrpTransition(row.value,value) || !Array.isArray(history) ||
        !lastHistory.every((entry, index) => sameValue(entry, history[index])))
      return error("Review the changed rates and their history.", 422);
    const appended = history.slice(lastHistory.length);
    if (nextRate === lastRate ? appended.length !== 0 :
      appended.length === 0 || appended.length > 2 || appended.at(-1)?.rate !== nextRate ||
      (appended.length === 2 && appended[0]?.rate !== lastRate) ||
      appended.some(entry => !entry || !Number.isFinite(Date.parse(entry.at)) || !rate(entry.rate)))
      return error("Review the appended selling-rate history.", 422);
    if (lastRate !== nextRate || lastPurchase !== purchase || lastMrp !== mrp) accepted.push({ kind: "variant", id, parent, position, value, expected: row.revision });
  }
  if (!accepted.length) return Response.json({ revision, changes: [] });
  const saved = await bucket.saveRecords(revision, null, accepted);
  if (saved?.invalid) return error("The rates could not be reconciled.", 422);
  if (!saved) return error("Another device saved changes. Review the rates again.", 409);
  return Response.json({ revision: saved.etag, changes: accepted.map(({ expected, ...change }) => change) });
}

export async function handleAPI(request, bucket) {
  const url = new URL(request.url);
  if(url.pathname==="/api/photos"&&request.method==="POST"){
   if(request.headers.get("Origin")!==url.origin||request.headers.get("Content-Type")!=="image/jpeg")return error("Invalid photo request.",403);
   if(Number(request.headers.get("Content-Length"))>2*1024*1024)return error("Photo too large.",413);
   const bytes=await readBody(request.body, 2*1024*1024);
   if(!bytes)return error("Photo too large.",413);
   if(bytes[0]!==255||bytes[1]!==216||(bucket.relational&&!jpegBytes(bytes)))return error("Choose a JPEG photo.",422);
   const digest=await sha256Hex(bytes);
   const stored = await bucket.put("catalog-studio/photos/"+digest,bytes,{onlyIf:{etagDoesNotMatch:"*"},httpMetadata:{contentType:"image/jpeg"}});
   return Response.json({photo:"/api/photos/"+digest,
     ...(request.headers.get("X-Size-Photo")==="1" ? {created:stored?.created===true} : {})});
  }
  if (urlPattern.test(url.pathname) && request.method === "GET") {
    const asset = await bucket.get(
      "catalog-studio/photos/" + url.pathname.split("/").pop(),
    );
    return asset
      ? new Response(asset.body, {
          headers: {
            "Content-Type": "image/jpeg",
            "Cache-Control": "private, max-age=86400",
            "X-Content-Type-Options": "nosniff",
          },
        })
      : error("Photo unavailable.", 404);
  }
  if (!["/api/workspace", "/api/buyer"].includes(url.pathname))
    return error("Page unavailable.", 404);
  if (request.method === "GET") {
    if(url.pathname==="/api/workspace" && request.headers.has("If-None-Match")){
      const current=await bucket.head(KEY);
      if(request.headers.get("If-None-Match")==='"'+(current?.etag||'new')+'"')return new Response(null,{status:304,headers:{'Cache-Control':'no-store'}});
    }
    const object = await bucket.get(KEY),
      doc = upgrade(
        object ? await object.json() : { products: [], customers: [] },
      );
    const group = url.searchParams.get("collection") || FULL;
    if (
      url.pathname === "/api/buyer" &&
      group !== FULL &&
      !doc.collections.includes(group)
    )
      return error("Unknown collection.", 404);
    return Response.json(
      url.pathname === "/api/buyer"
        ? { products: buyerProducts(doc, group) }
        : doc,
      {
        headers: {
          "Cache-Control": "no-store",
          "X-Revision": object?.etag || "new",
          ...(bucket.relational && { "X-Workspace-Transport": "records" }),
        },
      },
    );
  }
  const patch = bucket.relational && request.method === "PATCH";
  if ((!patch && request.method !== "PUT") || url.pathname !== "/api/workspace")
    return error("Method unavailable.", 405);
  if (
    request.headers.get("Origin") !== url.origin ||
    !request.headers.get("Content-Type")?.startsWith("application/json")
  )
    return error("Request unavailable.", 403);
  const revision = request.headers.get("X-Revision");
  if (!revision) return error("Refresh before saving.", 428);
  const body = await readBody(request.body, 12 * 1024 * 1024);
  if (!body)
    return error("Save fewer new photos at once.", 413);
  let payload;
  try {
    payload = JSON.parse(new TextDecoder().decode(body));
  } catch {
    return error("Invalid record.", 400);
  }
  if (!patch && payload?.schema !== 3)
    return error(
      "Refresh the app to open the updated catalog before saving.",
      409,
    );
  if (!patch && !valid(payload))
    return error("Check product details, distinct size names, photos and collection selections.", 422);
  if (patch && payload?.intent === "rates") {
    const saved = await saveRatePatch(bucket, revision, payload.changes);
    if (saved) return saved;
  }
  const current = await bucket.get(KEY);
  if ((current?.etag || "new") !== revision)
    return error("The workspace changed. Refresh before saving.", 409);
  const previous = current ? upgrade(await current.json()) : upgrade({ products: [], customers: [] });
  let doc = payload;
  if (patch) {
    try {
      doc = applyRecordChanges(previous, payload?.changes);
      if (payload.changes.some(change => change.expected !== undefined && change.expected !== null &&
        !uuid(change.expected)))
        return error("Invalid record revision.", 422);
    } catch (issue) {
      return error(issue.message, 422);
    }
  }
  if (patch && !valid(doc))
    return error(
      "Check product details, distinct size names, photos and collection selections.",
      422,
    );
  const oldCustomerPhones = new Map(previous.customers.map(customer => [customer.id, customer.phone]));
  if (doc.customers.some(customer => oldCustomerPhones.has(customer.id) &&
      oldCustomerPhones.get(customer.id) !== customer.phone && customer.consent !== false))
    return error("Save the changed customer number without consent, then record fresh consent.", 422);
  if (!validBuyingListTransition(previous,doc)) return error("Review the customer buying list and selected variants.",422);
  if (!validBrandTransition(previous,doc)) return error("Save changed brand details or photos as Draft, then verify again.",422);
  if (!validWorkspaceMrpTransition(previous,doc)) return error("Review MRP values and append-only MRP history.",422);
  if (!validQuoteTransition(previous, doc))
    return error("Refresh and review the saved quotation draft before confirming.", 422);
  // Confirmation preserves the stored catalogue, including its existing media references.
  if ((doc.quoteSnapshots?.length ?? 0) === (previous.quoteSnapshots?.length ?? 0))
    await persistPhotos(doc, bucket);
  if (bucket.relational) {
    if (!await verifyPhotoReferences(previous, doc, bucket, current?.active))
      return error("A photo is missing, damaged, or unavailable to this owner.", 422);
    const changes = recordChanges(previous, doc);
    const expected = new Map((patch ? payload.changes : []).filter(change => Object.hasOwn(change, "expected"))
      .map(row => [`${row.kind}:${row.id}`, row.expected]));
    const result = await bucket.saveRecords(current?.etag ?? null, current ? null : previous,
      changes.map(row => expected.has(`${row.kind}:${row.id}`)
        ? { ...row, expected: expected.get(`${row.kind}:${row.id}`) } : row));
    if (result?.invalid) return error("The record could not be reconciled. Review its history and try again.", 422);
    if (!result) return error("Another device saved changes. Reopen the form with the latest data.", 409);
    return Response.json(patch ? { revision: result.etag, changes } : { revision: result.etag, workspace: doc },
      { headers: { "Cache-Control": "no-store" } });
  }
  const result = await bucket.put(KEY, JSON.stringify(doc), {
    onlyIf:
      revision === "new"
        ? { etagDoesNotMatch: "*" }
        : { etagMatches: revision },
  });
  return result
    ? Response.json(
        { revision: result.etag, workspace: doc },
        { headers: { "Cache-Control": "no-store" } },
      )
    : error(
        "Another device saved changes. Reopen the form with the latest data.",
        409,
      );
}
