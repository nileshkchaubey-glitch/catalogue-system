import assert from "node:assert/strict";
import test from "node:test";
import { createLocalFixture, owners } from "./local-fixture.mjs";
import { launchChromium, waitFor } from "./chromium.mjs";

const el = selector => "document.querySelector(" + JSON.stringify(selector) + ")";
const btn = (name, root = "body") => '[...document.querySelectorAll('+JSON.stringify(root+" button")+')].find(e=>e.textContent.trim()==='+JSON.stringify(name)+'&&e.getClientRects().length&&!e.disabled)';

test("Back restores workspace sections, menus, sheets, nested photos and unsaved decisions", { timeout:150000 }, async t => {
  const app = await createLocalFixture(t, {relational:true});
  const owner = owners.desktop, doc = app.rows.get(owner.id).document;
  const product = doc.families[0];
  product.variants.push({...product.variants[0], id:"small", variant:"150 ml"});
  const original = structuredClone(doc);
  const browser = await launchChromium();
  t.after(() => browser.close());
  for (const width of [320,390,768,1366]) {
    const page = await browser.newPage(app.origin,{width,height:width===320?640:844,mobile:width<800});
    const see = selector => waitFor(()=>page.visible(el(selector)),selector+" at "+width,12000);
    const go = async (expected, direction="back") => {
      await page.evaluate("history."+direction+"()");
      await waitFor(()=>page.visible(expected),direction+" to "+expected+" at "+width);
    };
    const close = selector => go("!"+el(selector));
    const nav = label => page.click(btn(label,".rail"));
    const input = "dialog[open] input[placeholder='Enter product name']";
    const confirm = "dialog[data-confirm]";
    try {
      await page.navigate();
      await waitFor(()=>page.visible(btn("Sign in")),"login",15000);
      for (const key of ["email","password"]) {
        await page.focus(el("input[name="+key+"]"));
        await page.type(owner[key]);
      }
      await page.click(btn("Sign in"));
      await see(".catalogue-card");
      if (width<=390) for (const c of ["camera","browse"]) {
        assert.ok(await page.evaluate(el(".heading-actions .photo-"+c+"-button svg")+".getBoundingClientRect().width>0"));
      }
      const search = el('[aria-label="Search products"]');
      await page.focus(search);
      await page.type("fixture");
      await nav("Rates");
      await see(".rate-row");
      await nav("Customers");
      await see(".customer-directory");
      await nav("Send");
      await see(".send-page");
      await page.click(el('[aria-label="Preview buyer view"]'));
      await see('section[aria-label="Buyer preview"]');
      await close('section[aria-label="Buyer preview"]');
      await page.click(el(".buyer-contact-settings summary"));
      const city = el(".buyer-contact-settings input[maxlength='40']");
      await page.focus(city);
      await page.type("Test city");
      await go(el(confirm));
      await close(confirm);
      assert.equal(await page.evaluate(city+".value"), "Test city");
      await nav("Products");
      await see(confirm);
      await page.click(btn("Cancel",confirm));
      await go(el(confirm));
      await page.click(btn("Confirm",confirm));
      await waitFor(()=>page.evaluate(city+".value===''"),"discard only the contact draft");
      await go(el(".customer-directory"));
      await go(el(".rate-row"));
      await go(search+"?.value==='fixture'");
      await go(el(".rate-row"),"forward");
      await go(search+"?.value==='fixture'");
      assert.ok(!await page.evaluate("JSON.stringify(history.state).includes('fixture')"));
      await page.click(btn("Departments",".catalogue-switch"));
      await page.click(el(".folder"));
      await see(".heading .back");
      await close(".heading .back");
      await go(search+"?.value==='fixture'");
      await page.click(btn("Collections",".catalogue-switch"));
      await page.click(el(".collection-open"));
      await see(".catalogue-switch button[aria-pressed=true]");
      await go(el(".collection-open"));
      await go(search+"?.value==='fixture'");
      await page.click(el(".size-disclosure"));
      await see(".size-breakdown");
      await close(".size-breakdown");
      await page.click(btn("Filters"));
      await see(".catalogue-filters:not([hidden])");
      await close(".catalogue-filters:not([hidden])");
      await page.click(btn("More",".heading-actions"));
      await see("[role=menu]");
      await close("[role=menu]");
      await page.click(el(".edit-action"));
      await see(input);
      await page.click(el(".variant-picker button:nth-child(2)"));
      await see(".size-photo-header [data-dialog-back]");
      await close(".size-photo-header [data-dialog-back]");
      await see(input);
      await page.focus(el(input));
      await page.type(" changed");
      await go(el(confirm));
      await close(confirm);
      assert.match(await page.evaluate(el(input)+".value"),/changed/);
      await go(el(confirm));
      await page.click(btn("Discard",confirm));
      await waitFor(()=>page.evaluate("!document.querySelector('dialog[open]')"),"discard");
      await page.click(btn("New product",".heading-actions"));
      await see(".fast-entry-workspace");
      await close("dialog[open]");
      await page.click(btn("Product sheet"));
      await see(".pg");
      await page.click(btn("Add product",".pg"));
      await go(el(confirm));
      await close(confirm);
      await see(".pg");
      await go(el(confirm));
      await page.click(btn("Confirm",confirm));
      await see(".catalogue-card");
      await page.click(btn("Sign out",".top"));
      await see(confirm);
      await close(confirm);
      await see(".catalogue-card");
      await nav("Dashboard");
      await see(".smart-stat-grid");
      await go(search+"?.value==='fixture'");
      assert.deepEqual(page.errors, []);
      assert.deepEqual(page.outside, []);
    } finally { await page.close(); }
  }
  assert.deepEqual(app.rows.get(owner.id).document,original);
});
