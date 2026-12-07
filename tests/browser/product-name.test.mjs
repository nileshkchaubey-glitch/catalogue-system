import assert from "node:assert/strict";
import test from "node:test";
import {createLocalFixture,owners} from "./local-fixture.mjs";
import {launchChromium,waitFor} from "./chromium.mjs";
const el=s=>"document.querySelector("+JSON.stringify(s)+")";
const button=label=>'[...document.querySelectorAll("button")].find(e=>e.textContent.trim()==='+JSON.stringify(label)+'&&!e.disabled&&e.getClientRects().length)';
async function fill(page,selector,value){await page.click(el(selector));await page.focus(el(selector));await page.key("KeyA",2);await page.key("Backspace");await waitFor(async()=>await page.evaluate(el(selector)+".value")==="","clear input");if(value)await page.type(value);await waitFor(async()=>await page.evaluate(el(selector)+".value")===value,"updated input")}
test("name suggestion is opt-in, protects brand and size labels, and persists only on save on desktop and mobile",{timeout:60000},async t=>{
 const app=await createLocalFixture(t,{relational:true}),browser=await launchChromium(),owner=owners.desktop;
 t.after(()=>browser.close());
 for(const viewport of [{width:1366,height:900},{width:390,height:844,mobile:true}]){
  const page=await browser.newPage(app.origin,viewport),name="paper tray "+viewport.width+" 250 ml AB-20",corrected="Paper"+name.slice(5);
  try{
   await page.navigate();await waitFor(()=>page.visible(button("Sign in")),"sign in");await fill(page,"input[name=email]",owner.email);await fill(page,"input[name=password]",owner.password);
   await page.click(button("Sign in"));await waitFor(()=>page.visible(button("New product")),"workspace");
   const before=JSON.stringify(app.rows.get(owner.id).document);
   await page.click(button("New product"));const field='dialog input[placeholder="Enter product name"]';
   await fill(page,field,name);await waitFor(()=>page.visible(button("Use suggested name")),"suggestion");
   assert.equal(await page.evaluate(el(field)+".value"),name);
   assert.equal(JSON.stringify(app.rows.get(owner.id).document),before);
   await page.click('document.querySelector(".entry-variant-more summary")');
   const brand='.fast-entry-row input[data-field="brand"]',size='.fast-entry-row input[data-field="size"]';
   await fill(page,brand,"Paper");await waitFor(async()=>!await page.visible(button("Use suggested name")),"protected brand");
   await fill(page,brand,"xL Brand");await fill(page,size,"250 ml net");
   await page.click(button("Use suggested name"));
   assert.equal(await page.evaluate(el(field)+".value"),corrected);
   assert.equal(await page.evaluate(el(brand)+".value"),"xL Brand");
   assert.equal(await page.evaluate(el(size)+".value"),"250 ml net");
   assert.equal(JSON.stringify(app.rows.get(owner.id).document),before);
   await page.click(button("Save Draft"));await page.click(button("Confirm", "dialog[data-confirm]"));await waitFor(async()=>!await page.visible(el("dialog[open]")),"saved");
   const family=()=>app.rows.get(owner.id).document.families.find(f=>f.name===corrected);
   assert.equal(family().variants[0].variant,"250 ml net");assert.equal(family().variants[0].brand,"xL Brand");assert.equal(family().variants[0].ready,false);
   const saved=JSON.stringify(family());
   await page.click(el('[aria-label="Edit '+corrected+'"]'));await fill(page,field,name);
   await page.click(button("Use suggested name"));assert.equal(await page.evaluate(el(field)+".value"),corrected);
   await page.click(button("Save product"));await page.click(button("Confirm", "dialog[data-confirm]"));await waitFor(async()=>!await page.visible(el("dialog[open]")),"saved edit");
   assert.equal(JSON.stringify(family()),saved);
   assert.deepEqual(page.errors,[]);assert.deepEqual(page.outside,[]);
  }finally{await page.close()}
 }
});
