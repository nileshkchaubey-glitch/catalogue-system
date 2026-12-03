export type PackingCounts={itemsPerPack?:number;packsPerCarton?:number};
export const packingQuantityLimit:number;
export function validPackingQuantity(value:unknown):boolean;
export function packingQuantityError(value:PackingCounts):string;
export function parsePackingQuantity(value:unknown,label:string):number|undefined;
