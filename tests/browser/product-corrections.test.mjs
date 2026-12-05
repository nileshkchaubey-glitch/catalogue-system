import assert from "node:assert/strict";
import test from "node:test";
import { createLocalFixture, owners } from "./local-fixture.mjs";
import { launchChromium, waitFor } from "./chromium.mjs";

const element = selector => "document.querySelector(" + JSON.stringify(selector) + ")";
const action = (label, scope = "body") => "Array.from(document.querySelectorAll(" +
  JSON.stringify(scope + " button") + ")).find(e=>e.textContent.trim()===" + JSON.stringify(label) +
  "&&!e.disabled&&e.getClientRects().length)";

test("rate corrections retain history and removing the last photo saves the size as Draft", { timeout: 55_000 }, async t => {
  const app = await createLocalFixture(t, { relational: true });
  const owner = owners.desktop;
  const original = structuredClone(app.rows.get(owner.id).document);
  const saved = () => app.rows.get(owner.id).document.families[0];
  const browser = await launchChromium();
  t.after(() => browser.close());
  for (const mobile of [false, true]) {
    app.rows.get(owner.id).document = structuredClone(original);
    const page = await browser.newPage(app.origin, mobile
      ? { width: 390, height: 844, mobile: true } : { width: 1366, height: 900 });
    try {
      const closed = () => waitFor(() => page.evaluate("!document.querySelector('dialog[open]')"), "dialog closed");
      const source = original.families[0].variants[0];
      await page.navigate();
      await page.focus(element("input[name=email]"));
      await page.type(owner.email);
      await page.focus(element("input[name=password]"));
      await page.type(owner.password);
      await page.click(action("Sign in"));
      await waitFor(() => page.visible(element(".catalogue-card")), "workspace");
      await page.click(action("Rates", ".rail"));
      const rateEdit = element('.rate-row button[title="Edit rate"]');
      await page.click(rateEdit);
      await page.click(element('dialog .check input[type="checkbox"]'));
      await page.click(action("Save rate", "dialog"));
      await page.click(action("Cancel", "dialog[data-confirm]"));
      assert.equal(saved().variants[0].rate, source.rate);
      await page.click(action("Save rate", "dialog"));
      await page.click(action("Confirm", "dialog[data-confirm]"));
      await closed();
      assert.equal(saved().variants[0].rate, "");
      assert.equal(saved().variants[0].history.at(-1).rate, "");
      assert.deepEqual(saved().variants[0].history.slice(0, -1), source.history);

      await page.click(rateEdit);
      const mrp = element('dialog label:has(> input):nth-of-type(2) input');
      await page.focus(mrp);
      await page.type("18.50");
      await page.click(action("Save rate", "dialog"));
      await closed();
      assert.equal(saved().variants[0].mrp, "18.50");
      assert.equal(saved().variants[0].rate, "");

      await page.click(action("Products", ".rail"));
      await page.click(element('button[aria-label="Edit Desktop fixture tray"]'));
      await page.click(element('[aria-label="Actions for photo 1 in Product gallery"]'));
      await page.click(action("Remove photo", "[role=menu]"));
      await page.click(action("Confirm", "dialog[data-confirm]"));
      await page.click(action("Save product", "dialog"));
      await page.click(action("Confirm", "dialog[data-confirm]"));
      await closed();
      assert.equal(saved().photo, "");
      assert.equal(saved().variants[0].ready, false);
      assert.equal(saved().variants[0].mrp, "18.50");
      assert.deepEqual(page.errors, []);
      assert.deepEqual(page.outside, []);
    } finally {
      await page.close();
    }
  }
});
