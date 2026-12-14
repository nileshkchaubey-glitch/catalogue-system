import test from "node:test";
import assert from "node:assert/strict";
import {createLocalFixture,owners} from "./local-fixture.mjs";
import {launchChromium,waitFor} from "./chromium.mjs";
const el=s=>"document.querySelector("+JSON.stringify(s)+")";
const button=label=>'[...document.querySelectorAll("button")].find(e=>e.textContent.trim()==='+JSON.stringify(label)+'&&!e.disabled&&e.getClientRects().length)';
const dialog=el("dialog[open]");
const idle=page=>page.evaluate("document.querySelector('.fast-entry-workspace')?.dataset.working==='false'");
async function fill(page,selector,value){await page.focus(el(selector));await page.type(value)}
async function choose(page,label,color){
 // Intercept only the OS picker; the actual row button and file-change/upload
 // handlers, content-addressed API, and save path still run.
 const trigger=el("[aria-label$="+JSON.stringify(label)+"]");
 const picker=trigger+".closest('.photo-drop-picker').querySelector('input:not([capture])')";
 await page.evaluate(picker+".addEventListener('click',e=>e.preventDefault(),{once:true})");
 await page.click(trigger);
 await page.evaluate("(async()=>{const d=new DataTransfer();let file;if("+JSON.stringify(color)+"===null){file=new File(['invalid'],'bad.txt',{type:'text/plain'})}else{const c=document.createElement('canvas');c.width=80;c.height=60;const x=c.getContext('2d');x.fillStyle="+JSON.stringify(color)+";x.fillRect(0,0,80,60);const blob=await new Promise(r=>c.toBlob(r,'image/jpeg',.9));file=new File([blob],'synthetic.jpg',{type:'image/jpeg'})}d.items.add(file);const i="+picker+";i.files=d.files;i.dispatchEvent(new Event('change',{bubbles:true}))})()");
 await waitFor(()=>idle(page),"size photo upload complete");
}
test("Fast Entry size photos survive recovery and replacement without leaking to another variant",{timeout:90000},async t=>{
 const app=await createLocalFixture(t,{relational:true}),browser=await launchChromium(),owner=owners.desktop;
 t.after(()=>browser.close());
 for(const viewport of [{width:1366,height:900},{width:390,height:844,mobile:true}]){
  const page=await browser.newPage(app.origin,viewport),name="Synthetic size photos "+viewport.width;
  try{
   await page.navigate();await waitFor(()=>page.visible(button("Sign in")),"sign in");
   await fill(page,"input[name=email]",owner.email);await fill(page,"input[name=password]",owner.password);
   await page.click(button("Sign in"));await waitFor(()=>page.visible(button("New product")),"workspace");
   await page.click(button("New product"));await waitFor(()=>page.visible(el(".fast-entry-workspace")),"entry");
   await fill(page,'dialog input[placeholder="Enter product name"]',name);
   await fill(page,'.fast-entry-row:nth-child(1) input[data-field="size"]',"250 ml");
   await page.click(button("Add size"));await fill(page,'.fast-entry-row:nth-child(2) input[data-field="size"]',"500 ml");
   await choose(page,"Add photo for variant 1",null);
   await waitFor(()=>page.visible(el('[aria-label="Retry photo for variant 1"]')),"retry visible");
   assert.match(await page.evaluate(el(".fast-entry-row:first-child [role=alert]")+".textContent"),/JPG, PNG or WebP/);
   await page.click(el('[aria-label="Retry photo for variant 1"]'));
   await waitFor(()=>idle(page),"failed retry finished");
   await choose(page,"Add photo for variant 1","#4f46e5");
   await waitFor(()=>page.visible(el(".fast-entry-row:first-child .entry-variant-photo img")),"uploaded preview");
   const first=await page.evaluate(el(".fast-entry-row:first-child .entry-variant-photo img")+".getAttribute('src')");
   assert.match(first,/^\/api\/photos\/[a-f0-9]{64}$/);
   assert.equal(await page.visible(el(".fast-entry-row:nth-child(2) .entry-variant-photo img")),false);
   assert.deepEqual(await page.evaluate("[...document.querySelectorAll('.entry-metrics dd')].map(e=>e.textContent)"),["2","0","0/2","1/2"]);
   await page.click(button("Keep for later"));await waitFor(async()=>!await page.visible(dialog),"recovery saved");
   const saved=app.rows.get(owner.id).document.entryRecovery.entry;
   assert.equal(saved.rows[0].overridePhoto,first);assert.equal(saved.rows[1].overridePhoto,undefined);
   await page.navigate();await waitFor(()=>page.visible(button("New product")),"reload");
   await page.click(button("New product"));await page.click(button("Restore saved private entry"));
   await waitFor(()=>page.visible(el(".fast-entry-row:first-child .entry-variant-photo img")),"restored photo");
   assert.equal(await page.evaluate(el(".fast-entry-row:first-child .entry-variant-photo img")+".getAttribute('src')"),first);
   await choose(page,"Replace photo for variant 1","#15803d");
   await waitFor(async()=>await page.evaluate(el(".fast-entry-row:first-child .entry-variant-photo img")+".getAttribute('src')")!==first,"replacement");
   const replacement=await page.evaluate(el(".fast-entry-row:first-child .entry-variant-photo img")+".getAttribute('src')");
   await choose(page,"Add photo for variant 2","#b45309");
   await waitFor(()=>page.visible(el(".fast-entry-row:nth-child(2) .entry-variant-photo img")),"second preview");
   const second=await page.evaluate(el(".fast-entry-row:nth-child(2) .entry-variant-photo img")+".getAttribute('src')");
   assert.notEqual(replacement,first);assert.notEqual(second,replacement);
   assert.equal(await page.evaluate("document.querySelector('dialog[open]').scrollWidth<=document.querySelector('dialog[open]').clientWidth+2"),true);
   await page.click(button("Save Draft"));await page.click(button("Confirm", "dialog[data-confirm]"));await waitFor(async()=>!await page.visible(dialog),"saved product");
   const doc=app.rows.get(owner.id).document,family=doc.families.find(f=>f.name===name);
   assert.deepEqual(family.variants.map(v=>[v.variant,v.overridePhoto,v.ready]),[["250 ml",replacement,false],["500 ml",second,false]]);
   assert.equal(doc.entryRecovery,undefined);
   await page.navigate();await waitFor(()=>page.visible(el('[aria-label="Edit '+name+'"]')),"reloaded product");
   await page.click(el('[aria-label="Edit '+name+'"]'));await waitFor(()=>page.visible(el(".variant-picker")),"existing editor");
   await page.click(el('[aria-label="Edit photo for selected size"]'));
   await waitFor(()=>page.visible(button("Apply")),"private saved photo edit opens");
   await page.click(button("Right"));
   await page.click(button("Apply"));
   const selectedSize=el(".active-variant-photo .entry-variant-photo img");
   await waitFor(()=>page.evaluate(selectedSize+"?.getAttribute('src') !== "+JSON.stringify(replacement)),"adjusted size thumbnail");
   const edited=await page.evaluate(selectedSize+".getAttribute('src')");
   assert.match(edited,/^blob:/);
   await page.click(el(".variant-picker button:nth-child(2)"));
   assert.equal(await page.evaluate(selectedSize+".getAttribute('src')"),second,"another size keeps its own photo");
   await page.click(button("Save product"));
   await page.click(button("Confirm"));
   await waitFor(async()=>!await page.visible(dialog),"edited product saved");
   const savedRefs=app.rows.get(owner.id).document.families.find(f=>f.name===name).variants.map(v=>v.overridePhoto);
   assert.equal(savedRefs[1],second);
   assert.match(savedRefs[0],/^\/api\/photos\/[a-f0-9]{64}$/);
   assert.notEqual(savedRefs[0],replacement);
   assert.deepEqual(page.errors,[]);assert.deepEqual(page.outside,[]);
  }finally{await page.close()}
 }
});
