import test from "node:test";
import assert from "node:assert/strict";
import {formatPdfTextEvidence} from "../shared/pdf-text-evidence.mjs";
const sha="a".repeat(64),p=(page,text="",limited=false,unreadable=false)=>({page,text,limited,unreadable});
test("PDF local text evidence preserves page order, checksum and explicit unknown or limited pages",()=>{
 const result=formatPdfTextEvidence(sha,4,[p(4,"",false,true),p(2),p(1,"Synthetic tray"),p(3,"Partial text",true)]);
 assert.ok(result.text.includes(sha));assert.ok(result.text.includes("PAGE 1 / 4 [EMBEDDED TEXT]\nSynthetic tray"));
 assert.ok(result.text.indexOf("PAGE 1 /")<result.text.indexOf("PAGE 2 /"));
 assert.deepEqual(result.warnings,[{page:2,status:"NO EMBEDDED TEXT"},{page:3,status:"LIMITED"},{page:4,status:"UNREADABLE"}]);
 assert.throws(()=>formatPdfTextEvidence(sha,2,[p(1),p(1)]),/duplicate/);
 assert.throws(()=>formatPdfTextEvidence(sha,2,[p(1)]),/coverage/);
 assert.throws(()=>formatPdfTextEvidence(sha,1,[p(1,"a".repeat(12001))]),/Invalid/);
 assert.throws(()=>formatPdfTextEvidence(sha,1,[p(1,"not actually unreadable",false,true)]),/Invalid/);
});
