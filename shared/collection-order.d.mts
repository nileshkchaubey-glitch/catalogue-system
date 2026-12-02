import type {Family,Workspace} from "../src/model";
export function orderedCollectionFamilies(workspace:Workspace,name:string):Family[];
export function validCollectionOrder(workspace:Workspace):boolean;
export function saveCollectionOrder(workspace:Workspace,name:string,ids:string[]):Workspace;
