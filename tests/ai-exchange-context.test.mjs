import test from "node:test";
import assert from "node:assert/strict";
import {createAIContext} from "../src/features/product-entry/ai-exchange-context.ts";
const fixture={
 departments:{Packaging:["Trays"]},departmentOrder:["Packaging"],collections:["Catering"],collectionDrafts:[{name:"DO_NOT_LEAK_DRAFT"}],
 customers:[{name:"DO_NOT_LEAK_CUSTOMER",phone:"DO_NOT_LEAK_PHONE"}],
 quoteSnapshots:[{id:"DO_NOT_LEAK_QUOTE"}],privateNotes:"DO_NOT_LEAK_NOTE",credentials:"DO_NOT_LEAK_SECRET",
 families:[{id:"selected",name:"Synthetic tray",category:"Trays",collections:["Catering"],photo:"/api/photos/DO_NOT_LEAK_MEDIA",gallery:["DO_NOT_LEAK_GALLERY"],variants:[{id:"size-a",brand:"Brand A",variant:"250 ml net",unit:"Pack",ready:false,rate:"",purchase:"91.37",mrp:"92.37",sku:"DO_NOT_LEAK_SKU",history:[{rate:"93.37"}],overridePhoto:""}]},
 {id:"other",name:"DO_NOT_LEAK_OTHER_PRODUCT",category:"Trays",collections:[],photo:"",gallery:[],variants:[]}]
};
test("AI context is an allowlisted, explicitly selected revision-linked projection",()=>{
 const before=JSON.stringify(fixture);
 const result=createAIContext(fixture,"revision-1",["selected"]);
 assert.equal(result.workspaceRevision,"revision-1");
 assert.equal(result.schemaVersion,1);
 assert.deepEqual(result.products,[{familyId:"selected",name:"Synthetic tray",department:"Packaging",category:"Trays",collections:["Catering"],variants:[{variantId:"size-a",brand:"Brand A",size:"250 ml net",unit:"Pack",ready:false,missingFields:["selling rate"]}]}]);
 const json=JSON.stringify(result);
 for(const forbidden of ["DO_NOT_LEAK","91.37","92.37","93.37","purchase","mrp","history","overridePhoto"])assert.equal(json.includes(forbidden),false,forbidden);
 assert.equal(JSON.stringify(fixture),before);
 assert.deepEqual(createAIContext(fixture,"new",[]).products,[]);
 assert.throws(()=>createAIContext(fixture,"revision-1",["missing"]),/no longer available/);
 assert.throws(()=>createAIContext(fixture,"revision-1",["selected","selected"]),/distinct/);
 assert.throws(()=>createAIContext(fixture,"",[]),/Load the current workspace/);
});
test("context selection is bounded without partial silent exports",()=>{
 const many={...fixture,families:Array.from({length:101},(_,i)=>({...fixture.families[0],id:"family-"+i}))};
 assert.throws(()=>createAIContext(many,"r",many.families.map(f=>f.id)),/100 distinct/);
 many.families=many.families.slice(0,100).map(f=>({...f,variants:Array.from({length:21},(_,i)=>({...f.variants[0],id:f.id+"-"+i}))}));
 assert.throws(()=>createAIContext(many,"r",many.families.map(f=>f.id)),/2,000 variants/);
});
