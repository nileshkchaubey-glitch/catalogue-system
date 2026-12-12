import {useState} from "react";
import {packingLine,packingQuantityLimit,stockStatuses,validPackingQuantity} from "../../../shared/packing.mjs";
import type {PackingCounts,VariantExtras} from "../../../shared/packing.mjs";
import {sellingUnits} from "../../../shared/units.mjs";

type Value=PackingCounts&VariantExtras&{unit:string};
export function PackingFields({value,onChange,label,compact=false}:{value:Value;onChange:(next:Partial<PackingCounts&VariantExtras>)=>void;label:string;compact?:boolean}){
 const [open,setOpen]=useState(!compact);
 const line=packingLine(value);
 const qty=(key:"itemsPerPack"|"packsPerCarton"|"minOrder",name:string)=><label key={key}>{name}<input type="number" inputMode="numeric" aria-label={name+" for "+label} aria-invalid={!validPackingQuantity(value[key])||undefined} min={1} max={packingQuantityLimit} step={1} placeholder="Unknown" data-field-state={value[key]===undefined?"optional":validPackingQuantity(value[key])?"filled":"invalid"} value={value[key]??""} onChange={e=>onChange({[key]:e.target.value===""?undefined:Number(e.target.value),...(key==="minOrder"&&e.target.value===""?{minOrderUnit:undefined}:{})})}/></label>;
 return <section className="packing-fields" aria-label={"Packing and stock for "+label}>
  {compact?<button type="button" className="secondary packing-toggle" aria-expanded={open} onClick={()=>setOpen(v=>!v)}>{open?"Hide packing and stock":"Packing and stock"}{!open&&line?" · "+line:""}</button>:<strong>Packing and stock</strong>}
  {open&&<>
   <small>Optional verified details. Prices remain per {value.unit.toLowerCase()}. Blank means unknown; no automatic conversion.</small>
   <div className="pair">{qty("itemsPerPack","Items per Pack")}{qty("packsPerCarton","Packs per Carton")}</div>
   {line&&<small className="packing-line">{line}</small>}
   <div className="pair">
    <label>Lid included<select aria-label={"Lid included for "+label} value={value.lidIncluded===undefined?"":value.lidIncluded?"yes":"no"} onChange={e=>onChange({lidIncluded:e.target.value===""?undefined:e.target.value==="yes"})}><option value="">Unknown</option><option value="yes">Yes</option><option value="no">No</option></select></label>
    <label>Stock status<select aria-label={"Stock status for "+label} value={value.stockStatus??""} onChange={e=>onChange({stockStatus:(e.target.value||undefined) as VariantExtras["stockStatus"]})}><option value="">Unknown</option>{stockStatuses.map(s=><option key={s}>{s}</option>)}</select></label>
   </div>
   <div className="pair">{qty("minOrder","Minimum order")}
    <label>Minimum order unit<select aria-label={"Minimum order unit for "+label} disabled={value.minOrder===undefined} value={value.minOrderUnit??""} onChange={e=>onChange({minOrderUnit:e.target.value||undefined})}><option value="">Same as selling unit</option>{sellingUnits.map(u=><option key={u}>{u}</option>)}</select></label>
   </div>
  </>}
 </section>;
}
