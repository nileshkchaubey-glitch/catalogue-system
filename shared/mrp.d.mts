import type { Variant, Workspace } from "../src/model";
export function validMrp(variant:Variant):boolean;
export function mrpFields(value:string|undefined,previous:Variant|undefined,at:string):Pick<Variant,"mrp"|"mrpHistory">;
export function validMrpTransition(previous:Variant|undefined,next:Variant):boolean;
export function validWorkspaceMrpTransition(previous:Workspace,next:Workspace):boolean;
export function aboveMrp(rate:string,mrp?:string):boolean;
