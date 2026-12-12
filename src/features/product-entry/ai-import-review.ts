import {excelColumns} from "../../catalogue-excel.ts";
import type {Workspace} from "../../model.ts";
import {readCataloguePasteCells} from "./catalogue-paste.ts";
import {normalizeProductName as normalized} from "./product-name.ts";
import { sellingUnits } from "../../../shared/units.mjs";

export const aiReviewColumns=excelColumns.slice(2);
export const aiReviewUnits=[...sellingUnits];
export type AIReviewRow={id:number;cells:string[];include:boolean};
export function readAIReview(source:string):AIReviewRow[]{
 const [header,...rows]=readCataloguePasteCells(source);
 if(header.length!==8||!aiReviewColumns.every((col,i)=>header[i]===col))throw Error("Use the exact eight-column AI import header, without product or variant IDs.");
 if(!rows.length||rows.length>2000)throw Error("Use 1 to 2,000 product rows.");
 return rows.map((row,i)=>{
   if(row.length>8||row.length<6)throw Error("Source row "+(i+2)+": keep all eight tab-separated columns.");
   return {id:i+2,cells:Array.from({length:8},(_,n)=>row[n]||""),include:true};
 });
}
export function categorySuggestions(workspace:Workspace,name:string){
 const term=normalized(name);
 if(!term)return [];
 const exact=workspace.families.filter(f=>normalized(f.name)===term).map(f=>f.category);
 // Suggestions only: a category name appearing as a complete phrase in the product name.
 const categories = Object.values(workspace.departments).flat();
 const matches = categories.filter(c => (" " + term + " ").includes(" " + normalized(c) + " "));
 if (/\bpaper bowls?\b/.test(term) && categories.includes("Paper plates and bowls")) matches.unshift("Paper plates and bowls");
 return [...new Set([...exact,...matches])].slice(0,5);
}
export function duplicateRows(workspace:Workspace,rows:AIReviewRow[]){
 const key=(name:string,category:string)=>JSON.stringify([normalized(name),normalized(category)]);
 const existing=new Set(workspace.families.map(f=>key(f.name,f.category)));
 const counts=new Map<string,number>();
 const variantKey=(r:AIReviewRow)=>JSON.stringify([key(r.cells[0],r.cells[1]),normalized(r.cells[2]),normalized(r.cells[7])]);
 for(const row of rows)if(row.include)counts.set(variantKey(row),(counts.get(variantKey(row))||0)+1);
 return new Map(rows.map(row=>[row.id,existing.has(key(row.cells[0],row.cells[1]))?"Existing product — use exported IDs to update":row.include&&(counts.get(variantKey(row))||0)>1?"Repeated product / brand / size in this batch":""]));
}
export function aiReviewTSV(rows:AIReviewRow[]){
 const chosen=rows.filter(r=>r.include);
 if(!chosen.length)throw Error("Select at least one product row.");
 if(chosen.some(r=>r.cells.length!==8||r.cells.some(v=>/[\t\r\n]/.test(v))))throw Error("Keep each field on one line.");
 return [aiReviewColumns,...chosen.map(r=>r.cells)].map(r=>r.join("\t")).join("\n");
}
