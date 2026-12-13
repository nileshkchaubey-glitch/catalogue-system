import assert from "node:assert/strict";
import test from "node:test";
import {join} from "node:path";
import {createLocalFixture,owners} from "./local-fixture.mjs";
import {launchChromium,waitFor} from "./chromium.mjs";
const button=(label,scope="body")=>'[...document.querySelectorAll('+JSON.stringify(scope+" button")+')].find(e=>e.textContent.trim()==='+JSON.stringify(label)+'&&!e.disabled&&e.getClientRects().length)';
const el=s=>"document.querySelector("+JSON.stringify(s)+")";
test("smart sheet stages photos, reviews auto-add, checks edits and saves on desktop and phone",{timeout:90000},async t=>{
 const app=await createLocalFixture(t,{relational:true}), browser=await launchChromium(), owner=owners.desktop;
 t.after(()=>browser.close());
 for(const mobile of [false,true]){
  const page=await browser.newPage(app.origin,mobile?{width:390,height:844,mobile:true}:{width:1366,height:900});
  const name=mobile?"Mobile cups":"Desktop cups";
  const choose=async (selector,value)=>page.evaluate("(()=>{const s="+el(selector)+";s.value="+JSON.stringify(value)+";s.dispatchEvent(new Event('change',{bubbles:true}))})()");
  try{
   await page.navigate();await waitFor(()=>page.visible(button("Sign in")),"sign in");
   await page.focus(el("input[name=email]"));await page.type(owner.email);
   await page.focus(el("input[name=password]"));await page.type(owner.password);
   await page.click(button("Sign in"));await waitFor(()=>page.visible(button("Catalogue builder")),"workspace");
   await page.click(button("Catalogue builder"));
   await page.click(button("Smart sheet · Photos, rows and rules"));
   await page.focus(el(".sheet-head input"));await page.type(name);
   await choose(".sheet-tools select","Silver foil containers");
   await page.click(button("Auto-add Ready"));
   await waitFor(()=>page.visible(el(".sheet-row")),"rule preview");
   await page.evaluate(`(async()=>{
     const canvas=document.createElement('canvas');canvas.width=100;canvas.height=120;
     const file=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg'));
     const dt=new DataTransfer();
     dt.items.add(new File([file],'${mobile?"Small":"Large"}_Tray_350ml.jpg',{type:"image/jpeg"}));
     const input=document.querySelector('.smart-sheet input[multiple]');
     input.files=dt.files;input.dispatchEvent(new Event('change',{bubbles:true}));
   })()`);
   await waitFor(()=>page.visible(el(".sheet-row img[src^=blob]")),"photo preview");
   assert.equal(await page.evaluate(el(".sheet-row input[data-name]")+".value"),mobile?"Small Tray":"Large Tray");
   await choose(".sheet-row label:nth-of-type(4) select","Pack");
   await page.focus(el(".sheet-row input[data-name]"));await page.key("Enter");
   assert.equal(await page.evaluate("document.activeElement.tagName"),"SELECT");
   await page.focus(el(".sheet-row input[inputmode]"));await page.type("15");
   assert.equal(await page.evaluate("[...document.querySelectorAll('.smart-sheet,.sheet-row')].every(e=>e.scrollWidth<=e.clientWidth+2)"),true);
   if(process.env.CATALOGUE_SCREENSHOT_DIR)await page.screenshot(join(process.env.CATALOGUE_SCREENSHOT_DIR,name+".png"));
   await page.key("KeyS",2);
   await page.click(button("Cancel","dialog[data-confirm]"));
   assert.equal(app.rows.get(owner.id).document.collections.includes(name),false);
   await page.click(button("Save sheet"));
   await page.click(button("Confirm","dialog[data-confirm]"));
   await waitFor(()=>page.evaluate("!document.querySelector('.smart-sheet') || document.querySelector('.sheet-head [role=alert]')!==null"),"save");
   assert.equal(await page.evaluate("document.querySelector('.sheet-head [role=alert]')?.textContent || ''"),"");
   const doc=app.rows.get(owner.id).document;
   assert.equal(doc.catalogueRules.find(r=>r.name===name).category,"Silver foil containers");
   assert.equal(doc.families.filter(f=>f.collections.includes(name)).length,2);
   const product=doc.families.at(-1);
   assert.ok(product.photo);assert.equal(product.variants[0].ready,false);assert.equal(Number(product.variants[0].rate),15);
   assert.deepEqual(page.errors,[]);assert.deepEqual(page.outside,[]);
  }finally{await page.close()}
 }
});

test("50 photos, local English OCR and grouped sizes stay private until review", {timeout:90000},async t=>{
 const app=await createLocalFixture(t,{relational:true}),browser=await launchChromium(),owner=owners.desktop;
 t.after(()=>browser.close());
 const page=await browser.newPage(app.origin,{width:1280,height:850});
 try {
  await page.navigate();await waitFor(()=>page.visible(button("Sign in")),"sign in");
  await page.focus(el("input[name=email]"));await page.type(owner.email);
  await page.focus(el("input[name=password]"));await page.type(owner.password);
  await page.click(button("Sign in"));await page.click(button("Catalogue builder"));
  await page.click(button("Smart sheet · Photos, rows and rules"));
  await page.focus(el(".sheet-head input"));await page.type("Batch test");
  await page.evaluate(`(async()=>{
   const selectors=document.querySelectorAll('.sheet-tools select');
   for(const [i,s] of [...selectors].entries()){
     s.value=i===0?"Silver foil containers":"Pack";
     s.dispatchEvent(new Event('change',{bubbles:true}));
   }
   const c=document.createElement('canvas');c.width=640;c.height=200;
   const ctx=c.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,640,200);
   ctx.fillStyle='black';ctx.font='bold 52px Arial';ctx.fillText('Paper Cup',60,90);ctx.fillText('250 ml',60,160);
   const blob=await new Promise(resolve=>c.toBlob(resolve,'image/jpeg'));
   const dt=new DataTransfer();
   for(let i=0;i<50;i++)dt.items.add(new File([blob],i?'Test_Tray_'+i+'ml.jpg':'IMG_2345.jpg',{type:'image/jpeg'}));
   const input=document.querySelector('.smart-sheet input[multiple]');
   input.files=dt.files;input.dispatchEvent(new Event('change',{bubbles:true}));
  })()`);
  await waitFor(()=>page.evaluate("document.querySelectorAll('.sheet-row').length===50"),"50 staged rows");
  assert.equal(await page.evaluate(el(".sheet-row label:nth-of-type(4) select")+".value"),"Pack");
  await page.click(button("Read 1 labels locally"));
  await waitFor(()=>page.evaluate(el(".smart-sheet")+".dataset.working==='false'"),"local label read",30000);
  assert.match(await page.evaluate(el(".sheet-row input[data-name]")+".value"),/Paper Cup/i);
  assert.equal(app.rows.get(owner.id).document.families.length,1);
  await page.click(button("Save sheet"));
  assert.equal(await page.evaluate("document.querySelector('.sheet-head [role=alert]')?.textContent || ''"),"");
  await page.click(button("Confirm","dialog[data-confirm]"));
  await waitFor(()=>page.evaluate("!document.querySelector('.smart-sheet') || !!document.querySelector('.sheet-head [role=alert]')"),"50 staged uploads",45000);
  assert.equal(await page.evaluate("document.querySelector('.sheet-head [role=alert]')?.textContent || ''"),"");
  const group=app.rows.get(owner.id).document.families.find(f=>f.name==="Test Tray");
  assert.equal(group.variants.length,49);
  assert.ok(group.variants.every(v=>!v.ready && v.overridePhoto && v.rate===""));
  assert.deepEqual(page.errors,[]);assert.deepEqual(page.outside,[]);
 }finally{await page.close()}
});
