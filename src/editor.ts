import { english } from "./model.ts";
import type { Family } from "./model.ts";
import { packingQuantityError, variantExtrasError } from "../shared/packing.mjs";
import { mrpFields } from "../shared/mrp.mjs";
import { validBrand, variantKey, effectiveMedia, brandNeedsReview } from "../shared/brands.mjs";
import { cleanPriceInput, normalizeRate, validPrice } from "./pricing.ts";

type PreparedFamily = { family: Family } | { error: string; variantId?: string };

export const validSku = (value: string) => /^[A-Za-z0-9][A-Za-z0-9._/-]{0,63}$/.test(value);

// Validate new assignments against the final catalogue, allowing an unchanged
// legacy SKU and edits that move a SKU between variants in one transaction.
export function conflictingSku(current: Family[], updates: Family[]) {
  const revised = new Map(updates.map(family => [family.id, family]));
  const prior = new Map<string, string>();
  const counts = new Map<string, number>();
  const count = (family: Family) => {
    for (const variant of family.variants) {
      const sku = variant.sku?.toLowerCase();
      if (sku) counts.set(sku, (counts.get(sku) ?? 0) + 1);
    }
  };
  for (const family of current) {
    if (!revised.has(family.id)) count(family);
    else for (const variant of family.variants) {
      if (variant.sku) prior.set(variant.id, variant.sku.toLowerCase());
    }
  }
  for (const family of updates) count(family);
  for (const family of updates) for (const variant of family.variants) {
    const sku = variant.sku;
    if (!sku) continue;
    const key = sku.toLowerCase();
    if (prior.get(variant.id) !== key && (counts.get(key) ?? 0) > 1) {
      return { variantId: variant.id, sku };
    }
  }
}

export function updateFamilyPhotos(family: Family, next: Family): Family {
  const before = new Map(family.variants.map(variant => [variant.id, variant]));
  return {
    ...next,
    variants: next.variants.map(variant =>
      variant.ready && (!effectiveMedia(next, variant).photo ||
        brandNeedsReview(family, before.get(variant.id), next, variant)) ? { ...variant, ready: false } : variant),
  };
}

export function prepareFamily(input: Family, original: Family | undefined, at: string): PreparedFamily {
  // Safe tidy-up of typed prices (₹, Rs, "/-", clear thousands commas) before the strict check below.
  const family: Family = { ...input, variants: input.variants.map(v => ({ ...v, purchase: cleanPriceInput(v.purchase), rate: cleanPriceInput(v.rate), ...(v.mrp !== undefined ? { mrp: cleanPriceInput(v.mrp) } : {}) })) };
  const name = family.name.trim();
  if (!name) return { error: "Product name is required." };
  if (!english(name)) return { error: "Enter the product name in English." };

  const sizes = new Set<string>();
  const skus = new Set<string>();
  for (const item of family.variants) {
    const size = item.variant.trim().toLowerCase();
    const key = variantKey(item);
    const brand = item.brand?.trim() ?? "";
    const error = item.purchase && !validPrice(item.purchase)
      ? "Purchase price must be a positive amount with up to two decimal places, or blank."
      : item.rate && !validPrice(item.rate)
        ? "Selling rate must be a positive amount with up to two decimal places, or blank."
        : item.mrp?.trim() && !validPrice(item.mrp.trim())
          ? "Optional MRP must be a positive amount with up to two decimal places, or blank."
        : !validBrand(brand)
          ? "Enter a brand name in English, up to 100 characters."
        : !english(item.variant)
          ? "Enter the size in English."
          : !size && family.variants.length > 1
            ? "Size is required when there is more than one variant."
            : sizes.has(key)
              ? "Each size needs a distinct name within its brand."
              : item.ready && !effectiveMedia(family,item).photo
                ? "Add a photo for the verified size."
                : "";
    if (error) return { error, variantId: item.id };
    if (item.sku && !validSku(item.sku))
      return { error: "Use up to 64 letters, numbers, dots, slashes, dashes or underscores for the SKU.", variantId: item.id };
    if (item.sku) {
      const key = item.sku.toLowerCase();
      if (skus.has(key)) return { error: "This SKU is already used by another variant.", variantId: item.id };
      skus.add(key);
    }
    if (item.piecesPerUnit !== undefined && (item.unit === "Piece" || !Number.isInteger(item.piecesPerUnit) ||
        item.piecesPerUnit < 1 || item.piecesPerUnit > 999999))
      return { error: "Enter the verified number of pieces per selling unit, from 1 to 999999.", variantId: item.id };
    const packingError=packingQuantityError(item)||variantExtrasError(item);
    if(packingError)return {error:packingError,variantId:item.id};
    sizes.add(key);
  }

  const originals = new Map(original?.variants.map(variant => [variant.id, variant]));
  return {
    family: {
      ...family,
      name,
      variants: family.variants.map((item) => {
        const prior = originals.get(item.id);
        const previous = prior?.rate ?? "";
        const rate = normalizeRate(item.rate, previous);
        const { mrp, mrpHistory: _history, brand, ...details } = item;
        const normalizedBrand=brand?.trim();
        return {
          ...details,
          ...(normalizedBrand?{brand:normalizedBrand}:{}),
          ...(original && brandNeedsReview(original,prior,family,item)?{ready:false}:{}),
          ...mrpFields(mrp, prior, at),
          variant: item.variant.trim(),
          purchase: normalizeRate(item.purchase, prior?.purchase ?? ""),
          rate,
          history: rate === previous ? item.history : [...item.history, { at, rate }],
        };
      }),
    },
  };
}
