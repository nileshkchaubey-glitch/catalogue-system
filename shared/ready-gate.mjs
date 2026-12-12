// What a size still needs before it can be marked Ready.
// Existing Ready sizes are never changed by this check; it only gates new ticks
// and lists old Ready sizes that would now fail as "Needs review".
import { effectiveMedia } from "./brands.mjs";
import { validPrice } from "./quote-pricing.mjs";
import { validUnit } from "./units.mjs";

export const photoTypes = ["Real product", "Stock or illustration", "AI sample"];
export function photoType(family, ref) { return ref ? family.photoTypes?.[ref] : undefined; }
// Buyer-usable photo: the size's own or shared photo, skipping any marked AI sample.
export function buyerPhoto(family, variant) {
  const media = effectiveMedia(family, variant);
  const ok = ref => ref && photoType(family, ref) !== "AI sample";
  // Only an AI-sample cover falls back to the next usable gallery photo; an empty cover stays empty.
  const photo = !media.photo ? "" : ok(media.photo) ? media.photo : (media.gallery ?? []).find(ok) ?? "";
  return { photo, gallery: (media.gallery ?? []).filter(ok) };
}
export function readyMissing(family, variant) {
  const missing = [];
  if (!buyerPhoto(family, variant).photo) missing.push("Photo (real or stock, not AI sample)");
  if (!String(variant.variant ?? "").trim()) missing.push("Size");
  if (!validUnit(variant.unit)) missing.push("Selling unit");
  if (!validPrice(variant.rate ?? "") && variant.askForQuote !== true) missing.push("Selling rate or Ask for quote");
  return missing;
}
export function needsReadyReview(family, variant) { return variant.ready && readyMissing(family, variant).length > 0; }
export function validPhotoTypeMap(map) {
  if (map === undefined) return true;
  if (!map || typeof map !== "object" || Array.isArray(map)) return false;
  const entries = Object.entries(map);
  return entries.length <= 200 && entries.every(([ref, type]) => /^\/api\/photos\/[0-9a-f]{64}$/.test(ref) && photoTypes.includes(type));
}
