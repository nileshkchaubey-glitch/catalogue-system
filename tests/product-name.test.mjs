import test from "node:test";
import assert from "node:assert/strict";
import {suggestProductName} from "../src/features/product-entry/product-name.ts";
test("suggestions change only the first letter of recognized generic names",()=>{
 for(const [source,expected] of [["paper cup 250 ml","Paper cup 250 ml"],["plastic tray 1 kg AB-20","Plastic tray 1 kg AB-20"],["  tissue paper  ","  Tissue paper  "],["foil container 750 ml net","Foil container 750 ml net"]]){
  assert.equal(suggestProductName(source),expected);
  assert.equal(suggestProductName(expected),null);
 }
 for(const value of ["","ml","kg","xL brand cup","sku-100","paper-25","paper250","PAPER cup","Paper cup","250 ml paper cup","paper/XL","unknownBrand cup"])assert.equal(suggestProductName(value),null,value);
});
test("explicit brand prefixes are protected even when they are generic words",()=>{
 assert.equal(suggestProductName("paper cup 250 ml",["Paper"]),null);
 assert.equal(suggestProductName("paper cup 250 ml",["PAPER CUP"]),null);
 assert.equal(suggestProductName("paper cup 250 ml",["Other Brand"]), "Paper cup 250 ml");
 assert.equal(suggestProductName("plastic tray 2 kg",["plastic tray"]),null);
});
