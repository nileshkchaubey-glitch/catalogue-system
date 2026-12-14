import assert from "node:assert/strict";
import test from "node:test";
import {join} from "node:path";
import {createLocalFixture,owners} from "./local-fixture.mjs";
import {launchChromium,waitFor} from "./chromium.mjs";
const button=label=>'[...document.querySelectorAll("button")].find(e=>e.textContent.trim()==='+JSON.stringify(label)+' && !e.disabled && e.getClientRects().length)';
const element=s=>"document.querySelector("+JSON.stringify(s)+")";
test("catalogue workspace tools and AI import fit desktop and mobile; reviewed rows save as drafts", {timeout:60000},async t=>{
 const app=await createLocalFixture(t,{relational:true}),browser=await launchChromium(),owner=owners.desktop;
 t.after(()=>browser.close());
 for(const mobile of [false,true]){
  const page=await browser.newPage(app.origin,mobile?{width:390,height:844,mobile:true}:{width:1366,height:900});
  try{
   await page.navigate(); await waitFor(()=>page.visible(button("Sign in")),"sign in");
   await page.focus(element("input[name=email]"));await page.type(owner.email);
   await page.focus(element("input[name=password]"));await page.type(owner.password);
   await page.click(button("Sign in"));
   await page.click(element(".heading-actions > .more-menu > button:enabled"));
   await waitFor(()=>page.visible(button("AI-assisted import")),"catalogue production actions");
   const layout=async()=>assert.equal(await page.evaluate("(()=>{const d=document.querySelector('dialog[open]');return d&&d.scrollWidth<=d.clientWidth+2&&d.getBoundingClientRect().width<=innerWidth&&document.documentElement.scrollWidth<=innerWidth})()"),true);
   await page.click(button("Add photos"));
   await waitFor(()=>page.visible(element(".image-manager-layout")),"image manager");
   await layout();
   assert.equal(await page.evaluate("getComputedStyle(document.querySelector('.workspace-tools-body')).paddingLeft!=='0px'"),true);
   assert.equal(await page.evaluate("document.querySelector('dialog').getBoundingClientRect().width>="+(mobile?350:850)),true);
   if(process.env.CATALOGUE_SCREENSHOT_DIR) await page.screenshot(join(process.env.CATALOGUE_SCREENSHOT_DIR,"catalogue-qa-image-manager-"+(mobile?"mobile":"desktop")+".png"));
   await page.key("Escape");
   await waitFor(async()=>!await page.visible(element("dialog[open]")),"closed");
   await page.click(button("More"));
   await page.click(button("Review catalogue"));
   await waitFor(()=>page.visible(element(".health-overview")),"health metrics");
   assert.equal(await page.evaluate("document.querySelectorAll('.health-metric').length"),3);
   await layout(); if(process.env.CATALOGUE_SCREENSHOT_DIR) await page.screenshot(join(process.env.CATALOGUE_SCREENSHOT_DIR,"catalogue-qa-health-"+(mobile?"mobile":"desktop")+".png"));
   await page.key("Escape");
   await waitFor(async()=>!await page.visible(element("dialog[open]")),"closed");
   await page.click(button("More"));
   await page.click(button("AI-assisted import"));
   await waitFor(()=>page.visible(button("Copy AI prompt")),"AI preparation");
   await layout();
   const name="Synthetic AI "+(mobile?"mobile":"desktop");
   const source=["Product name","Category","Variant","Unit","Purchase price (INR)","Selling price (INR)","MRP (INR)","Brand"].join("\t")+"\n"+[name,"Plastic containers","500 ml","Pack","","","15","Sample Brand"].join("\t");
   await page.focus(element('textarea[placeholder="Paste product rows here"]')); await page.type(source);
   await page.click(button("Review pasted products"));
   await waitFor(()=>page.visible(element(".import-review-table")),"import table");
   assert.equal(await page.evaluate("document.querySelector('.import-review-table tbody').innerText.includes('Sample Brand')"),true);
   await layout();
   if(process.env.CATALOGUE_SCREENSHOT_DIR) await page.screenshot(join(process.env.CATALOGUE_SCREENSHOT_DIR,"catalogue-qa-ai-import-"+(mobile?"mobile":"desktop")+".png"));
   await page.click(button("Confirm import"));
   await waitFor(async()=>!await page.visible(element("dialog[open]")),"import saved");
   const row=app.rows.get(owner.id).document.families.find(f=>f.name===name).variants[0];
   assert.equal(row.ready,false);assert.equal(row.mrp,"15.00");assert.equal(row.rate,"");
   assert.deepEqual(page.errors,[]);assert.deepEqual(page.outside,[]);
  } finally {await page.close();}
 }
});