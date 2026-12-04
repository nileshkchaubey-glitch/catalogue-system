import test from "node:test";
import assert from "node:assert/strict";
import {buildQuoteSnapshot} from "../../shared/quote-pricing.mjs";
import {createLocalFixture,owners} from "./local-fixture.mjs";
import {launchChromium,waitFor} from "./chromium.mjs";
const el=s=>"document.querySelector("+JSON.stringify(s)+")";
const button=(label,scope="body")=>'[...document.querySelectorAll('+JSON.stringify(scope+' button')+')].find(e=>e.textContent.trim()==='+JSON.stringify(label)+'&&!e.disabled&&e.getClientRects().length)';
test("customer product history is private, searchable and read-only on desktop and mobile",{timeout:60000},async t=>{
 const app=await createLocalFixture(t,{relational:true}),browser=await launchChromium(),owner=owners.desktop;
 t.after(()=>browser.close());
 const workspace=app.rows.get(owner.id).document,variant=workspace.families[0].variants[0];
 const customer={id:"history-customer",name:"History fixture",phone:"910000000001",collection:"Full catalog",consent:true};
 const other={id:"other-customer",name:"Other fixture",phone:"910000000002",collection:"Full catalog",consent:true};
 workspace.customers=[customer,other];
 const lines=[{variantId:variant.id,quantity:"2",rateOverride:""}];
 workspace.quoteSnapshots=[buildQuoteSnapshot(workspace,{id:"history-quote",customerId:customer.id,lines},"2026-12-01T00:00:00.000Z")];
 const before=JSON.stringify(workspace);
 for(const viewport of [{width:1366,height:900},{width:390,height:844,mobile:true}]){
  const page=await browser.newPage(app.origin,viewport);
  try{
   await page.navigate();await waitFor(()=>page.visible(button("Sign in")),"sign in");
   await page.focus(el("input[name=email]"));await page.type(owner.email);await page.focus(el("input[name=password]"));await page.type(owner.password);
   await page.click(button("Sign in"));await waitFor(()=>page.visible(button("Customers",".rail")),"workspace");
   await page.click(button("Customers",".rail"));
   await page.click(button("Product history",".customer-row"));
   const section=el('dialog section[aria-label="Customer product history"]');
   await waitFor(()=>page.visible(section),"history modal");
   const text=await page.evaluate(section+".innerText");
   assert.ok(text.includes("History fixture"));assert.ok(text.includes(workspace.families[0].name));assert.ok(text.includes("not a verified purchase"));
   assert.ok(text.includes("1 quotation"));assert.ok(text.includes("Current catalogue: Ready"));
   assert.equal(text.includes("Other fixture"),false);
   await page.focus(el("dialog input"));await page.type("no-such-product");
   await waitFor(()=>page.evaluate(section+'.innerText.includes("No matching quoted products.")'),"filtered");
   assert.equal(await page.evaluate("document.querySelector('dialog').scrollWidth<=document.querySelector('dialog').clientWidth+2"),true);
   await page.click(button("Close","dialog"));
   await waitFor(()=>page.evaluate("!document.querySelector('dialog[open]')"),"closed");
   assert.deepEqual(page.errors,[]);assert.deepEqual(page.outside,[]);
  }finally{await page.close()}
 }
 assert.equal(JSON.stringify(app.rows.get(owner.id).document),before);
});
