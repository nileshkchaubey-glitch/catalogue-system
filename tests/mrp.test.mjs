import test from "node:test";
import assert from "node:assert/strict";
import { mrpFields, validMrp, validMrpTransition, aboveMrp } from "../shared/mrp.mjs";
import { prepareFamily } from "../src/editor.ts";
import { prepareNewProduct, newEntry, parseVariantPaste, duplicateEntry } from "../src/features/product-entry/entry.ts";
import { valid, buyerProducts, handleAPI } from "../server/worker.mjs";
import { validPrivateProductivity } from "../shared/extraction-proposal.mjs";
import { recordChanges, applyRecordChanges } from "../shared/workspace-records.mjs";
import { projectProducts, restoreProducts } from "../src/features/catalogue-data/product-projection.ts";
const at="2026-11-29T09:00:00.000Z", later="2026-11-29T09:10:00.000Z";
const variant={id:"v",variant:"Small",unit:"Piece",purchase:"3.00",rate:"5.00",history:[{at,rate:"5.00"}],overridePhoto:"",ready:true};
const family={id:"f",name:"Synthetic tray",category:"Trays",photo:"/api/photos/"+"a".repeat(64),gallery:[],collections:[],variants:[variant]};
const workspace={schema:3,departments:{Samples:["Trays"]},families:[family],customers:[],collections:[]};
const withMrp={...variant,...mrpFields("8.5",variant,at)};
const saved={...workspace,families:[{...family,variants:[withMrp]}]};
test("optional MRP normalizes and keeps independent append-only history",()=>{
 assert.deepEqual(mrpFields(undefined,variant,at),{});
 assert.deepEqual(mrpFields("",variant,at),{});
 assert.equal(withMrp.mrp,"8.50");
 assert.ok(validMrp(withMrp)); assert.ok(validMrpTransition(variant,withMrp));
 assert.deepEqual(mrpFields("8.5",withMrp,later),{mrp:"8.50",mrpHistory:withMrp.mrpHistory});
 for(const bad of ["0","-1","8.001","1e3","100000000"])assert.throws(()=>mrpFields(bad,variant,at),/positive MRP/);
 const cleared={...withMrp,...mrpFields("",withMrp,later)};
 assert.equal(cleared.mrp,"");assert.equal(cleared.mrpHistory.length,2);assert.ok(validMrpTransition(withMrp,cleared));
 assert.equal(validMrpTransition(withMrp,variant),false);
 assert.equal(validMrpTransition(withMrp,{...withMrp,mrp:"9"}),false);
 assert.equal(validMrpTransition(withMrp,{...withMrp,mrpHistory:[{at:later,mrp:"8.50"}]}),false);
 assert.ok(aboveMrp("9","8.50"));assert.equal(aboveMrp("9",undefined),false);
 assert.ok(valid(saved));assert.equal(valid({...saved,families:[{...family,variants:[{...withMrp,mrp:"0"}]}]}),false);
 assert.deepEqual(buyerProducts(saved,"Full catalog"),buyerProducts(workspace,"Full catalog"));
});
test("entry/editor and recovery retain optional MRP; duplication clears prices",()=>{
 const draft={...newEntry("Trays"),name:"New sample",rows:parseVariantPaste("Small\tPiece\t3\t5\t8.5","Piece")};
 const created=prepareNewProduct(workspace,draft,at).families.at(-1);
 assert.equal(created.variants[0].mrp,"8.50");assert.equal(created.variants[0].ready,false);
 assert.equal(duplicateEntry(created,false).rows[0].mrp,undefined);
 assert.ok(validPrivateProductivity({...workspace,entryRecovery:{entry:draft,savedAt:at}}));
 const edited=prepareFamily({...family,variants:[{...variant,mrp:"9.75"}]},family,at).family;
 assert.equal(edited.variants[0].mrp,"9.75");assert.deepEqual(edited.variants[0].history,variant.history);
 assert.deepEqual(restoreProducts(projectProducts(saved,"owner"),"owner"),saved.families);
});
test("Worker narrow record save validates MRP history and stale revisions",async()=>{
 let value=saved,revision="c0000000-0000-4000-8000-000000000001",writes=0;
 const nextRevision="c0000000-0000-4000-8000-000000000002";
 const bucket={relational:true,rateBasis:async ids=>({revision,items:ids.map(id=>({id,parent:"f",position:0,revision,value:value.families[0].variants[0]}))}),
  saveRecords:async(expected,doc,changes)=>{assert.equal(expected,revision);value=applyRecordChanges(value,changes);writes++;revision=nextRevision;return{etag:revision};}};
 const update={...saved,families:[{...family,variants:[{...withMrp,...mrpFields("9.50",withMrp,later)}]}]};
 const changes=recordChanges(saved,update);
 const request=(changes,rev=revision)=>handleAPI(new Request("https://catalogue.test/api/workspace",{method:"PATCH",headers:{Origin:"https://catalogue.test","Content-Type":"application/json","X-Revision":rev},body:JSON.stringify({intent:"rates",changes})}),bucket);
 const tampered=structuredClone(changes);tampered[0].value.mrpHistory=[];
 assert.equal((await request(tampered)).status,422);assert.equal(writes,0);
 assert.equal((await request(changes)).status,200);assert.equal(writes,1);
 assert.equal(value.families[0].variants[0].mrp,"9.50");
 assert.equal((await request(changes,"c0000000-0000-4000-8000-000000000001")).status,409);
});

test("MRP bulk preview and legacy spreadsheets preserve fields and reject stale changes",async()=>{
 const {previewRateGrid,applyRateGrid}=await import("../src/features/pricing/rate-grid.ts");
 const {excelColumns,legacyExcelColumns,previewCatalogueExcel,productExcelRows}=await import("../src/catalogue-excel.ts");
 const {previewCataloguePaste}=await import("../src/features/product-entry/catalogue-paste.ts");
 const preview=previewRateGrid(saved,[{id:"v",purchase:"",rate:"",mrp:"9.25"}]);
 assert.equal(preview[0].beforeMrp,"8.50");
 const next=applyRateGrid(saved,preview,later);assert.equal(next.families[0].variants[0].mrp,"9.25");
 assert.deepEqual(next.families[0].variants[0].history,variant.history);
 assert.throws(()=>applyRateGrid(next,preview,later),/Rates changed/);
 assert.deepEqual(recordChanges(saved,next).map(row=>row.kind),["variant"]);
 assert.deepEqual(applyRecordChanges(saved,recordChanges(saved,next)),next);
 const rows=productExcelRows(saved,false);
 assert.deepEqual(previewCatalogueExcel(saved,rows,later).workspace,saved);
 const legacy=[legacyExcelColumns,["f","v","Synthetic tray","Trays","Small","Piece",null,6]];
 assert.equal(previewCatalogueExcel(saved,legacy,later).workspace.families[0].variants[0].mrp,"8.50");
 const paste=previewCataloguePaste(saved,excelColumns.join("\t")+"\nf\tv\tSynthetic tray\tTrays\tSmall\tPiece\t\t\t11",later);
 assert.equal(paste.workspace.families[0].variants[0].mrp,"11.00");
 assert.throws(()=>previewCatalogueExcel(saved,[excelColumns,["f","v","Synthetic tray","Trays","Small","Piece",null,null,0]],later),/MRP/);
});

test("MRP history rejects a calendar date that JavaScript would normalize",()=>{
 assert.equal(validMrp({...withMrp,mrpHistory:[{at:"2026-02-30T09:00:00.000Z",mrp:withMrp.mrp}]}),false);
});
