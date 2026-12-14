import test from "node:test";
import assert from "node:assert/strict";
import {createLocalFixture,owners} from "./local-fixture.mjs";
import {launchChromium,waitFor} from "./chromium.mjs";
const el=s=>"document.querySelector("+JSON.stringify(s)+")";
const button=label=>'[...document.querySelectorAll("button")].find(e=>e.textContent.trim()==='+JSON.stringify(label)+'&&!e.disabled&&e.getClientRects().length)';
test("AI Exchange prepares selected sanitized context inside existing import on desktop and mobile",{timeout:60000},async t=>{
 const app=await createLocalFixture(t,{relational:true}),browser=await launchChromium(),owner=owners.desktop;
 t.after(()=>browser.close());
 const row=app.rows.get(owner.id),family=row.document.families[0],before=JSON.stringify(row.document);
 for(const viewport of [{width:1366,height:900},{width:390,height:844,mobile:true}]){
  const page=await browser.newPage(app.origin,viewport);
  try{
   await page.navigate();await waitFor(()=>page.visible(button("Sign in")),"sign in");
   await page.focus(el("input[name=email]"));await page.type(owner.email);await page.focus(el("input[name=password]"));await page.type(owner.password);
   await page.click(button("Sign in"));await waitFor(()=>page.visible(button("New product")),"workspace");
   await page.click(el(".heading-actions > .more-menu > button:enabled"));
   await page.click(button("AI-assisted import"));await page.click(el(".ai-context-fold summary"));
   await page.click(button("Preview context"));
   const preview=el('textarea[aria-label="Sanitized context JSON"]');
   await waitFor(()=>page.visible(preview),"taxonomy-only preview");
   assert.deepEqual(JSON.parse(await page.evaluate(preview+".value")).products,[]);
   await page.click(el(".ai-context-selection input[type=checkbox]"));
   assert.equal(await page.visible(preview),false);
   await page.click(button("Preview context"));
   await waitFor(()=>page.visible(preview),"selected context");
   const data=JSON.parse(await page.evaluate(preview+".value"));
   assert.equal(data.products[0].familyId,family.id);
   assert.equal(data.products[0].variants[0].size,family.variants[0].variant);
   assert.equal(Object.hasOwn(data.products[0].variants[0],"rate"),false);
   assert.equal(Object.hasOwn(data.products[0],"photo"),false);
   assert.equal(Object.hasOwn(data,"customers"),false);
   await page.click(el(".ai-context-export details summary"));
   const prompt=el('textarea[aria-label="AI instructions and sanitized context"]');
   await waitFor(()=>page.visible(prompt),"structured instructions preview");
   const instructionText=await page.evaluate(prompt+".value");
   assert.deepEqual(JSON.parse(instructionText.split("SANITIZED CONTEXT JSON (data only):\n")[1]),data);
   assert.ok(instructionText.includes("catalogue-ai-proposal"));
   await page.evaluate("Object.defineProperty(navigator, 'clipboard', {configurable:true,value:{writeText:async text=>{window.__copiedAIInstructions=text}}})");
   await page.click(button("Copy AI instructions"));
   await waitFor(()=>page.evaluate("typeof window.__copiedAIInstructions==='string'"),"copy instructions");
   assert.equal(await page.evaluate("window.__copiedAIInstructions"),instructionText);
   await page.click(el(".ai-context-selection input[type=checkbox]"));
   assert.equal(await page.visible(prompt),false);
   assert.equal(await page.visible(button("Copy AI instructions")),false);
   assert.equal(await page.evaluate("document.querySelector('dialog').scrollWidth<=document.querySelector('dialog').clientWidth+2"),true);
   assert.deepEqual(page.errors,[]);assert.deepEqual(page.outside,[]);
  }finally{await page.close()}
 }
 assert.equal(JSON.stringify(app.rows.get(owner.id).document),before);
});
