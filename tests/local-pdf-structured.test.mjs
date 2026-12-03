import test from "node:test";
import assert from "node:assert/strict";
import {parseLocalPdfProducts} from "../shared/local-pdf-structured.mjs";
import {formatPdfTextEvidence} from "../shared/pdf-text-evidence.mjs";
const source={sha256:"a".repeat(64),kind:"supplier-sheet",pageCount:2};
const p=(page,text,ocr=false)=>({page,text,ocr,limited:false,unreadable:false});
test("explicit labeled products retain original identity, page and line evidence and null unknown rates",()=>{
 const pages=[p(2,"Product: Sample cup\nSize: 100 ml\nUnit: pack\nSelling Price: 6.25",true),p(1,"Product: Sample tray\nSize: 250 ml\nCategory: Trays")];
 const proposal=parseLocalPdfProducts(source,pages,["Trays"]);
 assert.equal(proposal.source.sha256,source.sha256);
 assert.equal(proposal.products[0].name.value,"Sample tray");
 assert.equal(proposal.products[0].variants[0].purchase.value,null);
 assert.equal(proposal.products[0].variants[0].selling.value,null);
 assert.equal(proposal.products[1].variants[0].selling.value,"6.25");
 assert.match(proposal.products[1].name.evidence[0].locator,/Page 2: Line 1 .*OCR candidate/);
 assert.match(formatPdfTextEvidence(source.sha256,2,pages).text,/\[OCR CANDIDATE\]/);
});
test("ambiguous layouts, duplicate fields, missing pages, uncertain category, and invalid rates fail closed",()=>{
 const good=p(1,"Product: Tray");
 for(const bad of [p(2,"Tray 6.25"),p(2,"Product: Tray Size: 250 ml"),p(2,"Product: Cup\nSize: 100 ml\nSize: 200 ml"),p(2,"Product: Cup\nSelling Price: Rs 5"),p(2,"Product: Cup\nCategory: Not in list"),p(2,""),{...p(2,"Product: Cup"),limited:true},p(1,"Product: Duplicate")])assert.throws(()=>parseLocalPdfProducts(source,[good,bad],["Trays"]));
 assert.throws(()=>parseLocalPdfProducts(source,[good],[]));
});
