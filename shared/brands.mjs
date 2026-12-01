import { sameValue } from "./workspace-records.mjs";
export const brandKey = value => (value ?? "").trim().toLowerCase();
export function validBrand(value) {
  return typeof value === "string" && value.length <= 100 &&
    value === value.trim() && !/[\p{Cc}\p{Cf}\u2028\u2029]/u.test(value) &&
    [...value].every(ch => !/\p{L}/u.test(ch) || /\p{Script=Latin}/u.test(ch));
}
// Keep the existing distinct-size rule within each brand. Selling unit is
// not a second identity for the same brand and size.
export const variantKey = variant => JSON.stringify([brandKey(variant.brand),variant.variant.trim().toLowerCase()]);
export function brandPictures(family, brand) {
  return family.brandImages?.find(item=>brandKey(item.brand)===brandKey(brand))?.pictures ?? [];
}
export function effectiveMedia(family, variant) {
  const pictures=brandPictures(family,variant.brand);
  return {photo:variant.overridePhoto||pictures[0]||family.photo||"",
    gallery:pictures.length?pictures.slice(1):family.gallery,
    source:variant.overridePhoto?"variant":pictures.length?"brand":family.photo?"main":"none"};
}
export function validBrandImages(family, validPhoto) {
  if(!Object.hasOwn(family,"brandImages"))return true;
  const sets=family.brandImages;
  if(!Array.isArray(sets)||sets.length>200)return false;
  const names=new Set();
  return sets.every(item=>{
    if(!item||Object.keys(item).length!==2||!validBrand(item.brand)||!item.brand||
      names.has(brandKey(item.brand))||!Array.isArray(item.pictures)||!item.pictures.length||item.pictures.length>30||
      !item.pictures.every(pic=>pic&&validPhoto(pic))||new Set(item.pictures).size!==item.pictures.length)return false;
    names.add(brandKey(item.brand));return true;
  });
}
// Previously Ready branded identity/media changes require a saved Draft
// before re-verification. Preserve legacy unbranded photo-replacement rules.
export function brandNeedsReview(beforeFamily,before,afterFamily,after) {
  if(!before?.ready)return false;
  if(brandKey(before.brand)!==brandKey(after.brand))return true;
  if(!brandKey(after.brand))return false;
  return before.brand!==after.brand||before.variant!==after.variant||before.unit!==after.unit||
    !sameValue(effectiveMedia(beforeFamily,before),effectiveMedia(afterFamily,after));
}
export function validBrandTransition(previous,next) {
  const prior=new Map(previous.families.flatMap(f=>f.variants.map(v=>[v.id,{f,v}])));
  return next.families.every(f=>f.variants.every(v=>{
    const old=prior.get(v.id);
    return !v.ready||!old||!brandNeedsReview(old.f,old.v,f,v);
  }));
}

// An archived branded variant cannot inherit the approval of a photo set that
// might have changed while it was archived. Never modify its recorded prices,
// history, ID or other metadata during restoration.
export function restoreArchivedVariant(variant) {
  return brandKey(variant.brand) && variant.ready ? {...variant,ready:false} : variant;
}
