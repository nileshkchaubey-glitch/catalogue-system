import test from "node:test";
import assert from "node:assert/strict";
import {customerProductHistory} from "../src/customer-product-history.ts";
const line=(id,name)=>({variantId:id,name,variant:"250 ml",brand:"Brand A",unit:"Pack"});
const quote=(customerId,confirmedAt,lines)=>({customerId,confirmedAt,lines});
test("customer history groups stable variant IDs, newest historical label and current availability, never other customers or drafts",()=>{
 const workspace={families:[{name:"Renamed tray",variants:[{id:"v1",variant:"300 ml",brand:"Brand B",unit:"Pack",ready:true},{id:"v2",variant:"500 ml",unit:"Pack",ready:false}]}],
 quoteDrafts:[{customerId:"a",lines:[line("draft","Unconfirmed")]}],
 quoteSnapshots:[quote("a","2026-12-04T12:00:00Z",[line("v1","Latest tray"),line("v1","Latest tray"),line("missing","Archived tray")]),quote("b","2026-12-05T12:00:00Z",[line("other","Other customer")]),quote("a","2026-12-01T12:00:00Z",[line("v1","Old tray"),line("v2","Second tray")])]};
 const before=JSON.stringify(workspace);
 const rows=customerProductHistory(workspace,"a");
 assert.equal(rows.length,3);
 const row=rows.find(r=>r.variantId==="v1");
 assert.equal(row.name,"Latest tray");assert.equal(row.quoteCount,2);assert.equal(row.currentStatus,"Ready");assert.equal(row.currentLabel,"Renamed tray / Brand B / 300 ml / Pack");
 assert.equal(rows.find(r=>r.variantId==="missing").currentStatus,"Unavailable");
 assert.equal(rows.find(r=>r.variantId==="v2").currentStatus,"Draft");
 assert.deepEqual(customerProductHistory(workspace,"none"),[]);
 assert.equal(JSON.stringify(workspace),before);
});
