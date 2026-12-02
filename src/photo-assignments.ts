import type {Family, Workspace} from "./model";
import {brandKey, brandNeedsReview} from "../shared/brands.mjs";

export type PhotoTarget={familyId:string; scope:"family"|"brand"|"variant"; key:string};
export type PhotoAssignment={target:PhotoTarget; photos:string[]};
export const targetId=(target:PhotoTarget)=>JSON.stringify([target.familyId,target.scope,target.key]);
export function targetLabel(family:Family,target:PhotoTarget) {
  if(target.scope==="family")return family.name+" — shared gallery";
  if(target.scope==="brand")return family.name+" — "+(family.variants.find(v=>brandKey(v.brand)===target.key)?.brand||"Missing brand");
  const v=family.variants.find(v=>v.id===target.key);
  return family.name+" — "+([v?.brand,v?.variant||v?.unit].filter(Boolean).join(" / ")||"Missing variant");
}
export function applyPhotoAssignments(workspace:Workspace,assignments:PhotoAssignment[]):Workspace {
  const originals=new Map(workspace.families.map(f=>[f.id,f]));
  const changes=new Map<string,Family>();
  for(const {target,photos} of assignments){
    const original=originals.get(target.familyId);
    if(!original)throw Error("A selected product no longer exists.");
    if(!photos.length||photos.some(p=>!/^\/api\/photos\/[a-f0-9]{64}$/.test(p)))throw Error("Choose valid private product images.");
    const family=changes.get(original.id)||original;
    let next:Family;
    if(target.scope==="family"){
      const photo=family.photo||photos[0];
      const gallery=[...new Set([...family.gallery,...photos])].filter(p=>p!==photo);
      if(gallery.length>30)throw Error("A shared gallery supports up to 30 additional images.");
      next={...family,photo,gallery};
    }else if(target.scope==="brand"){
      const brand=family.variants.find(v=>brandKey(v.brand)===target.key)?.brand;
      if(!brand)throw Error("The selected brand no longer exists.");
      const existing=family.brandImages||[];
      const pictures=[...new Set([...(existing.find(b=>brandKey(b.brand)===target.key)?.pictures||[]),...photos])];
      if(pictures.length>30)throw Error("A brand gallery supports up to 30 images.");
      next={...family,brandImages:[...existing.filter(b=>brandKey(b.brand)!==target.key),{brand,pictures}]};
    }else{
      if(photos.length!==1)throw Error("Choose one image for a specific variant.");
      if(!family.variants.some(v=>v.id===target.key))throw Error("The selected variant no longer exists.");
      next={...family,variants:family.variants.map(v=>v.id===target.key?{...v,overridePhoto:photos[0]}:v)};
    }
    changes.set(family.id,next);
  }
  return {...workspace,families:workspace.families.map(original=>{
    const next=changes.get(original.id);
    if(!next)return original;
    return {...next,variants:next.variants.map(v=>brandNeedsReview(original,original.variants.find(p=>p.id===v.id),next,v)?{...v,ready:false}:v)};
  })};
}
