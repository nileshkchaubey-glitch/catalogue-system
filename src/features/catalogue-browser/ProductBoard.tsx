import {useState} from "react";
import {brandKey} from "../../../shared/brands.mjs";
import {ImagePlus,Tags,Check,Package,Pencil} from "lucide-react";
import type {Family,Workspace} from "../../model";
import {variantsOf,money} from "../../model";
import {validPrice} from "../../pricing";
import {CategoryLabel} from "../../ui";
import {productPhoto} from "./view.mjs";

export function boardLane(family:Family) {
  const variants=variantsOf(family);
  if(variants.some(v=>!v.photo))return "photos";
  if(variants.some(v=>!v.rate||!validPrice(v.rate)))return "rates";
  if(!variants.length||variants.some(v=>!v.ready))return "review";
  return "ready";
}
const lanes=[
  {id:"photos",label:"Missing photos",tone:"missing",Icon:ImagePlus},
  {id:"rates",label:"Pending rates",tone:"missing",Icon:Tags},
  {id:"review",label:"Needs review",tone:"pending",Icon:Package},
  {id:"ready",label:"Complete",tone:"success",Icon:Check}
] as const;
export function ProductBoard({families,workspace,brand,edit,rates,bulkRates}:{families:Family[];workspace:Workspace;brand?:string;edit:(f:Family,variantId?:string)=>void;rates:(f:Family)=>void;bulkRates:(ids:string[])=>void}) {
  const [selected,S]=useState<string[]>([]);
  const [limits,L]=useState<Record<string,number>>({});
  const active=families.filter(f=>selected.includes(f.id));
  const matchesBrand=(v:Family["variants"][number])=>!brand||(brand===":unbranded"?!brandKey(v.brand):"brand:"+brandKey(v.brand)===brand);
  const ids=active.flatMap(f=>f.variants.filter(matchesBrand).map(v=>v.id));
  return <section className="production-board" aria-label="Product production board">
    <header className="board-intro"><div><h2>Production board</h2><p>Each product appears in its first unfinished step, based on all its variants. Complete its details to move it automatically. Catalogue completeness is separate from buyer visibility. Bulk rate changes follow the brand filter.</p></div><div className="board-bulk"><button type="button" className="secondary" onClick={()=>S(families.map(f=>f.id))} disabled={!families.length}>Select filtered</button><button type="button" className="secondary" onClick={()=>S([])} disabled={!selected.length}>Clear selection</button><button type="button" className="primary" disabled={!ids.length} onClick={()=>bulkRates(ids)}>Update selected rates ({active.length})</button></div></header>
    <div className="board-lanes">{lanes.map(({id,label,tone,Icon})=>{
      const items=families.filter(f=>boardLane(f)===id),limit=limits[id]||12;
      return <section className="production-lane" key={id} data-tone={items.length?tone:"neutral"} data-empty={!items.length} aria-label={label}><header><Icon size={18}/><h3>{label}</h3><span>{items.length}</span></header><div className="production-lane-items">
      {items.slice(0,limit).map(f=>{
        const variants=variantsOf(f),photo=productPhoto(f),missingPhotos=variants.filter(v=>!v.photo).length,missingRates=variants.filter(v=>!v.rate||!validPrice(v.rate)).length,review=variants.filter(v=>!v.ready).length;
        return <article key={f.id} className="production-card" data-family-id={f.id} data-selected={selected.includes(f.id)}>
          <div className="production-card-top"><label className="board-selection"><input type="checkbox" checked={selected.includes(f.id)} onChange={e=>S(old=>e.target.checked?[...new Set([...old,f.id])]:old.filter(x=>x!==f.id))} aria-label={"Select "+f.name}/></label><button className="production-photo" type="button" aria-label={"Open "+f.name} onClick={()=>edit(f)}>{photo?<img src={photo} alt="" loading="lazy"/>:<ImagePlus size={24}/>}</button><div><strong>{f.name}</strong><CategoryLabel category={f.category} departments={workspace.departments}/><small>{variants.length} {variants.length===1?"variant":"variants"}</small></div></div>
          <div className="production-card-status">{missingPhotos>0&&<span data-tone="missing">{missingPhotos} photo missing</span>}{missingRates>0&&<span data-tone="missing">{missingRates} rate pending</span>}{review>0&&<span data-tone="pending">{review} to review</span>}{id==="ready"&&<span data-tone="success">Complete</span>}</div>
          {variants.length===1&&variants[0].rate&&validPrice(variants[0].rate)&&<small>{money(variants[0].rate)} / {variants[0].unit}</small>}
          <div className="production-card-actions"><button type="button" className="secondary edit-action" aria-label={"Edit "+f.name} onClick={()=>edit(f)}><Pencil size={14}/> Edit</button>{id==="rates"&&variants.some(v=>matchesBrand(v)&&(!v.rate||!validPrice(v.rate)))&&<button type="button" className="secondary" onClick={()=>bulkRates(variants.filter(v=>matchesBrand(v)&&(!v.rate||!validPrice(v.rate))).map(v=>v.id))}>Set rates</button>}{id==="review"&&<button type="button" className="secondary" onClick={()=>edit(f,variants.find(v=>!v.ready)?.id)}>Review</button>}</div>
        </article>
      })}
      {!items.length&&<p className="board-empty">No products in this step.</p>}
      {items.length>limit&&<button type="button" className="secondary" onClick={()=>L(old=>({...old,[id]:limit+12}))}>Show more</button>}
      </div></section>
    })}</div>
  </section>
}
