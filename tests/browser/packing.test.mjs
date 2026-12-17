import test from "node:test";
import assert from "node:assert/strict";
import {createLocalFixture,owners} from "./local-fixture.mjs";
import {launchChromium,waitFor} from "./chromium.mjs";
const el=s=>"document.querySelector("+JSON.stringify(s)+")";
const button=label=>'[...document.querySelectorAll("button")].find(e=>e.textContent.trim()==='+JSON.stringify(label)+'&&!e.disabled&&e.getClientRects().length)';
const dialog=el("dialog[open]");
async function fill(page,selector,value){
 await page.click(el(selector));
 await page.focus(el(selector));
 const touchNumber=await page.evaluate("matchMedia('(pointer: coarse)').matches && "+el(selector)+".type==='number'");
 // Touch number fields use field selection, without sending a desktop Ctrl+A shortcut.
 if(touchNumber)await page.evaluate(el(selector)+".select()");
 else await page.key("KeyA",2);
 await page.key("Backspace");
 await waitFor(async()=>await page.evaluate(el(selector)+".value")==="","clear input "+selector);
 if(value)await page.type(value);
 await waitFor(async()=>await page.evaluate(el(selector)+".value")===value,"updated input "+selector);
}

test("packing counts can be saved, restored and independently edited on desktop and mobile",{timeout:60000},async t=>{
 const app=await createLocalFixture(t,{relational:true}),browser=await launchChromium(),owner=owners.desktop;
 t.after(()=>browser.close());
 for(const viewport of [{width:1366,height:900},{width:390,height:844,mobile:true}]){
  const page=await browser.newPage(app.origin,viewport),name="Synthetic packing "+viewport.width;
  try{
   await page.navigate();await waitFor(()=>page.visible(button("Sign in")),"sign in");
   await fill(page,"input[name=email]",owner.email);await fill(page,"input[name=password]",owner.password);
   await page.click(button("Sign in"));await waitFor(()=>page.visible(button("New product")),"workspace");
   await page.click(button("New product"));await fill(page,'dialog input[placeholder="Enter product name"]',name);
   await fill(page,'.fast-entry-row input[data-field="size"]',"250 ml");
   await fill(page,'.fast-entry-row input[data-field="rate"]',"25");
   await page.click(el(".entry-variant-more summary"));
   await page.click(button("Packing and stock"));
   const items='[aria-label="Items per Pack for variant 1"]',packs='[aria-label="Packs per Carton for variant 1"]';
   await fill(page,items,"0");await page.click(button("Save Draft"));
   await waitFor(()=>page.evaluate("document.querySelector('dialog').innerText.includes('Items per Pack must be a whole number')"),"invalid packing error");
   await fill(page,items,"50");await fill(page,packs,"20");
   await page.click(button("Keep for later"));await waitFor(async()=>!await page.visible(dialog),"kept draft");
   const draft=app.rows.get(owner.id).document.entryRecovery.entry.rows[0];
   assert.deepEqual([draft.itemsPerPack,draft.packsPerCarton,draft.unit],[50,20,"Piece"]);
   await page.navigate();await waitFor(()=>page.visible(button("New product")),"reload");
   await page.click(button("New product"));await page.click(button("Restore saved private entry"));
   await waitFor(()=>page.evaluate("document.querySelector('.packing-toggle').textContent.includes('50 pcs/pack · 20 packs/carton (1,000 pcs)')"),"restored quantity summary");
   await page.click(el(".entry-variant-more summary"));
   await page.click(el(".packing-toggle"));
   assert.equal(await page.evaluate(el(items)+".value"),"50");
   assert.equal(await page.evaluate(el(packs)+".value"),"20");
   assert.equal(await page.evaluate("document.querySelector('dialog[open]').scrollWidth<=document.querySelector('dialog[open]').clientWidth+2"),true);
   await page.click(button("Save Draft"));await page.click(button("Confirm"));await waitFor(async()=>!await page.visible(dialog),"saved");
   const family=()=>app.rows.get(owner.id).document.families.find(f=>f.name===name);
   assert.deepEqual([family().variants[0].itemsPerPack,family().variants[0].packsPerCarton,family().variants[0].rate],[50,20,"25.00"]);
   await page.click(el('[aria-label="Edit '+name+'"]'));
   const editItems='[aria-label="Items per Pack for selected variant"]',editPacks='[aria-label="Packs per Carton for selected variant"]';
   await waitFor(()=>page.visible(el(editItems)),"edit packing fields");
   await fill(page,editItems,"60");await fill(page,editPacks,"");
   await page.click(button("Save product"));await page.click(button("Confirm"));await waitFor(async()=>!await page.visible(dialog),"updated");
   assert.deepEqual([family().variants[0].itemsPerPack,family().variants[0].packsPerCarton,family().variants[0].rate],[60,undefined,"25.00"]);
   assert.deepEqual(page.errors,[]);assert.deepEqual(page.outside,[]);
  }finally{await page.close()}
 }
});
