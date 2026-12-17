import assert from "node:assert/strict";
import test from "node:test";
import {join} from "node:path";
import {createLocalFixture,owners} from "./local-fixture.mjs";
import {launchChromium,waitFor} from "./chromium.mjs";
const button=(label,scope="body")=>'[...document.querySelectorAll('+JSON.stringify(scope+" button")+')].find(e=>e.textContent.trim()==='+JSON.stringify(label)+'&&!e.disabled&&e.getClientRects().length)';
const el=s=>"document.querySelector("+JSON.stringify(s)+")";
test("collection builder drag, touch fallback, ready-only preview and saved share selection", {timeout:60000},async t=>{
 const app=await createLocalFixture(t,{relational:true}),browser=await launchChromium(),owner=owners.desktop;
 t.after(()=>browser.close());
 const base=structuredClone(app.rows.get(owner.id).document.families[0]);
 for(const mobile of [false,true]){
  const draft={...structuredClone(base),id:"builder-draft",name:"Unverified builder product",collections:[],variants:base.variants.map(v=>({...v,id:"builder-draft-size",ready:false}))};
  const second={...structuredClone(base),id:"builder-second",name:"Second verified product",collections:[],variants:base.variants.map(v=>({...v,id:"builder-second-size"}))};
  app.rows.get(owner.id).document.families=[structuredClone(base),draft,second];
  const page=await browser.newPage(app.origin,mobile?{width:390,height:844,mobile:true}:{width:1366,height:900});
  try{
   await page.navigate();await waitFor(()=>page.visible(button("Sign in")),"sign in");
   await page.focus(el("input[name=email]"));await page.type(owner.email);
   await page.focus(el("input[name=password]"));await page.type(owner.password);
   await page.click(button("Sign in"));await waitFor(()=>page.visible(button("Catalogue builder")),"workspace");
   if (mobile) {
     await page.click(el('label.catalogue-selection:has(input[aria-label='+JSON.stringify("Select "+base.name)+'])'));
     await page.click(button("Create collection from selection"));
   } else await page.click(button("Catalogue builder"));
   await waitFor(()=>page.visible(el(".collection-builder")),"builder");
   if(mobile){
    assert.equal(await page.evaluate("Math.abs(document.querySelector('dialog[open]').getBoundingClientRect().width-innerWidth)<2"),true);
    await page.click(button("Library","dialog .mobile-section-nav"));
    assert.equal(await page.evaluate("document.activeElement.dataset.builderLane"),"builder-library");
   }
   const name="Builder "+(mobile?"mobile":"desktop");
   await page.focus(el(".collection-builder input[placeholder='Enter collection name']"));await page.type(name);
   const readyDrag='button[aria-label='+JSON.stringify("Drag "+base.name)+']';
   if(!mobile){
     await page.evaluate("document.querySelector('.builder-layout').scrollIntoView({block:'center'})");
     await page.drag(el(readyDrag),el(".builder-lane:nth-child(2)"));
     await waitFor(()=>page.evaluate("document.querySelectorAll('.builder-lane:nth-child(2) .builder-product').length===1"),"drag staged");
   }else{
     assert.equal(await page.evaluate("document.querySelector('.builder-lane:nth-child(2) .builder-product').dataset.familyId"),base.id);
   }
   assert.equal(app.rows.get(owner.id).document.collections.includes(name),false);
   await page.click(el('button[aria-label="Add Second verified product"]'));
   if(!mobile){
     await page.evaluate("document.querySelector('.builder-lane:nth-child(2)').scrollIntoView({block:'center'})");
     await page.drag(el('button[aria-label="Drag Second verified product"]'),el(".builder-lane:nth-child(2) .builder-product:first-child"));
     await waitFor(()=>page.evaluate("document.querySelector('.builder-lane:nth-child(2) .builder-product:first-child strong').textContent.includes('Second verified product')"),"desktop drag reorder");
   }else await page.click(el('button[aria-label="Move Second verified product earlier"]'));
   await page.click(el('button[aria-label="Add Unverified builder product"]'));
   await page.click(button("Show preview"));
   await waitFor(()=>page.visible(el(".builder-preview-items")),"preview");
   assert.deepEqual(await page.evaluate("[...document.querySelectorAll('.builder-preview-items b')].map(e=>e.textContent)"),["Second verified product",base.name]);
   assert.equal(await page.evaluate("document.querySelector('dialog').scrollWidth<=document.querySelector('dialog').clientWidth+2"),true);
   if(process.env.CATALOGUE_SCREENSHOT_DIR)await page.screenshot(join(process.env.CATALOGUE_SCREENSHOT_DIR,"collection-builder-"+(mobile?"mobile":"desktop")+".png"));
   await page.click(button("Save & Share"));
   await waitFor(()=>page.visible(el(".send-page .buyer-shares")),"share view");
   assert.equal(await page.evaluate("document.querySelector('.buyer-shares select').value"),"collection:"+name);
   assert.equal(app.rows.get(owner.id).document.families.filter(f=>f.collections.includes(name)).length,3);
   assert.deepEqual(app.rows.get(owner.id).document.collectionOrder.find(entry=>entry.name===name).familyIds,["builder-second",base.id,"builder-draft"]);
   assert.deepEqual(app.rows.get(owner.id).document.families.map(f=>f.id),[base.id,"builder-draft","builder-second"]);
   await page.click(button("Prepare link",".send-page"));
   await waitFor(()=>page.visible(button("Copy link",".send-page")),"link prepared");
   const share=app.shares.get(owner.id)[0];
   assert.equal(share.payload.title,name);
   assert.deepEqual(share.payload.items.map(v=>v.name),["Second verified product",base.name]);
   assert.equal("rate" in share.payload.items[0],false);
   assert.equal("photo" in share.payload.items[0],false);
   assert.deepEqual(page.errors,[]);assert.deepEqual(page.outside,[]);
  }finally{await page.close()}
 }
});
test("private collection copies stay outside buyer views until the owner publishes", {timeout:45000}, async t=>{
 const app = await createLocalFixture(t,{relational:true});
 const browser = await launchChromium();
 t.after(()=>browser.close());
 const owner = owners.desktop;
 const page = await browser.newPage(app.origin,{width:390,height:844,mobile:true});
 try {
  await page.navigate();
  await page.focus(el("input[name=email]"));await page.type(owner.email);
  await page.focus(el("input[name=password]"));await page.type(owner.password);
  await page.click(button("Sign in"));
  await waitFor(()=>page.visible(el(".catalogue-card")),"loaded workspace");
  await page.click(button("Collections",".catalogue-switch"));
  await waitFor(()=>page.visible(el(".catalogue-collections")),"collections tab");
  const source = app.rows.get(owner.id).document.families[0].collections[0];
  const name = source + " (copy)";
  const before = structuredClone(app.rows.get(owner.id).document);
  await page.click(el('button[aria-label='+JSON.stringify("Actions for collection "+source)+']'));
  await page.click(button("Duplicate as private draft","[role=menu]"));
  await page.click(button("Save private draft","dialog"));
  await waitFor(()=>page.visible(button("Edit private draft")),"private draft saved");
  const ownerWorkspace = () => app.rows.get(owner.id).document;
  assert.deepEqual(ownerWorkspace().families,before.families);
  assert.deepEqual(ownerWorkspace().collections,before.collections);
  assert.deepEqual(ownerWorkspace().collectionDrafts[0].familyIds,[before.families[0].id]);
  const buyerStatus = () => page.evaluate("fetch('/api/buyer?collection=' + encodeURIComponent("+JSON.stringify(name)+")).then(r=>r.status)");
  assert.equal(await buyerStatus(),404);
  await page.click(button("Edit private draft"));
  await page.click(button("Publish collection","dialog"));
  await page.click(button("Cancel","dialog[data-confirm]"));
  assert.equal(await buyerStatus(),404);
  await page.click(button("Publish collection","dialog"));
  await page.click(button("Confirm","dialog[data-confirm]"));
  await waitFor(()=>page.evaluate('[...document.querySelectorAll("button.collection-open b")].some(e=>e.textContent==='+JSON.stringify(name)+')'),"published collection");
  assert.equal(await buyerStatus(),200);
  assert.deepEqual(ownerWorkspace().collectionDrafts,[]);
  assert.deepEqual(ownerWorkspace().families[0].collections,[...before.families[0].collections,name]);
  assert.deepEqual(page.errors,[]);
  assert.deepEqual(page.outside,[]);
 } finally { await page.close(); }
});
