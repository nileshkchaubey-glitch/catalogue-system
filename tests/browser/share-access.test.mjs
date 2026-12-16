import assert from "node:assert/strict";
import { join } from "node:path";
import test from "node:test";
import { createLocalFixture, owners, photoRoute } from "./local-fixture.mjs";
import { launchChromium, waitFor } from "./chromium.mjs";

const el = selector => "document.querySelector(" + JSON.stringify(selector) + ")";
const button = (label, scope = "body") => '[...document.querySelectorAll('+JSON.stringify(scope+" button")+')].find(e=>e.textContent.trim()==='+JSON.stringify(label)+'&&!e.disabled&&e.getClientRects().length)';

test("Product and rate actions open the matching Ready size and leave drafts and AI photos private", {timeout: 120000}, async t => {
  const app = await createLocalFixture(t, { relational:true });
  const owner = owners.desktop;
  const doc = app.rows.get(owner.id).document;
  const product = doc.families[0], size = product.variants[0];
  const name = "Synthetic paper serving bowl";
  doc.families = [
    {...product, name, id:"first", variants:[
      {...size, brand:"Blue", id:"blue"},
      {...size, brand:"Green", id:"green", askForQuote:true, sku:"GREEN-ONE", itemsPerPack:50},
      {...size, brand:"Green", id:"draft", variant:"300 ml", ready:false},
    ]},
    {...product, name, id:"second", variants:[{...size, brand:"Orange", id:"orange"}]},
    {...product, name:"Sample", id:"sample", photoTypes:{[photoRoute]:"AI sample"}, variants:[{...size,id:"sample-size"}]},
  ];
  const original = structuredClone(doc);
  const browser = await launchChromium();
  t.after(() => browser.close());
  for (const width of [320,390,768,1366]) {
    const page = await browser.newPage(app.origin, { width, height:844, mobile:width<800 });
    const family = '.catalogue-card[data-product-id="first"]';
    const fit = async () => assert.ok(await page.evaluate(`document.documentElement.scrollWidth<=innerWidth+1 &&
      [...document.querySelectorAll(".share-product")].every(e => {
        const r=e.getBoundingClientRect();
        return r.height>=44 && r.left>=0 && r.right<=innerWidth+1;
      })`), "Share actions fit at " + width);
    const verify = async (target, id) => {
      await page.click(el(target+" .share-product"));
      await waitFor(() => page.visible(el('dialog[open] .snapshot[data-variant-id="'+id+'"]')), "snapshot of "+id);
      await page.key("Escape");
      await waitFor(() => page.evaluate("!document.querySelector('dialog[open]')"), "close snapshot");
    };
    const capture = async name => {
      if (process.env.CATALOGUE_SCREENSHOT_DIR) await page.screenshot(join(process.env.CATALOGUE_SCREENSHOT_DIR, name+"-"+width+".png"));
    };
    try {
      await page.navigate();
      await waitFor(()=>page.visible(button("Sign in")),"sign in",15000);
      for (const key of ["email","password"]) {
        await page.focus(el("input[name="+key+"]"));
        await page.type(owner[key]);
      }
      await page.click(button("Sign in"));
      await waitFor(() => page.visible(el(family)), "products", 15000);
      assert.ok(await page.evaluate(el('[data-product-id="sample"] .share-product')+".disabled"));
      await page.focus(el(family+" .size-disclosure"));
      await page.key("Enter");
      await waitFor(()=>page.visible(el(".size-breakdown")), "size details");
      assert.match(await page.evaluate(el('[data-size-id="green"]') + ".innerText"), /Ask for quote/);
      assert.match(await page.evaluate(el('[data-size-id="green"]') + ".innerText"), /50 pcs/);
      assert.equal(await page.evaluate(el('[data-size-id="draft"] .share-product')+"===null"), true);
      await fit();
      await capture("size-details");
      await verify('[data-size-id="green"]', "green");
      await verify('[data-product-id="second"] .catalogue-card-actions', "orange");
      await page.click(el(family+" .size-disclosure"));
      await page.focus(el('[aria-label="Search products"]'));
      await page.type("GREEN-ONE");
      await waitFor(() => page.evaluate("document.querySelectorAll('.catalogue-card').length===1"), "SKU filter");
      await verify(family+" .catalogue-card-actions", "green");
      for (const view of ["Cards", "Board"]) {
        await page.click(el('[aria-label="'+view+' view"]'));
        const target = view==="Cards" ? family+" .catalogue-card-actions" : '.production-card[data-family-id="first"] .production-card-actions';
        await waitFor(() => page.visible(el(target)), view+" actions");
        await fit();
        await verify(target,"green");
      }
      await page.click(button("Rates",".rail"));
      await waitFor(() => page.visible(el(".rate-row")), "rate rows");
      for (const id of ["draft","sample-size"]) assert.ok(await page.evaluate(el('.rate-row[data-variant-id="'+id+'"] .share-product')+".disabled"));
      await fit();
      await capture("share-rates");
      await verify('.rate-row[data-variant-id="green"]',"green");
      assert.deepEqual(page.errors, []);
      assert.deepEqual(page.outside, []);
    } finally {
      await page.close();
    }
  }
  assert.deepEqual(app.rows.get(owner.id).document, original);
  assert.equal(app.shares.get(owner.id)?.length ?? 0, 0);
});
