import assert from "node:assert/strict";
import test from "node:test";
import {createLocalFixture,owners} from "./local-fixture.mjs";
import {launchChromium,waitFor} from "./chromium.mjs";
const el=s=>"document.querySelector("+JSON.stringify(s)+")";
const button=(label,scope="body")=>'[...document.querySelectorAll('+JSON.stringify(scope+" button")+')].find(e=>e.textContent.trim()==='+JSON.stringify(label)+'&&!e.disabled&&e.getClientRects().length)';
async function select(page,selector,value){
 await waitFor(()=>page.visible(el(selector)),"select available "+selector);
 await page.evaluate("(()=>{const s="+el(selector)+";s.value="+JSON.stringify(value)+";s.dispatchEvent(new Event('change',{bubbles:true}))})()");
}
async function fill(page,selector,value){
 await page.click(el(selector));await page.focus(el(selector));await page.key("KeyA",2);await page.key("Backspace");
 if(value)await page.type(value);await waitFor(async()=>await page.evaluate(el(selector)+".value")===value,"search value");
}
test("Workspace Tools collection and archive review use explicit matching scopes on desktop and touch",{timeout:90000},async t=>{
 const app=await createLocalFixture(t,{relational:true}),browser=await launchChromium(),owner=owners.desktop;
 t.after(()=>browser.close());
 const initial=app.rows.get(owner.id),doc=structuredClone(initial.document),base=doc.families[0],group=base.collections[0];
 const family=(id,name,collections)=>({...structuredClone(base),id,name,collections,variants:[{...base.variants[0],id:id+"-v",ready:false}]});
 doc.families=[family("tools-a","Synthetic scope Alpha",[group]),family("tools-b","Synthetic scope Beta",[]),family("tools-c","Synthetic outside",[])];
 for(const mobile of [false,true]){
  app.rows.set(owner.id,{...initial,document:structuredClone(doc)});
  const page=await browser.newPage(app.origin,mobile?{width:390,height:844,mobile:true}:{width:1366,height:900});
  const current=()=>app.rows.get(owner.id).document;
  try{
   await page.navigate();await waitFor(()=>page.visible(button("Sign in")),"sign in");await page.focus(el("input[name=email]"));await page.type(owner.email);await page.focus(el("input[name=password]"));await page.type(owner.password);await page.click(button("Sign in"));await waitFor(()=>page.visible(el(".catalogue-card")),"catalogue");
   await page.click(button("More",".heading-actions"));await page.click(button("Tools","[role=menu]"));
   await waitFor(()=>page.visible(el(".tool-selector select")),"tools");
   await select(page,".tool-selector select","Bulk collections");
   const search=".workspace-tools-body fieldset input:not([type=checkbox])";
   await waitFor(()=>page.visible(el(search)),"selection");
   await select(page,".workspace-tools-body form .pair select",group);
   await fill(page,search,"outside");await page.click(button("Select all matches"));
   await fill(page,search,"scope");
   assert.equal(await page.evaluate("document.querySelector('.workspace-tools-body fieldset p').textContent.startsWith('0 selected')"),true);
   await page.click(button("Select all matches"));await page.click(button("Review collection changes"));
   await waitFor(()=>page.visible(el('[aria-label="Collection membership review"]')),"review");
   assert.equal(await page.evaluate("document.querySelector('[aria-label=\"Collection membership review\"] strong').textContent"),"1 products will change; 1 unchanged");
   assert.equal(await page.evaluate("document.querySelector('.archive-scope li').textContent.includes('Beta')"),true);
   assert.deepEqual(current().families,doc.families);
   await page.click(button("Back to selection"));await waitFor(()=>page.visible(el(search)),"back to search");assert.equal(await page.evaluate(el(search)+".value"),"scope");await page.click(button("Review collection changes"));
   await page.click(button("Confirm collection changes"));
   await waitFor(()=>current().families[1].collections.includes(group),"membership saved");
   assert.deepEqual(current().families[0],doc.families[0]);assert.deepEqual(current().families[2],doc.families[2]);
   await select(page,".workspace-tools-body form .pair label:nth-child(2) select","remove");
   await fill(page,search,"beta");await page.click(button("Select all matches"));await page.click(button("Review collection changes"));
   await page.click(button("Confirm collection changes"));
   await waitFor(()=>!current().families[1].collections.includes(group),"membership removed");await waitFor(()=>page.visible(el(search)),"collection save completed");
   assert.deepEqual(current().families,doc.families);
   await select(page,".tool-selector select","Archive and restore");await waitFor(()=>page.visible(el(search)),"archive selection");
   await fill(page,search,"scope");await page.click(button("Select all matches"));
   await fill(page,search,"beta");assert.equal(await page.evaluate("document.querySelector('.workspace-tools-body fieldset p').textContent.startsWith('0 selected')"),true);
   await page.click(button("Select all matches"));await page.click(button("Review selected archive"));
   await waitFor(()=>page.visible(el(".archive-scope")),"shared archive");
   assert.equal(await page.evaluate("document.querySelector('.archive-scope strong').textContent"),"1 products · 1 variants");
   assert.equal(await page.evaluate("document.querySelector('.archive-scope li').textContent.includes('Beta')"),true);
   await page.click(button("Cancel","dialog"));await waitFor(()=>page.visible(button("Review selected archive")),"back from archive");assert.equal(await page.evaluate(el(search)+".value"),"beta");
   assert.deepEqual(current().families,doc.families);
   await page.click(button("Review selected archive"));await page.click(button("Archive product","dialog"));
   await waitFor(()=>current().families.length===2,"archive saved");
   assert.deepEqual(current().families,[doc.families[0],doc.families[2]]);
   await waitFor(()=>page.visible(button("Restore Synthetic scope Beta")),"restore available");
   await page.click(button("Restore Synthetic scope Beta"));await waitFor(()=>current().families.length===3,"restored");
   assert.deepEqual(current().families,doc.families);
   assert.equal(await page.evaluate("document.querySelector('dialog').scrollWidth<=document.querySelector('dialog').clientWidth+2"),true);
   assert.deepEqual(page.errors,[]);assert.deepEqual(page.outside,[]);
  }finally{await page.close()}
 }
});
