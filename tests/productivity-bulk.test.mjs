import assert from "node:assert/strict";
import test from "node:test";
import { previewRateGrid,applyRateGrid } from "../src/features/pricing/rate-grid.ts";
import { previewCataloguePaste } from "../src/features/product-entry/catalogue-paste.ts";
import { excelColumns } from "../src/catalogue-excel.ts";
const at="2026-11-29T00:00:00.000Z";
const family={id:"f1",name:"Synthetic tray",category:"Trays",photo:"",gallery:[],collections:["Wholesale"],
  variants:[{id:"v1",variant:"Small",unit:"Pack",purchase:"4.25",rate:"5.50",history:[{at:"2026-01-01T00:00:00.000Z",rate:"5.50"}],ready:false,overridePhoto:""},
    {id:"v2",variant:"Large",unit:"Pack",purchase:"",rate:"",history:[],ready:false,overridePhoto:""}]};
const workspace={schema:3,departments:{Packaging:["Trays","Boxes"]},families:[family],collections:["Wholesale"],customers:[],quoteSnapshots:[]};
test("bulk rate preview is exact, preserves blanks and logs selling changes only",()=>{
 const before=JSON.stringify(workspace);
 const preview=previewRateGrid(workspace,[{id:"v1",purchase:"",rate:"6.25"},{id:"v2",purchase:"7.20",rate:""}]);
 assert.equal(preview.length,2);assert.equal(preview[0].beforeRate,"5.50");assert.equal(preview[0].purchase,"4.25");
 const next=applyRateGrid(workspace,preview,at);
 assert.equal(next.families[0].variants[0].rate,"6.25");
 assert.equal(next.families[0].variants[0].history.length,2);
 assert.equal(next.families[0].variants[1].purchase,"7.20");
 assert.deepEqual(next.families[0].variants[1].history,[]);
 assert.strictEqual(next.quoteSnapshots,workspace.quoteSnapshots);
 assert.equal(JSON.stringify(workspace),before);
 assert.deepEqual(previewRateGrid(workspace,[{id:"v1",purchase:"4.25",rate:"5.5"}]),[]);
});
test("rate grid rejects invalid, duplicate, missing and stale changes before writing",()=>{
 assert.throws(()=>previewRateGrid(workspace,[{id:"v1",purchase:"4.251",rate:""}]),/two decimal/);
 assert.throws(()=>previewRateGrid(workspace,[{id:"missing",purchase:"",rate:"7"}]),/no longer exists/);
 const edit={id:"v1",purchase:"",rate:"7"};
 assert.throws(()=>previewRateGrid(workspace,[edit,edit]),/more than once/);
 const preview=previewRateGrid(workspace,[edit]);
 const changed=structuredClone(workspace);changed.families[0].variants[0].rate="6.99";
 assert.throws(()=>applyRateGrid(changed,preview,at),/Rates changed/);
 assert.throws(()=>applyRateGrid(workspace,[{...preview[0],beforeRate:"9"}],at),/Rates changed/);
});
test("six-column paste creates multiple product families and groups variants as private drafts",()=>{
 const source=excelColumns.slice(2).join("\t")+"\n"+
  "New tray\tTrays\tSmall\tPack\t3\t5\nNew tray\tTrays\tLarge\tPack\t4\t6\nNew box\tBoxes\t\tBox\t\t";
 const preview=previewCataloguePaste(workspace,source,at);
 assert.equal(preview.rows,3);assert.equal(preview.products.length,2);
 assert.strictEqual(preview.workspace.families[0],family);
 assert.deepEqual(preview.workspace.families[1].variants.map(v=>v.rate),["5.00","6.00"]);
 assert.ok(preview.workspace.families.slice(1).every(f=>f.variants.every(v=>!v.ready)));
 assert.equal(preview.workspace.families[2].variants[0].purchase,"");
});
test("eight-column paste updates exact IDs without clearing blanks or losing history",()=>{
 const preview=previewCataloguePaste(workspace,excelColumns.join("\t")+"\nf1\tv1\tSynthetic tray\tTrays\tSmall\tPack\t\t7.25",at);
 assert.equal(preview.workspace.families[0].variants[0].purchase,"4.25");
 assert.equal(preview.workspace.families[0].variants[0].rate,"7.25");
 assert.equal(preview.workspace.families[0].variants[0].history.length,2);
 assert.strictEqual(preview.workspace.families[0].variants[1],family.variants[1]);
 assert.throws(()=>previewCataloguePaste(workspace,"Bad\tTrays\tSmall\tPack\t3",at),/expected 6/);
 assert.throws(()=>previewCataloguePaste(workspace,"Synthetic tray\tTrays\tSmall\tPack\t3\t7",at),/already exists/);
});
