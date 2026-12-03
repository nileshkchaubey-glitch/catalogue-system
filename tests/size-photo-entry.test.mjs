import test from "node:test";
import assert from "node:assert/strict";
import {newEntry,copyRowSetup,prepareNewProduct,duplicateEntry} from "../src/features/product-entry/entry.ts";
import {validPrivateProductivity} from "../shared/extraction-proposal.mjs";
import {workspaceMediaReferences} from "../shared/workspace-media.mjs";
import {valid,handleAPI,buyerProducts} from "../server/worker.mjs";
import {recordChanges} from "../shared/workspace-records.mjs";
import {effectiveMedia} from "../shared/brands.mjs";
const at="2026-12-03T00:00:00.000Z",ref=x=>"/api/photos/"+x.repeat(64);
const ws={schema:3,departments:{Samples:["Trays"]},collections:[],customers:[],families:[]};
function draft(){
 const entry=newEntry("Trays");entry.name="Synthetic tray";entry.photo=ref("a");
 entry.rows=[{...entry.rows[0],variant:"250 ml",brand:"Sample A",overridePhoto:ref("b")},{...copyRowSetup({...entry.rows[0],brand:"Sample A"}),variant:"500 ml"}];
 entry.brandImages=[{brand:"Sample A",pictures:[ref("c")]}];return entry;
}
test("per-size draft and recovery references preserve owner media precedence and copy safety",()=>{
 const entry=draft(),recovered={...ws,entryRecovery:{entry,savedAt:at}};
 assert.ok(validPrivateProductivity(recovered));assert.ok(valid(recovered));
 assert.deepEqual(workspaceMediaReferences(recovered),[ref("a"),ref("c"),ref("b")]);
 const next=prepareNewProduct(ws,entry,at),f=next.families[0];
 assert.ok(valid(next));assert.equal(f.variants[0].overridePhoto,ref("b"));
 assert.equal(effectiveMedia(f,f.variants[0]).source,"variant");
 assert.equal(effectiveMedia(f,f.variants[1]).photo,ref("c"));
 assert.ok(f.variants.every(v=>!v.ready));
 assert.deepEqual(buyerProducts(next,"Full catalog"),[]);
 assert.equal(copyRowSetup(entry.rows[0]).overridePhoto,undefined);
 assert.ok(duplicateEntry(f,true).rows.every(r=>!r.overridePhoto));
 assert.equal(validPrivateProductivity({...recovered,entryRecovery:{entry:{...entry,rows:[{...entry.rows[0],overridePhoto:"https://example.invalid/private.jpg"}]},savedAt:at}}),false);
});
test("new recovery photo must pass owner-scoped byte verification before saving",async()=>{
 const revision="c0000000-0000-4000-8000-000000000001";
 const next={...ws,entryRecovery:{entry:draft(),savedAt:at}};
 let written=false;const seen=[];
 const bucket={relational:true,get:async()=>({active:true,etag:revision,json:async()=>ws}),verifyPhoto:async digest=>{seen.push(digest);return digest!=="b".repeat(64)},saveRecords:async()=>{written=true;return{etag:revision}}};
 const response=await handleAPI(new Request("https://catalogue.test/api/workspace",{method:"PATCH",headers:{Origin:"https://catalogue.test","Content-Type":"application/json","X-Revision":revision},body:JSON.stringify({changes:recordChanges(ws,next)})}),bucket);
 assert.equal(response.status,422);assert.equal(written,false);assert.ok(seen.includes("b".repeat(64)));
});
