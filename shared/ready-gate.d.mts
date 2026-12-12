import type { Family, Variant } from "../src/model";
export const photoTypes: readonly ["Real product", "Stock or illustration", "AI sample"];
export type PhotoType = typeof photoTypes[number];
export function photoType(family: Pick<Family, "photoTypes">, ref: string): PhotoType | undefined;
export function buyerPhoto(family: Family, variant: Variant): { photo: string; gallery: string[] };
export function readyMissing(family: Family, variant: Variant): string[];
export function needsReadyReview(family: Family, variant: Variant): boolean;
export function validPhotoTypeMap(map: unknown): boolean;
