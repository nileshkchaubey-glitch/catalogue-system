import type {Family,Workspace} from "../src/model";
export function orderedCollectionFamilies(workspace:Workspace,name:string):Family[];
export function validCollectionOrder(workspace:Workspace):boolean;
export function saveCollectionOrder(workspace:Workspace,name:string,ids:string[]):Workspace;
export function validCollectionDrafts(workspace:Workspace):boolean;
export function collectionCopyName(workspace:Workspace,source:string):string;
export function saveCollectionDraft(workspace:Workspace,name:string,ids:string[],id?:string):Workspace;
export function deleteCollectionDraft(workspace:Workspace,id:string):Workspace;
export function publishCollectionDraft(workspace:Workspace,name:string,ids:string[],id?:string):Workspace;
