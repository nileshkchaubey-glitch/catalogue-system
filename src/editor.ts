import { english } from "./model.ts";
import type { Family } from "./model.ts";
import { mrpFields } from "../shared/mrp.mjs";
import { normalizeRate, validPrice } from "./pricing.ts";

type PreparedFamily = { family: Family } | { error: string; variantId?: string };

export function prepareFamily(family: Family, original: Family | undefined, at: string): PreparedFamily {
  const name = family.name.trim();
  if (!name || !english(name)) return { error: "Enter a product name in English." };

  const sizes = new Set<string>();
  for (const item of family.variants) {
    const size = item.variant.trim().toLowerCase();
    const error = item.purchase && !validPrice(item.purchase)
      ? "Enter a positive purchase price with up to two decimal places."
      : item.rate && !validPrice(item.rate)
        ? "Enter a positive rate with up to two decimal places."
        : item.mrp?.trim() && !validPrice(item.mrp.trim())
          ? "Enter a positive MRP with up to two decimal places."
        : !english(item.variant)
          ? "Enter the size in English."
          : !size && family.variants.length > 1
            ? "Give each size a name."
            : sizes.has(size)
              ? "Each size needs a distinct name."
              : item.ready && !item.overridePhoto && !family.photo
                ? "Add a photo for the verified size."
                : "";
    if (error) return { error, variantId: item.id };
    if (item.sku && !/^[A-Za-z0-9][A-Za-z0-9._/-]{0,63}$/.test(item.sku))
      return { error: "Use up to 64 letters, numbers, dots, slashes, dashes or underscores for the SKU.", variantId: item.id };
    if (item.piecesPerUnit !== undefined && (item.unit === "Piece" || !Number.isInteger(item.piecesPerUnit) ||
        item.piecesPerUnit < 1 || item.piecesPerUnit > 999999))
      return { error: "Enter the verified number of pieces per selling unit, from 1 to 999999.", variantId: item.id };
    sizes.add(size);
  }

  return {
    family: {
      ...family,
      name,
      variants: family.variants.map((item) => {
        const prior = original?.variants.find(({ id }) => id === item.id);
        const previous = prior?.rate ?? "";
        const rate = normalizeRate(item.rate, previous);
        const { mrp, mrpHistory: _history, ...details } = item;
        return {
          ...details,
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
