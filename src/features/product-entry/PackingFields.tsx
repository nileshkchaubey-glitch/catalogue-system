import {useState} from "react";
import {packingQuantityLimit,validPackingQuantity} from "../../../shared/packing.mjs";
import type {PackingCounts} from "../../../shared/packing.mjs";

export function PackingFields({value,onChange,label,compact=false}:{value:PackingCounts&{unit:string};onChange:(next:Partial<PackingCounts>)=>void;label:string;compact?:boolean}){
 const [open,setOpen]=useState(!compact);
 const summary=(count:number|undefined)=>count===undefined?"Unknown":validPackingQuantity(count)?String(count):"Check value";
 return <section className="packing-fields" aria-label={"Packing quantities for "+label}>
  {compact?<button type="button" className="secondary packing-toggle" aria-expanded={open} onClick={()=>setOpen(v=>!v)}>{open?"Hide packing":"Packing quantities"}{!open&&(value.itemsPerPack!==undefined||value.packsPerCarton!==undefined)?" · "+summary(value.itemsPerPack)+" items/pack · "+summary(value.packsPerCarton)+" packs/carton":""}</button>:<strong>Packing quantities</strong>}
  {open&&<>
   <small>Optional verified counts. Prices remain per {value.unit.toLowerCase()}. Blank means unknown; no automatic conversion.</small>
   <div className="pair">
    {([{key:"itemsPerPack",name:"Items per Pack"},{key:"packsPerCarton",name:"Packs per Carton"}] as const).map(({key,name})=><label key={key}>{name}<input type="number" inputMode="numeric" aria-label={name+" for "+label} aria-invalid={!validPackingQuantity(value[key])||undefined} min={1} max={packingQuantityLimit} step={1} placeholder="Unknown" data-field-state={value[key]===undefined?"optional":validPackingQuantity(value[key])?"filled":"invalid"} value={value[key]??""} onChange={e=>onChange({[key]:e.target.value===""?undefined:Number(e.target.value)})}/></label>)}
   </div>
  </>}
 </section>;
}
