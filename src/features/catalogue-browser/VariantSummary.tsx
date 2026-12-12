import {useId,useState} from "react";
import {brandKey} from "../../../shared/brands.mjs";
import type {Variant} from "../../model";

const previewLimit=3;
type SavedSize=Pick<Variant,"brand"|"variant"|"itemsPerPack">;

// Administrative summary only. Keep exact saved size text and its brand
// association; do not normalize units or affect product readiness.
export function VariantSummary({name,variants}:{name:string;variants:SavedSize[]}) {
 const [expanded,setExpanded]=useState(false);
 const summaryId=useId();
 const visible=expanded?variants:variants.slice(0,previewLimit);
 const groups=new Map<string,{brand:string;sizes:string[]}>();
 for(const variant of visible){
  const key=brandKey(variant.brand);
  const group=groups.get(key)??{brand:key?variant.brand!:"Unbranded",sizes:[]};
  group.sizes.push(variant.variant+(variant.itemsPerPack!==undefined?" ("+variant.itemsPerPack+" pcs/pack)":""));
  groups.set(key,group);
 }
 const hidden=Math.max(0,variants.length-previewLimit);
 if(!variants.length)return null;
 return <div className="variant-summary" role="group" aria-label={"Saved brands and sizes for "+name}>
  <div id={summaryId} className="variant-summary-groups">
   {[...groups].map(([key,group])=><div key={key} className="variant-summary-group">
    <strong className="variant-summary-brand">{group.brand}</strong>
    <span className="variant-summary-sizes">{group.sizes.join(" · ")}</span>
   </div>)}
  </div>
  {hidden>0&&<button className="link variant-summary-toggle" type="button" aria-expanded={expanded} aria-controls={summaryId} aria-label={expanded?"Show fewer sizes for "+name:"+"+hidden+" more sizes for "+name} onClick={()=>setExpanded(value=>!value)}>{expanded?"Show fewer sizes":"+"+hidden+" more sizes"}</button>}
 </div>;
}
