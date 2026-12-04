import type {Workspace} from "../src/model";
export const maxBuyingListItems:number;
export function validBuyingList(ids:unknown):boolean;
export function validBuyingListTransition(previous:Workspace,next:Workspace):boolean;
export function saveBuyingList(workspace:Workspace,customerId:string,ids:string[]):Workspace;
export type BuyingRow={id:string;name:string;category:string;brand:string;size:string;unit:string;sku:string;ready:boolean};
export function buyingListRows(workspace:Workspace):BuyingRow[];
export function selectedCataloguePreview(workspace:Workspace,ids:string[]):{items:Omit<BuyingRow,"id"|"sku"|"ready">[];blocked:string[]};
