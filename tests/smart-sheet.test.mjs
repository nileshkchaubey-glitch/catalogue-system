import test from "node:test";
import assert from "node:assert/strict";
import { applyCatalogueRules, validCatalogueRules, ruleMatches } from "../shared/catalogue-rules.mjs";
import { recordChanges, applyRecordChanges } from "../shared/workspace-records.mjs";
import { blankRow, groupNewRows, labelSuggestion, productRows, stageRows, suggestPhoto } from "../src/features/smart-sheet/rows.ts";

const variant = {id:"v1", variant:"250 ml", unit:"Pack", overridePhoto:"", history:[], purchase:"3", ready:false, rate:"5"};
const f = {id:"p1", category:"Paper Cups", name:"Paper Cup", gallery:[], photo:"", collections:["Shop"], variants:[variant]};
const rule = {name:"Cafe", category:f.category};
const data = {schema:3, departments:{Food:[f.category]}, collections:["Shop","Cafe"], customers:[], families:[f], catalogueRules:[rule]};
const ready = {...f, photo:"sample", variants:[{...variant, ready:true}]};

test("rules persist through the record transport and only add newly eligible products",()=>{
  assert.equal(validCatalogueRules(data),true);
  for(const rules of [[rule,rule],[null],[{...rule,category:"Other"}],[{...rule,name:"Other"}],[{...rule,price:"1"}]])
    assert.equal(validCatalogueRules({...data,catalogueRules:rules}),false);
  const next=applyCatalogueRules(data,{...data,families:[ready]});
  assert.deepEqual(next.families[0].collections,["Shop","Cafe"]);
  const before={...data}; delete before.catalogueRules;
  assert.deepEqual(applyRecordChanges(before,recordChanges(before,next)),next);
  assert.deepEqual(applyCatalogueRules(next,next),next);
  assert.deepEqual(applyCatalogueRules(next,{...data,families:[ready]}).families[0].collections,["Shop"]);
  assert.equal(ruleMatches(f,f.category),false);
  assert.equal(ruleMatches(ready,"Other"),false);
  assert.deepEqual(applyCatalogueRules(data,{...data,collections:["Shop"]}).catalogueRules,[]);
});
test("filename matching avoids ambiguous sizes and anonymous camera names",()=>{
  const rows=productRows(f);
  const photo=name=>suggestPhoto({name},rows,[f.category,"Cleaning"],"");
  assert.equal(photo("Paper_Cup_250ml.jpg").match[0].id,"v1");
  assert.equal(photo("Paper-Cup-500-ml.png").match.length,0);
  assert.equal(photo("Paper-Cup-500-ml.png").category,f.category);
  assert.equal(photo("IMG_2233.jpg").name,"");
  assert.equal(suggestPhoto({name:"Paper Cup.jpg"},[...rows,...rows],[],"").match.length,2);
});
test("sheet reuses editor validation and history, preserves cost and resets changed media",()=>{
  const row=productRows(ready)[0];
  const staged=change=>stageRows({...data,families:[ready]},[{...row,...change}],"2026-01-01").get(f.id).variants[0];
  assert.equal(staged({rate:"12"}).history.length,1);
  assert.equal(staged({rate:"12"}).purchase,"3");
  assert.equal(staged({file:{}}).ready,false);
  assert.equal(staged({size:"500 ml"}).ready,false);
  assert.throws(()=>staged({rate:"-1"}));
  const fresh={...blankRow(f.category),name:"New cup",unit:"Piece"};
  assert.equal(stageRows(data,[fresh],"2026-01-01").get(fresh.familyId).variants[0].ready,false);
});
test("label suggestions and sizes stay reviewable, never create duplicate master products",()=>{
  const guess=labelSuggestion("Paper Cup\n250 ml\nMRP 80",productRows(f),[f.category],"");
  assert.equal(guess.match[0].id,"v1");
  const row={...blankRow(f.category),name:"Tray",size:"Small",unit:"Pack"};
  const group=groupNewRows([row,{...row,id:"second",familyId:"two",size:"Large"}]);
  assert.equal(stageRows(data,group,"2026-01-01").get(row.familyId).variants.length,2);
  assert.throws(()=>stageRows(data,[{...row,name:f.name}],"2026-01-01"),/already exists/);
  assert.throws(()=>stageRows(data,[group[0],{...group[1],size:"Small"}],"2026-01-01"));
});
