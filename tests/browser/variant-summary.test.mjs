import assert from "node:assert/strict";
import test from "node:test";
import {createLocalFixture,owners} from "./local-fixture.mjs";
import {launchChromium,waitFor} from "./chromium.mjs";
const el=s=>"document.querySelector("+JSON.stringify(s)+")";
const button=(label,scope="body")=>'[...document.querySelectorAll('+JSON.stringify(scope+" button")+')].find(e=>e.textContent.trim()==='+JSON.stringify(label)+'&&!e.disabled&&e.getClientRects().length)';
const labels=[["Brand Alpha","4.5 inch deep cut"],["Brand Beta","250 ml net"],["Brand Alpha","750 ml gross"],["","10 kg"],["Brand Beta","5 L"],["Brand Alpha","12 inch shallow cut"]];
test("owner grid, row and board show exact brand-size pairs, expand and filter on desktop and touch",{timeout:60000},async t=>{
 const app=await createLocalFixture(t,{relational:true}),browser=await launchChromium(),owner=owners.desktop;
 t.after(()=>browser.close());
 const row=app.rows.get(owner.id);
 const base=structuredClone(row.document.families[0]);
 const family={...base,id:"size-summary-family",name:"Synthetic size summary",variants:labels.map(([brand,variant],i)=>({...base.variants[0],id:"summary-size-"+i,...(brand?{brand}:{}),variant,ready:false}))};
 row.document.families=[family];
 const before=JSON.stringify(row.document);
 for(const viewport of [{width:1366,height:900},{width:390,height:844,mobile:true}]){
  const page=await browser.newPage(app.origin,viewport);
  try{
   await page.navigate();await waitFor(()=>page.visible(button("Sign in")),"sign in");
   await page.focus(el("input[name=email]"));await page.type(owner.email);
   await page.focus(el("input[name=password]"));await page.type(owner.password);
   await page.click(button("Sign in"));await waitFor(()=>page.visible(el(".catalogue-card")),"products");
   const filter=async value=>page.evaluate("(()=>{const s=document.querySelector('[aria-label=\"Filter by brand\"]');s.value="+JSON.stringify(value)+";s.dispatchEvent(new Event('change',{bubbles:true}))})()");
   for(const view of ["Cards view","List view","Board"]){
    await page.click(view==="Board"?button("Board"):el("button[aria-label="+JSON.stringify(view)+"]"));
    await waitFor(()=>page.visible(el(".variant-summary")),"variant summary");
    const pairs=()=>page.evaluate("[...document.querySelectorAll('.variant-summary-group')].map(g=>[g.querySelector('strong').textContent,g.querySelector('span').textContent])");
    assert.deepEqual(await pairs(),[["Brand Alpha","4.5 inch deep cut · 750 ml gross"],["Brand Beta","250 ml net"]]);
    await page.click(el(".variant-summary-toggle"));
    assert.deepEqual(await pairs(),[["Brand Alpha","4.5 inch deep cut · 750 ml gross · 12 inch shallow cut"],["Brand Beta","250 ml net · 5 L"],["Unbranded","10 kg"]]);
    assert.equal(await page.evaluate("document.documentElement.scrollWidth<=innerWidth+1"),true);
    await page.click(el(".variant-summary-toggle"));
    await filter("brand:brand beta");
    await waitFor(async()=>JSON.stringify(await pairs())===JSON.stringify([["Brand Beta","250 ml net · 5 L"]]),"filtered size labels");
    assert.equal(await page.visible(el(".variant-summary-toggle")),false);
    await filter(":unbranded");
    await waitFor(async()=>JSON.stringify(await pairs())===JSON.stringify([["Unbranded","10 kg"]]),"unbranded label");
    await filter("");
    await waitFor(async()=>JSON.stringify(await pairs())===JSON.stringify([["Brand Alpha","4.5 inch deep cut · 750 ml gross"],["Brand Beta","250 ml net"]]),"restored size labels");
   }
   await page.navigate();await waitFor(()=>page.visible(el(".variant-summary")),"reloaded stored product");
   assert.deepEqual(await page.evaluate("[...document.querySelectorAll('.variant-summary-group')].map(g=>[g.querySelector('strong').textContent,g.querySelector('span').textContent])"),[["Brand Alpha","4.5 inch deep cut · 750 ml gross"],["Brand Beta","250 ml net"]]);
   assert.deepEqual(page.errors,[]);assert.deepEqual(page.outside,[]);
  }finally{await page.close()}
 }
 assert.equal(JSON.stringify(app.rows.get(owner.id).document),before);
});
