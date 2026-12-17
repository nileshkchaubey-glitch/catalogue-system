import assert from "node:assert/strict";
import test from "node:test";
import {join} from "node:path";
import {createLocalFixture,owners} from "./local-fixture.mjs";
import {launchChromium,waitFor} from "./chromium.mjs";
const button=(label,scope="body")=>'[...document.querySelectorAll('+JSON.stringify(scope+" button")+')].find(e=>e.textContent.trim()==='+JSON.stringify(label)+'&&!e.disabled&&e.getClientRects().length)';
const el=s=>"document.querySelector("+JSON.stringify(s)+")";
test("visual board stages, rate save, selection and quick editor on desktop and mobile", {timeout:60000},async t=>{
 const app=await createLocalFixture(t,{relational:true}),browser=await launchChromium(),owner=owners.desktop;
 t.after(()=>browser.close());
 const row=app.rows.get(owner.id),base=structuredClone(row.document.families[0]);
 for(const mobile of [false,true]){
  const fixtures=[
    {name:"Board missing photo",id:"board-photo",photo:"",rate:"",ready:false},
    {name:"Board pending rate",id:"board-rate",photo:base.photo,rate:"",ready:false},
    {name:"Board review",id:"board-review",photo:base.photo,rate:"11.00",ready:false}
  ].map(({name,id,photo,rate,ready})=>({...structuredClone(base),id,name,photo,variants:[{...base.variants[0],id:id+"-v",rate,ready,history:[]}]}));
  const current=app.rows.get(owner.id);
  const branded={...structuredClone(base),variants:[{...base.variants[0],brand:"Brand A",ready:false},{...base.variants[0],id:"board-brand-b",brand:"Brand B",rate:"12.00",history:[{at:"2026-01-01",rate:"12.00"}]}]};
  current.document.families=[branded,...fixtures];
  const page=await browser.newPage(app.origin,mobile?{width:390,height:844,mobile:true}:{width:1366,height:900});
  try{
   await page.navigate();await waitFor(()=>page.visible(button("Sign in")),"sign in");
   await page.focus(el("input[name=email]"));await page.type(owner.email);await page.focus(el("input[name=password]"));await page.type(owner.password);
   await page.click(button("Sign in"));await waitFor(()=>page.visible(button("New product",".heading-actions")),"products");
   await page.click(button("Dashboard",".rail"));await waitFor(()=>page.visible(button("Visual product board")),"dashboard board action");
   await page.click(button("Visual product board"));await waitFor(()=>page.visible(el(".production-board")),"board");
   const count=()=>page.evaluate("[...document.querySelectorAll('.production-lane')].map(e=>e.querySelectorAll('.production-card').length)");
   assert.deepEqual(await count(),[1,1,2,0]);
   assert.equal(await page.evaluate("document.documentElement.scrollWidth<=innerWidth"),true);
   await page.evaluate("document.querySelector('.production-board').scrollIntoView({block:'start',behavior:'instant'})");
   if(process.env.CATALOGUE_SCREENSHOT_DIR) await page.screenshot(join(process.env.CATALOGUE_SCREENSHOT_DIR,"product-board-"+(mobile?"mobile":"desktop")+".png"));
   await page.click(el('[aria-label="Edit Board missing photo"]'));await waitFor(()=>page.visible(el("dialog.smart-edit-drawer[open]")),"side editor");
   assert.equal(await page.evaluate("document.querySelector('dialog').scrollWidth<=document.querySelector('dialog').clientWidth+2"),true);
   assert.equal(await page.evaluate("(()=>{const b=[...document.querySelectorAll('dialog button')].find(x=>x.textContent.trim()==='Save product');const r=b.getBoundingClientRect();return r.bottom<=innerHeight&&r.top>=0&&document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)?.closest('button')===b})()"),true);
   if(process.env.CATALOGUE_SCREENSHOT_DIR) await page.screenshot(join(process.env.CATALOGUE_SCREENSHOT_DIR,"quick-edit-"+(mobile?"mobile":"desktop")+".png"));
   const nameInput=el('dialog input[placeholder="Enter product name"]');
   await page.focus(nameInput);await page.evaluate(nameInput+".select()");await page.type("Board edited photo");
   await page.click(button("Save product","dialog"));await page.click(button("Confirm", "dialog[data-confirm]"));await waitFor(async()=>!await page.visible(el("dialog[open]")),"editor saved");
   assert.equal(app.rows.get(owner.id).document.families.find(f=>f.id==="board-photo").name,"Board edited photo");
   await page.click(button("Set rates",".production-card[data-family-id=board-rate]"));
   await page.focus(el('[aria-label^="New rate for Board pending rate"]'));await page.type("7.25");
   await page.click(button("Review rates","dialog"));await page.click(button("Confirm rates","dialog"));await waitFor(async()=>!await page.visible(el("dialog[open]")),"saved",10000);
   assert.equal(app.rows.get(owner.id).document.families.find(f=>f.id==="board-rate").variants[0].rate,"7.25");
   assert.deepEqual(await count(),[1,0,3,0]);
   assert.equal(app.rows.get(owner.id).document.families.find(f=>f.id==="board-rate").variants[0].ready,false);
   await page.click(el('[aria-label="Select Board pending rate"]'));await waitFor(()=>page.visible(button("Update selected rates (1)")),"selected");
   await page.click(button("Update selected rates (1)"));await waitFor(()=>page.visible(el("dialog[open]")),"bulk rates");
   assert.equal(await page.evaluate("document.querySelectorAll('dialog [aria-label^=\"New rate for\"]').length"),1);
   await page.key("Escape");await waitFor(async()=>!await page.visible(el("dialog[open]")),"closed");
   await page.evaluate("(()=>{const s=document.querySelector('[aria-label=\"Filter by brand\"]');s.value='brand:brand b';s.dispatchEvent(new Event('change',{bubbles:true}));})()");
   await waitFor(()=>page.evaluate("document.querySelectorAll('.production-card').length===1"),"brand filter");
   assert.deepEqual(await count(),[0,0,0,1], "Brand A draft does not put ready Brand B in review");
   assert.equal(await page.evaluate("document.querySelector('.production-card-status').innerText.trim()"), "Complete");
   await page.click(button("Select filtered"));
   await page.click(button("Update selected rates (1)"));await waitFor(()=>page.visible(el("dialog[open]")),"brand rates");
   assert.equal(await page.evaluate("document.querySelectorAll('dialog [aria-label^=\"New rate for\"]').length"),1);
   assert.equal(await page.evaluate("document.querySelector('dialog').innerText.includes('Brand B')"),true);
   await page.key("Escape");await waitFor(async()=>!await page.visible(el("dialog[open]")),"closed");
   await page.click(button("Cards view","body").replace("e.textContent.trim()","e.getAttribute('aria-label')"));await waitFor(()=>page.visible(el(".catalogue-products")),"grid restored");
   assert.deepEqual(page.errors,[]);assert.deepEqual(page.outside,[]);
  } finally {await page.close()}
 }
});