import assert from "node:assert/strict";
import test from "node:test";
import { packingLine, splitSizePacking, variantExtrasError } from "../shared/packing.mjs";
import { sellingUnits, validUnit } from "../shared/units.mjs";
import { buyerDetails } from "../shared/buyer-projection.mjs";
import { pickableCategories, legacyCategoryHint, firstPickableCategory } from "../src/features/taxonomy/master-labels.ts";

test("one shared unit list with Kg, Litre and Can; old units stay valid", () => {
  for (const u of ["Piece", "Pack", "Box", "Carton", "Roll", "Set", "Kg", "Litre", "Can"]) assert.ok(validUnit(u), u);
  assert.equal(validUnit("Dozen"), false);
  assert.equal(sellingUnits.length, 9);
});

test("splitSizePacking moves trailing packing into fields", () => {
  assert.deepEqual(splitSizePacking({ variant: "450 ml | 100 pcs/pack | 1,500 pcs/carton" }), { next: { variant: "450 ml", itemsPerPack: 100, packsPerCarton: 15 }, notes: [] });
  assert.deepEqual(splitSizePacking({ variant: "9 m | 100 packs/carton" }).next, { variant: "9 m", packsPerCarton: 100 });
  const fix = splitSizePacking({ variant: "250 ml | 100 pcs/pack | 2,000 pcs/carton", itemsPerPack: 100, packsPerCarton: 2000 });
  assert.equal(fix.next.packsPerCarton, 20);
  assert.match(fix.notes[0], /2000 to 20/);
  assert.equal(splitSizePacking({ variant: "4x6" }), null);
  assert.equal(splitSizePacking({ variant: "Small | Blue" }), null);
  assert.match(splitSizePacking({ variant: "1 L | 1,250 pcs/carton" }).notes[0], /could not/);
});

test("packingLine and optional extras", () => {
  assert.equal(packingLine({ itemsPerPack: 100, packsPerCarton: 20 }), "100 pcs/pack · 20 packs/carton (2,000 pcs)");
  assert.equal(packingLine({}), "");
  assert.equal(variantExtrasError({}), "");
  assert.equal(variantExtrasError({ lidIncluded: true, minOrder: 5, minOrderUnit: "Carton", stockStatus: "On order" }), "");
  assert.match(variantExtrasError({ stockStatus: "Maybe" }), /Stock status/);
  assert.match(variantExtrasError({ minOrder: 0 }), /Minimum order/);
  assert.match(variantExtrasError({ minOrderUnit: "Pack" }), /needs a minimum/);
});

test("buyerDetails keeps only buyer-safe fields", () => {
  assert.deepEqual(buyerDetails({ itemsPerPack: 100, packsPerCarton: 20, minOrder: 2, minOrderUnit: "Carton", stockStatus: "In stock", purchase: "5.00", mrp: "9", lidIncluded: true }),
    { itemsPerPack: 100, packsPerCarton: 20, minOrder: 2, minOrderUnit: "Carton", stockStatus: "In stock" });
  assert.deepEqual(buyerDetails({ minOrderUnit: "Pack" }), {});
});

test("legacy categories only for products already in them", () => {
  const d = { "Food Packaging": ["Plastic containers", "Rigid Plastic Containers"], "Disposable Tableware & Catering": ["Areca plates", "Areca Tableware"] };
  assert.deepEqual(pickableCategories(d, "Food Packaging"), ["Rigid Plastic Containers"]);
  assert.deepEqual(pickableCategories(d, "Food Packaging", "Plastic containers"), ["Plastic containers", "Rigid Plastic Containers"]);
  assert.equal(firstPickableCategory(d, "Disposable Tableware & Catering"), "Areca Tableware");
  assert.match(legacyCategoryHint(d, "Areca plates"), /move to Areca Tableware/);
  assert.equal(legacyCategoryHint(d, "Areca Tableware"), "");
});
