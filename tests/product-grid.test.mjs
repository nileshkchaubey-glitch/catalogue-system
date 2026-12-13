import test from "node:test";
import assert from "node:assert/strict";
import {linesFor,bulkChange,changed,pasteRates,makeCopies,patchLines,prepareGrid,filteredLines,clearFilters} from "../src/features/product-grid/grid.ts";
const item={name:"Paper Glass",id:"g",category:"Glasses",photo:"/demo",gallery:[],collections:["Tea Shop"],
 variants:["100 ml","150 ml"].map((variant,i)=>({id:"size-"+i,unit:"Piece",variant,rate:"5",purchase:"2",sku:"XL-"+i,ready:true,history:[],overridePhoto:""}))};
const data={schema:3,departments:{Disposable:["Glasses","Cups"]},families:[item],collections:["Tea Shop","Cafe"],customers:[]};
const rows=linesFor(item),one=new Set(["size-0"]);
test("rates affect selected sizes only, memberships and categories cover the family",()=>{
 const edits=bulkChange(rows,one,"Cups","Cafe",false,"1.5");
 const {next,low,reset}=prepareGrid(data,edits,[],"2026-12-13");
 assert.equal(low,1);assert.equal(reset,2);
 const f=next.families[0];
 assert.deepEqual(f.collections,["Tea Shop","Cafe"]);
 assert.equal(f.category,"Cups");
 assert.deepEqual(f.variants.map(v=>v.rate),["1.50","5"]);
 assert.deepEqual(f.variants.map(v=>v.history.length),[1,0]);
 assert.equal(f.variants[0].purchase,"2");
 assert.equal(item.variants[0].rate,"5");
 assert.deepEqual(bulkChange(edits,one,"","Tea Shop",true,"")[1].catalogues,["Cafe"]);
});
test("no implicit overwrites, invalid prices and duplicate sizes rejected",()=>{
 assert.equal(changed(rows[0],rows[0]),false);
 assert.throws(()=>prepareGrid(data,patchLines(rows,one,{size:"150 ml"}),[],"2026-12-13"));
 assert.throws(()=>prepareGrid(data,patchLines(rows,one,{rate:"-3"}),[],"2026-12-13"));
 const photo=prepareGrid(data,patchLines(rows,one,{file:{}}),[],"2026-12-13");
 assert.deepEqual(photo.next.families[0].variants.map(v=>v.ready),[false,true]);
});
test("duplicate once per product, reset private data and retain independent variant identities",()=>{
 const copies=makeCopies(data,new Set(["g"]));
 const next=prepareGrid(data,copies.flatMap(linesFor),copies,"2026-12-13").next;
 assert.equal(next.families.length,2);
 const f=next.families[1];assert.notEqual(f.id,item.id);assert.notEqual(f.name,item.name);
 assert.deepEqual(f.collections,[]);assert.equal(f.photo,"");assert.equal(f.variants.length,2);
 assert.ok(f.variants.every(v=>!v.ready&&!v.sku&&!v.purchase&&!v.rate&&!v.history.length));
 assert.equal(new Set(next.families.flatMap(f=>f.variants.map(v=>v.id))).size,4);
});
test("combined search and filters work across 3000 variants",()=>{
 const many=Array.from({length:1500},(_,i)=>rows.map(r=>({...r,id:i+"-"+r.id,sku:"Code"+i+"X"}))).flat();
 const find=q=>filteredLines(many,{...clearFilters,...q},data.departments,new Set());
 assert.equal(find({search:"code107X 150",category:"Glasses",department:"Disposable",catalogue:"Tea Shop"}).length,1);
 assert.equal(find({status:"Ready"}).length,3000);
 assert.equal(find({status:"Missing photo"}).length,0);
});
test("rate column paste is bounded, ordered and atomic",()=>{
 assert.deepEqual([...pasteRates(rows,"size-0","₹15.50\r\n26\r\n")],[["size-0","15.50"],["size-1","26"]]);
 assert.throws(()=>pasteRates(rows,"size-1","1\n2"),/visible/);
 for(const value of ["1\t2","1\n-2","1\n\n","2\n=1+2"])assert.throws(()=>pasteRates(rows,"size-0",value));
});
