import assert from "node:assert/strict";
import test from "node:test";
import {createLocalFixture,owners} from "./local-fixture.mjs";
import {launchChromium,waitFor} from "./chromium.mjs";
const button=label=>'[...document.querySelectorAll("button")].find(e=>e.textContent.trim()==='+JSON.stringify(label)+' && !e.disabled && e.getClientRects().length)';
const element=s=>"document.querySelector("+JSON.stringify(s)+")";
test("semantic missing, optional, invalid, filled and saved states on touch and desktop", {timeout:60000},async t=>{
 const app=await createLocalFixture(t,{relational:true}),browser=await launchChromium(),owner=owners.desktop;
 t.after(()=>browser.close());
 for(const mobile of [false,true]){
  const page=await browser.newPage(app.origin,mobile?{width:390,height:844,mobile:true}:{width:1366,height:900});
  try{
   await page.navigate();await waitFor(()=>page.visible(button("Sign in")),"sign in");
   await page.focus(element("input[name=email]"));await page.type(owner.email);
   await page.focus(element("input[name=password]"));await page.type(owner.password);
   await page.click(button("Sign in"));await waitFor(()=>page.visible(button("New product")),"workspace");
   assert.equal(await page.evaluate("document.querySelectorAll('.status-legend').length"),0);
   await page.click(button("Help"));await waitFor(()=>page.visible(element("dialog .status-legend")),"status key in Help");
   assert.equal(await page.evaluate("document.querySelectorAll('dialog .status-legend span').length"),4);
   await page.key("Escape");await waitFor(()=>page.evaluate("!document.querySelector('dialog[open]')"),"help closed");
   await page.click(button("New product"));await waitFor(()=>page.visible(element('[data-field="rate"]')),"entry");
   const getState=s=>page.evaluate(element(s)+".dataset.fieldState");
   const colour=s=>page.evaluate("getComputedStyle("+element(s)+").borderTopColor");
   const productName='input[placeholder="Enter product name"]';
   assert.equal(await getState(productName),"required","An untouched required field is neutral.");
   assert.notEqual(await colour(productName),"rgb(180, 35, 24)");
   assert.equal(await page.evaluate(element(productName)+'.getAttribute("aria-invalid")'),null);
   await page.click(button("Save Draft"));
   assert.equal(await getState(productName),"missing","A save attempt reveals required fields.");
   assert.equal(await page.evaluate(element(productName)+'.getAttribute("aria-invalid")'),"true");
   assert.match(await page.evaluate("document.querySelector('.fast-entry-workspace [role=alert]').innerText"),/Product name is required/);
   assert.equal(await getState('[data-field="rate"]'),"optional","A draft may have an unknown selling rate.");
   await page.click(element(".entry-variant-more summary"));
   assert.equal(await getState('[data-field="mrp"]'),"optional");
   assert.notEqual(await colour('[data-field="rate"]'),"rgb(180, 35, 24)","Optional blank draft rate is not an error.");
   assert.notEqual(await colour('[data-field="mrp"]'),"rgb(180, 35, 24)");
   await page.focus(element('input[placeholder="Enter product name"]'));await page.type("Colour fixture "+(mobile?"mobile":"desktop"));
   assert.equal(await getState('input[placeholder="Enter product name"]'),"filled");
   await page.focus(element('[data-field="rate"]'));await page.type("abc");
   assert.equal(await getState('[data-field="rate"]'),"invalid");
   await page.evaluate(element('[data-field="rate"]')+".select()");await page.type("7.25");
   assert.equal(await getState('[data-field="rate"]'),"filled");
   assert.notEqual(await colour('[data-field="rate"]'),"rgb(180, 35, 24)");
   await page.evaluate("(()=>{const el=document.querySelector('[data-field=rate]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,'');el.dispatchEvent(new Event('input',{bubbles:true}));})()");
   await page.click(button("Save Draft"));await page.click(button("Confirm", "dialog[data-confirm]"));await waitFor(async()=>!await page.visible(element("dialog[open]")),"draft saved");
   await page.click(element(".heading-actions > .more-menu > button:enabled"));
   await page.click(button("Review catalogue"));await waitFor(()=>page.visible(element(".health-overview")),"health");
   assert.equal(await page.evaluate("document.querySelectorAll('.health-metric[data-tone=missing]').length"),2);
   assert.equal(await page.evaluate("document.querySelectorAll('.health-metric[data-tone=pending]').length"),1);
   await page.key("Escape");await waitFor(async()=>!await page.visible(element("dialog[open]")),"closed");
   await page.click(button("Rates"));await waitFor(()=>page.visible(element('.rate-table [data-tone=missing]')),"missing rates");
   assert.equal(await page.evaluate("document.documentElement.scrollWidth<=innerWidth"),true);
   await page.click(button("Customers"));await waitFor(()=>page.visible(element(".customer-status-filter")),"customers");
   await page.click(button("Send"));await waitFor(()=>page.visible(element(".send-page")),"send");
   assert.equal(await page.evaluate("document.documentElement.scrollWidth<=innerWidth"),true);
   assert.deepEqual(page.outside,[]);assert.deepEqual(page.errors,[]);
  } finally {await page.close();}
 }
});