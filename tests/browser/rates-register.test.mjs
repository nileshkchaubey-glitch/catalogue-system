import assert from "node:assert/strict";
import { join } from "node:path";
import test from "node:test";
import { launchChromium, waitFor } from "./chromium.mjs";
import { createLocalFixture, owners } from "./local-fixture.mjs";

const element = selector => "document.querySelector(" + JSON.stringify(selector) + ")";
const button = (label, scope = "body") => "Array.from(document.querySelectorAll(" +
  JSON.stringify(scope + " button") + ")).find(e=>e.textContent.trim()===" + JSON.stringify(label) +
  "&&!e.disabled&&e.getClientRects().length)";

test("Rates renders one page at catalogue scale and reviews only selected variants", { timeout: 120_000 }, async t => {
  const app = await createLocalFixture(t, { relational: true });
  const owner = owners.desktop;
  const { document } = app.rows.get(owner.id);
  const seed = document.families[0];
  document.families = Array.from({ length: 3_000 }, (_, i) => ({
    ...seed,
    id: "rate-family-" + i,
    name: "Synthetic tray " + i,
    photo: "",
    variants: [{
      ...seed.variants[0], id: "rate-" + i, sku: "TRAY-" + String(i).padStart(4, "0"),
      rate: i % 3 ? "10.00" : "", ready: false, history: [],
    }],
  }));

  const browser = await launchChromium();
  t.after(() => browser.close());
  for (const mobile of [false, true]) {
    const page = await browser.newPage(app.origin, mobile
      ? { width: 390, height: 844, mobile: true }
      : { width: 1366, height: 900 });
    try {
      await page.navigate();
      await page.focus(element("input[name=email]"));
      await page.type(owner.email);
      await page.focus(element("input[name=password]"));
      await page.type(owner.password);
      await page.click(button("Sign in"));
      await waitFor(() => page.visible(button("New product", ".heading-actions")), "workspace", 30_000);
      await page.click(button("Rates", ".rail"));
      await waitFor(() => page.visible(element(".rate-register .rate-row")), "rate list");

      assert.equal(await page.evaluate("document.querySelectorAll('.rate-row').length"), 30);
      assert.ok(await page.evaluate("document.querySelectorAll('*').length < 2500"), "bounded Rates DOM");
      assert.equal(await page.evaluate("document.documentElement.scrollWidth <= innerWidth"), true);
      assert.equal(await page.evaluate("document.querySelector('thead').getBoundingClientRect().height > 1"), !mobile);
      if (!mobile) {
        await page.click(button("More", ".heading-actions"));
        await page.click(button("Apply markup to rates", ".heading-actions"));
        const group = element('dialog [aria-label="Items to mark up"]');
        assert.equal(await page.evaluate(group + ".querySelectorAll('input').length"), 30);
        assert.match(await page.evaluate(element('dialog [aria-label="Markup selection pages"]') + ".innerText"), /Page 1 of 100/);
        await page.click(button("Cancel", "dialog"));
        await waitFor(() => page.evaluate("!document.querySelector('dialog[open]')"), "markup closed");
      }
      const checkbox = element('[data-variant-id="rate-0"] label');
      assert.ok(await page.evaluate(checkbox + ".getBoundingClientRect().height >= 44"));
      await page.click(checkbox);
      await page.click(button("Next", ".rate-paging"));
      assert.match(await page.evaluate(element(".rate-register-summary [role=status]") + ".textContent"), /31–60 of 3000 variants · 1 selected/);
      await page.click(element('[data-variant-id="rate-30"] label'));
      assert.match(await page.evaluate(element(".rate-register-summary [role=status]") + ".textContent"), /2 selected/);

      const pending = element(".rate-presets button:nth-child(2)");
      await page.click(pending);
      assert.equal(await page.evaluate(pending + ".getAttribute('aria-pressed')"), "true");
      assert.doesNotMatch(await page.evaluate(element(".rate-register-summary [role=status]") + ".textContent"), /selected/);
      await page.click(element('[data-variant-id="rate-0"] label'));
      const input = element('[aria-label="Search variants"]');
      await page.focus(input);
      await page.type(mobile ? "TRAY-2994" : "TRAY-2997");
      await waitFor(() => page.visible(element(mobile ? '[data-variant-id="rate-2994"]' : '[data-variant-id="rate-2997"]')), "search includes other pages");
      assert.equal(await page.evaluate("document.querySelectorAll('.rate-row').length"), 1);
      assert.match(await page.evaluate(element(".rate-register-summary [role=status]") + ".textContent"), /^1 of 3000 variants$/);

      if (!mobile) {
        await page.click(element('[data-variant-id="rate-2997"] label'));
        await page.click(button("Update selected rates", ".heading-actions"));
        const rate = element('dialog [aria-label^="New rate for Synthetic tray 2997"]');
        await page.focus(rate);
        assert.equal(await page.evaluate("document.querySelectorAll('dialog [aria-label^=\"New rate for\"]').length"), 1);
        await page.type("12.50");
        await page.click(button("Review rates", "dialog"));
        assert.match(await page.evaluate(element("dialog[open]") + ".innerText"), /Rate pending → ₹12.50/);
        if (process.env.CATALOGUE_SCREENSHOT_DIR)
          await page.screenshot(join(process.env.CATALOGUE_SCREENSHOT_DIR, "rates-review-desktop.png"));
        await page.click(button("Confirm rates", "dialog"));
        await waitFor(() => page.evaluate("!document.querySelector('dialog[open]')"), "rate saved", 25_000);
        assert.equal(app.rows.get(owner.id).document.families[2997].variants[0].rate, "12.50");
        assert.equal(app.rows.get(owner.id).document.families[0].variants[0].rate, "");
        assert.equal(await page.evaluate("document.querySelectorAll('.rate-row').length"), 0);
      }
      assert.deepEqual(page.errors, []);
      assert.deepEqual(page.outside, []);
    } finally {
      await page.close();
    }
  }
});
