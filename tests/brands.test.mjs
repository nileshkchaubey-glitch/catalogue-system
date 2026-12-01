import assert from "node:assert/strict";
import test from "node:test";
import { validBrand,variantKey,effectiveMedia,validBrandImages,brandNeedsReview,validBrandTransition } from "../shared/brands.mjs";
import { prepareFamily } from "../src/editor.ts";
import { newEntry,parseVariantPaste,prepareNewProduct,duplicateEntry } from "../src/features/product-entry/entry.ts";
import { valid,buyerProducts,handleAPI } from "../server/worker.mjs";
import { buildQuoteSnapshot,validQuoteWorkspace,quoteText } from "../shared/quote-pricing.mjs";
import { buyerProjection } from "../server/buyer-shares.mjs";
import { validPrivateProductivity } from "../shared/extraction-proposal.mjs";
import { recordChanges,applyRecordChanges } from "../shared/workspace-records.mjs";
import { projectProducts,restoreProducts } from "../src/features/catalogue-data/product-projection.ts";
const at="2026-12-01T00:00:00.000Z";
const photo=letter=>"/api/photos/"+letter.repeat(64);
const v={id:"a",brand:"Sample A",variant:"5 L",unit:"Piece",purchase:"50.00",rate:"100.00",ready:true,history:[],overridePhoto:""};
const other={...v,id:"b",brand:"Sample B",rate:"150.00"};
const family={id:"f",name:"Synthetic cleaner",category:"Cleaner",photo:photo("a"),gallery:[photo("b")],collections:[],variants:[v,other],
 brandImages:[{brand:"Sample A",pictures:[photo("c"),photo("d")]}]};
const ws={schema:3,departments:{Samples:["Cleaner"]},families:[family],customers:[{id:"c",name:"Fixture buyer",phone:"12025550123",collection:"Full catalog",consent:true}],collections:[]};
test("brand identity, media precedence and legacy compatibility",()=>{
 assert.ok(valid(ws));assert.ok(validBrand("Sample A"));assert.equal(validBrand("Sample\nA"),false);
 assert.notEqual(variantKey(v),variantKey(other));assert.equal(variantKey(v),variantKey({...v,brand:"sample a",variant:"5 l"}));
 assert.deepEqual(effectiveMedia(family,v),{photo:photo("c"),gallery:[photo("d")],source:"brand"});
 assert.equal(effectiveMedia(family,other).photo,photo("a"));
 assert.equal(effectiveMedia(family,{...v,overridePhoto:photo("e")}).photo,photo("e"));
 assert.equal(validBrandImages({...family,brandImages:[...family.brandImages,{brand:"sample a",pictures:[photo("f")]}]},()=>true),false);
 assert.equal(valid({...ws,families:[{...family,variants:[v,{...other,brand:"sample a"}]}]}),false);
 assert.match(prepareFamily({...family,variants:[v,{...other,brand:"Sample A"}]},family,at).error,/distinct name/);
 assert.deepEqual(restoreProducts(projectProducts(ws,"owner"),"owner"),ws.families);
 const changed={...family,brandImages:[{brand:"Sample A",pictures:[photo("e")]}]};
 assert.equal(brandNeedsReview(family,v,changed,v),true);assert.equal(brandNeedsReview(family,other,changed,other),false);
 assert.equal(validBrandTransition(ws,{...ws,families:[changed]}),false);
 const next={...ws,families:[prepareFamily(changed,family,at).family]};
 assert.equal(next.families[0].variants[0].ready,false);assert.equal(next.families[0].variants[1].ready,true);
 assert.ok(validBrandTransition(ws,next));assert.deepEqual(applyRecordChanges(ws,recordChanges(ws,next)),next);
});
test("entry supports independent branded prices and draft recovery; duplication clears photos and rates",()=>{
 const draft={...newEntry("Cleaner"),name:"New synthetic cleaner",rows:parseVariantPaste("5 L\tPiece\t50\t100\t120\tSample A\n5 L\tPiece\t80\t150\t180\tSample B","Piece"),brandImages:family.brandImages};
 const next=prepareNewProduct(ws,draft,at).families.at(-1);
 assert.deepEqual(next.variants.map(v=>[v.brand,v.rate,v.mrp,v.ready]),[["Sample A","100.00","120.00",false],["Sample B","150.00","180.00",false]]);
 assert.ok(validPrivateProductivity({...ws,entryRecovery:{entry:draft,savedAt:at}}));
 const copy=duplicateEntry(next,true);assert.deepEqual(copy.rows.map(r=>r.brand),["Sample A","Sample B"]);
 assert.equal(copy.brandImages,undefined);assert.ok(copy.rows.every(r=>!r.rate&&!r.mrp));
});
test("brand-aware quotations and buyer projections keep private fields out",()=>{
 const draft={id:"q",customerId:"c",lines:[{variantId:"a",quantity:"1",rateOverride:""},{variantId:"b",quantity:"1",rateOverride:""}]};
 const quote=buildQuoteSnapshot(ws,draft,at);assert.equal(quote.total,"250.00");
 assert.deepEqual(quote.lines.map(l=>l.brand),["Sample A","Sample B"]);
 assert.ok(quoteText(quote).includes("Sample B"));assert.ok(validQuoteWorkspace({...ws,quoteSnapshots:[quote]}));
 const buyer=buyerProducts(ws,"Full catalog");assert.deepEqual(buyer.map(row=>row.brand),["Sample A","Sample B"]);
 assert.equal(buyer[0].photo,photo("c"));assert.ok(buyer.every(row=>!("purchase" in row)&&!("mrp" in row)&&!("rate" in row)));
 const shares=buyerProjection(ws,"Fixture studio",{collection:"Full catalog"}).payload.items;
 assert.deepEqual(shares.map(row=>row.brand),["Sample A","Sample B"]);assert.ok(shares.every(row=>!row.photo&&!row.rate));
 const legacy={...ws,families:[{...family,variants:[{...v,brand:undefined}]}]};
 assert.equal(Object.hasOwn(buildQuoteSnapshot(legacy,{...draft,lines:[draft.lines[0]]},at).lines[0],"brand"),false);
});
test("new brand media references require existing owner-scoped byte verification",async()=>{
 const revision="c0000000-0000-4000-8000-000000000001";let written=false;
 const next={...ws,families:[{...family,variants:[{...v,ready:false},other],brandImages:[{brand:"Sample A",pictures:[photo("e")]}]}]};
 const bucket={relational:true,get:async()=>({active:true,etag:revision,json:async()=>ws}),
 verifyPhoto:async digest=>digest!=="e".repeat(64),saveRecords:async()=>{written=true;return{etag:revision};}};
 const result=await handleAPI(new Request("https://catalogue.test/api/workspace",{method:"PATCH",headers:{Origin:"https://catalogue.test","Content-Type":"application/json","X-Revision":revision},body:JSON.stringify({changes:recordChanges(ws,next)})}),bucket);
 assert.equal(result.status,422);assert.equal(written,false);
});

test("Excel and TSV keep brand identity and prices with legacy formats",async()=>{
 const {excelColumns,mrpExcelColumns,legacyExcelColumns,previewCatalogueExcel,productExcelRows}=await import("../src/catalogue-excel.ts");
 const {previewCataloguePaste}=await import("../src/features/product-entry/catalogue-paste.ts");
 const {previewRateGrid,applyRateGrid}=await import("../src/features/pricing/rate-grid.ts");
 const {catalogueView}=await import("../src/features/catalogue-browser/view.mjs");
 assert.deepEqual(previewCatalogueExcel(ws,productExcelRows(ws,false),at).workspace,ws);
 for(const header of [legacyExcelColumns,mrpExcelColumns]){
  const next=previewCatalogueExcel(ws,[header,["f","a","Synthetic cleaner","Cleaner","5 L","Piece",null,105]],at).workspace;
  assert.equal(next.families[0].variants[0].brand,"Sample A");
 }
 const pasted=previewCataloguePaste(ws,excelColumns.slice(2).join("\t")+"\nNew cleaner\tCleaner\t5 L\tPiece\t10\t20\t30\tSample A\nNew cleaner\tCleaner\t5 L\tPiece\t15\t25\t35\tSample B",at).workspace;
 assert.deepEqual(pasted.families.at(-1).variants.map(v=>v.brand),["Sample A","Sample B"]);
 const preview=previewRateGrid(ws,[{id:"b",purchase:"",rate:"155"}]);
 assert.equal(preview[0].brand,"Sample B");
 const next=applyRateGrid(ws,preview,at);
 assert.equal(next.families[0].variants[0].rate,"100.00");assert.equal(next.families[0].variants[1].rate,"155.00");
 assert.equal(catalogueView(ws,{brand:"brand:sample a",query:"sample b"}).length,0);
 assert.equal(catalogueView(ws,{brand:"brand:sample a",query:"5 l"}).length,1);
});

test("archived branded variants restore privately without changing price or identity",async()=>{
 const {restoreArchivedVariant}=await import("../shared/brands.mjs");
 const old={...v, mrp:"120.00",mrpHistory:[{at,mrp:"120.00"}]};
 const restored=restoreArchivedVariant(old);
 assert.deepEqual(restored,{...old,ready:false});assert.equal(old.ready,true);
 const legacy={...v,brand:undefined};assert.strictEqual(restoreArchivedVariant(legacy),legacy);
 assert.strictEqual(restoreArchivedVariant(restored),restored);
});
