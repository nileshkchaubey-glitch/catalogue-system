import assert from "node:assert/strict";
import test from "node:test";
import { createLocalFixture, owners } from "./local-fixture.mjs";
import { launchChromium, waitFor } from "./chromium.mjs";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";

const element = s => "document.querySelector("+JSON.stringify(s)+")";
const button = (label,scope="body") => "[...document.querySelectorAll("+JSON.stringify(scope+" button")+")].find(e=>e.textContent.trim()==="+JSON.stringify(label)+"&&!e.disabled&&e.getClientRects().length)";
const closed = async page=>{
  try { await waitFor(async()=>!(await page.visible(element("dialog[open]"))),"dialog closed"); }
  catch(error){const details=await page.evaluate("({alert:document.querySelector(\"dialog[open] [role=alert]\")?.textContent,working:document.querySelector(\"dialog[open] form\")?.dataset.working,dirty:document.querySelector(\"dialog[open] form\")?.dataset.dirty})");throw Error(error.message+"; synthetic fixture state: "+JSON.stringify(details));}
};
async function fill(page,selector,value) {
  await page.focus(element(selector));await page.type(value);
}
async function select(page,selector,value) {
  await page.evaluate("(() => { const e="+element(selector)+";e.value="+JSON.stringify(value)+";e.dispatchEvent(new Event('change',{bubbles:true})); })()");
}
async function upload(page,selector,color) {
  await page.evaluate("(async()=>{const canvas=document.createElement('canvas');canvas.width=80;canvas.height=60;const ctx=canvas.getContext('2d');ctx.fillStyle="+JSON.stringify(color)+";ctx.fillRect(0,0,80,60);const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',.8));const dt=new DataTransfer();dt.items.add(new File([blob],'synthetic.jpg',{type:'image/jpeg'}));const input="+element(selector)+";input.files=dt.files;input.dispatchEvent(new Event('change',{bubbles:true}));})()");
}
async function screenshot(page,name) {
  if(!process.env.CATALOGUE_SCREENSHOTS_DIR)return;
  await mkdir(process.env.CATALOGUE_SCREENSHOTS_DIR,{recursive:true});
  await page.screenshot(join(process.env.CATALOGUE_SCREENSHOTS_DIR,name+".png"));
}
test("brand entry, shared photos, fallback and independent price edits", {timeout:60000},async t=>{
  const app=await createLocalFixture(t,{relational:true}),browser=await launchChromium(),owner=owners.desktop;
  t.after(()=>browser.close());
  const page=await browser.newPage(app.origin,{width:1366,height:900});
  await page.navigate();
  await fill(page,"input[name=email]",owner.email);await fill(page,"input[name=password]",owner.password);
  await page.click(button("Sign in"));await waitFor(()=>page.visible(button("New product",".heading-actions")),"workspace ready");
  await page.click(button("New product",".heading-actions"));
  await waitFor(()=>page.visible(element(".fast-entry-row")),"Fast Entry");
  await fill(page,"dialog input[maxlength='100']","Synthetic branded sample");
  const row=(i,key)=>".fast-entry-row:nth-child("+i+") input[data-field="+key+"]";
  await page.click(element(".fast-entry-row:nth-child(1) .entry-variant-more summary"));
  await fill(page,row(1,"brand"),"Sample A");await fill(page,row(1,"size"),"5 L");await fill(page,row(1,"purchase"),"50");await fill(page,row(1,"rate"),"100");await fill(page,row(1,"mrp"),"120");
  await page.click(button("Add size","dialog"));
  await page.click(element(".fast-entry-row:nth-child(2) .entry-variant-more summary"));
  await fill(page,row(2,"brand"),"Sample B");await fill(page,row(2,"size"),"5 L");await fill(page,row(2,"rate"),"150");await fill(page,row(2,"mrp"),"180");
  await page.click(button("Add size","dialog"));
  await page.click(element(".fast-entry-row:nth-child(3) .entry-variant-more summary"));
  await fill(page,row(3,"brand"),"Sample A");await fill(page,row(3,"size"),"10 L");await fill(page,row(3,"rate"),"190");
  assert.deepEqual(await page.evaluate("[...document.querySelectorAll(\".fast-entry-row\")].map(row=>[row.querySelector(\"[data-field=brand]\").value,row.querySelector(\"[data-field=size]\").value,row.querySelector(\"[data-field=rate]\").value])"),[["Sample A","5 L","100"],["Sample B","5 L","150"],["Sample A","10 L","190"]]);
  // Main gallery and brand gallery both use the real private upload API.
  await upload(page,"dialog .fast-entry-shared input[type=file]:not([capture])","#64748b");
  await waitFor(()=>page.visible(element("dialog .fast-entry-shared .gallery-photo")),"main photo uploaded");
  await page.click(element(".brand-gallery summary"));
  await select(page,".brand-gallery select","sample a");
  await upload(page,".brand-gallery input[type=file]","#4f46e5");
  await waitFor(async()=>await page.visible(element(".brand-gallery .gallery-photo"))&&await page.evaluate("document.querySelector(\".fast-entry-workspace\").dataset.working===\"false\""),"brand photo uploaded and entry idle");
  await screenshot(page,"desktop-branded-entry");
  await page.click(button("Save Draft","dialog"));await page.click(button("Confirm", "dialog[data-confirm]"));await closed(page);
  const family=app.rows.get(owner.id).document.families.find(f=>f.name==="Synthetic branded sample");
  assert.ok(family);assert.equal(family.brandImages.length,1);assert.notEqual(family.photo,family.brandImages[0].pictures[0]);
  assert.deepEqual(family.variants.map(v=>[v.brand,v.variant,v.rate,v.ready]),[["Sample A","5 L","100.00",false],["Sample B","5 L","150.00",false],["Sample A","10 L","190.00",false]]);
  await select(page,"[aria-label='Filter by brand']","brand:sample b");
  const card=element(".catalogue-card[data-product-id='"+family.id+"']");
  assert.equal(await page.evaluate(card+".querySelector('img').getAttribute('src')"),family.photo);
  assert.ok(await page.evaluate(card+".innerText.includes('150.00')"));
  assert.equal(await page.evaluate(card+".innerText.includes('190.00')"),false);
  await select(page,"[aria-label='Filter by brand']","brand:sample a");
  assert.equal(await page.evaluate(card+".querySelector('img').getAttribute('src')"),family.brandImages[0].pictures[0]);
  await screenshot(page,"desktop-brand-filter");
  await page.click(button("Rates",".rail"));await page.click(button("Update rates",".heading-actions"));
  await fill(page,"input[aria-label='New rate for Synthetic branded sample Sample B 5 L']","155");
  await page.click(button("Review rates","dialog"));await page.click(button("Confirm rates","dialog"));await closed(page);
  assert.deepEqual(app.rows.get(owner.id).document.families.find(f=>f.id===family.id).variants.map(v=>v.rate),["100.00","155.00","190.00"]);
  await page.click(button("Products",".rail"));
  await screenshot(page,"desktop-brand-products");
  assert.deepEqual(page.errors,[]);
});

for (const viewport of [{width:1366,height:900},{width:390,height:844,mobile:true}]) {
 test("entry workspace "+viewport.width+" supports fast safe row creation and photo overview", {timeout:60000},async t=>{
  const app=await createLocalFixture(t,{relational:true}),browser=await launchChromium(),owner=owners.desktop;
  t.after(()=>browser.close());
  const page=await browser.newPage(app.origin,viewport);
  await page.navigate();await fill(page,"input[name=email]",owner.email);await fill(page,"input[name=password]",owner.password);
  await page.click(button("Sign in"));await waitFor(()=>page.visible(button("New product",".heading-actions")),"workspace");
  await page.click(button("New product",".heading-actions"));
  await fill(page,"dialog input[maxlength='100']","Synthetic workspace sample");
  const row=(i,key)=>".fast-entry-row:nth-child("+i+") [data-field="+key+"]";
  await page.click(element(".fast-entry-row:nth-child(1) .entry-variant-more summary"));
  await fill(page,row(1,"brand"),"Fixture brand");
  if(!viewport.mobile) {
   await page.focus(element(row(1,"size")));await page.type("5 L");await page.key("Enter");assert.equal(await page.evaluate("document.activeElement.dataset.field"),"unit");
  }else await fill(page,row(1,"size"),"5 L");
  await select(page,row(1,"unit"),"Pack");await fill(page,row(1,"purchase"),"50");await fill(page,row(1,"rate"),"100");await fill(page,row(1,"mrp"),"120");
  await page.click(element("[aria-label='Copy setup for variant 1']"));
  await waitFor(()=>page.visible(element(row(2,"size"))),"new variant row");
  assert.equal(await page.evaluate(element(row(2,"brand"))+".value"),"Fixture brand");
  assert.equal(await page.evaluate(element(row(2,"unit"))+".value"),"Pack");
  for(const field of ["size","purchase","rate","mrp"]) assert.equal(await page.evaluate(element(row(2,field))+".value"),"");
  await fill(page,row(2,"size"),"10 L");await fill(page,row(2,"rate"),"190");
  await page.click(element(".entry-extra-tools summary"));
  await page.click(element(".entry-extra-tools details summary"));
  const overview=element(".entry-metrics");
  assert.deepEqual(await page.evaluate("[..."+overview+".querySelectorAll('dd')].map(e=>e.textContent)"),["2","1","2/2","0/2"]);
  assert.ok(await page.evaluate("(()=>{const d=document.querySelector('dialog[open]');return d.scrollWidth<=d.clientWidth+1})()"),"dialog has no horizontal overflow");
  assert.deepEqual(await page.evaluate("[...document.querySelectorAll('.fast-entry-row input:not([hidden]),.fast-entry-row select,.entry-row-actions button,.fast-entry-row .photo-drop-buttons button')].filter(e=>e.getClientRects().length&&(e.getBoundingClientRect().height<44||e.getBoundingClientRect().width<44)).map(e=>e.getAttribute('aria-label'))"),[]);
  await screenshot(page,viewport.mobile?"mobile-fast-entry-workspace":"desktop-fast-entry-workspace");
  await page.click(button("Save Draft","dialog"));await page.click(button("Confirm", "dialog[data-confirm]"));await closed(page);
  const family=app.rows.get(owner.id).document.families.find(f=>f.name==="Synthetic workspace sample");
  assert.ok(family);assert.deepEqual(family.variants.map(v=>[v.brand,v.variant,v.unit,v.rate]),[["Fixture brand","5 L","Pack","100.00"],["Fixture brand","10 L","Pack","190.00"]]);
  await page.click(element("[aria-label='Edit Synthetic workspace sample']"));
  await waitFor(()=>page.visible(element(".variant-picker")),"visual variant picker");
  if(viewport.mobile){
   await page.click(button("Variants","dialog .mobile-section-nav"));
   assert.equal(await page.evaluate("document.activeElement.classList.contains('family-variants')"),true);
   assert.ok(await page.evaluate("Math.abs(document.querySelector('dialog[open]').getBoundingClientRect().width-innerWidth)<2"));
  }
  await page.click(element(".variant-picker button:nth-child(2)"));
  assert.equal(await page.evaluate(element(".variant-picker button[aria-pressed=true] b")+".textContent"),"Fixture brand · 10 L");
  assert.ok(await page.evaluate("document.querySelector('.active-variant-heading').innerText.includes('10 L')"));
  assert.ok(await page.evaluate("(()=>{const d=document.querySelector('dialog[open]');return d.scrollWidth<=d.clientWidth+1})()"),"editor has no horizontal overflow");
  await screenshot(page,viewport.mobile?"mobile-edit-workspace":"desktop-edit-workspace");
  await page.key("Escape");
  await waitFor(()=>page.evaluate('!!document.querySelector("dialog[open]") && !document.querySelector(".size-photo-header [data-dialog-back]")'),"Escape closes only the selected size photo");
  await page.key("Escape");await closed(page);
  assert.deepEqual(page.errors,[]);
 });
}
