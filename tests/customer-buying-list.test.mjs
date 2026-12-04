import test from "node:test";
import assert from "node:assert/strict";
import {saveBuyingList,validBuyingList,validBuyingListTransition,selectedCataloguePreview,buyingListRows} from "../shared/customer-buying-list.mjs";
import {recordChanges,applyRecordChanges} from "../shared/workspace-records.mjs";
const workspace={schema:3,departments:{Packaging:["Trays"]},collections:[],families:[{id:"f",name:"Tray",category:"Trays",collections:[],photo:"",gallery:[],variants:[{id:"a",variant:"250 ml",brand:"A",unit:"Pack",ready:true,rate:"10.00",purchase:"5.00"},{id:"b",variant:"500 ml",brand:"B",unit:"Pack",ready:false,rate:"",purchase:""}]}],customers:[{id:"c",name:"Customer",phone:"910000000001",collection:"Full catalog",consent:true},{id:"d",name:"Other",phone:"910000000002",collection:"Full catalog",consent:false}]};
test("buying list modifies only its customer record, survives record roundtrip and keeps draft/private fields out of preview",()=>{
 const next=saveBuyingList(workspace,"c",["b","a"]);
 assert.deepEqual(next.customers[0].buyingVariantIds,["b","a"]);assert.equal(next.customers[1],workspace.customers[1]);assert.equal(next.families,workspace.families);
 const changes=recordChanges(workspace,next);assert.deepEqual(changes.map(r=>[r.kind,r.id]),[["customer","c"]]);assert.deepEqual(applyRecordChanges(workspace,changes),next);
 assert.deepEqual(selectedCataloguePreview(next,["b","a"]),{items:[{name:"Tray",category:"Trays",brand:"A",size:"250 ml",unit:"Pack"}],blocked:["b"]});
 assert.equal(buyingListRows(next).length,2);assert.equal(workspace.customers[0].buyingVariantIds,undefined);
});
test("invalid and foreign additions fail, archived references remain reviewable and archived customers cannot change lists",()=>{
 assert.equal(validBuyingList(["a","a"]),false);assert.equal(validBuyingList(["a","?"]),false);
 assert.throws(()=>saveBuyingList(workspace,"c",["foreign"]),/no longer available/);
 const saved=saveBuyingList(workspace,"c",["a"]);
 const archived={...saved,families:[]};assert.equal(validBuyingListTransition(saved,archived),true);assert.deepEqual(selectedCataloguePreview(archived,["a"]).blocked,["a"]);
 assert.deepEqual(saveBuyingList(archived,"c",[]).customers[0].buyingVariantIds,[]);
 const closed={...saved,customers:[{...saved.customers[0],archive:{at:"2026-12-01T00:00:00.000Z",previousConsent:true},consent:false},saved.customers[1]]};
 assert.throws(()=>saveBuyingList(closed,"c",[]),/active customer/);
 assert.equal(validBuyingListTransition(closed,{...closed,customers:[{...closed.customers[0],buyingVariantIds:[]},closed.customers[1]]}),false);
});
