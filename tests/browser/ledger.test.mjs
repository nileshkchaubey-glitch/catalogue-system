import assert from "node:assert/strict";
import test from "node:test";
import { join } from "node:path";
import { createLocalFixture, owners } from "./local-fixture.mjs";
import { launchChromium, waitFor } from "./chromium.mjs";

const el = selector => "document.querySelector(" + JSON.stringify(selector) + ")";
const button = text => '[...document.querySelectorAll("button")].find(b=>b.textContent.trim()===' + JSON.stringify(text) + '&&b.getClientRects().length&&!b.disabled)';

test("Category sections keep keyboard, selection, paste and photo navigation on the intended sizes", {timeout:90000}, async t => {
  const app = await createLocalFixture(t, {relational:true});
  const owner = owners.desktop, doc = app.rows.get(owner.id).document;
  const base = doc.families[0];
  doc.families = [
    ["Areca plates", "Areca Plate", "10 inch", "Catering & Events"],
    ["Paper tea cups", "Paper Tea Cup", "150 ml", "Tea & Café"],
    ["Silver foil containers", "Foil Container", "750 ml", "Restaurant & Takeaway"],
  ].map(([category,name,size,catalogue],i)=>({
    ...structuredClone(base), id:"item-"+i, name, category, collections:[catalogue], photo:i===1?"":base.photo,
    variants:[{...structuredClone(base.variants[0]),variant:size,id:"size-"+i,ready:i!==1}],
  }));
  const original=structuredClone(doc);
  const browser=await launchChromium();
  t.after(()=>browser.close());
  for(const width of [1366,320]) {
    const page=await browser.newPage(app.origin,{width,height:844,mobile:width<800});
    const rates=()=>page.evaluate("[...document.querySelectorAll('.pg [data-cell=rate]')].map(e=>e.value)");
    const toggle=el(".pg tbody:nth-of-type(2) .pg-group button");
    try {
      await page.navigate();
      await waitFor(()=>page.visible(button("Sign in")),"login");
      for (const field of ["email","password"]) {
        await page.focus(el("input[name="+field+"]"));
        await page.type(owner[field]);
      }
      await page.click(button("Sign in"));
      await page.click(button("Product sheet"));
      await waitFor(()=>page.visible(toggle),"group headers");
      assert.deepEqual(await page.evaluate("[...document.querySelectorAll('.pg-group b')].map(b=>b.textContent)"), doc.families.map(f=>f.category));
      assert.equal(await page.evaluate("document.documentElement.scrollWidth<=innerWidth+1"),true);
      if(process.env.CATALOGUE_SCREENSHOT_DIR) await page.screenshot(join(process.env.CATALOGUE_SCREENSHOT_DIR,"ledger-"+width+".png"));
      await page.click(el(".pg tbody:nth-of-type(2) input[type=checkbox]"));
      await page.click(toggle);
      await waitFor(()=>page.evaluate("document.querySelectorAll('.pg [data-name]').length===2"),"middle section collapsed");
      assert.equal(await page.evaluate("!!document.querySelector('.pg-selection')"),false);
      await page.focus(el(".pg [data-cell=rate]"));
      await page.key("Enter");
      await waitFor(()=>page.evaluate("document.activeElement.getAttribute('aria-label')?.includes('Foil Container')"),"skip folded sizes");
      await page.evaluate(`(()=>{
        const clip = new DataTransfer();
        clip.setData("text/plain","12\\n14");
        document.querySelector(".pg [data-cell=rate]").dispatchEvent(new ClipboardEvent("paste",{bubbles:true,clipboardData:clip}));
      })()`);
      assert.deepEqual(await rates(),["12","14"]);
      await page.click(el(".pg-next"));
      await waitFor(()=>page.evaluate("document.activeElement.matches('.pg-shot[data-empty=true]')"),"show the missing photo in a folded group");
      assert.deepEqual(await rates(),["12","10.00","14"]);
      assert.deepEqual(page.errors,[]);
      assert.deepEqual(page.outside,[]);
    } finally { await page.close(); }
  }
  assert.deepEqual(app.rows.get(owner.id).document,original);
});
