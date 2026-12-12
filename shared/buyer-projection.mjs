import { buyerPhoto } from "./ready-gate.mjs";
import { orderedCollectionFamilies } from "./collection-order.mjs";
import { isCustomerArchived } from "./customer-archive.mjs";
import { validBuyingList } from "./customer-buying-list.mjs";
import { effectiveMedia } from "./brands.mjs";
import { quoteRecipientAllowed, validPrice } from "./quote-pricing.mjs";
import { buyerPhotoLimit, buyerPhotoPrefix, buyerPhotoRefs, maxBuyerPhotoChars, sanitizeBuyerJpeg } from "./buyer-photos.mjs";

// Buyer-safe optional details: packing counts, minimum order and stock. Never cost or private fields.
export function buyerDetails(v) {
  const out = {};
  for (const key of ["itemsPerPack", "packsPerCarton", "minOrder"]) if (Number.isInteger(v[key])) out[key] = v[key];
  if (out.minOrder !== undefined && typeof v.minOrderUnit === "string" && v.minOrderUnit) out.minOrderUnit = v.minOrderUnit;
  if (typeof v.stockStatus === "string" && v.stockStatus) out.stockStatus = v.stockStatus;
  return out;
}
// Optional public contact shown on buyer pages: WhatsApp number (digits with country code) and city.
export function validBuyerContact(c) {
  if (c === undefined) return true;
  return !!c && typeof c === "object" && !Array.isArray(c) && Object.keys(c).every(k => k === "whatsapp" || k === "city") &&
    (c.whatsapp === undefined || typeof c.whatsapp === "string" && /^[1-9][0-9]{9,14}$/.test(c.whatsapp)) &&
    (c.city === undefined || typeof c.city === "string" && c.city.trim().length > 0 && c.city.length <= 40);
}
export function buyerContact(doc) {
  const c = doc.buyerContact;
  if (!validBuyerContact(c) || !c || (!c.whatsapp && !c.city)) return {};
  return { contact: { ...(c.whatsapp ? { whatsapp: c.whatsapp } : {}), ...(c.city ? { city: c.city.trim() } : {}) } };
}
export function buyerProducts(doc, group) {
  return orderedCollectionFamilies(doc, group)
    .flatMap((f) =>
      f.variants
        .filter((v) => v.ready)
        .map((v) => ({
          id: v.id,
          familyId: f.id,
          name: f.name,
          category: f.category,
          variant: v.variant,
          ...(v.brand?{brand:v.brand}:{}),
          unit: v.unit,
          ...buyerDetails(v),
          photo: buyerPhoto(f,v).photo,
          gallery: buyerPhoto(f,v).gallery,
        })),
    );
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

export function customerCatalogueProjection(doc, businessName, customerId) {
  const customer = doc.customers.find(item => item.id === customerId);
  if (!customer || isCustomerArchived(customer) || customer.consent !== true ||
      typeof customer.phone !== "string" || !/^\d{8,15}$/.test(customer.phone))
    throw Error("Choose an active customer with current WhatsApp consent.");
  const ids = customer.buyingVariantIds;
  if (!Array.isArray(ids) || !ids.length || !validBuyingList(ids))
    throw Error("Save a customer buying list before preparing a catalogue.");
  const ready = new Map(buyerProducts(doc, "Full catalog").map(item => [item.id, item]));
  const items = ids.flatMap(id => {
    const product = ready.get(id);
    if (!product) return [];
    const { name, category, variant, unit, brand } = product;
    return [{ name, category, variant, unit, ...(brand ? { brand } : {}) }];
  });
  if (!items.length) throw Error("Verify at least one saved variant before sharing.");
  return { payload: { businessName, title: "Selected catalogue", items },
    customerId: customer.id, recipientPhone: customer.phone };
}

export function buyerProjection(doc, businessName, { collection, quoteId, photos, rates }) {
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
  // Optional approved selling rates: only Ready sizes with a valid rate and no "Ask for quote".
  // Never purchase cost or MRP.
  const variantsById = new Map(doc.families.flatMap(f => f.variants.map(v => [v.id, v])));
  const priced = id => { const v = variantsById.get(id); return v && v.askForQuote !== true && validPrice(v.rate ?? "") ? v.rate : ""; };
  const items = products.map(({ id, name, category, variant, unit, brand, photo, ...rest }) =>
    ({ name, category, variant, unit, ...(brand ? { brand } : {}), ...buyerDetails(rest),
      ...(rates === true ? (priced(id) ? { price: priced(id) } : { askForRate: true }) : {}),
      ...(photoProjection ? { photoIndex: photoProjection.indices.get(photo) } : {}) }));
  return { payload: { businessName, title: collection, items, ...(rates === true ? { rates: true } : {}), ...buyerContact(doc),
    ...(photoProjection ? { photos: photoProjection.thumbnails } : {}) } };
}

export function collectionEligibility(workspace, collection) {
  const families = orderedCollectionFamilies(workspace, collection);
  let ready = 0, draft = 0, missingPhoto = 0, photoReview = 0;
  const review = [];
  for (const family of families) {
    for (const variant of family.variants) {
      if (variant.ready) { ready++; continue; }
      draft++;
      const photo = effectiveMedia(family, variant).photo;
      if (!photo) missingPhoto++;
      else photoReview++;
      review.push({ family, variant, reason: photo ? "Awaiting Ready review" : "Missing a product photo" });
    }
  }
  return { members: families.length, ready, draft, missingPhoto, photoReview, review };
}

export const testCatalogueContact = Object.freeze({
  name: "TEST · Synthetic catalogue contact",
  destination: "+1 ••• ••• 0100",
});
export const testCatalogueMessage = "TEST ONLY — XL Traders Catalogue Studio sample. This rate-free test contains synthetic products. No order or quotation is being sent.";
export function isTestHandoffDialing(dialing) {
  return typeof dialing === "string" && (dialing === "india-local" || /^[1-9][0-9]{0,2}$/.test(dialing));
}
export function testHandoffDestination(phone, dialing) {
  if (typeof phone !== "string" || !/^[0-9]{8,15}$/.test(phone) || !isTestHandoffDialing(dialing)) return null;
  if (dialing === "india-local") return /^[6-9][0-9]{9}$/.test(phone) ? "91" + phone : null;
  return phone.startsWith(dialing) && phone.length >= dialing.length + 4 ? phone : null;
}
export function maskTestHandoffDestination(destination, dialing) {
  const code = dialing === "india-local" ? "91" : dialing;
  return `+${code} ${"•".repeat(destination.length - code.length - 4)} ${destination.slice(-4)}`;
}
export function testCatalogueLink(origin, bearer) {
  return new URL("/share/test#" + bearer, origin).href;
}
export function testHandoffMessage(link) {
  return testCatalogueMessage + "\n\n" + link;
}
export function testHandoffWhatsAppUrl(origin, bearer, destination) {
  return `https://wa.me/${destination}?text=${encodeURIComponent(testHandoffMessage(testCatalogueLink(origin, bearer)))}`;
}
export function testCataloguePayload() {
  return {
    businessName: "Catalogue Studio · TEST",
    title: "TEST · Synthetic sample catalogue",
    items: [
      { name: "TEST sample paper bowl", category: "Synthetic catering", variant: "250 ml", unit: "Pack" },
      { name: "TEST sample tray", category: "Synthetic catering", variant: "Small", unit: "Box" },
    ],
  };
}
