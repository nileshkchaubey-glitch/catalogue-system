import type { Family, Workspace } from "../../model";
export type CatalogueReadiness = "draft" | "partial" | "ready";
export type CatalogueFilters = { query?: string; brand?: string; department?: string; category?: string; collection?: string; readiness?: CatalogueReadiness | ""; issue?: "draft" | "missing-photo" | "review" | ""; sort?: "name-asc" | "name-desc" | "category" };
export function productReadiness(family: Family): CatalogueReadiness;
export function productPhoto(family: Family): string;
export function rateSummary(family: Family, field?: "rate" | "mrp"): {ranges: {unit: string; low: string; high: string}[]; missing: number};
export function catalogueView(workspace: Workspace, filters?: CatalogueFilters): Family[];
export function collectionTiles(workspace: Workspace): {name: string; count: number; ready: number; photo: string}[];
export function hasIssue(family: Family, issue: "draft" | "missing-photo" | "review"): boolean;
