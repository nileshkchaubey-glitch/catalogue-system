import assert from "node:assert/strict";
import test from "node:test";
import {readAIReview,aiReviewTSV,duplicateRows,categorySuggestions,aiReviewColumns} from "../src/features/product-entry/ai-import-review.ts";
import {previewCataloguePaste} from "../src/features/product-entry/catalogue-paste.ts";
const workspace={schema:3,departments:{Packaging:["Boxes","Plastic containers"]},families:[{name:"Storage box",category:"Boxes",id:"existing",photo:"",gallery:[],collections:[],variants:[{id:"existing-size",variant:"Large",unit:"Box",purchase:"",rate:"",ready:false,overridePhoto:"",history:[]}]}],customers:[],collections:[],quoteDrafts:[],quoteSnapshots:[]};
test("AI organizer preserves unknown fields, suggests existing categories, and excludes explicitly skipped duplicates",()=>{
 const before=JSON.stringify(workspace);
 const rows=readAIReview(["```tsv",aiReviewColumns.join("\t"),["Plastic containers test","","500 ml","","","","",""].join("\t"),["Storage box","Boxes","Large","Box","","","",""].join("\t"),"```"].join("\n"));
 assert.equal(rows[0].cells[1],"");assert.equal(rows[0].cells[3],"");
 assert.deepEqual(categorySuggestions(workspace,rows[0].cells[0]),["Plastic containers"]);
 assert.match(duplicateRows(workspace,rows).get(3),/Existing product/);
 rows[0].cells[1]="Plastic containers";rows[0].cells[3]="Pack";rows[1].include=false;
 const result=previewCataloguePaste(workspace,aiReviewTSV(rows),"2026-12-02T00:00:00Z");
 assert.equal(result.rows,1);assert.equal(result.reviewRows[0].rate,"");assert.equal(result.reviewRows[0].mrp,"");assert.equal(result.workspace.families.at(-1).variants[0].ready,false);
 assert.equal(JSON.stringify(workspace),before);
 assert.throws(()=>readAIReview("wrong header\na\tb"),/exact eight-column/);
 assert.throws(()=>aiReviewTSV(rows.map(r=>({...r,include:false}))),/at least one/);
});
