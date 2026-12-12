import { conflictingSku, prepareFamily } from "../../editor.ts";
import { departmentOf } from "../../model.ts";
import { masterEntryStatus } from "../taxonomy/master-labels.ts";
import { normalizeProductName } from "./product-name.ts";
import { parsePackingQuantity, type VariantExtras } from "../../../shared/packing.mjs";
import type { BrandImages, Family, Variant, Workspace } from "../../model.ts";
import { sellingUnits, type SellingUnitName } from "../../../shared/units.mjs";

const recentCategoryKey = (profileId: string) => "catalogue-recent-entry-category:" + profileId;

export function recentEntryCategory(workspace: Workspace, profileId: string) {
  try {
    const category = localStorage.getItem(recentCategoryKey(profileId)) ?? "";
    if (departmentOf(workspace.departments, category)) return category;
  } catch { /* The current form can still keep its category. */ }
}

export function rememberEntryCategory(profileId: string, category: string) {
  try { localStorage.setItem(recentCategoryKey(profileId), category); }
  catch { /* A browser preference must not affect saving a draft. */ }
}

export function matchingEntryFamilies(families: Family[], name: string) {
  const key = normalizeProductName(name);
  return key ? families.filter(family => normalizeProductName(family.name) === key) : [];
}

export function suggestedEntryCollections(workspace: Workspace, category: string) {
  const counts = new Map<string, number>();
  for (const family of workspace.families) {
    if (family.category !== category || !family.variants.some(variant => variant.ready)) continue;
    for (const collection of new Set(family.collections)) counts.set(collection, (counts.get(collection) ?? 0) + 1);
  }
  return workspace.collections.filter(name => counts.has(name) && !masterEntryStatus(workspace.departments, "collection", name))
    .sort((left, right) => counts.get(right)! - counts.get(left)!)
    .slice(0, 3);
}

export { sellingUnits };
// Copy only the optional details that are set; blank stays unknown.
export const extrasOf = (r: VariantExtras): VariantExtras => ({ ...(r.lidIncluded!==undefined?{lidIncluded:r.lidIncluded}:{}), ...(r.minOrder!==undefined?{minOrder:r.minOrder}:{}), ...(r.minOrderUnit?{minOrderUnit:r.minOrderUnit}:{}), ...(r.stockStatus?{stockStatus:r.stockStatus}:{}) });
export type SellingUnit = SellingUnitName;
export type EntryRow = { id: string; variant: string; unit: SellingUnit; purchase: string; rate: string; mrp?: string; sku?: string; brand?: string; overridePhoto?: string; itemsPerPack?: number; packsPerCarton?: number } & VariantExtras;
export type ProductEntry = { name: string; category: string; collections: string[]; photo: string; gallery: string[]; brandImages?: BrandImages[]; rows: EntryRow[] };
export const newRow = (unit: SellingUnit = "Piece"): EntryRow => ({ id: crypto.randomUUID(), variant: "", unit, purchase: "", rate: "" });
// Copy setup only; never copy a size, prices, media or an existing ID.
export function copyRowSetup(row:EntryRow):EntryRow {
  return {...newRow(row.unit),...(row.brand?{brand:row.brand}:{})};
}
export function newEntry(category: string, collections: string[] = [], unit: SellingUnit = "Piece"): ProductEntry {
  return { name: "", category, collections: [...collections], photo: "", gallery: [], rows: [newRow(unit)] };
}
export function duplicateEntry(family: Family, reuseImages: boolean): ProductEntry {
  return {
    name: "", category: family.category, collections: [...family.collections],
    photo: reuseImages ? family.photo : "", gallery: reuseImages ? [...family.gallery] : [],
    rows: family.variants.map(v => ({ ...newRow(sellingUnits.includes(v.unit as SellingUnit) ? v.unit as SellingUnit : "Piece"), variant: v.variant, ...(v.brand?{brand:v.brand}:{}) })),
  };
}
export function parseVariantPaste(source: string, defaultUnit: SellingUnit): EntryRow[] {
  if (source.length > 100_000) throw Error("Paste up to 200 variant rows at a time.");
  const rows = source.replace(/\r\n/g, "\n").split("\n").filter(s => s.trim());
  if (!rows.length || rows.length > 200) throw Error("Paste 1–200 variant rows.");
  return rows.map((line, i) => {
    const cells = line.split("\t");
    if (cells.length > 9) throw Error("Row " + (i + 1) + ": use Size, Unit, Purchase, Selling, MRP, Brand, SKU, Items per Pack and Packs per Carton.");
    const [variant = "", unitText = "", purchase = "", rate = "", mrp = "", brand = "", sku = "", items = "", packs = ""] = cells.map(s => s.trim());
    const unit = unitText ? sellingUnits.find(v => v.toLowerCase() === unitText.toLowerCase()) : defaultUnit;
    if (!unit) throw Error("Row " + (i + 1) + ": unknown selling unit.");
    try {
      const itemsPerPack = parsePackingQuantity(items, "Items per Pack");
      const packsPerCarton = parsePackingQuantity(packs, "Packs per Carton");
      return { ...newRow(unit), variant, purchase, rate, ...(mrp ? { mrp } : {}), ...(brand ? { brand } : {}),
        ...(sku ? { sku } : {}), ...(itemsPerPack !== undefined ? { itemsPerPack } : {}),
        ...(packsPerCarton !== undefined ? { packsPerCarton } : {}) };
    } catch (error) { throw Error("Row " + (i + 1) + ": " + (error as Error).message); }
  });
}
// Pure domain service: all new records remain private until explicitly verified.
// Preserve existing workspace fields and the current revision-protected save path.
export function prepareNewProduct(workspace: Workspace, draft: ProductEntry, at: string, familyId: string = crypto.randomUUID()): Workspace {
  if (!Object.values(workspace.departments).some(categories => categories.includes(draft.category))) throw Error("Select an existing category.");
  if (!draft.rows.length || draft.rows.length > 200) throw Error("Enter 1–200 variants.");
  if (draft.name.trim().length > 100 || draft.rows.some(r => r.variant.trim().length > 100)) throw Error("Product and size names must be up to 100 characters.");
  if (new Set(draft.rows.map(r => r.id)).size !== draft.rows.length) throw Error("Variant IDs must be distinct.");
  if (draft.collections.some(c => !workspace.collections.includes(c))) throw Error("Choose existing collections.");
  if (matchingEntryFamilies(workspace.families, draft.name).some(family => family.category === draft.category))
    throw Error("A product with this name already exists in this category. Edit the existing product.");
  const existingIds = new Set(workspace.families.flatMap(f => [f.id, ...f.variants.map(v => v.id)]));
  if (draft.rows.some(r => existingIds.has(r.id) || !sellingUnits.includes(r.unit))) throw Error("Invalid or existing variant ID or unit.");
  if (existingIds.has(familyId) || draft.rows.some(row => row.id === familyId)) throw Error("This product entry was already saved. Reopen the photo queue.");
  const variants: Variant[] = draft.rows.map(r => ({ id: r.id, variant: r.variant, unit: r.unit, purchase: r.purchase, rate: r.rate, ...(r.mrp ? {mrp:r.mrp} : {}), ...(r.sku ? {sku:r.sku} : {}), ...(r.brand?{brand:r.brand}:{}), ...(r.itemsPerPack!==undefined?{itemsPerPack:r.itemsPerPack}:{}), ...extrasOf(r), ...(r.packsPerCarton!==undefined?{packsPerCarton:r.packsPerCarton}:{}), ready: false, history: [], overridePhoto: r.overridePhoto ?? "" }));
  const family: Family = { id: familyId, name: draft.name, category: draft.category, collections: [...new Set(draft.collections)], photo: draft.photo, gallery: [...draft.gallery], ...(draft.brandImages?.length?{brandImages:draft.brandImages}:{}), variants };
  const prepared = prepareFamily(family, undefined, at);
  if ("error" in prepared) {
    const row = draft.rows.findIndex(r => r.id === prepared.variantId);
    throw Error((row < 0 ? "" : "Variant " + (row + 1) + ": ") + prepared.error);
  }
  const conflict = conflictingSku(workspace.families, [prepared.family]);
  if (conflict) {
    const row = draft.rows.findIndex(item => item.id === conflict.variantId);
    throw Error("Variant " + (row + 1) + ": this SKU is already used by another variant.");
  }
  return { ...workspace, families: [...workspace.families, prepared.family] };
}
