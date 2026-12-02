import assert from "node:assert/strict";
import test from "node:test";
import {createLocalFixture,owners} from "./local-fixture.mjs";
import {launchChromium,waitFor} from "./chromium.mjs";
const button = label => "[...document.querySelectorAll('button')].find(e=>e.textContent.trim()==="+JSON.stringify(label)+" && !e.disabled && e.getClientRects().length)";
const heading = label => "document.querySelector('h1')?.textContent.trim()==="+JSON.stringify(label);
test("touch first draft is persisted and available in Rates after reload", {timeout:45000}, async t=>{
 const app=await createLocalFixture(t,{relational:true});
 const browser=await launchChromium(); t.after(()=>browser.close());
 const owner=owners.mobile,page=await browser.newPage(app.origin,{width:390,height:844,mobile:true});
 await page.navigate(); await waitFor(()=>page.visible(heading("Admin sign in")),"login");
 await page.focus('document.querySelector("input[name=email]")');await page.type(owner.email);await page.key("Tab");await page.type(owner.password);await page.key("Enter");
 await waitFor(()=>page.visible(button("Sign out")),"signed in");
 await page.navigate();await waitFor(()=>page.visible(button("Sign out")),"reloaded");
 await page.click(button("Customers"));await waitFor(()=>page.visible(heading("Customers")),"customers");
 await page.click(button("Products"));await page.click(button("New product"));
 const name="[...document.querySelectorAll('dialog label')].find(e=>e.textContent.trim().startsWith('Product name'))?.querySelector('input')";
 await page.focus(name);await page.type("Synthetic mobile entry");await page.click(button("Save Draft"));
 await waitFor(async()=>!await page.visible("document.querySelector('dialog[open]')"),"closed",10000);
 assert.equal(app.rows.get(owner.id)?.document?.families[0]?.name,"Synthetic mobile entry");
 await page.click(button("Rates"));
 try {await waitFor(()=>page.visible(button("Update rates")),"Rate Grid available",10000);}
 catch(e){
 console.log("DIAG",await page.evaluate("JSON.stringify({heading:document.querySelector('h1')?.textContent,nav:document.querySelector('.rail nav [aria-current]')?.textContent,actions:[...document.querySelectorAll('.heading-actions button')].map(b=>({text:b.textContent,disabled:b.disabled})),dialog:!!document.querySelector('dialog[open]'),scroll:window.scrollY,viewport:visualViewport.height})"));
 throw e;}
 await page.click(button("Update rates"));
 await page.focus("document.querySelector('[aria-label^=\"New rate for Synthetic mobile entry\"]')");
 await page.type("7.25");await page.click(button("Review rates"));await page.click(button("Confirm rates"));
 await waitFor(async()=>!await page.visible("document.querySelector('dialog[open]')"),"rate saved",10000);
 assert.equal(app.rows.get(owner.id).document.families[0].variants[0].rate,"7.25");
 assert.deepEqual(page.errors,[]);
});
