import assert from "node:assert/strict";
import test from "node:test";
import {join} from "node:path";
import {createLocalFixture,owners} from "./local-fixture.mjs";
import {launchChromium,waitFor} from "./chromium.mjs";
const button=label=>'[...document.querySelectorAll("button")].find(e=>e.textContent.trim()==='+JSON.stringify(label)+' && !e.disabled && e.getClientRects().length)';
const el=s=>"document.querySelector("+JSON.stringify(s)+")";
test("dashboard derives live fixture counts, opens existing entry and persists owner-local note ordering", {timeout:60000},async t=>{
 const app=await createLocalFixture(t,{relational:true}),browser=await launchChromium(),owner=owners.desktop;
 t.after(()=>browser.close());
 for(const mobile of [false,true]){
  const page=await browser.newPage(app.origin,mobile?{width:390,height:844,mobile:true}:{width:1366,height:900});
  try{
   await page.navigate();await waitFor(()=>page.visible(button("Sign in")),"sign in");
   await page.focus(el("input[name=email]"));await page.type(owner.email);
   await page.focus(el("input[name=password]"));await page.type(owner.password);
   await page.click(button("Sign in"));await waitFor(()=>page.visible(button("New product")),"workspace");
   await page.click(button("Dashboard"));await waitFor(()=>page.visible(el(".smart-stat-grid")),"dashboard");
   assert.deepEqual(await page.evaluate("[...document.querySelectorAll('.smart-stat strong')].map(e=>e.textContent)"),["1","1","0","0",String(app.rows.get(owner.id).document.collections.length),"0"]);
   assert.equal(await page.evaluate("document.documentElement.scrollWidth<=innerWidth"),true);
   if(process.env.CATALOGUE_SCREENSHOT_DIR) await page.screenshot(join(process.env.CATALOGUE_SCREENSHOT_DIR,"smart-dashboard-"+(mobile?"mobile":"desktop")+".png"));
   await page.click(el('.smart-stat:nth-child(2)'));await waitFor(()=>page.visible(el(".smart-queue-item")),"ready queue");assert.equal(await page.evaluate("document.querySelector('.smart-queue-item strong').textContent"),"Desktop fixture tray");
   await page.click(el('.smart-stat:nth-child(3)'));await waitFor(()=>page.evaluate("document.querySelector('.smart-filter button[aria-pressed=true]').textContent==='Photos'"),"photo queue");
   await page.click(button("Start entry"));await waitFor(()=>page.visible(el("dialog[open]")),"existing entry");
   await page.key("Escape");await waitFor(async()=>!await page.visible(el("dialog[open]")),"close entry");
   await page.click(button("Add note"));await page.focus(el('textarea[aria-label="Private note 1"]'));await page.type("First reminder");
   await page.click(button("Add note"));await page.focus(el('textarea[aria-label="Private note 1"]'));await page.type("Second reminder");
   await page.click(el('button[aria-label="Move note 1 later"]'));
   assert.deepEqual(await page.evaluate("[...document.querySelectorAll('.smart-note textarea')].map(e=>e.value)"),["First reminder","Second reminder"]);
   await page.evaluate("document.querySelector('.smart-note-grid').scrollIntoView({block:'center'})");
   await page.drag(el('button[aria-label="Drag note 1"]'),el(".smart-note:nth-child(2)"));
   await waitFor(()=>page.evaluate("[...document.querySelectorAll('.smart-note textarea')].map(e=>e.value).join('|')==='Second reminder|First reminder'"),"pointer reorder");
   if(process.env.CATALOGUE_SCREENSHOT_DIR) await page.screenshot(join(process.env.CATALOGUE_SCREENSHOT_DIR,"smart-notes-"+(mobile?"mobile":"desktop")+".png"));
   // dnd-kit intentionally retains document click suppression for 50 ms after drop.
   // Allow that pointer-release cleanup before beginning a separate navigation gesture.
   await new Promise(resolve=>setTimeout(resolve,80));
   const navHit=await page.evaluate("(()=>{const b=[...document.querySelectorAll('.rail nav button')].find(b=>b.textContent.trim()==='Products');const r=b.getBoundingClientRect();return {rect:[r.x,r.y,r.width,r.height],hit:document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)?.closest('button')?.textContent.trim(),active:document.querySelector('.rail nav [aria-current]')?.textContent.trim(),scroll:scrollY}})()");
   await page.click(button("Products"));
   try{await waitFor(()=>page.visible(button("New product")),"products")}catch(error){console.log("NAV DIAG",mobile,navHit,await page.evaluate("({active:document.querySelector('.rail nav [aria-current]')?.textContent.trim(),scroll:scrollY,heading:document.querySelector('h1')?.textContent})"));throw error}
   await page.click(button("Dashboard"));await waitFor(()=>page.visible(el(".smart-note-grid")),"notes reopened");
   assert.deepEqual(await page.evaluate("[...document.querySelectorAll('.smart-note textarea')].map(e=>e.value)"),["Second reminder","First reminder"]);
   await page.click(button("Send"));await waitFor(()=>page.visible(el(".send-page")),"send");
   assert.equal(await page.evaluate("document.body.innerText.includes('First reminder')"),false);
   assert.deepEqual(page.errors,[]);assert.deepEqual(page.outside,[]);
  }finally{await page.close()}
 }
});