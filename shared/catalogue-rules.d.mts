import type { Family, Workspace } from "../src/model";
export function validCatalogueRules(workspace: Workspace): boolean;
export function ruleMatches(family: Family, category: string): boolean;
export function applyCatalogueRules(previous: Workspace, next: Workspace): Workspace;
