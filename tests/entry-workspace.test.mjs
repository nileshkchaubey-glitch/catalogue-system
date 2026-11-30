import assert from "node:assert/strict";
import test from "node:test";
import { copyRowSetup } from "../src/features/product-entry/entry.ts";
test("copying entry row setup preserves only brand and unit, never price or size",()=>{
 const source={id:"original",brand:"Synthetic brand",variant:"5 L",unit:"Pack",purchase:"40",rate:"50",mrp:"60"};
 const copy=copyRowSetup(source);
 assert.notEqual(copy.id,source.id);
 assert.deepEqual({...copy,id:"new"},{id:"new",brand:"Synthetic brand",unit:"Pack",variant:"",purchase:"",rate:""});
 assert.equal(copy.mrp,undefined);assert.equal(source.rate,"50");
});
