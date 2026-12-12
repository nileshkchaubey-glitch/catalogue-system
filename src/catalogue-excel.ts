import { conflictingSku, prepareFamily } from "./editor.ts";
import { departmentNames, english } from "./model.ts";
import type { Family, Variant, Workspace } from "./model.ts";
import { parsePackingQuantity } from "../shared/packing.mjs";
import { validPrice } from "./pricing.ts";
import { sameValue } from "../shared/workspace-records.mjs";
import { sellingUnits } from "../shared/units.mjs";

export const productsSheet = "Products";
export const excelColumns = ["Product ID", "Variant ID", "Product name", "Category", "Variant", "Unit", "Purchase price (INR)", "Selling price (INR)", "MRP (INR)", "Brand"];
export const packingExcelColumns = [...excelColumns, "Items per Pack", "Packs per Carton"];
export const fullExcelColumns = [...packingExcelColumns, "SKU"];
export const legacyExcelColumns = excelColumns.slice(0,8);
export const mrpExcelColumns = excelColumns.slice(0,9);
const units = sellingUnits;
const maxWorkbookRows = 20_000;
const maxChangedRows = 2_000;
type ExcelRow = readonly unknown[];

export type ExcelPreview = {
  workspace: Workspace;
  rows: number;
  products: { name: string; isNew: boolean }[];
  reviewRows: { sourceRow: number; sku?: string; isNewSize?: boolean; product: string; category: string; brand: string; size: string; unit: string; purchase: string; rate: string; mrp: string; itemsPerPack?: number; packsPerCarton?: number; isNew: boolean }[];
};

export function productExcelRows(workspace: Workspace, template: boolean, includePacking = false, includeSku = false) {
  return [includeSku ? fullExcelColumns : includePacking ? packingExcelColumns : excelColumns, ...(template ? [] : workspace.families.flatMap((product) =>
    product.variants.map((variant) => [
      product.id, variant.id, product.name, product.category, variant.variant, variant.unit,
      variant.purchase ? Number(variant.purchase) : null, variant.rate ? Number(variant.rate) : null, variant.mrp ? Number(variant.mrp) : null, variant.brand ?? null,
      ...(includePacking || includeSku ? [variant.itemsPerPack ?? null, variant.packsPerCarton ?? null] : []),
      ...(includeSku ? [variant.sku ?? null] : []),
    ]),
  ))];
}

export function excelReferenceRows(workspace: Workspace) {
  return [
    ["Department", "Category", "Unit"],
    ...departmentNames(workspace.departments, workspace.departmentOrder).flatMap((department) =>
      workspace.departments[department].map((category) => [department, category, null]),
    ),
    ...units.map((unit) => [null, null, unit]),
  ];
}

function text(cell: unknown, label: string) {
  if (cell == null) return "";
  if (typeof cell !== "string") throw Error(`${label} must be text.`);
  return cell.trim();
}

function price(cell: unknown, label: string) {
  const value = typeof cell === "number" ? String(cell) : text(cell, label);
  if (value && !validPrice(value)) throw Error(`${label} must be positive with up to two decimal places.`);
  return value;
}

type ProductDraft = {
  original?: Family;
  family: Family;
  rows: number[];
  editedVariants: Map<string, number>;
};

export function previewCatalogueExcel(workspace: Workspace, sheet: ExcelRow[], now: string): ExcelPreview {
  const [header, ...rows] = sheet;
  const columns = [fullExcelColumns,packingExcelColumns,excelColumns,mrpExcelColumns,legacyExcelColumns].find(candidate => header?.length===candidate.length && candidate.every((column,index)=>header[index]===column));
  if (!columns) {
    throw Error("Use the Products sheet from the Catalogue Studio Excel template and keep the column headers.");
  }
  if (rows.length > maxWorkbookRows) throw Error("Use a workbook with up to 20,000 variant rows.");

  const categories = new Map(Object.values(workspace.departments).flat().map((name) => [name.toLowerCase(), name]));
  const existingById = new Map(workspace.families.map((family) => [family.id, family]));
  const nameKey = (category: string, name: string) => JSON.stringify([category, name.toLowerCase()]);
  const existingNames = new Set(workspace.families.map((family) => nameKey(family.category, family.name)));
  const drafts = new Map<string, ProductDraft>();
  const issues: string[] = [];
  let rowCount = 0;

  for (const [index, row] of rows.entries()) {
    if (row.every((cell) => cell == null || (typeof cell === "string" && !cell.trim()))) continue;
    const number = index + 2;
    rowCount++;
    try {
      if (row.slice(columns.length).some((cell) => cell != null && cell !== "")) throw Error("Remove values beyond the template columns.");
      const productId = text(row[0], "Product ID");
      const variantId = text(row[1], "Variant ID");
      const name = text(row[2], "Product name");
      const category = categories.get(text(row[3], "Category").toLowerCase());
      const variant = typeof row[4] === "number" ? String(row[4]) : text(row[4], "Variant");
      const unit = units.find((item) => item.toLowerCase() === text(row[5], "Unit").toLowerCase());
      const purchase = price(row[6], "Purchase price");
      const rate = price(row[7], "Selling price");
      const mrp = columns.length >= 9 ? price(row[8], "MRP") : "";
      const brand = columns.length >= 10 ? text(row[9],"Brand") : "";
      const itemsPerPack=columns.length>=packingExcelColumns.length?parsePackingQuantity(row[10],"Items per Pack"):undefined;
      const packsPerCarton=columns.length>=packingExcelColumns.length?parsePackingQuantity(row[11],"Packs per Carton"):undefined;
      const sku = columns === fullExcelColumns ? text(row[12], "SKU (format this cell as Text)") : "";
      if (!name || name.length > 100 || !english(name)) throw Error("Enter a product name in English, up to 100 characters.");
      if (!category) throw Error("Choose an existing category from the Reference sheet.");
      if (variant.length > 100 || !english(variant)) throw Error("Enter the variant in English, up to 100 characters.");
      if (!unit) throw Error("Choose a unit from the Reference sheet.");
      const original = existingById.get(productId);
      if (productId && !original) throw Error("Product ID is unknown. Use the ID from an export or leave both IDs blank for a new product.");
      const previous = original?.variants.find((item) => item.id === variantId);
      if (variantId && !previous) throw Error("Variant ID does not belong to this product.");
      const key = productId || nameKey(category, name);
      if (!original && existingNames.has(key)) throw Error("This product already exists in the category. Use its IDs from an export.");
      const draft = drafts.get(key) ?? {
        original,
        family: original
          ? { ...original, name, category, variants: [...original.variants] }
          : { id: crypto.randomUUID(), name, category, photo: "", gallery: [], collections: [], variants: [] },
        rows: [],
        editedVariants: new Map<string, number>(),
      };
      if (draft.family.name !== name || draft.family.category !== category) throw Error("Rows for the same product must agree on its name and category.");
      if (variantId && draft.editedVariants.has(variantId)) throw Error("This Variant ID appears more than once.");
      const next: Variant = {
        ...(previous ?? { id: crypto.randomUUID(), ready: false, overridePhoto: "", history: [] }),
        variant, unit,
        ...(previous && previous.unit !== unit ? { piecesPerUnit: undefined } : {}),
        ...(previous && (previous.unit !== unit || previous.variant !== variant) ? { ready: false } : {}),
        purchase: purchase || previous?.purchase || "",
        rate: rate || previous?.rate || "",
        ...(mrp ? {mrp} : {}),
        ...(brand ? {brand} : {}),
        ...(sku ? {sku} : {}),
        ...(itemsPerPack!==undefined?{itemsPerPack}:{}),
        ...(packsPerCarton!==undefined?{packsPerCarton}:{}),
        ...(previous && brand && brand !== previous.brand ? {ready:false}:{}),
      };
      if (previous) {
        draft.family.variants[draft.family.variants.findIndex((item) => item.id === previous.id)] = next;
      } else {
        draft.family.variants.push(next);
      }
      draft.rows.push(number);
      draft.editedVariants.set(next.id, number);
      drafts.set(key, draft);
    } catch (error) {
      issues.push(`Row ${number}. ${(error as Error).message}`);
    }
  }

  if (!rowCount) throw Error("The Products sheet does not contain any product rows.");
  const edits = new Map<string, Family>();
  const additions: Family[] = [];
  const products: ExcelPreview["products"] = [];
  const reviewRows: ExcelPreview["reviewRows"] = [];
  const sourceByVariant = new Map<string, number>();
  for (const { family, original, rows: sheetRows, editedVariants } of drafts.values()) {
    const prepared = prepareFamily(family, original, now);
    if ("error" in prepared) {
      const sourceRow = (prepared.variantId && editedVariants.get(prepared.variantId)) || sheetRows[0];
      issues.push(`Row ${sourceRow}. ${prepared.error}`);
      continue;
    }
    const next = prepared.family;
    const originals = new Map(original?.variants.map(item => [item.id, item]));
    if (original) {
      next.variants = next.variants.map(item => {
        const previous = originals.get(item.id);
        if (!previous) return item;
        if (!editedVariants.has(item.id)) return previous;
        return Number(item.purchase) === Number(previous.purchase) ? { ...item, purchase: previous.purchase } : item;
      });
      if (sameValue(next, original)) continue;
      edits.set(next.id, next);
    } else {
      additions.push(next);
    }
    products.push({ name: next.name, isNew: !original });
    const familyChanged = original && (next.name !== original.name || next.category !== original.category);
    for (const item of next.variants) {
      const sourceRow = editedVariants.get(item.id);
      const previous = originals.get(item.id);
      if (sourceRow === undefined || (!familyChanged && previous && sameValue(item, previous))) continue;
      sourceByVariant.set(item.id, sourceRow);
      reviewRows.push({
        sourceRow, product: next.name, category: next.category, brand: item.brand ?? "", size: item.variant,
        unit: item.unit, purchase: item.purchase, rate: item.rate, mrp: item.mrp ?? "",
        ...(item.sku ? { sku: item.sku } : {}),
        ...(item.itemsPerPack !== undefined ? { itemsPerPack: item.itemsPerPack } : {}),
        ...(item.packsPerCarton !== undefined ? { packsPerCarton: item.packsPerCarton } : {}),
        ...(original && !previous ? { isNewSize: true } : {}), isNew: !original,
      });
    }
  }
  const conflict = conflictingSku(workspace.families, [...edits.values(), ...additions]);
  if (conflict) issues.push("Row " + sourceByVariant.get(conflict.variantId) + ". SKU " + conflict.sku + " is already in use.");
  if (reviewRows.length > maxChangedRows) issues.push("Review up to 2,000 changed variant rows per import. Split the edits into smaller batches.");
  reviewRows.sort((left, right) => left.sourceRow - right.sourceRow);
  if (issues.length) {
    const firstIssues = issues.slice(0, 8).join("\n");
    throw Error(issues.length > 8 ? `${firstIssues}\n${issues.length - 8} more issues in this workbook.` : firstIssues);
  }
  return {
    workspace: { ...workspace, families: [...workspace.families.map((family) => edits.get(family.id) ?? family), ...additions] },
    rows: rowCount,
    products, reviewRows,
  };
}
