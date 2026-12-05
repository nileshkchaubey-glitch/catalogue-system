import assert from "node:assert/strict";
import test from "node:test";
import {join} from "node:path";
import {createLocalFixture,owners} from "./local-fixture.mjs";
import {launchChromium,waitFor} from "./chromium.mjs";
const button=label=>'[...document.querySelectorAll("button")].find(e=>e.textContent.trim()==='+JSON.stringify(label)+' && !e.disabled && e.getClientRects().length)';
const el=s=>"document.querySelector("+JSON.stringify(s)+")";
const navButton=label=>'[...document.querySelectorAll(".rail nav button")].find(e=>e.textContent.trim()==='+JSON.stringify(label)+')';
const noteOrder="[...document.querySelectorAll('.smart-note textarea')].map(note=>note.value)";
const noteButton=label=>el(`.smart-note button[aria-label="${label}"]`);
test("dashboard opens existing entry and keeps navigation responsive after mouse and touch note drags", {timeout:60000},async t=>{
 const app=await createLocalFixture(t,{relational:true}),browser=await launchChromium(),owner=owners.desktop;
 t.after(()=>browser.close());
 for(const mobile of [false,true]){
  const page=await browser.newPage(app.origin,mobile?{width:390,height:844,mobile:true}:{width:1366,height:900});
  try{
   await page.navigate();await waitFor(()=>page.visible(button("Sign in")),"sign in");
   await page.focus(el("input[name=email]"));await page.type(owner.email);
   await page.focus(el("input[name=password]"));await page.type(owner.password);
   await page.click(button("Sign in"));await waitFor(()=>page.visible(button("New product")),"workspace");
   await page.click(navButton("Dashboard"));await waitFor(()=>page.visible(el(".smart-stat-grid")),"dashboard");
   if(mobile){
    await page.drag(navButton("Products"),navButton("Rates"));
    assert.equal(await page.evaluate("document.querySelector('.rail nav [aria-current=page]').textContent.trim()"),"Dashboard","moving across navigation does not activate a tab");
   }else{
    await page.focus(navButton("Products"));await page.key("Enter");await waitFor(()=>page.visible(button("New product")),"keyboard navigation");
    await page.click(navButton("Dashboard"));await waitFor(()=>page.visible(el(".smart-stat-grid")),"dashboard after keyboard navigation");
   }
   assert.deepEqual(await page.evaluate("[...document.querySelectorAll('.smart-stat strong')].map(e=>e.textContent)"),["1","1","0","0",String(app.rows.get(owner.id).document.collections.length),"0"]);
   assert.equal(await page.evaluate("document.documentElement.scrollWidth<=innerWidth"),true);
   if(process.env.CATALOGUE_SCREENSHOT_DIR) await page.screenshot(join(process.env.CATALOGUE_SCREENSHOT_DIR,"smart-dashboard-"+(mobile?"mobile":"desktop")+".png"));
   if(!mobile) assert.equal(await page.evaluate("document.querySelector('.smart-queue').getBoundingClientRect().bottom <= innerHeight"),true,"entire empty work queue fits the desktop first viewport");
   if(mobile) {
     assert.equal(await page.evaluate("[...document.querySelectorAll('.smart-stat')].every(e=>e.getBoundingClientRect().bottom<document.querySelector('.rail nav').getBoundingClientRect().top)"),true,"all summary cards fit above mobile navigation");
     await page.click(button("Work queue"));
   } else {
     await page.focus(button("Work queue"));
     await page.key("Enter");
   }
   await waitFor(()=>page.evaluate("document.activeElement === document.querySelector('.smart-queue h2')"),"work queue shortcut moves focus");
   assert.equal(await page.evaluate("document.querySelector('.smart-filter button[aria-pressed=true]').textContent"),"All pending","jump does not change active filter");
   await page.click(el('.smart-stat:nth-child(2)'));await waitFor(()=>page.visible(el(".smart-queue-item")),"ready queue");assert.equal(await page.evaluate("document.querySelector('.smart-queue-item strong').textContent"),"Desktop fixture tray");
   await page.click(el('.smart-stat:nth-child(3)'));await waitFor(()=>page.evaluate("document.querySelector('.smart-filter button[aria-pressed=true]').textContent==='Photos'"),"photo queue");
   await page.click(button("Start entry"));await waitFor(()=>page.visible(el("dialog[open]")),"existing entry");
   await page.key("Escape");await waitFor(async()=>!await page.visible(el("dialog[open]")),"close entry");
   await page.click(button("Add note"));await page.focus(el('textarea[aria-label="Private note 1"]'));await page.type("First reminder");
   await page.click(button("Add note"));await page.focus(el('textarea[aria-label="Private note 1"]'));await page.type("Second reminder");
   const moveLater=noteButton("Move note 1 later");
   if(mobile) {
    await page.click(moveLater);
   } else {
    await page.focus(moveLater);
    await page.key("Enter");
   }
   assert.deepEqual(await page.evaluate(noteOrder),["First reminder","Second reminder"]);
   await page.evaluate("document.querySelector('.smart-note-grid').scrollIntoView({block:'center'})");
   await page.evaluate(`(()=>{window.__noteTrace=[];for(const type of ['pointerdown','pointerup','pointercancel','gotpointercapture','lostpointercapture','touchstart','touchend','touchcancel','click','focusin'])document.addEventListener(type,e=>{const t=e.target;window.__noteTrace.push({type,target:t?.closest?.('button')?.textContent?.trim()||t?.tagName,scroll:scrollY,x:e.clientX,y:e.clientY,prevented:e.defaultPrevented});},{capture:true});})()`);
   await page.drag(noteButton("Drag note 1"),el(".smart-note:nth-child(2)"));
   await page.click(navButton("Products"));
   try{await waitFor(()=>page.visible(button("New product")),`${mobile ? "touch" : "mouse"} navigation after note drag`);}
   catch(error){console.log("NOTE_TRACE",mobile,JSON.stringify(await page.evaluate("window.__noteTrace")));throw error;}
   await page.click(navButton("Dashboard"));await waitFor(()=>page.visible(el(".smart-note-grid")),"notes reopened");
   assert.deepEqual(await page.evaluate(noteOrder),["Second reminder","First reminder"]);

   await page.click(noteButton("Pin note 2"));
   assert.deepEqual(await page.evaluate(noteOrder),["First reminder","Second reminder"]);
   assert.equal(await page.evaluate(`${noteButton("Pin note 1")}.getAttribute('aria-pressed')`),"true");
   assert.equal(await page.evaluate(`${noteButton("Move note 1 later")}.disabled`),true);
   assert.equal(await page.evaluate(`${noteButton("Move note 2 earlier")}.disabled`),true);
   await page.click(button("Collapse notes"));
   assert.equal(await page.evaluate(`(${button("Expand notes")}).getAttribute('aria-expanded')`),"false");
   assert.deepEqual(await page.evaluate(noteOrder),[]);
   await page.click(button("Expand notes"));
   assert.deepEqual(await page.evaluate(noteOrder),["First reminder","Second reminder"]);
   await page.click(button("Collapse notes"));
   await page.click(button("Add note"));
   assert.deepEqual(await page.evaluate(noteOrder),["First reminder","","Second reminder"]);
   await page.click(navButton("Products"));
   await waitFor(()=>page.visible(button("New product")),"products after pinning");
   await page.click(navButton("Dashboard"));
   await waitFor(()=>page.visible(el(".smart-note-grid")),"pinned notes reopened");
   assert.deepEqual(await page.evaluate(noteOrder),["First reminder","","Second reminder"]);
   assert.equal(await page.evaluate(`${noteButton("Pin note 1")}.getAttribute('aria-pressed')`),"true");
   await page.click(noteButton("Pin note 1"));
   assert.equal(await page.evaluate(`${noteButton("Pin note 1")}.getAttribute('aria-pressed')`),"false");
   assert.equal(await page.evaluate(`${noteButton("Move note 1 later")}.disabled`),false);

   const task=el('select[aria-label="Linked task for note 1"]');
   await page.evaluate(`(()=>{const s=${task};s.value="entry";s.dispatchEvent(new Event("change",{bubbles:true}))})()`);
   await page.click(noteButton("Open linked task for note 1"));await waitFor(()=>page.visible(el("dialog[open]")),"linked entry task opens");
   await page.key("Escape");await waitFor(async()=>!await page.visible(el("dialog[open]")),"linked task closed");
   await page.click(button("Dock above queue"));
   await waitFor(()=>page.evaluate("document.querySelector('.smart-notes').dataset.dock==='top'"),"dock above queue");
   assert.equal(await page.evaluate("Boolean(document.querySelector('.smart-notes').compareDocumentPosition(document.querySelector('.smart-queue'))&Node.DOCUMENT_POSITION_FOLLOWING)"),true);
   await page.click(navButton("Products"));await waitFor(()=>page.visible(button("New product")),"leave docked notes");
   await page.click(navButton("Dashboard"));await waitFor(()=>page.visible(el(".smart-note-grid")),"return to docked notes");
   assert.equal(await page.evaluate("document.querySelector('.smart-notes').dataset.dock"),"top");
   assert.equal(await page.evaluate(task+".value"),"entry");
   await page.evaluate(`(()=>{const s=${task};s.value="rates";s.dispatchEvent(new Event("change",{bubbles:true}))})()`);
   assert.equal(await page.evaluate(noteButton("Open linked task for note 1")+".disabled"),true);
   await page.click(button("Dock below queue"));await waitFor(()=>page.evaluate("document.querySelector('.smart-notes').dataset.dock==='bottom'"),"dock below queue");
   assert.deepEqual(await page.evaluate(noteOrder),["First reminder","","Second reminder"]);
   assert.equal(await page.evaluate("document.documentElement.scrollWidth<=innerWidth"),true);
   if(process.env.CATALOGUE_SCREENSHOT_DIR) await page.screenshot(join(process.env.CATALOGUE_SCREENSHOT_DIR,"smart-notes-"+(mobile?"mobile":"desktop")+".png"));
   await page.click(el('[aria-label="Actions for note 1"]'));
   await page.click(button("Duplicate note"));
   assert.deepEqual(await page.evaluate(noteOrder),["First reminder","First reminder","","Second reminder"]);
   await page.click(el('[aria-label="Dashboard layout"]'));
   await page.click(button("Show quick actions first"));
   assert.equal(await page.evaluate("document.querySelector('.smart-dashboard-mid').firstElementChild.classList.contains('smart-quick')"),true);
   await page.click(navButton("Products"));await waitFor(()=>page.visible(button("New product")),"leave customized dashboard");
   await page.click(navButton("Dashboard"));await waitFor(()=>page.visible(el(".smart-dashboard-mid")),"return to customized dashboard");
   assert.equal(await page.evaluate("document.querySelector('.smart-dashboard-mid').firstElementChild.classList.contains('smart-quick')"),true);
   await page.click(el('[aria-label="Dashboard layout"]'));
   await page.click(button("Stack panels"));
   assert.equal(await page.evaluate("document.querySelector('.smart-dashboard-mid').dataset.stack"),"true");
   await page.click(el('[aria-label="Dashboard layout"]'));
   await page.click(button("Minimize quick actions"));
   assert.equal(await page.visible(button("Visual product board")),false);
   await page.click(el('[aria-label="Dashboard layout"]'));
   await page.click(button("Reset dashboard layout"));
   assert.equal(await page.visible(button("Visual product board")),true);
   assert.equal(await page.evaluate("document.querySelector('.smart-dashboard-mid').dataset.stack"),"false");
   assert.equal(await page.evaluate("document.querySelector('.smart-dashboard-mid').firstElementChild.classList.contains('smart-readiness')"),true);
   await page.click(navButton("Send"));await waitFor(()=>page.visible(el(".send-page")),"send");
   assert.equal(await page.evaluate("document.body.innerText.includes('First reminder')"),false);
   assert.deepEqual(page.errors,[]);assert.deepEqual(page.outside,[]);
  }finally{await page.close()}
 }
});
