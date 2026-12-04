import type {Workspace} from "./model";

export function customerProductHistory(workspace:Workspace,customerId:string){
 const current=new Map(workspace.families.flatMap(f=>f.variants.map(v=>[v.id,{name:f.name,variant:v.variant,brand:v.brand,unit:v.unit,ready:v.ready}] as const)));
 const rows=new Map<string,{variantId:string;name:string;variant:string;brand?:string;unit:string;lastQuotedAt:string;quoteCount:number;currentStatus:"Ready"|"Draft"|"Unavailable";currentLabel?:string}>();
 for(const quote of workspace.quoteSnapshots??[]){
  if(quote.customerId!==customerId)continue;
  const counted=new Set<string>();
  for(const line of quote.lines){
   if(counted.has(line.variantId))continue;
   counted.add(line.variantId);
   const old=rows.get(line.variantId);
   if(old&&old.lastQuotedAt>=quote.confirmedAt){old.quoteCount++;continue;}
   const live=current.get(line.variantId);
   rows.set(line.variantId,{variantId:line.variantId,name:line.name,variant:line.variant,brand:line.brand,unit:line.unit,lastQuotedAt:quote.confirmedAt,quoteCount:(old?.quoteCount??0)+1,currentStatus:live?(live.ready?"Ready":"Draft"):"Unavailable",...(live?{currentLabel:[live.name,live.brand,live.variant,live.unit].filter(Boolean).join(" / ")}:{})});
  }
 }
 return [...rows.values()].sort((a,b)=>b.lastQuotedAt.localeCompare(a.lastQuotedAt)||a.name.localeCompare(b.name)||a.variantId.localeCompare(b.variantId));
}
