import assert from "node:assert/strict";
import test from "node:test";
import {createLocalFixture,owners} from "./local-fixture.mjs";
import {launchChromium,waitFor} from "./chromium.mjs";
const el=s=>"document.querySelector("+JSON.stringify(s)+")";
const button=(label,scope="body")=>'[...document.querySelectorAll('+JSON.stringify(scope+" button")+')].find(e=>e.textContent.trim()==='+JSON.stringify(label)+'&&!e.disabled&&e.getClientRects().length)';
const selected=(name)=>el('[aria-label="Select '+name+'"]');
test("shared Grid, Row and Board selection scopes rates by brand and previews whole-product archive",{timeout:70000},async t=>{
 const app=await createLocalFixture(t,{relational:true}),browser=await launchChromium(),owner=owners.desktop;
 t.after(()=>browser.close());
 const initial=app.rows.get(owner.id),doc=structuredClone(initial.document),base=doc.families[0],variant=base.variants[0];
 const family=(id,name,brands)=>({...structuredClone(base),id,name,variants:brands.map((brand,i)=>({...variant,id:id+"-"+i,brand,variant:"250 ml",ready:false,rate:"",history:[]}))});
 doc.families=[family("bulk-a","Synthetic selection alpha",["Brand A","Brand B"]),family("bulk-b","Synthetic selection beta",["Brand B"]),family("bulk-c","Synthetic selection gamma",["Brand A"])];
 for(const mobile of [false,true]){
  app.rows.set(owner.id,{...initial,document:structuredClone(doc)});
  const page=await browser.newPage(app.origin,mobile?{width:390,height:844,mobile:true}:{width:1366,height:900});
  try{
   await page.navigate();await waitFor(()=>page.visible(button("Sign in")),"sign in");await page.focus(el("input[name=email]"));await page.type(owner.email);await page.focus(el("input[name=password]"));await page.type(owner.password);await page.click(button("Sign in"));await waitFor(()=>page.visible(el(".catalogue-card")),"catalogue");
   const before=JSON.stringify(app.rows.get(owner.id).document);
   await page.click(el('[aria-label="Cards view"]'));
   await page.click(selected("Synthetic selection alpha"));
   await waitFor(()=>page.visible(button("Update selected rates (1)")),"grid selected");
   await page.click(el('[aria-label="List view"]'));assert.equal(await page.evaluate(selected("Synthetic selection alpha")+".checked"),true);
   await page.click(button("Board"));await waitFor(()=>page.visible(el(".production-board")),"board");
   assert.equal(await page.evaluate(selected("Synthetic selection alpha")+".checked"),true);
   await page.evaluate("(()=>{const s=document.querySelector('[aria-label=\"Filter by brand\"]');s.value='brand:brand b';s.dispatchEvent(new Event('change',{bubbles:true}))})()");
   await waitFor(()=>page.evaluate("document.querySelectorAll('.production-card').length===2"),"filter results");
   assert.equal(await page.evaluate(selected("Synthetic selection alpha")+".checked"),false);
   await page.click(button("Select filtered"));
   await page.click(button("Update selected rates (2)"));
   await waitFor(()=>page.visible(el("dialog[open]")),"rate grid");
   assert.equal(await page.evaluate("document.querySelectorAll('dialog [aria-label^=\"New rate for\"]').length"),2);
   assert.equal(await page.evaluate("document.querySelector('dialog').innerText.includes('Brand A')"),false);
   await page.key("Escape");await waitFor(async()=>!await page.visible(el("dialog[open]")),"close rates");
   await page.click(el('[aria-label="List view"]'));
   await page.click(button("Archive selected products (2)"));
   await waitFor(()=>page.visible(el(".archive-scope")),"archive preview");
   assert.equal(await page.evaluate("document.querySelector('.archive-scope strong').textContent"),"2 products · 3 variants");
   assert.deepEqual(await page.evaluate("[...document.querySelectorAll('.archive-scope li')].map(x=>x.textContent.split(' — ')[0])"),["Synthetic selection alpha","Synthetic selection beta"]);
   assert.equal(JSON.stringify(app.rows.get(owner.id).document),before);
   await page.click(button("Cancel","dialog"));await waitFor(async()=>!await page.visible(el("dialog[open]")),"cancel archive");
   assert.equal(JSON.stringify(app.rows.get(owner.id).document),before);
   await page.click(button("Archive selected products (2)"));await page.click(button("Archive products","dialog"));
   await waitFor(async()=>!await page.visible(el("dialog[open]")),"archived");
   assert.deepEqual(app.rows.get(owner.id).document.families,[doc.families[2]]);
   await page.click(button("Clear filters"));await waitFor(()=>page.visible(el(".catalogue-card")),"remaining product");
   assert.equal(await page.evaluate(selected("Synthetic selection gamma")+".checked"),false);
   assert.equal(await page.evaluate("document.documentElement.scrollWidth<=innerWidth+1"),true);
   assert.deepEqual(page.errors,[]);assert.deepEqual(page.outside,[]);
  }finally{await page.close()}
 }
});

test("oversized archive previews remain bounded and cannot submit",{timeout:45000},async t=>{
 const app=await createLocalFixture(t,{relational:true}),browser=await launchChromium(),owner=owners.desktop;
 t.after(()=>browser.close());
 const row=app.rows.get(owner.id),base=row.document.families[0];
 row.document.families=Array.from({length:501},(_,i)=>({...structuredClone(base),id:"archive-limit-"+i,name:"Synthetic archive "+String(i).padStart(3,"0"),variants:[{...base.variants[0],id:"archive-limit-v-"+i,ready:false}]}));
 const before=JSON.stringify(row.document);
 const page=await browser.newPage(app.origin,{width:1366,height:900});
 try{
  await page.navigate();await waitFor(()=>page.visible(button("Sign in")),"sign in");
  await page.focus(el("input[name=email]"));await page.type(owner.email);await page.focus(el("input[name=password]"));await page.type(owner.password);
  await page.click(button("Sign in"));await waitFor(()=>page.visible(el(".catalogue-card")),"catalogue");
  await page.click(button("Select filtered"));await page.click(button("Archive selected products (501)"));
  await waitFor(()=>page.visible(el(".archive-scope")),"archive review");
  assert.equal(await page.evaluate("document.querySelector('.archive-scope strong').textContent"),"501 products · 501 variants");
  assert.equal(await page.evaluate("document.querySelectorAll('.archive-scope li').length"),30);
  await page.click(button("Next products","dialog"));
  assert.match(await page.evaluate("document.querySelector('.archive-scope li').textContent"),/Synthetic archive 030/);
  assert.equal(await page.evaluate("document.querySelector('dialog button[type=submit]').disabled"),true);
  assert.equal(await page.evaluate("document.querySelector('dialog [role=alert]').textContent.includes('safe record update limit')"),true);
  await page.click(button("Cancel","dialog"));await waitFor(async()=>!await page.visible(el("dialog[open]")),"cancel");
  assert.equal(JSON.stringify(app.rows.get(owner.id).document),before);
  assert.deepEqual(page.errors,[]);assert.deepEqual(page.outside,[]);
 }finally{await page.close()}
});
