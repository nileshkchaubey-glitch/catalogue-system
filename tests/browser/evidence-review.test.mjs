import assert from "node:assert/strict";
import test from "node:test";
import {createHash} from "node:crypto";
import {createLocalFixture,owners} from "./local-fixture.mjs";
import {launchChromium,waitFor} from "./chromium.mjs";
const button=label=>'[...document.querySelectorAll("button")].find(e=>e.textContent.trim()==='+JSON.stringify(label)+'&&!e.disabled&&e.getClientRects().length)';
const el=s=>"document.querySelector("+JSON.stringify(s)+")";
test("source evidence workflow verifies original bytes and saves only reviewed drafts",{timeout:60000},async t=>{
 const app=await createLocalFixture(t,{relational:true}),browser=await launchChromium(),owner=owners.desktop;
 t.after(()=>browser.close());
 const page=await browser.newPage(app.origin,{width:390,height:844,mobile:true});
 try{
  await page.navigate();await waitFor(()=>page.visible(button("Sign in")),"sign in");
  await page.focus(el("input[name=email]"));await page.type(owner.email);await page.focus(el("input[name=password]"));await page.type(owner.password);
  await page.click(button("Sign in"));await waitFor(()=>page.visible(button("New product")),"workspace");
  await page.click(button("Dashboard"));await waitFor(()=>page.visible(button("Source evidence review")),"evidence shortcut");
  await page.click(button("Source evidence review"));await waitFor(()=>page.visible(el("dialog input[type=file]")),"source selection");
  const name="Evidence synthetic tray",category=app.rows.get(owner.id).document.families[0].category;
  const bytes=name+",Pack";
  const hash=createHash("sha256").update(bytes).digest("hex");
  await page.evaluate(`(()=>{const d=new DataTransfer();d.items.add(new File([${JSON.stringify(bytes)}],"synthetic.txt",{type:"text/plain"}));const i=document.querySelector("dialog input[type=file]");i.files=d.files;i.dispatchEvent(new Event("change",{bubbles:true}))})()`);
  await page.click(button("Prepare evidence prompt"));
  await waitFor(()=>page.visible(el('textarea[aria-label="Evidence prompt"]')),"prompt");
  const prompt=await page.evaluate(el('textarea[aria-label="Evidence prompt"]')+".value");
  assert.ok(prompt.includes(hash));assert.ok(prompt.includes("Unknown fields"));
  const id="source-"+hash.slice(0,24),unknown={value:null,evidence:[],confidence:null};
  const field=value=>({value,evidence:[{sourceId:id,locator:"Row 1"}],confidence:null});
  const proposal={schemaVersion:1,proposalId:"synthetic-review",source:{id,kind:"supplier-sheet",sha256:hash},products:[{name:field(name),category:field(category),variants:[{size:unknown,unit:field("Pack"),purchase:unknown,selling:unknown}]}]};
  const box=el('textarea[aria-label="Proposal JSON"]');
  await page.focus(box);await page.type(JSON.stringify({...proposal,source:{...proposal.source,sha256:"0".repeat(64)}}));
  await page.click(button("Import proposal"));await waitFor(()=>page.evaluate("document.querySelector('dialog').innerText.includes('matching the proposal checksum')"),"reject mismatch");
  await page.focus(box);await page.evaluate(box+".select()");await page.type(JSON.stringify(proposal)); assert.equal(await page.evaluate(box+".value"),JSON.stringify(proposal));
  await page.click(button("Import proposal"));try{await waitFor(()=>page.visible(button("Back to extraction jobs")),"review")}catch(e){console.log("REVIEW_DIAG",await page.evaluate("document.querySelector(\u0027dialog\u0027).innerText"));throw e}
  assert.equal(app.rows.get(owner.id).document.families.some(f=>f.name===name),false);
  await page.click(el('dialog fieldset input[type=checkbox]'));
  await page.click(button("Apply reviewed product drafts"));
  await waitFor(()=>page.evaluate("document.querySelector('dialog').innerText.includes('private product drafts')"),"applied");
  const f=app.rows.get(owner.id).document.families.find(f=>f.name===name);
  assert.equal(f.variants[0].ready,false);assert.equal(f.variants[0].rate,"");assert.equal(f.variants[0].purchase,"");
  assert.equal(app.rows.get(owner.id).document.extractionJobs[0].state,"applied");
  assert.deepEqual(page.outside,[]);assert.deepEqual(page.errors,[]);
 }finally{await page.close()}
});