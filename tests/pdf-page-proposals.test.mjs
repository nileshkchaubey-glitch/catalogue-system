import assert from "node:assert/strict";
import test from "node:test";
import {pdfBatchSource,pdfBatchPrompt,mergePdfPageResults} from "../shared/pdf-page-proposals.mjs";
import {validExtractionProposal} from "../shared/extraction-proposal.mjs";
const source=pdfBatchSource("a".repeat(64),"supplier-sheet",3);
const missing={value:null,locator:null},known=value=>({value,locator:"Row 1"});
const product=name=>({name:known(name),category:missing,variants:[{size:known("250 ml"),unit:known("Pack"),purchase:missing,selling:known("6.75")}]});
const result={schemaVersion:1,source,pages:[{page:3,status:"products",products:[product("Tray")]},{page:1,status:"products",products:[product("Tray")]},{page:2,status:"no-products",products:[]}]};
test("PDF page results combine in actual page order, preserve duplicate candidates and unknown prices",()=>{
 const p=mergePdfPageResults(source,result);assert.equal(validExtractionProposal(p),true);assert.equal(p.source.sha256,source.sha256);
 assert.equal(p.products.length,2);assert.equal(p.products[0].name.evidence[0].locator,"Page 1: Row 1");assert.equal(p.products[1].name.evidence[0].locator,"Page 3: Row 1");
 assert.deepEqual(p.products[0].variants[0].purchase,{value:null,evidence:[],confidence:null});
 assert.equal(p.products[0].name.confidence,null);
 assert.ok(pdfBatchPrompt(source,["Trays"]).includes(source.sha256));
});
test("PDF batch rejects missing, duplicate, unreadable, foreign and malformed page results",()=>{
 for(const mutate of [r=>r.pages.pop(),r=>r.pages[0].page=1,r=>r.pages[1].status="unreadable",r=>r.source.sha256="b".repeat(64),r=>r.source.kind="invoice",r=>r.pages[2].products.push(product("Cup")),r=>r.pages[0].products[0].name.locator=null,r=>r.pages[0].products[0].variants[0].selling.value="free",r=>r.pages[0].products[0].variants[0].purchase.locator="Row 1"]){
  const r=structuredClone(result);mutate(r);assert.throws(()=>mergePdfPageResults(source,r));
 }
 assert.throws(()=>pdfBatchSource(source.sha256,source.kind,11));
 const over=structuredClone(result);over.pages[0].products=Array.from({length:40},()=>product("Tray"));assert.throws(()=>mergePdfPageResults(source,over),/limit/);
});
