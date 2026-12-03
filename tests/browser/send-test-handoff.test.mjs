import assert from "node:assert/strict";
import test from "node:test";
import { createLocalFixture, owners } from "./local-fixture.mjs";
import { launchChromium, waitFor } from "./chromium.mjs";
import { testCatalogueMessage } from "../../shared/buyer-projection.mjs";

const el = selector => "document.querySelector(" + JSON.stringify(selector) + ")";
const button = label => '[...document.querySelectorAll("button")].find(e=>e.textContent.trim()===' +
  JSON.stringify(label) + ' && !e.disabled && e.getClientRects().length)';

test("zero Ready membership and synthetic TEST handoff on desktop and 390px touch", { timeout: 75_000 }, async t => {
  const app = await createLocalFixture(t, { relational: true });
  const owner = owners.desktop;
  const document = app.rows.get(owner.id).document;
  document.families[0].variants[0].ready = false;
  document.families[0].photo = "";
  document.customers = [{ id: "sample-quote-contact", name: "Synthetic quote contact", phone: "00000000008",
    collection: "Full catalog", consent: false }];
  const browser = await launchChromium();
  t.after(() => browser.close());
  for (const viewport of [{ width: 1366, height: 900 }, { width: 390, height: 844, mobile: true }]) {
    const page = await browser.newPage(app.origin, viewport);
    const select = async (selector, value) => page.evaluate(
      "(() => {const e=" + el(selector) + ";e.value=" + JSON.stringify(value) + ";e.dispatchEvent(new Event('change',{bubbles:true}));})()");
    try {
      await page.navigate();
      await waitFor(() => page.visible(button("Sign in")), "sign in");
      await page.focus(el("input[name=email]")); await page.type(owner.email);
      await page.focus(el("input[name=password]")); await page.type(owner.password);
      await page.click(button("Sign in"));
      await waitFor(() => page.visible(button("New product")), "workspace");
      await page.click(button("Send"));
      const eligibility = el('[aria-label="Selected collection eligibility"]');
      await waitFor(() => page.visible(eligibility), "eligibility summary");
      assert.match(await page.evaluate(eligibility + ".innerText"), /0 eligible sizes/);
      assert.match(await page.evaluate(eligibility + ".innerText"), /1 missing a photo/);
      const content = ".share-workflow form select";
      await select(content, "collection:Catering & Events");
      await waitFor(() => page.evaluate(eligibility + '.innerText.includes("no member products")'), "empty collection");
      await select(content, "collection:Restaurant & Takeaway");
      await waitFor(() => page.evaluate(eligibility + '.innerText.includes("1 member product")'), "populated Draft collection");
      await page.click(el('[aria-label="Selected collection eligibility"] summary'));
      assert.equal(await page.evaluate(el(content) + ".value"), "collection:Restaurant & Takeaway");
      assert.equal(await page.visible(button("Prepare link")), false);
      await page.click(el('[aria-label="TEST sample handoff"]') + ".parentElement.querySelector('summary')");
      await select('[aria-label="TEST sample handoff"] select', "sample");
      await page.click(button("Prepare TEST preview"));
      const exactMessage = el('[aria-label="TEST sample handoff"] textarea');
      await waitFor(() => page.visible(exactMessage), "TEST message preview");
      assert.equal(await page.evaluate(exactMessage + ".value"), testCatalogueMessage);
      assert.doesNotMatch(await page.evaluate(el('[aria-label="TEST sample handoff"]') + ".innerText"), /Desktop fixture tray|₹/);
      await page.click(button("Simulate WhatsApp handoff"));
      assert.match(await page.evaluate(el('[aria-label="TEST sample handoff"] [role=status]') + ".innerText"), /handoff simulated/);
      assert.equal(app.shares.get(owner.id)?.length ?? 0, 0);
      assert.equal(await page.evaluate("document.documentElement.scrollWidth<=innerWidth"), true);
      await page.click(button("Customers"));
      await page.click(button("Quotation"));
      await waitFor(() => page.evaluate("document.querySelector('dialog')?.innerText.includes('No verified items')"), "empty priced quote picker");
      assert.equal(await page.evaluate("document.querySelector('dialog select').options.length"), 1);
      assert.deepEqual(page.outside, []);
    } finally { await page.close(); }
  }
});
