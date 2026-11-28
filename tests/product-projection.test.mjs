import assert from "node:assert/strict";
import test from "node:test";
import { projectProducts,restoreProducts } from "../src/features/catalogue-data/product-projection.ts";
const media="/api/photos/"+"a".repeat(64);
const family={id:"family-a",name:"Synthetic tray",category:"Trays",photo:media,
 gallery:[media,"/api/photos/"+"b".repeat(64)],collections:["Wholesale","Restaurant"],
 variants:[{id:"variant-a",variant:"Large",unit:"Pack",purchase:"03.00",rate:"6.50",ready:true,overridePhoto:"",
 history:[{at:"2026-01-01",rate:"5.50"},{at:"2026-01-02",rate:""},{at:"2026-01-03",rate:"6.50"}]},
 {id:"variant-b",variant:"Small",unit:"Piece",purchase:"",rate:"",ready:false,overridePhoto:media,history:[]}]};
const ws={schema:3,departments:{Packaging:["Trays"]},families:[family],customers:[],collections:["Wholesale","Restaurant"],quoteSnapshots:[]};
test("relational product projection retains exact IDs, price strings, media and all order",()=>{
 const before=JSON.stringify(ws), rows=projectProducts(ws,"synthetic-owner");
 assert.equal(rows.families.length,1);assert.equal(rows.variants.length,2);assert.equal(rows.priceEvents.length,3);
 assert.equal(rows.variants[0].purchase,"03.00");
 for(const name of ["variants","gallery","memberships","priceEvents"])rows[name].reverse();
 assert.deepEqual(restoreProducts(rows,"synthetic-owner"),ws.families);
 assert.equal(JSON.stringify(ws),before);
});
test("projection refuses cross-owner, orphan, duplicate positions and unknown lossy fields",()=>{
 const rows=projectProducts(ws,"synthetic-owner");
 assert.throws(()=>restoreProducts(rows,"other-owner"),/owner mismatch/);
 const bad=structuredClone(rows);bad.variants[0].ownerId="other-owner";
 assert.throws(()=>restoreProducts(bad,"synthetic-owner"),/Cross-owner/);
 const orphan=structuredClone(rows);orphan.priceEvents[0].variantId="missing";
 assert.throws(()=>restoreProducts(orphan,"synthetic-owner"),/Orphan/);
 const duplicate=structuredClone(rows);duplicate.gallery[1].position=0;
 assert.throws(()=>restoreProducts(duplicate,"synthetic-owner"),/position/);
 const extra=structuredClone(ws);extra.families[0].unknownField="do not drop";
 assert.throws(()=>projectProducts(extra,"synthetic-owner"),/lose or alter/);
});
