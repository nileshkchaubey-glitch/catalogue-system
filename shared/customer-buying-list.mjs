import {isCustomerArchived} from "./customer-archive.mjs";
export const maxBuyingListItems=1000;
export function validBuyingList(ids){
 return ids===undefined || (Array.isArray(ids)&&ids.length<=maxBuyingListItems&&ids.every(id=>typeof id==="string"&&/^[A-Za-z0-9-]{1,64}$/.test(id))&&new Set(ids).size===ids.length);
}
export function validBuyingListTransition(previous,next){
 const active=new Set(next.families.flatMap(f=>f.variants.map(v=>v.id)));
 const prior=new Map(previous.customers.map(c=>[c.id,c]));
 return next.customers.every(c=>{
  if(!validBuyingList(c.buyingVariantIds))return false;
  const old=prior.get(c.id), before=old?.buyingVariantIds??[], after=c.buyingVariantIds??[];
  if((isCustomerArchived(old)||isCustomerArchived(c))&&(before.length!==after.length||before.some((id,i)=>id!==after[i])))return false;
  const known=new Set(before);
  return after.every(id=>known.has(id)||active.has(id));
 });
}
export function saveBuyingList(workspace,customerId,ids){
 const customer=workspace.customers.find(c=>c.id===customerId);
 if(!customer||isCustomerArchived(customer))throw Error("Choose an active customer.");
 if(!Array.isArray(ids)||!validBuyingList(ids))throw Error("Choose up to 1,000 distinct variants.");
 const next={...workspace,customers:workspace.customers.map(c=>c.id===customerId?{...c,buyingVariantIds:[...ids]}:c)};
 if(!validBuyingListTransition(workspace,next))throw Error("A selected variant is no longer available. Review the list.");
 return next;
}
export function buyingListRows(workspace){
 return workspace.families.flatMap(f=>f.variants.map(v=>({id:v.id,name:f.name,category:f.category,brand:v.brand??"",size:v.variant,unit:v.unit,sku:v.sku??"",ready:v.ready===true})));
}
export function selectedCataloguePreview(workspace,ids){
 if(!Array.isArray(ids)||!validBuyingList(ids))throw Error("Review the selected variants.");
 const byId=new Map(buyingListRows(workspace).map(row=>[row.id,row]));
 return {items:ids.flatMap(id=>{
  const row=byId.get(id);
  return row?.ready?[{name:row.name,category:row.category,brand:row.brand,size:row.size,unit:row.unit}]:[];
 }),blocked:ids.filter(id=>!byId.get(id)?.ready)};
}
