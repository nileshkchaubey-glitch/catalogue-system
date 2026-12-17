import assert from "node:assert/strict";
import test from "node:test";
import {join} from "node:path";
import axe from "axe-core";
import {createLocalFixture,owners,photoRoute} from "./local-fixture.mjs";
import {launchChromium,waitFor} from "./chromium.mjs";

const el = s => "document.querySelector("+JSON.stringify(s)+")";
const button = (name,scope="body") => '[...document.querySelectorAll('+JSON.stringify(scope+" button")+')].find(b=>b.textContent.trim()==='+JSON.stringify(name)+'&&b.getClientRects().length&&!b.disabled)';
async function sample(colour,size) {
  const canvas=document.createElement("canvas");
  canvas.width=canvas.height=500;
  const ctx=canvas.getContext("2d");
  ctx.fillStyle="#fff2e5";ctx.fillRect(0,0,500,500);
  ctx.fillStyle=colour;
  ctx.beginPath();ctx.moveTo(126,118);ctx.lineTo(374,118);ctx.lineTo(334,409);ctx.lineTo(166,409);ctx.closePath();ctx.fill();
  ctx.fillStyle="#fff";ctx.fillRect(119,103,262,21);
  ctx.font="bold 34px sans-serif";ctx.textAlign="center";ctx.fillText(size,250,260);
  const files=new DataTransfer();
  files.items.add(new File([await new Promise(r=>canvas.toBlob(r))],"cup.png",{type:"image/png"}));
  document.querySelector(".run-image").dispatchEvent(new DragEvent("drop",{bubbles:true,cancelable:true,dataTransfer:files}));
}

for (const width of [390,1366,320,768]) test("Guided size photos, Back and product switching at "+width,{timeout:110000},async t=>{
  const app=await createLocalFixture(t,{relational:true});
  const owner=owners.desktop, doc=()=>app.rows.get(owner.id).document;
  const base=doc().families[0], variant=base.variants[0];
  doc().families=[
    {...base,id:"cups",category:"Paper tea cups",collections:["Tea & Café"],name:"Paper Coffee Cup",photo:"",
      variants:["100 ml","150 ml","250 ml"].map((size,i)=>({...variant,id:"cup-"+i,variant:size,overridePhoto:i===0?photoRoute:"",ready:i===0}))},
    {...base,id:"tray",name:"Serving Tray",photo:"",variants:[{...variant,id:"tray-v",ready:false}]},
    {...base,id:"plate",name:"Areca Plate",category:"Areca plates",variants:[{...variant,id:"plate-v",variant:"10 inch"}]},
  ];
  const original=structuredClone(doc());
  const browser=await launchChromium();
  t.after(()=>browser.close());
  const page=await browser.newPage(app.origin,{width,height:width===320?640:844,mobile:width<800});
  const see=s=>waitFor(()=>page.visible(el(s)),s,12000);
  const click=s=>page.click(el(s));
  const shot=async name=>{
    if(process.env.CATALOGUE_SCREENSHOT_DIR)await page.screenshot(join(process.env.CATALOGUE_SCREENSHOT_DIR,name+"-"+width+".png"));
    assert.equal(await page.evaluate("document.querySelector('dialog[open]').scrollWidth<=document.querySelector('dialog[open]').clientWidth+1"),true);
  };
  const audit=async()=>{
    await page.evaluate(axe.source);
    assert.deepEqual(await page.evaluate('(async()=> (await axe.run("dialog[open]",{runOnly:["wcag2a","wcag2aa","wcag21a","wcag21aa"]})).violations.map(v=>[v.id,v.nodes[0].target]))()'),[]);
  };
  const drop=async(colour,size)=>{
    await page.evaluate("("+sample.toString()+")("+JSON.stringify(colour)+","+JSON.stringify(size)+")");
    await see(".run-image img");
    await waitFor(()=>page.visible(el(".size-run footer button:enabled")),"photo checked");
  };
  try{
    await page.navigate();await waitFor(()=>page.visible(button("Sign in")),"sign in");
    for(const key of ["email","password"]){await page.focus(el("input[name="+key+"]"));await page.type(owner[key]);}
    await page.click(button("Sign in"));
    await see(".catalogue-card");
    await click('button[data-issue="missing-photo"]');
    await click(".run-start button");
    await see(".size-run");
    assert.equal(await page.evaluate(el(".run-sizes [aria-pressed=true]")+".innerText.trim()"),"150 ml");
    assert.ok(await page.evaluate(el(".run-sizes button")+".disabled"));
    assert.equal(await page.evaluate(el(".size-run input[capture]")+".getAttribute('capture')"),"environment");
    await drop("#bc3241","150 ml");
    await shot("size");
    assert.ok(await page.evaluate(el(".size-run footer .primary")+".getBoundingClientRect().bottom<=innerHeight+1"));
    if(width===390)await audit();
    await page.evaluate("history.back()");await see("dialog[data-confirm]");
    await page.click(button("Discard","dialog[data-confirm]"));
    await waitFor(()=>page.evaluate("!document.querySelector('dialog[open]')"),"discard");
    assert.deepEqual(doc(),original);
    assert.equal(app.audit.filter(r=>r.method==="POST"&&r.pathname.includes("/object/catalogue-media/")).length,0);
    await click(".run-start button");
    await see(".size-run");
    await drop("#bc3241","150 ml");
    await click(".run-sizes button:last-child");
    assert.equal(await page.evaluate("!!document.querySelector('.run-image img')"),false);
    await drop("#11534c","250 ml");
    await click(".run-image button");
    await click(".size-run footer .primary");
    await waitFor(()=>page.evaluate("document.querySelector('.run-sizes [aria-pressed=true]')?.innerText.trim()==='250 ml'"),"next missing size");
    await waitFor(()=>page.evaluate("document.querySelectorAll('.run-sizes button:disabled').length===2"),"saved first photo");
    const cups=()=>doc().families.find(f=>f.id==="cups");
    assert.equal(cups().variants[0].overridePhoto,photoRoute);
    assert.equal(cups().variants[0].ready,true);
    assert.ok(cups().variants[1].overridePhoto);
    assert.equal(cups().variants[2].overridePhoto,"");
    const expected=structuredClone(original.families[0]);
    expected.variants[1].overridePhoto=cups().variants[1].overridePhoto;
    expected.variants[1].ready=false;
    assert.deepEqual(cups(),expected);
    await drop("#11534c","250 ml");
    await click(".size-run footer .primary");
    await waitFor(()=>page.evaluate("document.querySelector('.run-context h3')?.textContent==='Serving Tray'"),"next product");
    assert.notEqual(cups().variants[1].overridePhoto,cups().variants[2].overridePhoto);
    assert.deepEqual(cups().variants.map(v=>v.ready),[true,false,false]);
    await page.click(button("Skip product"));
    await waitFor(()=>page.evaluate("!document.querySelector('dialog[open]')"),"queue closed");
    assert.deepEqual(doc().families.find(f=>f.id==="tray"),original.families[1]);
    await click('button[data-issue=""]');
    if(width===1366){
      await click('[data-product-id="cups"] .edit-action');
      await see(".product-rail");
      await click(".variant-picker button:nth-child(2)");
      await waitFor(()=>page.evaluate("document.querySelector('.active-variant-photo img')?.naturalWidth>0"),"saved preview");
      await page.evaluate("document.querySelector('.workbench-dialog form').scrollTop=0");
      await shot("workbench");
      await audit();
      const name=el('.workbench-dialog input[placeholder="Enter product name"]');
      await page.focus(name);await page.type(" updated");
      const other='.product-rail [data-product="tray"]';
      await click(other);await page.click(button("Keep Editing","dialog[data-confirm]"));
      assert.match(await page.evaluate(name+".value"),/updated/);
      await click(other);await page.click(button("Save Draft","dialog[data-confirm]"));
      await waitFor(()=>page.evaluate(name+".value==='Serving Tray'"),"switch after saving");
      assert.match(cups().name,/updated/);
      await click('.product-rail [data-product="cups"]');
      await waitFor(()=>page.evaluate(name+".value.includes('updated')"),"switch back");
      await page.key("Escape");
    }
    assert.deepEqual(page.errors,[]);assert.deepEqual(page.outside,[]);
  }finally{await page.close()}
});
