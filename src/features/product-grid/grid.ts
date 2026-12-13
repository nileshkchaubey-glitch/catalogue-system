import type { Family, Workspace } from "../../model.ts";
import { productRows, stageRows, type Row } from "../smart-sheet/rows.ts";
import { duplicateProduct } from "../../product-actions.ts";
import { belowCost, cleanPriceInput, validPrice } from "../../pricing.ts";
import { recordChanges } from "../../../shared/workspace-records.mjs";

export type Line = Row & { catalogues: string[]; sku: string; added?: boolean };
export type Edit = Partial<Pick<Line,"name"|"category"|"size"|"rate"|"unit"|"file"|"catalogues">>;
export type Filters = { search:string; department:string; category:string; catalogue:string; status:string };
export const clearFilters: Filters = {search:"",department:"",category:"",catalogue:"",status:""};
export const linesFor = (f: Family): Line[] => productRows(f).map((row,i)=>({
  ...row,catalogues:f.collections,sku:f.variants[i].sku || "",
}));

export function patchLines(lines:Line[], selected:Set<string>, edit:Edit) {
  const products = new Set(lines.filter(r=>selected.has(r.id)).map(r=>r.familyId));
  const shared:Edit = {};
  if (edit.name!==undefined) shared.name=edit.name;
  if (edit.category!==undefined) shared.category=edit.category;
  if (edit.catalogues!==undefined) shared.catalogues=edit.catalogues;
  return lines.map(r=>selected.has(r.id)?{...r,...edit}:products.has(r.familyId) && Object.keys(shared).length?{...r,...shared}:r);
}

export function bulkChange(lines:Line[], selected:Set<string>, category:string, catalogue:string, remove:boolean, rate:string) {
  const products = new Set(lines.filter(r=>selected.has(r.id)).map(r=>r.familyId));
  return lines.map(r=>{
    if (!products.has(r.familyId)) return r;
    const catalogues = !catalogue ? r.catalogues : remove ? r.catalogues.filter(n=>n!==catalogue) : [...new Set([...r.catalogues,catalogue])];
    return {...r, catalogues, category:category||r.category, rate:rate && selected.has(r.id)?rate:r.rate};
  });
}

export function changed(row:Line, old?:Line) {
  return !old || !!row.file || row.name!==old.name || row.category!==old.category ||
    row.size!==old.size || row.rate!==old.rate || row.unit!==old.unit ||
    row.catalogues.length!==old.catalogues.length || row.catalogues.some(n=>!old.catalogues.includes(n));
}

export function filteredLines(lines:Line[], filters:Filters, tree:Workspace["departments"], changes:Set<string>) {
  const {department,category,catalogue,status}=filters;
  const words=filters.search.toLowerCase().trim().split(/\s+/).filter(Boolean);
  return lines.filter(r=>{
    if (department && !tree[department]?.includes(r.category) || category && category!==r.category ||
        catalogue && !r.catalogues.includes(catalogue)) return false;
    if (status==="Missing photo" && (r.file||r.photo) || status==="No catalogue" && r.catalogues.length ||
        status==="Ready" && !r.ready || status==="Draft" && r.ready ||
        status==="Changed" && !changes.has(r.id)) return false;
    if (!words.length) return true;
    const text=[r.name,r.category,r.size,r.brand,r.sku,...r.catalogues].join(" ").toLowerCase();
    return words.every(w=>text.includes(w));
  });
}

// Copies follow the same policy as Duplicate on the product card. Preserve
// product structure without copying the SKU, rates, photos or buyer membership.
export function makeCopies(workspace:Workspace, selected:Set<string>) {
  const copies:Family[]=[];
  for (const f of workspace.families) if (selected.has(f.id))
    copies.push(duplicateProduct(f,[...workspace.families,...copies]));
  return copies;
}

export function prepareGrid(workspace:Workspace, edits:Line[], copies:Family[], stamp:string) {
  const base={...workspace,families:[...workspace.families,...copies]};
  const staged=stageRows(base,edits,stamp);
  const original=new Map(workspace.families.map(f=>[f.id,f]));
  const targets=new Map(edits.map(r=>[r.familyId,r.catalogues]));
  const revised=[...staged.values()].map(f=>({...f,collections:targets.get(f.id)!}));
  const updated=new Map(revised.map(f=>[f.id,f]));
  const families=workspace.families.map(f=>updated.get(f.id)||f);
  const seen=new Set<string>();
  const identity=(f:Family)=>JSON.stringify([f.category,f.name.trim().toLowerCase().replace(/\s+/g," ")]);
  for(const f of families){
    const prior=original.get(f.id)!;
    if(identity(prior)===identity(f)) seen.add(identity(f));
  }
  let reset=0, low=0;
  const affected=new Set<string>();
  for(const f of revised){
    const prior=original.get(f.id);
    if(!prior || identity(prior)!==identity(f)){
      if(seen.has(identity(f))) throw Error(f.name+" already exists in "+f.category+". Choose a different name.");
      seen.add(identity(f));
    }
    if(!prior) families.push(f);
    for(const n of [...(prior?.collections||[]),...f.collections]) affected.add(n);
    const before=new Map(prior?.variants.map(v=>[v.id,v]));
    for(const v of f.variants){
      const previous=before.get(v.id);
      if(previous?.ready && !v.ready) reset++;
      if(previous?.rate!==v.rate && belowCost(v.rate,v.purchase)) low++;
    }
  }
  const next={...workspace,families};
  if(recordChanges(workspace,next).length>1000)throw Error("Too many records in one save. Use a smaller selection.");
  return {next,updated,reset,low,affected:[...affected]};
}

// Paste only the visible part of one price column. Never spill into hidden rows.
export function pasteRates(visible:Line[], start:string, clipboard:string) {
  const cells=clipboard.replace(/\r\n?/g,"\n").replace(/\n$/,"").split("\n");
  const offset=visible.findIndex(r=>r.id===start);
  if(offset<0||cells.length>visible.length-offset)throw Error("Too many rates. Paste only into visible rows on this page.");
  const updates=new Map<string,string>();
  for(const [i,text] of cells.entries()){
    const value=cleanPriceInput(text);
    if(text.includes("\t") || !validPrice(value))throw Error("Paste one column of positive rates without empty cells. Check line "+(i+1)+".");
    updates.set(visible[offset+i].id,value);
  }
  return updates;
}
