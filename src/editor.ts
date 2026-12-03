import { english } from "./model.ts";
import type { Family } from "./model.ts";
import { packingQuantityError } from "../shared/packing.mjs";
import { mrpFields } from "../shared/mrp.mjs";
import { validBrand, variantKey, effectiveMedia, brandNeedsReview } from "../shared/brands.mjs";
import { normalizeRate, validPrice } from "./pricing.ts";

type PreparedFamily = { family: Family } | { error: string; variantId?: string };

export const validSku = (value: string) => /^[A-Za-z0-9][A-Za-z0-9._/-]{0,63}$/.test(value);

export function prepareFamily(family: Family, original: Family | undefined, at: string): PreparedFamily {
  const name = family.name.trim();
  if (!name) return { error: "Product name is required." };
  if (!english(name)) return { error: "Enter the product name in English." };

  const sizes = new Set<string>();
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
    if (item.sku && family.variants.some(other => other.id !== item.id && other.sku?.toLowerCase() === item.sku?.toLowerCase()))
      return { error: "This SKU is already used by another variant.", variantId: item.id };
    if (item.piecesPerUnit !== undefined && (item.unit === "Piece" || !Number.isInteger(item.piecesPerUnit) ||
        item.piecesPerUnit < 1 || item.piecesPerUnit > 999999))
      return { error: "Enter the verified number of pieces per selling unit, from 1 to 999999.", variantId: item.id };
    const packingError=packingQuantityError(item);
    if(packingError)return {error:packingError,variantId:item.id};
    sizes.add(key);
  }

  return {
    family: {
      ...family,
      name,
      variants: family.variants.map((item) => {
        const prior = original?.variants.find(({ id }) => id === item.id);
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
