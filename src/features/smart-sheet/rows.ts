import { prepareNewProduct } from "../product-entry/entry.ts";
import { validUnit } from "../../../shared/units.mjs";
import { prepareFamily } from "../../editor.ts";
import { variantsOf, type Family, type Workspace } from "../../model.ts";

export type Row = {
  id: string; familyId: string; name: string; category: string; size: string;
  unit: string; rate: string; photo: string; brand: string; ready: boolean;
  fresh?: boolean; file?: File; hint?: string;
};

export function productRows(f: Family): Row[] {
  return variantsOf(f).map(v => ({
    id: v.id, familyId: f.id, name: f.name, category: f.category, size: v.variant,
    unit: v.unit, rate: v.rate, brand: v.brand || "", photo: v.photo, ready: v.ready,
  }));
}
export function blankRow(category: string): Row {
  return {id: crypto.randomUUID(), familyId: crypto.randomUUID(), name:"", size:"", rate:"",
    unit:"", category, brand:"", ready:false, fresh:true, photo:""};
}
export const key = (value: string) => value.toLowerCase().replace(/[^a-z0-9]+/g, "");

export function suggestPhoto(file: File, library: Row[], categories: string[], fallback: string) {
  const stem = file.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").trim();
  const size = stem.match(/\b\d+(?:\.\d+)?\s*(?:ml|l|litres?|kg|g|mm|cm|oz|pcs)\b/i)?.[0] ?? "";
  const name = /^(?:img|dsc|pxl|image|photo|whatsapp image|screenshot)\s*\d|^\d+$/i.test(stem)
    ? "" : stem.replace(size, "").trim();
  const match = name ? library.filter(r => key(r.name) === key(name) && (!size || key(r.size) === key(size))) : [];
  const words = new Set(name.toLowerCase().split(/\s+/).filter(w => w.length > 2).map(w => w.replace(/s$/, "")));
  const scores = categories.map(category => ({ category, score: category.toLowerCase().split(/\W+/)
    .filter(w => words.has(w.replace(/s$/, ""))).length })).sort((a,b) => b.score - a.score);
  const guess = scores[0]?.score && scores[0].score !== scores[1]?.score ? scores[0].category : "";
  return {name, size, match, category: guess || fallback};
}

// Multiple new sizes with the same category and name form one product.
export function groupNewRows(rows: Row[]) {
  const groups = new Map<string,string>();
  return rows.map(row => {
    if (!row.fresh || !row.name.trim()) return row;
    const identity = JSON.stringify([row.category,row.name.trim().replace(/\s+/g," ").toLowerCase()]);
    const familyId = groups.get(identity) || row.familyId;
    groups.set(identity, familyId);
    return {...row, familyId};
  });
}

export function labelSuggestion(text: string, library: Row[], categories: string[], category: string) {
  const lines=text.split(/\r?\n/).map(l=>l.trim()).filter(Boolean);
  const line=lines.find(l=>/^[a-z][a-z0-9 .&()-]{2,80}$/i.test(l) && !/^(mrp|rs|price|net wt|batch|contact|tel|www)\b/i.test(l));
  if (!line) return;
  const size = text.match(/\b\d+(?:\.\d+)?\s*(?:ml|l|litres?|kg|g|mm|cm|oz|pcs)\b/i)?.[0];
  const name = line + (size && !line.includes(size) ? " "+size : "") + ".jpg";
  return suggestPhoto({name} as File,library,categories,category);
}

// Validate the entire edit set before uploading a single photo. Reuse the editor's
// history, price, brand and size checks. A changed identity/photo needs re-verification.
export function stageRows(workspace: Workspace, rows: Row[], at: string) {
  const byFamily = new Map<string, Row[]>();
  for (const row of rows) {
    if (row.size.trim().length>100 || row.name.trim().length>100) throw Error("Use up to 100 characters for names and sizes.");
    if (!row.category || !row.unit) throw Error("Select a category and unit for " + (row.name || "the new product") + ".");
    const list = byFamily.get(row.familyId) ?? [];
    list.push(row);
    byFamily.set(row.familyId, list);
  }
  const originals = new Map(workspace.families.map(f => [f.id, f]));
  const changes = new Map<string,Family>();
  for (const [id, group] of byFamily) {
    const first = group[0];
    const old = originals.get(id);
    if (!old && !first.fresh) throw Error("A product changed. Reopen the catalogue.");
    if (!old) {
      const draft = { name:first.name, category:first.category, collections:[], photo:"", gallery:[],
        rows:group.map(r=>{
          if (!validUnit(r.unit)) throw Error("Choose a selling unit.");
          return {id:r.id, variant:r.size, unit:r.unit, purchase:"", rate:r.rate};
        }) };
      try { changes.set(id,prepareNewProduct(workspace,draft,at,id).families.at(-1)!); }
      catch(e) { throw Error((first.name || "New product")+" — "+(e instanceof Error?e.message:"Check the new product.")); }
      continue;
    }
    const base = old;
    const input = {...base, name:first.name, category:first.category, variants:base.variants.map(v => {
      const row = group.find(r => r.id === v.id);
      if (!row) return v;
      const reset = row.file || row.name.trim() !== base.name || row.category !== base.category ||
        row.size.trim() !== v.variant || row.unit !== v.unit || (!row.rate.trim() && !v.askForQuote);
      return {...v, variant:row.size, unit:row.unit, rate:row.rate, ready:reset ? false : v.ready};
    })};
    const result = prepareFamily(input, old, at);
    if ("error" in result) throw Error((first.name || "New product") + " — " + result.error);
    changes.set(id, result.family);
  }
  return changes;
}
