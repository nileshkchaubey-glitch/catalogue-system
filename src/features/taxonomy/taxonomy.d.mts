import type { Family, Workspace } from "../../model";
export type TaxonomyKind = "department" | "category" | "collection";
export type TaxonomyCommand = { kind: TaxonomyKind; action: "create" | "rename" | "delete"; current?: string; name?: string; firstCategory?: string; department?: string; replacement?: string };
export type ArchiveReference = Pick<Family,"category"|"collections">;
export type ArchivePage = {items: {id:string;value:ArchiveReference}[];nextCursor:string|null};
export function planTaxonomy(workspace:Workspace, command:TaxonomyCommand, archived?:ArchiveReference[]|null):{next:Workspace;products:number;customers:number;presets:number;draft:boolean;categories:number};
export function taxonomySiblings(workspace:Workspace,kind:TaxonomyKind,current:string):string[];
export function reorderTaxonomy(workspace:Workspace,kind:TaxonomyKind,current:string,offset:-1|1):Workspace;
export function readArchivedFamilies(loadPage:(cursor:string|null)=>Promise<ArchivePage>):Promise<ArchiveReference[]>;
