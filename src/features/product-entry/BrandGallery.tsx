import { useState } from "react";
import { Gallery } from "../../gallery";
import { brandKey, validBrand, brandPictures } from "../../../shared/brands.mjs";
import type { BrandImages } from "../../model";

export function BrandGallery({brands,sets,change,profileId,busy,setBusy,target,preferred}:{
  brands:string[];sets?:BrandImages[];change:(sets:BrandImages[])=>void;
  profileId:string;busy:boolean;setBusy:(busy:boolean)=>void;target?: string;preferred?: string;
}) {
  const unique=new Map<string,string>();
  for(const raw of [...brands,...(sets??[]).map(item=>item.brand)]) {
    const brand=raw.trim();
    if(brand&&validBrand(brand)&&!unique.has(brandKey(brand)))unique.set(brandKey(brand),brand);
  }
  const [selected,select]=useState("");
  const choice=(target ? unique.get(brandKey(target)) : unique.get(selected)||unique.get(brandKey(preferred)))??unique.values().next().value??"";
  if(!choice)return null;
  const pictures=brandPictures({brandImages:sets},choice);
  return <details className="fold brand-gallery" open={target ? true : undefined}><summary>{target ? choice + " photos" : "Brand photo sets"} <small>{target ? pictures.length + " photos" : (sets?.length??0) + " assigned"}</small></summary>
    <p className="muted">Upload a brand's photos once to reuse them across its sizes. Without brand photos, sizes use the main product gallery unless they have a size photo.</p>
    {!target && <label>Brand for photos<select disabled={busy} value={brandKey(choice)} onChange={event=>select(event.target.value)}>
      {[...unique].map(([key,name])=><option key={key} value={key}>{name}</option>)}
    </select></label>}
    <Gallery key={brandKey(choice)} limit={30} title={choice+" gallery"} pictures={pictures} profileId={profileId} busy={busy} setBusy={setBusy}
      change={next=>{
        const others=(sets??[]).filter(item=>brandKey(item.brand)!==brandKey(choice));
        change(next.length?[...others,{brand:choice,pictures:next}]:others);
      }}/>
  </details>;
}
