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
