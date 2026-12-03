import { variantKey } from "../shared/brands.mjs";
import type { Family, Variant } from "./model.ts";

function copyName(name: string, taken: (candidate: string) => boolean) {
  for (let i = 1; ; i++) {
    const suffix = i === 1 ? " (copy)" : ` (copy ${i})`;
    const candidate = name.trim().slice(0, 100 - suffix.length).trimEnd() + suffix;
    if (!taken(candidate)) return candidate;
  }
}

function draftVariant({ variant, brand, unit, piecesPerUnit }: Variant): Variant {
  return {
    id: crypto.randomUUID(),
    variant,
    ...(brand ? { brand } : {}),
    unit,
    ...(piecesPerUnit !== undefined ? { piecesPerUnit } : {}),
    ready: false,
    overridePhoto: "",
    purchase: "",
    rate: "",
    history: [],
  };
}

export function duplicateProduct(source: Family, families: Family[]): Family {
  const names = new Set(families.map(family => family.name.trim().toLowerCase()));
  return {
    id: crypto.randomUUID(),
    name: copyName(source.name, candidate => names.has(candidate.toLowerCase())),
    category: source.category,
    photo: "",
    gallery: [],
    collections: [],
    variants: source.variants.map(draftVariant),
  };
}

export function duplicateVariant(source: Variant, variants: Variant[]): Variant {
  const keys = new Set(variants.map(variantKey));
  const draft = draftVariant(source);
  draft.variant = copyName(source.variant || "Size", name => keys.has(variantKey({ ...draft, variant: name })));
  return draft;
}
