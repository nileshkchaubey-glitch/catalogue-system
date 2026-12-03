import type {Workspace} from "../../model.ts";
import {effectiveMedia} from "../../../shared/brands.mjs";
import {validPrice} from "../../../shared/quote-pricing.mjs";

export const maxContextFamilies=100;
export const maxContextVariants=2000;

// Strict allowlist, not a serialized workspace. No customer, notes, price,
// SKU, private media references, credentials, or unpublished collection drafts.
export function createAIContext(workspace:Workspace,revision:string,selectedIds:string[]) {
 if(!/^[A-Za-z0-9-]{1,100}$/.test(revision))throw Error("Load the current workspace before preparing context.");
 if(!Array.isArray(selectedIds)||selectedIds.length>maxContextFamilies||new Set(selectedIds).size!==selectedIds.length)throw Error("Select up to 100 distinct products.");
 const byId=new Map(workspace.families.map(f=>[f.id,f]));
 const selected=selectedIds.map(id=>{
  const family=byId.get(id);
  if(!family)throw Error("A selected product is no longer available. Review your selection.");
  return family;
 });
 if(selected.reduce((n,f)=>n+f.variants.length,0)>maxContextVariants)throw Error("Select no more than 2,000 variants per context.");
 const departmentOf=new Map(Object.entries(workspace.departments).flatMap(([name,categories])=>categories.map(category=>[category,name])));
 return {
  schemaVersion:1,
  kind:"catalogue-ai-context",
  workspaceRevision:revision,
  taxonomyIdentity:"canonical names (existing workspace has no independent taxonomy IDs)",
  departments:(workspace.departmentOrder??Object.keys(workspace.departments)).map(name=>({name,categories:[...workspace.departments[name]]})),
  collections:[...workspace.collections],
  products:selected.map(f=>({
   familyId:f.id,name:f.name,department:departmentOf.get(f.category)??null,category:f.category,
   collections:f.collections.filter(name=>workspace.collections.includes(name)),
   variants:f.variants.map(v=>({
    variantId:v.id,brand:v.brand??null,size:v.variant,unit:v.unit,ready:v.ready===true,
    ...(v.itemsPerPack!==undefined?{itemsPerPack:v.itemsPerPack}:{}),...(v.packsPerCarton!==undefined?{packsPerCarton:v.packsPerCarton}:{}),
    missingFields:[
     ...(!v.variant.trim()?["size"]:[]),
     ...(!validPrice(v.rate)?["selling rate"]:[]),
     ...(!effectiveMedia(f,v).photo?["photo"]:[])
    ]
   }))
  }))
 };
}
