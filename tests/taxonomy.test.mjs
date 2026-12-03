import assert from "node:assert/strict";
import test from "node:test";
import { planTaxonomy, readArchivedFamilies, reorderTaxonomy } from "../src/features/taxonomy/taxonomy.mjs";
import { applyRecordChanges, recordChanges } from "../shared/workspace-records.mjs";
import { valid } from "../server/worker.mjs";
const sample = () => ({
  schema:3, departments:{Samples:["Trays","Cups"],Other:["Other category"]}, departmentOrder:["Other","Samples"],
  collections:["Restaurant","Retail"], families:[{id:"family",name:"Synthetic tray",category:"Trays",photo:"",gallery:[],collections:["Restaurant","Retail"],
    variants:[{id:"variant",variant:"Small",unit:"Piece",overridePhoto:"",purchase:"3.00",rate:"5.00",history:[{at:"2026-01-01",rate:"5.00"}],ready:false}]}],
  customers:[{id:"customer",name:"Fixture customer",phone:"12025550123",collection:"Restaurant",consent:false}],
  entryPresets:[{category:"Trays",unit:"Piece",sizes:["Small"]}],
  entryRecovery:{savedAt:"2026-01-01",entry:{name:"Synthetic draft",category:"Trays",collections:["Restaurant"],photo:"",gallery:[],rows:[{id:"draft-row",variant:"Small",unit:"Piece",purchase:"",rate:""}]}},
  quoteSnapshots:[{id:"quote",customerId:"customer",customerName:"Fixture customer",customerPhone:"12025550123",confirmedAt:"2026-01-01T00:00:00.000Z",lines:[{variantId:"variant",name:"Synthetic tray",variant:"Small",unit:"Piece",quantity:"1",rate:"5.00",subtotal:"5.00"}],total:"5.00"}]
});
test("taxonomy create and department rename retain order and records",()=>{
  const w=sample();assert.ok(valid(w));
  const created=planTaxonomy(w,{kind:"department",action:"create",name:"New department",firstCategory:"New category"}).next;
  assert.deepEqual(created.departmentOrder,["Other","Samples","New department"]);assert.ok(valid(created));
  const renamed=planTaxonomy(created,{kind:"department",action:"rename",current:"Samples",name:"Packaging"}).next;
  assert.deepEqual(renamed.departmentOrder,["Other","Packaging","New department"]);assert.deepEqual(renamed.families,w.families);assert.ok(valid(renamed));
  assert.throws(()=>planTaxonomy(w,{kind:"category",action:"create",department:"Samples",name:"trays"}),/exists/);
  assert.throws(()=>planTaxonomy(w,{kind:"department",action:"create",name:"__proto__",firstCategory:"A"}),/valid English/);
  assert.throws(()=>planTaxonomy(w,{kind:"collection",action:"create",name:"full CATALOG"}),/valid English/);
});
test("category rename atomically updates product, preset and recovered draft without touching prices or history",()=>{
  const w=sample(), original=structuredClone(w);
  const {next,products,presets,draft}=planTaxonomy(w,{kind:"category",action:"rename",current:"Trays",name:"Trays renamed"},[]);
  assert.equal(products,1);assert.equal(presets,1);assert.equal(draft,true);
  assert.equal(next.families[0].category,"Trays renamed");assert.equal(next.entryPresets[0].category,"Trays renamed");
  assert.equal(next.entryRecovery.entry.category,"Trays renamed");assert.deepEqual(next.families[0].variants,w.families[0].variants);
  assert.deepEqual(next.quoteSnapshots,w.quoteSnapshots);assert.deepEqual(w,original);assert.ok(valid(next));
  assert.deepEqual(applyRecordChanges(w,recordChanges(w,next)),next);
});
test("unsafe deletion and archived dependencies fail closed",()=>{
  const w=sample();
  assert.throws(()=>planTaxonomy(w,{kind:"category",action:"delete",current:"Trays"},[]),/dependencies/);
  assert.throws(()=>planTaxonomy(w,{kind:"department",action:"delete",current:"Samples"},[]),/dependencies/);
  assert.throws(()=>planTaxonomy(w,{kind:"category",action:"delete",current:"Other category"},[]),/one category/);
  assert.throws(()=>planTaxonomy(w,{kind:"category",action:"rename",current:"Cups",name:"Cups new"}),/Verify archived/);
  assert.throws(()=>planTaxonomy(w,{kind:"category",action:"rename",current:"Cups",name:"Cups new"},[{category:"Cups",collections:[]}]),/Archived products/);
  const next=planTaxonomy(w,{kind:"category",action:"delete",current:"Cups"},[]).next;
  assert.deepEqual(next.departments.Samples,["Trays"]);assert.ok(valid(next));
  const noDept=planTaxonomy(w,{kind:"department",action:"delete",current:"Other"},[]).next;
  assert.deepEqual(noDept.departmentOrder,["Samples"]);assert.ok(valid(noDept));
});
test("collection rename and deletion preserve all products and confirmed quotes, require explicit customer replacement",()=>{
  const w=sample();
  const renamed=planTaxonomy(w,{kind:"collection",action:"rename",current:"Restaurant",name:"Food service"},[]).next;
  assert.equal(renamed.customers[0].collection,"Food service");assert.deepEqual(renamed.entryRecovery.entry.collections,["Food service"]);
  assert.deepEqual(renamed.families[0].collections,["Food service","Retail"]);assert.ok(valid(renamed));
  assert.throws(()=>planTaxonomy(w,{kind:"collection",action:"delete",current:"Restaurant"},[]),/replacement/);
  const command={kind:"collection",action:"delete",current:"Restaurant",replacement:"Retail"};
  assert.throws(()=>planTaxonomy(w,command,[{category:"Cups",collections:["Restaurant"]}]),/Archived products/);
  const next=planTaxonomy(w,command,[]).next;
  assert.deepEqual(next.families[0].collections,["Retail"]);assert.deepEqual(next.families[0].variants,w.families[0].variants);
  assert.equal(next.customers[0].collection,"Retail");assert.deepEqual(next.quoteSnapshots,w.quoteSnapshots);
  assert.deepEqual(next.entryRecovery.entry.collections,[]);assert.ok(valid(next));
  assert.deepEqual(applyRecordChanges(w,recordChanges(w,next)),next);
});
test("ordering stays inside each department and changes settings only",()=>{
  const w=sample();
  const next=reorderTaxonomy(reorderTaxonomy(reorderTaxonomy(w,"department","Samples",-1),"category","Trays",1),"collection","Retail",-1);
  assert.deepEqual(next.departmentOrder,["Samples","Other"]);
  assert.deepEqual(next.departments,{Samples:["Cups","Trays"],Other:["Other category"]});
  assert.deepEqual(next.collections,["Retail","Restaurant"]);
  assert.deepEqual(next.families,w.families);
  assert.deepEqual(next.customers,w.customers);
  assert.deepEqual(next.quoteSnapshots,w.quoteSnapshots);
  assert.deepEqual(recordChanges(w,next).map(row=>row.kind),["settings"]);
  assert.ok(valid(next));
  assert.throws(()=>reorderTaxonomy(w,"category","Other category",1),/cannot move/);
  assert.throws(()=>reorderTaxonomy(w,"collection","Restaurant",2),/Invalid/);
});
test("archive pagination checks each page and rejects malformed or unavailable responses",async()=>{
  const v={category:"Trays",collections:["Retail"]};
  const pages=await readArchivedFamilies(async cursor=>cursor?{items:[{id:"b",value:v}],nextCursor:null}:{items:[{id:"a",value:v}],nextCursor:"a"});
  assert.deepEqual(pages,[v,v]);
  await assert.rejects(()=>readArchivedFamilies(async()=>{throw Error("unavailable")}),/unavailable/);
  await assert.rejects(()=>readArchivedFamilies(async()=>({items:[],nextCursor:"a"})),/verify/);
  await assert.rejects(()=>readArchivedFamilies(async()=>({items:[{id:"a",value:v}],nextCursor:"a"})),/verify/);
});
