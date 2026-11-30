import type { Family, Workspace, Variant } from "../../model.ts";

type Scope = { ownerId: string; position: number };
export type FamilyRow = Scope & Pick<Family,"id"|"name"|"category"|"photo"|"brandImages">;
export type VariantRow = Scope & Omit<Variant,"history"> & { familyId: string };
export type GalleryRow = Scope & { familyId: string; photo: string };
export type MembershipRow = Scope & { familyId: string; collection: string };
export type PriceEventRow = Scope & { variantId: string; at: string; rate: string };
export type ProductProjection = {
  ownerId:string; families:FamilyRow[]; variants:VariantRow[];
  gallery:GalleryRow[]; memberships:MembershipRow[]; priceEvents:PriceEventRow[];
};

function require(condition:unknown, message:string):asserts condition {
  if(!condition)throw Error(message);
}
function byPosition<T extends Scope>(rows:T[]):T[] {
  const sorted=[...rows].sort((a,b)=>a.position-b.position);
  require(sorted.every((row,i)=>row.position===i),"Missing or duplicate row position.");
  return sorted;
}
function group<T>(rows:T[], key:(row:T)=>string) {
  const result=new Map<string,T[]>();
  for(const row of rows) {
    const id=key(row);const list=result.get(id);
    if(list)list.push(row);else result.set(id,[row]);
  }
  return result;
}
function canonical(value:unknown):unknown {
  if(Array.isArray(value))return value.map(canonical);
  if(value&&typeof value==="object")return Object.fromEntries(Object.entries(value).sort(([a],[b])=>a<b?-1:a>b?1:0).map(([k,v])=>[k,canonical(v)]));
  return value;
}

// Product-only projection. Taxonomy names are legacy references, not new
// persistent taxonomy IDs. No repository/SQL writes are performed here.
export function projectProducts(workspace:Workspace,ownerId:string):ProductProjection {
  require(ownerId.trim(),"Owner scope is required.");
  const out:ProductProjection={ownerId,families:[],variants:[],gallery:[],memberships:[],priceEvents:[]};
  workspace.families.forEach((f,position)=>{
    out.families.push({ownerId,position,id:f.id,name:f.name,category:f.category,photo:f.photo,...(f.brandImages!==undefined?{brandImages:f.brandImages}:{})});
    f.gallery.forEach((photo,position)=>out.gallery.push({ownerId,position,familyId:f.id,photo}));
    f.collections.forEach((collection,position)=>out.memberships.push({ownerId,position,familyId:f.id,collection}));
    f.variants.forEach((v,position)=>{
      out.variants.push({ownerId,position,familyId:f.id,id:v.id,variant:v.variant,unit:v.unit,purchase:v.purchase,rate:v.rate,ready:v.ready,overridePhoto:v.overridePhoto,...(v.brand!==undefined?{brand:v.brand}:{}),...(v.mrp!==undefined?{mrp:v.mrp,mrpHistory:v.mrpHistory}:{})});
      v.history.forEach(({at,rate},position)=>out.priceEvents.push({ownerId,position,variantId:v.id,at,rate}));
    });
  });
  const restored=restoreProducts(out,ownerId);
  require(JSON.stringify(canonical(restored))===JSON.stringify(canonical(workspace.families)),
    "Product projection would lose or alter source fields.");
  return out;
}

export function restoreProducts(rows:ProductProjection,ownerId:string):Family[] {
  require(ownerId.trim()&&rows.ownerId===ownerId,"Projection owner mismatch.");
  require([rows.families,rows.variants,rows.gallery,rows.memberships,rows.priceEvents]
    .every(group=>group.every(row=>row.ownerId===ownerId)),"Cross-owner row rejected.");
  const families=new Set(rows.families.map(f=>f.id)),variants=new Set(rows.variants.map(v=>v.id));
  require(families.size===rows.families.length&&variants.size===rows.variants.length,"Duplicate record ID.");
  require([...rows.variants,...rows.gallery,...rows.memberships].every(r=>families.has(r.familyId)),"Orphan family reference.");
  require(rows.priceEvents.every(r=>variants.has(r.variantId)),"Orphan price history reference.");
  const children=group(rows.variants,v=>v.familyId),gallery=group(rows.gallery,v=>v.familyId);
  const memberships=group(rows.memberships,v=>v.familyId),history=group(rows.priceEvents,v=>v.variantId);
  return byPosition(rows.families).map(f=>({
    id:f.id,name:f.name,category:f.category,photo:f.photo,...(f.brandImages!==undefined?{brandImages:f.brandImages}:{}),
    gallery:byPosition(gallery.get(f.id)??[]).map(r=>r.photo),
    collections:byPosition(memberships.get(f.id)??[]).map(r=>r.collection),
    variants:byPosition(children.get(f.id)??[]).map(v=>({
      id:v.id,variant:v.variant,unit:v.unit,purchase:v.purchase,rate:v.rate,ready:v.ready,overridePhoto:v.overridePhoto,
      ...(v.brand!==undefined?{brand:v.brand}:{}),
      ...(v.mrp!==undefined?{mrp:v.mrp,mrpHistory:v.mrpHistory}:{}),
      history:byPosition(history.get(v.id)??[]).map(r=>({at:r.at,rate:r.rate})),
    })),
  }));
}
