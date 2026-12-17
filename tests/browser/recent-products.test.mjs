import assert from "node:assert/strict";
import { join } from "node:path";
import test from "node:test";
import axe from "axe-core";
import { launchChromium, waitFor } from "./chromium.mjs";
import { createLocalFixture, owners } from "./local-fixture.mjs";

const el = selector => "document.querySelector(" + JSON.stringify(selector) + ")";
const button = (label, scope = "body") =>
  '[...document.querySelectorAll(' + JSON.stringify(scope+" button") + ')].find(e=>e.textContent.trim()===' + JSON.stringify(label) + ')';
const trigger = el(".latest-additions summary");
const menu = el(".recent-products-panel");
const first = el(".recent-product");

test("Recent products floats above Products and Dashboard without moving content or losing focus", {timeout:120000}, async t => {
  const app = await createLocalFixture(t, {relational:true});
  const owner = owners.desktop;
  const doc = app.rows.get(owner.id).document;
  const base = doc.families[0];
  doc.families = Array.from({length:12}, (_, i) => ({
    ...base, id:"recent-product-"+i, name:"Serving tray "+i, photo:"",
    variants:[{...base.variants[0], id:"recent-size-"+i, brand:"Test", ready:false}],
  }));
  const original = structuredClone(doc);
  const browser = await launchChromium();
  t.after(() => browser.close());

  for (const width of [320, 390, 768, 1366]) {
    const page = await browser.newPage(app.origin, {width, height:844, mobile:width<800});
    const closed = () => waitFor(()=>page.evaluate("!"+menu), "recent list closed");
    const focus = expr => waitFor(()=>page.evaluate("document.activeElement==="+expr), "focus on "+expr);
    const open = async (name, anchor) => {
      const position = () => page.evaluate(el(anchor)+".getBoundingClientRect().top+scrollY");
      const before = await position();
      await page.click(trigger);
      await focus(first);
      assert.equal(await position(), before, name+" moved at "+width);
      assert.equal(await page.evaluate("document.querySelectorAll('.recent-product').length"), 10);
      assert.match(await page.evaluate(first+".textContent"), /Serving tray 11/);
      assert.ok(await page.evaluate(`(() => {
        const panel = document.querySelector(".recent-products-panel").getBoundingClientRect();
        const rail = document.querySelector(".rail nav");
        const bottom = getComputedStyle(rail).position==="fixed" ? rail.getBoundingClientRect().top : innerHeight;
        return panel.left>=0 && panel.top>=0 && panel.right<=innerWidth+1 && panel.bottom<=bottom+1 &&
          document.documentElement.scrollWidth<=innerWidth+1 &&
          [...document.querySelectorAll(".recent-products-panel button")].every(b => b.offsetHeight>=44);
      })()`), name+" panel fits at "+width);
      if (process.env.CATALOGUE_SCREENSHOT_DIR)
        await page.screenshot(join(process.env.CATALOGUE_SCREENSHOT_DIR, "recent-"+name+"-"+width+".png"));
    };
    try {
      await page.navigate();
      await waitFor(()=>page.visible(button("Sign in")), "sign in", 15000);
      for (const key of ["email","password"]) {
        await page.focus(el("input[name="+key+"]"));
        await page.type(owner[key]);
      }
      await page.click(button("Sign in"));
      await waitFor(()=>page.visible(el(".catalogue-card")), "product list", 15000);
      assert.equal(await page.evaluate(trigger+".textContent"), "Recent products");
      await open("products",'[aria-label="Search products"]');
      if (width===390 || width===1366) {
        await page.evaluate(axe.source);
        const failures = await page.evaluate(`(async () => (await axe.run(".latest-additions",
          {runOnly:["wcag2a","wcag2aa","wcag21a","wcag21aa"]})).violations.map(v=>[v.id,v.nodes[0].target]))()`);
        assert.deepEqual(failures, []);
      }
      await page.key("End");
      await focus(el(".recent-product:last-child"));
      await page.key("ArrowDown");
      await focus(first);
      await page.key("Escape");
      await closed();
      await focus(trigger);
      await page.key("Enter");
      await focus(first);
      await page.evaluate("history.back()");
      await closed();
      await focus(trigger);
      await page.click(trigger);
      await page.click(el("main h1"));
      await closed();
      await page.click(trigger);
      await page.click(first);
      await closed();
      const name = el("dialog[open] input[placeholder='Enter product name']");
      await waitFor(()=>page.visible(name), "open most recent product");
      assert.equal(await page.evaluate(name+".value"), "Serving tray 11");
      await page.click(button("Cancel","dialog[open]"));
      await waitFor(()=>page.evaluate("!document.querySelector('dialog[open]')"), "close product");
      await page.click(button("Dashboard",".rail"));
      await waitFor(()=>page.visible(el(".smart-stat-grid")), "Dashboard");
      await open("dashboard",".smart-stat-grid");
      await page.click(el(".recent-close"));
      await closed();
      await focus(trigger);
      assert.deepEqual(page.errors, []);
      assert.deepEqual(page.outside, []);
    } finally {
      await page.close();
    }
  }
  assert.deepEqual(app.rows.get(owner.id).document, original);
});
