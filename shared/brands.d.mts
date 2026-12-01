import type { Family, Variant, Workspace, BrandImages } from "../src/model";
export function brandKey(value?:string):string;
export function validBrand(value:unknown):value is string;
export function variantKey(variant:Pick<Variant,"brand"|"variant">):string;
export function brandPictures(family:{brandImages?:BrandImages[]},brand?:string):string[];
export function effectiveMedia(family:Pick<Family,"photo"|"gallery"|"brandImages">,variant:Pick<Variant,"brand"|"overridePhoto">):{photo:string;gallery:string[];source:"variant"|"brand"|"main"|"none"};
export function validBrandImages(family:Pick<Family,"brandImages">,validPhoto:(value:string)=>boolean):boolean;
export function brandNeedsReview(beforeFamily:Family,before:Variant|undefined,afterFamily:Family,after:Variant):boolean;
export function validBrandTransition(previous:Workspace,next:Workspace):boolean;

export function restoreArchivedVariant(variant:Variant):Variant;
