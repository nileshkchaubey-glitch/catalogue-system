import test from "node:test";
import assert from "node:assert/strict";
import { buildQuoteSnapshot } from "../../shared/quote-pricing.mjs";
import { buyerPhotoPrefix, sanitizeBuyerJpeg } from "../../shared/buyer-photos.mjs";
import { createLocalFixture, owners, photo } from "./local-fixture.mjs";
import { launchChromium, waitFor } from "./chromium.mjs";

const el = s => `document.querySelector(${JSON.stringify(s)})`;
const button = (label, scope = "body") =>
  `[...document.querySelectorAll('${scope} button')].find(e => e.textContent.trim() === '${label}' && e.getClientRects().length && !e.disabled)`;
const pdf = button("Print or save PDF", "dialog");
const openHistory = async (page, name) => {
  await page.click(`[...document.querySelectorAll('.customer-row button')].find(e =>
    e.textContent.trim() === 'Quotation' && e.closest('.customer-row').innerText.includes('${name}'))`);
  await page.click(el("dialog details.fold summary"));
  await page.click(el("dialog .checks button"));
  await waitFor(() => page.visible(el("dialog .quote-review")), "confirmed quote");
};

test("quotation export isolates confirmed amounts, contact and recipient across screen sizes", { timeout: 65000 }, async t => {
  const app = await createLocalFixture(t, { relational: true }), browser = await launchChromium();
  t.after(() => browser.close());
  const owner = owners.desktop;
  const doc = app.rows.get(owner.id).document;
  const customer = { id:"alpha", name:"Alpha Cafe", phone:"910000000001", collection:"Full catalog", consent:true };
  const blocked = { ...customer, id:"beta", name:"Beta Store", phone:"910000000002" };
  doc.customers = [customer, blocked];
  doc.buyerContact = { city:"Sample City", address:"Approved lane", whatsapp:"910000000003",
    logo: buyerPhotoPrefix + sanitizeBuyerJpeg(photo.toString("base64")) };
  const family = doc.families[0];
  const lines = [{ variantId:family.variants[0].id, quantity:"3", rateOverride:"8.45" }];
  doc.quoteSnapshots = doc.customers.map(c =>
    buildQuoteSnapshot(doc, { id:"quote-" + c.id, customerId:c.id, lines }, "2026-12-06T00:00:00.000Z"));
  blocked.consent = false;
  family.variants[0].purchase = "1234.56";
  family.name = "Changed master product";
  const before = JSON.stringify(doc);
  for (const width of [320, 390, 768, 1366]) {
    const page = await browser.newPage(app.origin, { width, height:844, mobile:width < 800 });
    try {
      await page.navigate();
      await waitFor(() => page.visible(button("Sign in")), "sign in");
      await page.focus(el("input[name=email]")); await page.type(owner.email);
      await page.focus(el("input[name=password]")); await page.type(owner.password);
      await page.click(button("Sign in"));
      await page.click(button("Customers", ".rail"));
      // Simulate dismissing the browser's print window. No actual printer or network handoff.
      await page.evaluate("window.printCount=0; window.print=()=>{window.printCount++}; true");
      await openHistory(page, "Alpha Cafe");
      await waitFor(() => page.visible(pdf), "export");
      assert.equal(await page.evaluate("document.querySelector('dialog').scrollWidth<=document.querySelector('dialog').clientWidth+2"), true);
      await page.click(pdf);
      await waitFor(() => page.evaluate("window.printCount===1"), "print request");
      const printContent = await page.evaluate("document.querySelector('.quote-print article').textContent");
      assert.equal(printContent, await page.evaluate("document.querySelector('.quote-screen article').textContent"));
      for (const expected of ["Desktop Fixture Studio","Approved lane","Alpha Cafe","Desktop fixture tray","250 ml","3 Pack","₹8.45","₹25.35"])
        assert.ok(printContent.includes(expected), expected);
      assert.doesNotMatch(printContent, /1234\.56|Changed master|91000000000[12]|Beta|purchase|10\.00/i);
      assert.equal(await page.evaluate("document.querySelector('.quote-print img').src.startsWith('data:image/jpeg;base64,')"),true);
      await page.key("Escape");
      await waitFor(() => page.evaluate("!document.querySelector('.quote-print')"), "print document removed");
      await openHistory(page, "Beta Store");
      assert.equal(await page.visible(pdf),false);
      assert.equal(await page.visible(el(".quote-print")),false);
      assert.equal(await page.evaluate("window.printCount"),1);
      assert.deepEqual(page.errors, []);
      assert.deepEqual(page.outside, []);
    } finally { await page.close(); }
  }
  assert.equal(JSON.stringify(app.rows.get(owner.id).document),before);
});
