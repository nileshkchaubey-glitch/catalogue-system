// Flexible import for CSV files, pasted Google Sheets / Excel ranges and non-template workbooks.
// Columns are found by header name. Rows without IDs become Draft products; rows with IDs update
// only the cells that have a value (blank stays unchanged). Nothing is saved here: the caller shows
// the review and saves the returned workspace only after the owner confirms.
import { prepareFamily } from "../../editor.ts";
import { english, type Family, type Variant, type Workspace } from "../../model.ts";
import { parsePackingQuantity, stockStatuses } from "../../../shared/packing.mjs";
import { sellingUnits } from "../../../shared/units.mjs";
import { validPrice } from "../../pricing.ts";
import { cleanPriceInput } from "../../pricing.ts";
import { editableValues, rowCheck } from "./sheet-sync.ts";

export type Field = "productId" | "variantId" | "name" | "department" | "category" | "size" | "unit" | "purchase" | "rate" | "mrp" | "brand"
  | "itemsPerPack" | "packsPerCarton" | "lidIncluded" | "minOrder" | "minOrderUnit" | "stockStatus" | "photoFileName" | "sku" | "rowCheck";
const aliases: Record<string, Field> = {
  "product id": "productId", "variant id": "variantId", "product name": "name", "product": "name", "item name": "name", "item": "name", "name": "name",
  "department": "department", "category": "category", "variant": "size", "size": "size", "unit": "unit", "selling unit": "unit",
  "purchase price": "purchase", "selling price": "rate", "mrp": "mrp", "brand": "brand",
  "items per pack": "itemsPerPack", "pcs per pack": "itemsPerPack", "pieces per pack": "itemsPerPack", "packs per carton": "packsPerCarton",
  "lid included": "lidIncluded", "lid": "lidIncluded", "minimum order": "minOrder", "min order": "minOrder", "moq": "minOrder",
  "minimum order unit": "minOrderUnit", "moq unit": "minOrderUnit", "stock status": "stockStatus", "stock": "stockStatus",
  "photo file name": "photoFileName", "photo": "photoFileName", "image": "photoFileName", "sku": "sku", "row check": "rowCheck",
};
// Read-only columns written by the Google Sheet export; skipped without a warning.
const infoColumns = new Set(["status", "has photo", "ready"]);
const headerKey = (h: unknown) => String(h ?? "").toLowerCase().replace(/\(inr\)|\(rs\.?\)|₹/g, "").replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();

// CSV (quoted cells allowed) or tab-separated text, as pasted from Google Sheets or Excel.
export function parseDelimited(source: string): string[][] {
  const text = source.replace(/^﻿/, "").replace(/\r\n?/g, "\n");
  if (text.length > 2_000_000) throw Error("Use a smaller file or paste (up to 2,000 rows).");
  const firstLine = text.split("\n", 1)[0];
  const sep = firstLine.includes("\t") ? "\t" : ",";
  const rows: string[][] = [];
  let row: string[] = [], cell = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"' && cell === "") quoted = true;
    else if (c === sep) { row.push(cell.trim()); cell = ""; }
    else if (c === "\n") { row.push(cell.trim()); rows.push(row); row = []; cell = ""; }
    else cell += c;
  }
  if (cell !== "" || row.length) { row.push(cell.trim()); rows.push(row); }
  return rows.filter(r => r.some(c => c !== ""));
}

export type ImportStatus = "new" | "new size" | "updated" | "unchanged" | "skipped" | "blocked" | "review";
export type ImportRow = { source: number; status: ImportStatus; product: string; category: string; brand: string; size: string; note: string };
export type SheetImportPreview = { workspace: Workspace; rows: ImportRow[]; counts: Record<ImportStatus, number>; ignoredColumns: string[]; reviewCount: number };

const norm = (s: string) => s.toLowerCase().replace(/\s+/g, " ").replace(/(\d)\s*(ml|l|ltr|kg|g|gm|m|mm|cm)\b/g, "$1$2").replace(/ltr\b/g, "l").trim();
const sizeKey = (brand: string, name: string, size: string, pack: number | undefined) => [norm(brand), norm(name), norm(size), pack ?? ""].join("|");

function suggestCategory(input: string, categories: string[]) {
  const words = new Set(norm(input).split(/[^a-z0-9]+/).filter(w => w.length > 2));
  let best = "", score = 0;
  for (const c of categories) {
    const hits = norm(c).split(/[^a-z0-9]+/).filter(w => words.has(w) || words.has(w.replace(/s$/, ""))).length;
    if (hits > score) { score = hits; best = c; }
  }
  return best;
}

export function previewSheetImport(workspace: Workspace, table: unknown[][], now: string, includeReview = false): SheetImportPreview {
  const [header = [], ...body] = table;
  const columns = new Map<Field, number>();
  const ignoredColumns: string[] = [];
  header.forEach((h, i) => {
    const key = headerKey(h);
    const field = aliases[key];
    if (field && !columns.has(field)) columns.set(field, i);
    else if (key && !infoColumns.has(key)) ignoredColumns.push(String(h) + (/price|rate|cost|amount/.test(key) ? " (price column not used)" : ""));
  });
  if (!columns.has("name") && !columns.has("productId")) throw Error("Row 1 needs a header with at least Product name (and Category, Unit, Variant).");
  if (body.length > 2000) throw Error("Import up to 2,000 rows at a time.");
  const cell = (row: unknown[], f: Field) => { const i = columns.get(f); const v = i === undefined ? "" : row[i]; return v == null ? "" : String(v).trim(); };
  const categories = Object.values(workspace.departments).flat();
  const categoryByKey = new Map(categories.map(c => [c.toLowerCase(), c]));
  const existingKeys = new Map<string, string>();
  for (const f of workspace.families) for (const v of f.variants) existingKeys.set(sizeKey(v.brand ?? "", f.name, v.variant, v.itemsPerPack), f.name + " / " + (v.variant || "single size"));
  const familiesById = new Map(workspace.families.map(f => [f.id, f]));
  const familyByName = new Map(workspace.families.map(f => [norm(f.category) + "|" + norm(f.name), f]));
  const rows: ImportRow[] = [];
  const groups = new Map<string, { family: Family; original?: Family; rowIndexes: number[]; review: boolean; renamed?: string; moved?: string }>();
  const fileKeys = new Set<string>();

  body.forEach((raw, index) => {
    const source = index + 2;
    const name = cell(raw, "name"), size = cell(raw, "size"), brand = cell(raw, "brand");
    const out: ImportRow = { source, status: "new", product: name, category: cell(raw, "category"), brand, size, note: "" };
    rows.push(out);
    const block = (note: string) => { out.status = "blocked"; out.note = note; };
    try {
      const unitText = cell(raw, "unit");
      const unit = unitText ? sellingUnits.find(u => u.toLowerCase() === unitText.toLowerCase()) : undefined;
      if (unitText && !unit) return block("Unknown unit \"" + unitText + "\". Use one of: " + sellingUnits.join(", ") + ".");
      const prices: Partial<Record<"purchase" | "rate" | "mrp", string>> = {};
      for (const f of ["purchase", "rate", "mrp"] as const) {
        const value = cleanPriceInput(cell(raw, f));
        if (value && !validPrice(value)) return block((f === "rate" ? "Selling price" : f === "mrp" ? "MRP" : "Purchase price") + " \"" + cell(raw, f) + "\" is not a valid price.");
        if (value) prices[f] = Number(value).toFixed(2);
      }
      const itemsPerPack = parsePackingQuantity(cell(raw, "itemsPerPack"), "Items per Pack");
      const packsPerCarton = parsePackingQuantity(cell(raw, "packsPerCarton"), "Packs per Carton");
      const minOrder = parsePackingQuantity(cell(raw, "minOrder"), "Minimum order");
      const lidText = cell(raw, "lidIncluded").toLowerCase();
      if (lidText && !["yes", "no", "y", "n"].includes(lidText)) return block("Lid included must be Yes, No or blank.");
      const stockText = cell(raw, "stockStatus");
      const stockStatus = stockText ? stockStatuses.find(s => s.toLowerCase() === stockText.toLowerCase()) : undefined;
      if (stockText && !stockStatus) return block("Stock status must be In stock, On order or Discontinued.");
      const minUnitText = cell(raw, "minOrderUnit");
      const minOrderUnit = minUnitText ? sellingUnits.find(u => u.toLowerCase() === minUnitText.toLowerCase()) : undefined;
      if (minUnitText && !minOrderUnit) return block("Unknown minimum order unit \"" + minUnitText + "\".");
      const details: Partial<Variant> = { ...prices,
        ...(itemsPerPack !== undefined ? { itemsPerPack } : {}), ...(packsPerCarton !== undefined ? { packsPerCarton } : {}),
        ...(lidText ? { lidIncluded: lidText.startsWith("y") } : {}), ...(minOrder !== undefined ? { minOrder } : {}),
        ...(minOrder !== undefined && minOrderUnit ? { minOrderUnit } : {}), ...(stockStatus ? { stockStatus } : {}),
        ...(cell(raw, "sku") ? { sku: cell(raw, "sku") } : {}) };
      if (cell(raw, "photoFileName")) out.note = "Photo " + cell(raw, "photoFileName") + ": add it with Match photos by name.";

      // Update an existing size by ID: only filled cells change.
      const productId = cell(raw, "productId"), variantId = cell(raw, "variantId");
      if (productId || variantId) {
        const original = familiesById.get(productId);
        const previous = original?.variants.find(v => v.id === variantId);
        if (!original || !previous) return block("Product ID or Variant ID is unknown. Leave both blank to add a new product.");
        const group = groups.get(original.id) ?? { family: { ...original, variants: [...original.variants] }, original, rowIndexes: [], review: false };
        // Product name and category apply to the whole product; every row of it must agree.
        if (name && name !== original.name) {
          if (name.length > 100 || !english(name)) return block("Enter a product name in English, up to 100 characters.");
          if (group.renamed && group.renamed !== name) return block("Rows of the same product have different names.");
          group.renamed = name;
        }
        if (out.category && out.category.toLowerCase() !== original.category.toLowerCase()) {
          const moved = categoryByKey.get(out.category.toLowerCase());
          if (!moved) { const hint = suggestCategory(out.category, categories); return block("Category \"" + out.category + "\" is not in your master." + (hint ? " Did you mean " + hint + "?" : "")); }
          if (group.moved && group.moved !== moved) return block("Rows of the same product have different categories.");
          group.moved = moved;
        }
        const i = group.family.variants.findIndex(v => v.id === previous.id);
        // A price equal in value (120 vs 120.00) is not a change.
        for (const f of ["purchase", "rate", "mrp"] as const) if (details[f] !== undefined && previous[f] && Number(previous[f]) === Number(details[f])) details[f] = previous[f];
        const next = { ...group.family.variants[i], ...details, ...(size ? { variant: size } : {}), ...(unit ? { unit } : {}), ...(brand ? { brand } : {}) };
        if (next.variant !== previous.variant || next.unit !== previous.unit || (brand && brand !== previous.brand)) next.ready = false;
        group.family.variants[i] = next;
        group.rowIndexes.push(rows.length - 1);
        groups.set(original.id, group);
        const changed = JSON.stringify(next) !== JSON.stringify(previous) || (!!group.renamed && group.renamed !== original.name) || (!!group.moved && group.moved !== original.category);
        out.status = changed ? "updated" : "unchanged";
        out.product = group.renamed ?? original.name; out.category = group.moved ?? original.category;
        // Changed in the app after the Sheet was sent: hold for review instead of overwriting.
        const check = cell(raw, "rowCheck");
        if (changed && check && check !== rowCheck(editableValues(workspace, original, previous))) {
          group.review = true; out.status = "review"; out.note = "Changed in the app after the Sheet was sent. Check before saving.";
        }
        return;
      }

      // New size or product.
      if (!name || name.length > 100 || !english(name)) return block("Enter a product name in English, up to 100 characters.");
      const category = categoryByKey.get(out.category.toLowerCase());
      if (!category) {
        const hint = suggestCategory(out.category || name, categories);
        return block((out.category ? "Category \"" + out.category + "\" is not in your master." : "Category is missing.") + (hint ? " Did you mean " + hint + "?" : ""));
      }
      out.category = category;
      const department = cell(raw, "department");
      if (department && !workspace.departments[Object.keys(workspace.departments).find(d => d.toLowerCase() === department.toLowerCase()) ?? ""]?.includes(category))
        return block("Category " + category + " is not in department " + department + ".");
      if (!unit) return block("Unit is missing. Use one of: " + sellingUnits.join(", ") + ".");
      if (size.length > 100 || !english(size)) return block("Enter the size in English, up to 100 characters.");
      const key = sizeKey(brand, name, size, itemsPerPack);
      if (existingKeys.has(key)) { out.status = "skipped"; out.note = "Already in catalogue: " + existingKeys.get(key) + "."; return; }
      if (fileKeys.has(key)) { out.status = "skipped"; out.note = "Duplicate of an earlier row in this file."; return; }
      fileKeys.add(key);
      const otherCategory = workspace.families.find(f => norm(f.name) === norm(name) && f.category !== category);
      const groupKey = norm(category) + "|" + norm(name);
      const existing = familyByName.get(groupKey);
      const group = groups.get(existing?.id ?? groupKey) ?? (existing
        ? { family: { ...existing, variants: [...existing.variants] }, original: existing, rowIndexes: [], review: false }
        : { family: { id: crypto.randomUUID(), name, category, photo: "", gallery: [], collections: [], variants: [] }, rowIndexes: [], review: false });
      group.family.variants.push({ id: crypto.randomUUID(), variant: size, unit, purchase: "", rate: "", ready: false, overridePhoto: "", history: [], ...(brand ? { brand } : {}), ...details } as Variant);
      group.rowIndexes.push(rows.length - 1);
      if (otherCategory) { group.review = true; out.status = "review"; out.note = "Same name exists in " + otherCategory.category + ". Check before adding."; }
      else out.status = existing ? "new size" : "new";
      groups.set(existing?.id ?? groupKey, group);
    } catch (error) { block((error as Error).message); }
  });

  const edits = new Map<string, Family>(), additions: Family[] = [];
  for (const group of groups.values()) {
    const included = includeReview || !group.review;
    if (group.renamed) group.family.name = group.renamed;
    if (group.moved) group.family.category = group.moved;
    const prepared = prepareFamily(group.family, group.original, now);
    if ("error" in prepared) {
      for (const i of group.rowIndexes) if (rows[i].status !== "blocked") { rows[i].status = "blocked"; rows[i].note = prepared.error; }
      continue;
    }
    if (!included) {
      for (const i of group.rowIndexes) if (["new", "new size", "updated"].includes(rows[i].status)) { rows[i].status = "review"; rows[i].note ||= "Same product as a row marked Check."; }
      continue;
    }
    if (group.original) edits.set(group.original.id, prepared.family); else additions.push(prepared.family);
  }
  const counts = { new: 0, "new size": 0, updated: 0, unchanged: 0, skipped: 0, blocked: 0, review: 0 } as Record<ImportStatus, number>;
  for (const r of rows) counts[r.status]++;
  return { workspace: { ...workspace, families: [...workspace.families.map(f => edits.get(f.id) ?? f), ...additions] }, rows, counts, ignoredColumns, reviewCount: counts.review };
}

// Export every field with plain headers, ready to paste into Google Sheets (tab-separated) or save as CSV.
export const sheetHeaders = ["Product ID", "Variant ID", "Department", "Category", "Product name", "Brand", "Variant", "Unit", "Purchase price", "Selling price", "MRP",
  "Items per Pack", "Packs per Carton", "Lid included", "Minimum order", "Minimum order unit", "Stock status", "SKU", "Ready"];
export function sheetExportRows(workspace: Workspace): string[][] {
  const departmentOf = (c: string) => Object.entries(workspace.departments).find(([, list]) => list.includes(c))?.[0] ?? "";
  return [sheetHeaders, ...workspace.families.flatMap(f => f.variants.map(v => [f.id, v.id, departmentOf(f.category), f.category, f.name, v.brand ?? "", v.variant, v.unit,
    v.purchase, v.rate, v.mrp ?? "", v.itemsPerPack?.toString() ?? "", v.packsPerCarton?.toString() ?? "", v.lidIncluded === undefined ? "" : v.lidIncluded ? "Yes" : "No",
    v.minOrder?.toString() ?? "", v.minOrderUnit ?? "", v.stockStatus ?? "", v.sku ?? "", v.ready ? "Yes" : "No"]))];
}
export function toDelimited(rows: string[][], sep: "\t" | ","): string {
  const cell = (s: string) => sep === "," && /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s.replace(/[\t\n]/g, " ");
  return rows.map(r => r.map(cell).join(sep)).join("\n");
}
