import assert from "node:assert/strict";
import test from "node:test";
import {createLocalFixture,owners} from "./local-fixture.mjs";
import {launchChromium,waitFor} from "./chromium.mjs";
const button=label=>'[...document.querySelectorAll("button")].find(e=>e.textContent.trim()==='+JSON.stringify(label)+' && !e.disabled && e.getClientRects().length)';
const el=s=>"document.querySelector("+JSON.stringify(s)+")";
test("guided AI organizer corrects unknown fields and excludes duplicate source rows on desktop and mobile",{timeout:60000},async t=>{
 const app=await createLocalFixture(t,{relational:true}),browser=await launchChromium(),owner=owners.desktop;
 t.after(()=>browser.close());
 const base=app.rows.get(owner.id).document.families[0];
 for(const mobile of [false,true]){
  const page=await browser.newPage(app.origin,mobile?{width:390,height:844,mobile:true}:{width:1366,height:900});
  try{
   await page.navigate();await waitFor(()=>page.visible(button("Sign in")),"sign in");
   await page.focus(el("input[name=email]"));await page.type(owner.email);
   await page.focus(el("input[name=password]"));await page.type(owner.password);
   await page.click(button("Sign in"));await waitFor(()=>page.visible(button("New product")),"workspace");
   await page.click(el(".heading-actions > .more-menu > button:enabled"));
   await page.click(button("AI-assisted import"));await waitFor(()=>page.visible(button("Copy AI prompt")),"assistant");
   const name=base.category+" AI review "+(mobile?"mobile":"desktop");
   const source=[["Product name","Category","Variant","Unit","Purchase price (INR)","Selling price (INR)","MRP (INR)","Brand"],[name,"","500 ml","","","","",""],[base.name,base.category,base.variants[0].variant,base.variants[0].unit,"","","",""]].map(r=>r.join("\t")).join("\n");
   await page.focus(el("textarea[placeholder=\"Paste product rows here\"]"));await page.type(source);
   await page.click(button("Organize AI rows"));await waitFor(()=>page.visible(el(".ai-review-row")),"organizer");
   assert.equal(await page.evaluate("document.querySelector('.ai-review-counts').innerText.includes('1 possible duplicates')"),true);
   await page.click(button(base.category));
   await page.evaluate("(()=>{const s=document.querySelector('.ai-review-row select:nth-of-type(1)');const list=document.querySelectorAll('.ai-review-row:first-of-type select');const unit=list[1]||document.querySelectorAll('.ai-review-row select')[1];unit.value='Pack';unit.dispatchEvent(new Event('change',{bubbles:true}));})()");
   await page.click(el(".ai-review-row:nth-of-type(2) input[type=checkbox]"));
   await page.click(button("Validate selected rows"));await waitFor(()=>page.visible(el(".import-review-table")),"validated");
   assert.equal(await page.evaluate("document.querySelectorAll('.import-review-table tbody tr').length"),1);
   assert.equal(await page.evaluate("document.querySelector('dialog').scrollWidth<=document.querySelector('dialog').clientWidth+2"),true);
   await page.key("Escape");
   await waitFor(() => page.visible(button("Validate selected rows")), "Escape returns to edited AI rows");
   assert.equal(await page.evaluate("document.querySelector('.ai-review-row:nth-of-type(2) input[type=checkbox]').checked"), false);
   await waitFor(()=>page.evaluate("document.querySelector('dialog[open]').contains(document.activeElement)"),"focus restored within editor");
   await page.key("Escape");
   await waitFor(() => page.visible(button("Resume organized rows")), "Escape returns to retained source");
   await page.click(button("Resume organized rows"));
   await page.click(button("Resume import preview"));
   await waitFor(() => page.visible(el(".import-review-table")), "retained reviewed rows");
   await page.click(button("Confirm import"));await waitFor(async()=>!await page.visible(el("dialog[open]")),"saved");
   const family=app.rows.get(owner.id).document.families.find(f=>f.name===name);
   assert.equal(family.category,base.category);assert.equal(family.variants[0].unit,"Pack");assert.equal(family.variants[0].rate,"");assert.equal(family.variants[0].ready,false);
   assert.deepEqual(page.errors,[]);assert.deepEqual(page.outside,[]);
  }finally{await page.close()}
 }
});