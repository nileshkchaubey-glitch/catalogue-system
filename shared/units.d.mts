export const sellingUnits: readonly ["Piece", "Pack", "Box", "Carton", "Roll", "Set", "Kg", "Litre", "Can"];
export type SellingUnitName = typeof sellingUnits[number];
export const sellingUnitText: string;
export function validUnit(value: unknown): value is SellingUnitName;
