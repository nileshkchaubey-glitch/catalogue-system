// Independent verified package counts; not conversion factors or price inputs.
export const packingQuantityLimit=999999;
export function validPackingQuantity(value){
 return value===undefined||Number.isInteger(value)&&value>=1&&value<=packingQuantityLimit;
}
export function packingQuantityError(value){
 if(!validPackingQuantity(value.itemsPerPack))return "Items per Pack must be a whole number from 1 to 999999, or blank.";
 if(!validPackingQuantity(value.packsPerCarton))return "Packs per Carton must be a whole number from 1 to 999999, or blank.";
 return "";
}
export function parsePackingQuantity(value,label){
 if(value===undefined||value===null||value==="")return undefined;
 const count=typeof value==="number"?value:typeof value==="string"&&/^[0-9]{1,6}$/.test(value.trim())?Number(value):NaN;
 if(!validPackingQuantity(count))throw Error(label+" must be a whole number from 1 to 999999, or blank.");
 return count;
}

// Optional buyer-facing variant details. Blank (undefined) means unknown.
export const stockStatuses=["In stock","On order","Discontinued"];
export function variantExtrasError(v){
 if(v.lidIncluded!==undefined&&typeof v.lidIncluded!=="boolean")return "Lid included must be Yes, No or blank.";
 if(v.minOrder!==undefined&&!validPackingQuantity(v.minOrder))return "Minimum order must be a whole number from 1 to 999999, or blank.";
 if(v.minOrderUnit!==undefined&&(v.minOrder===undefined||typeof v.minOrderUnit!=="string"||!v.minOrderUnit))return "Minimum order unit needs a minimum order quantity.";
 if(v.askForQuote!==undefined&&typeof v.askForQuote!=="boolean")return "Ask for quote must be on, off or blank.";
 if(v.stockStatus!==undefined&&!stockStatuses.includes(v.stockStatus))return "Stock status must be In stock, On order, Discontinued or blank.";
 return "";
}
const count=n=>n.toLocaleString("en-IN");
// Packing text built from the packing fields, e.g. "100 pcs/pack · 20 packs/carton (2,000 pcs)".
export function packingLine(v){
 const parts=[];
 if(v.itemsPerPack!==undefined)parts.push(count(v.itemsPerPack)+" pcs/pack");
 if(v.packsPerCarton!==undefined)parts.push(count(v.packsPerCarton)+" packs/carton"+(v.itemsPerPack!==undefined?" ("+count(v.itemsPerPack*v.packsPerCarton)+" pcs)":""));
 return parts.join(" · ");
}
// Proposal to move packing written inside the size text into the packing fields.
// Returns null when the size has no trailing packing text.
export function splitSizePacking(v){
 const segments=String(v.variant??"").split("|").map(s=>s.trim());
 if(segments.length<2)return null;
 const size=segments[0];
 let pcsPerPack,packsPerCarton,pcsPerCarton;
 for(const seg of segments.slice(1)){
  const m=/^([0-9][0-9,]*)\s*(pcs|pieces|packs?)\s*\/\s*(pack|carton|ctn)$/i.exec(seg.replace(/\s+/g," "));
  if(!m)return null;
  const n=Number(m[1].replace(/,/g,""));
  if(!Number.isInteger(n)||n<1)return null;
  const per=m[3].toLowerCase()==="pack"?"pack":"carton";
  if(/^pcs|^pieces/i.test(m[2])&&per==="pack")pcsPerPack=n;
  else if(/^pack/i.test(m[2])&&per==="carton")packsPerCarton=n;
  else if(per==="carton")pcsPerCarton=n;
  else return null;
 }
 if(!size)return null;
 const notes=[];
 if(pcsPerCarton!==undefined&&packsPerCarton===undefined){
  const pack=pcsPerPack??v.itemsPerPack;
  if(pack&&pcsPerCarton%pack===0)packsPerCarton=pcsPerCarton/pack;
  else notes.push(count(pcsPerCarton)+" pcs/carton could not be turned into packs/carton");
 }
 const next={variant:size};
 if(pcsPerPack!==undefined){if(v.itemsPerPack!==undefined&&v.itemsPerPack!==pcsPerPack)notes.push("Items per Pack changes from "+v.itemsPerPack+" to "+pcsPerPack);next.itemsPerPack=pcsPerPack;}
 if(packsPerCarton!==undefined){if(v.packsPerCarton!==undefined&&v.packsPerCarton!==packsPerCarton)notes.push("Packs per Carton changes from "+v.packsPerCarton+" to "+packsPerCarton);next.packsPerCarton=packsPerCarton;}
 return {next,notes};
}
