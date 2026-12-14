import assert from "node:assert/strict";
import test from "node:test";
import {join} from "node:path";
import {createLocalFixture,owners,photoRoute} from "./local-fixture.mjs";
import {launchChromium,waitFor} from "./chromium.mjs";
const button=(label,scope="body")=>'[...document.querySelectorAll('+JSON.stringify(scope+" button")+')].find(e=>e.textContent.trim()==='+JSON.stringify(label)+'&&!e.disabled&&e.getClientRects().length)';
const el=s=>"document.querySelector("+JSON.stringify(s)+")";
const photoCheckbox=el(".visual-media-item input[type=checkbox]");

async function clickControl(page,expression,label){
 assert.equal(await page.evaluate(`(() => {
  const control = ${expression};
  if (!control || control.disabled) return false;
  control.scrollIntoView({block:"center",inline:"center",behavior:"instant"});
  const {x,y,width,height} = control.getBoundingClientRect();
  return control.contains(document.elementFromPoint(x+width/2,y+height/2));
 })()`),true,`${label} is enabled and receives the click at its scrolled center`);
 await page.click(expression);
}

async function assertPhotoSelection(page,selected){
 assert.deepEqual(await page.evaluate(`(() => {
  const checkbox = ${photoCheckbox};
  return [checkbox.checked,checkbox.closest(".visual-media-item").dataset.selected];
 })()`),[selected,String(selected)],"native checkbox and React photo selection agree");
}

test("visual image assignments stage, cancel, save and respect brand and size destinations", {timeout:60000},async t=>{
 const app=await createLocalFixture(t,{relational:true}),browser=await launchChromium(),owner=owners.desktop;
 t.after(()=>browser.close());
 const base=structuredClone(app.rows.get(owner.id).document.families[0]);
 for(const mobile of [false,true]){
  const family={...structuredClone(base),id:"photo-target",name:"Photo fixture target",photo:"",gallery:[],variants:[{...base.variants[0],id:"photo-target-v1",brand:"Brand A",ready:false,overridePhoto:""},{...base.variants[0],id:"photo-target-v2",brand:"Brand B",ready:false,overridePhoto:""}]};
  app.rows.get(owner.id).document.families=[family,structuredClone(base)];
  const page=await browser.newPage(app.origin,mobile?{width:390,height:844,mobile:true}:{width:1366,height:900});
  try{
   await page.navigate();await waitFor(()=>page.visible(button("Sign in")),"sign in");
   await page.focus(el("input[name=email]"));await page.type(owner.email);
   await page.focus(el("input[name=password]"));await page.type(owner.password);
   await page.click(button("Sign in"));await page.click(button("More"));await waitFor(()=>page.visible(button("Add photos")),"workspace");
   await page.click(button("Add photos"));await waitFor(()=>page.visible(el(".photo-drag-handle")),"private photo list");
   const target=".photo-drop-target:first-child";
   const queueSelected=button("Queue selected photos",target);
   const record=()=>app.rows.get(owner.id).document.families.find(f=>f.id===family.id);
   if(!mobile){
    await page.evaluate("document.querySelector('.photo-drag-handle').scrollIntoView({block:'center'})");
    await page.drag(el(".photo-drag-handle"),el(target));
   }else{
    await clickControl(page,photoCheckbox,"Mobile photo checkbox");
    await assertPhotoSelection(page,true);
    await clickControl(page,queueSelected,"Queue selected photos");
   }
   assert.equal(record().photo,"");
   assert.equal(await page.evaluate("document.querySelectorAll('.photo-queue-thumbs img').length"),1);
   await clickControl(page,button("Clear queue"),"Clear queue");
   assert.equal(await page.evaluate("document.querySelectorAll('.photo-queue-thumbs img').length"),0);
   assert.equal(record().photo,"");
   await assertPhotoSelection(page,mobile);
   if(!mobile){
    await clickControl(page,photoCheckbox,"Desktop photo checkbox after drop");
    await assertPhotoSelection(page,true);
   }
   await clickControl(page,queueSelected,"Queue selected photos after clearing");
   assert.equal(record().photo,"");
   if(process.env.CATALOGUE_SCREENSHOT_DIR){await page.evaluate("document.querySelector('.photo-queue').scrollIntoView({block:'center'})");await page.screenshot(join(process.env.CATALOGUE_SCREENSHOT_DIR,"photo-assignment-"+(mobile?"mobile":"desktop")+".png"));}
   await page.click(button("Confirm assignments (1)"));
   await waitFor(()=>record().photo===photoRoute,"shared photo saved");
   assert.equal(record().variants.every(v=>!v.ready),true);
   await page.click(el(".visual-media-item input[type=checkbox]"));
   await page.evaluate("(()=>{const s=document.querySelector('.photo-drop-target:first-child select');s.value=[...s.options].find(o=>o.textContent==='Brand: Brand A').value;s.dispatchEvent(new Event('change',{bubbles:true}));})()");
   await page.click(button("Queue selected photos",target));await page.click(button("Confirm assignments (1)"));
   await waitFor(()=>record().brandImages?.some(b=>b.brand==="Brand A"&&b.pictures[0]===photoRoute),"brand photo saved");
   assert.equal(record().variants.find(v=>v.brand==="Brand B").overridePhoto,"");
   await page.click(el(".visual-media-item input[type=checkbox]"));
   await page.evaluate("(()=>{const s=document.querySelector('.photo-drop-target:first-child select');s.value=[...s.options].find(o=>o.textContent.startsWith('Size: Brand B')).value;s.dispatchEvent(new Event('change',{bubbles:true}));})()");
   await page.click(button("Queue selected photos",target));await page.click(button("Confirm assignments (1)"));
   await waitFor(()=>record().variants.find(v=>v.brand==="Brand B").overridePhoto===photoRoute,"variant photo saved");
   assert.equal(record().variants.find(v=>v.brand==="Brand A").overridePhoto,"");
   assert.equal(record().photo,photoRoute);
   assert.equal(await page.evaluate("document.querySelector('dialog').scrollWidth<=document.querySelector('dialog').clientWidth+2"),true);
   assert.deepEqual(page.errors,[]);assert.deepEqual(page.outside,[]);
  }finally{await page.close()}
 }
});
