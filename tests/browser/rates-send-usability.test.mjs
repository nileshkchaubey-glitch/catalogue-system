import assert from "node:assert/strict";
import { join } from "node:path";
import test from "node:test";
import { createLocalFixture, owners } from "./local-fixture.mjs";
import { launchChromium, waitFor } from "./chromium.mjs";

const el = selector => "document.querySelector(" + JSON.stringify(selector) + ")";
const button = (label, scope = "body") => "[...document.querySelectorAll(" + JSON.stringify(scope+" button") + ")].find(e=>e.textContent.trim()===" + JSON.stringify(label) + "&&!e.disabled&&e.getClientRects().length)";
const collection = "December restaurant and takeaway essentials";

test("Rates and Send show clear controls, complete names and compact summaries on mobile and desktop", {timeout:90000}, async t => {
  const app = await createLocalFixture(t,{relational:true});
  const owner = owners.desktop;
  const doc = app.rows.get(owner.id).document;
  const base = structuredClone(doc.families[0]);
  doc.collections.push(collection);
  doc.families = [
    {...base, name:"Reinforced rectangular takeaway containers with secure stackable lids", collections:[collection], variants:[
      {...base.variants[0], id:"ready-size", variant:"750 ml with lid", brand:"XL Food Service", sku:"FOIL-750"},
      {...base.variants[0], id:"pending-size", variant:"1,250 ml with lid", brand:"XL Food Service", sku:"FOIL-1250", rate:"", ready:false, history:[]}
    ]},
    {...base, id:"second-family", name:"Leak-resistant meal boxes", collections:[collection], variants:[
      {...base.variants[0], id:"pending-box", variant:"One compartment", brand:"XL Food Service", sku:"BOX-1", rate:"", ready:false, history:[]}
    ]},
    {...base, id:"third-family", name:"Round serving tray", collections:[collection], variants:[
      {...base.variants[0], id:"ready-tray", sku:"TRAY-1"}
    ]}
  ];
  const browser = await launchChromium();
  t.after(()=>browser.close());
  for (const viewport of [{width:320,height:700,mobile:true},{width:390,height:844,mobile:true},{width:1366,height:900}]) {
    const page=await browser.newPage(app.origin,viewport);
    try {
      await page.navigate();
      await page.focus(el("input[name=email]")); await page.type(owner.email);
      await page.focus(el("input[name=password]")); await page.type(owner.password);
      await page.click(button("Sign in"));
      await waitFor(()=>page.visible(button("New product")),"workspace");
      await page.click(button("Rates",".rail"));
      await page.click(el(".rate-presets button:nth-child(2)"));
      await waitFor(()=>page.evaluate("document.querySelectorAll('.rate-row').length===2"),"two pending sizes");
      assert.equal(await page.evaluate("document.documentElement.scrollWidth<=innerWidth"),true);
      assert.equal(await page.evaluate(el(".rate-product strong")+".textContent"),doc.families[0].name);
      assert.ok(await page.evaluate(el(".rate-row label")+".getBoundingClientRect().height>=44"));
      assert.ok(await page.evaluate("[...document.querySelectorAll('.rate-row button')].every(b=>b.getBoundingClientRect().height>=44)"));
      const rateLayout=await page.evaluate("(()=>{const rows=[...document.querySelectorAll('.rate-row')];return {first:Math.round(rows[0].getBoundingClientRect().height),second:Math.round(rows[1].getBoundingClientRect().height)}})()");
      console.log("Rates",viewport.width,rateLayout);
      if(process.env.CATALOGUE_SCREENSHOT_DIR)await page.screenshot(join(process.env.CATALOGUE_SCREENSHOT_DIR,"rates-"+viewport.width+".png"));
      await page.click(button("Send",".rail"));
      await waitFor(()=>page.visible(el(".share-selection-summary")),"send");
      const selects=await page.evaluate("Array.from(document.querySelectorAll('.share-workflow .pair select')).slice(0,2).map(e=>({top:e.getBoundingClientRect().top,bottom:e.getBoundingClientRect().bottom}))");
      assert.equal(selects.length,2);
      assert.ok(Math.abs(selects[0].bottom-selects[1].bottom)<=1,"content and expiry controls align");
      await page.evaluate("(()=>{const e=document.querySelector('.share-workflow select');e.value="+JSON.stringify("collection:"+collection)+";e.dispatchEvent(new Event('change',{bubbles:true}));})()");
      await waitFor(()=>page.evaluate(el(".share-collection-name")+".textContent==="+JSON.stringify(collection)),"selected collection");
      assert.match(await page.evaluate(el(".share-counts")+".innerText"),/2 Ready sizes/);
      assert.match(await page.evaluate(el(".share-counts")+".innerText"),/3 products/);
      assert.match(await page.evaluate(el(".share-draft-summary")+".innerText"),/2\s+draft sizes not shared/);
      assert.ok(await page.evaluate(el(".share-access-note")+".innerText.includes('No rates.')"));
      assert.equal(await page.evaluate("document.documentElement.scrollWidth<=innerWidth"),true);
      await page.click(el(".share-rate-option input"));
      assert.match(await page.evaluate(el(".share-access-note")+".innerText"),/Selling rates included/);
      await page.click(el(".share-rate-option input"));
      assert.match(await page.evaluate(el(".share-access-note")+".innerText"),/No rates/);
      const actionLayout=await page.evaluate("(()=>{const a=document.querySelector('.share-actions');const nav=document.querySelector('.rail nav');return {height:Math.round(a.closest('form').getBoundingClientRect().height),bottom:Math.round(a.getBoundingClientRect().bottom),nav:Math.round(nav.getBoundingClientRect().top),targets:[...a.querySelectorAll('button')].map(b=>Math.round(b.getBoundingClientRect().height))}})()");
      assert.ok(actionLayout.targets.every(h=>h>=44));
      if(viewport.mobile) assert.ok(actionLayout.bottom<=actionLayout.nav+1, "Share actions fit above bottom navigation on initial view: "+JSON.stringify(actionLayout));
      console.log("Send",viewport.width,actionLayout);
      if(process.env.CATALOGUE_SCREENSHOT_DIR)await page.screenshot(join(process.env.CATALOGUE_SCREENSHOT_DIR,"send-"+viewport.width+".png"));
      await page.click(button("Preview",".share-actions"));
      await waitFor(()=>page.visible(el('[aria-label="Buyer preview"]')),"preview opens");
      await page.click(button("Prepare link",".share-actions"));
      await waitFor(()=>page.visible(button("Copy link")),"prepared link");
      const [share]=app.shares.get(owner.id).slice(-1);
      assert.equal(share.payload.items.length,2);
      assert.ok(share.payload.items.every(item=>!("rate" in item)&&!("purchase" in item)));
      assert.deepEqual(page.errors,[]);
      assert.deepEqual(page.outside,[]);
    } finally {await page.close();}
  }
});
