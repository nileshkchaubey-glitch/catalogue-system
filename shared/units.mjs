// One list of selling units for the app, imports, AI proposals, quotes and the server validator.
export const sellingUnits = ["Piece", "Pack", "Box", "Carton", "Roll", "Set", "Kg", "Litre", "Can"];
export const sellingUnitText = sellingUnits.join(", ");
export function validUnit(value) { return sellingUnits.includes(value); }
