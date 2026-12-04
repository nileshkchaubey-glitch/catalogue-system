import assert from "node:assert/strict";
import test from "node:test";
import { createLocalFixture, owners } from "./local-fixture.mjs";
import { launchChromium, waitFor } from "./chromium.mjs";

const query = selector => `document.querySelector(${JSON.stringify(selector)})`;
const button = label => `[...document.querySelectorAll('button')].find(e =>
  e.textContent.trim() === ${JSON.stringify(label)} && !e.disabled && e.getClientRects().length)`;
const preview = query('[aria-label="Buyer preview"]');
const includes = (expression, value) => `(${expression})?.innerText.includes(${JSON.stringify(value)})`;

async function signIn(page) {
  await page.navigate();
  await page.focus(query('input[name="email"]')); await page.type(owners.desktop.email);
  await page.focus(query('input[name="password"]')); await page.type(owners.desktop.password);
  await page.click(button("Sign in"));
  await waitFor(() => page.visible(button("New product")), "owner workspace");
}

test("fresh buyer preview requires a new snapshot after a Ready product edit on desktop and 390px", { timeout: 90_000 }, async t => {
  const app = await createLocalFixture(t, { relational: true });
  const browser = await launchChromium();
  t.after(() => browser.close());
  const owner = owners.desktop;
  const row = () => app.rows.get(owner.id);
  for (const viewport of [{ width: 1366, height: 900 }, { width: 390, height: 844, mobile: true }]) {
    const ownerView = await browser.newPage(app.origin, viewport);
    const editor = await browser.newPage(app.origin, viewport);
    try {
      await signIn(ownerView);
      await signIn(editor);
      const originalName = row().document.families[0].name;
      const originalRevision = row().revision;
      await ownerView.click(button("Send"));
      await ownerView.click(button("Preview buyer view"));
      await waitFor(() => ownerView.evaluate(includes(preview, originalName)), "original buyer preview");
      await ownerView.click(button("Prepare link"));
      await waitFor(() => ownerView.visible(button("Copy link")), "original handoff");
      assert.equal(await ownerView.visible(query(".share-whatsapp")), true);
      const earlier = app.shares.get(owner.id)[0];
      const earlierUrl = await ownerView.evaluate(`${query('.prepared-link input')}.value`);
      assert.equal(earlier.payload.items[0].name, originalName);

      await editor.click("[...document.querySelectorAll('.rail button')].find(e => e.textContent.trim() === 'Products')");
      await editor.click(query(`[aria-label="Edit ${originalName}"]`));
      const name = query('dialog input[placeholder="Enter product name"]');
      const updatedName = `Updated Ready fixture ${viewport.width}`;
      await editor.focus(name); await editor.key("KeyA", 2); await editor.key("Backspace"); await editor.type(updatedName);
      await editor.click(button("Save product"));await editor.click(button("Confirm", "dialog[data-confirm]"));
      await waitFor(() => row().document.families[0].name === updatedName, "Ready product persists through editor");
      assert.notEqual(row().revision, originalRevision);
      assert.equal(row().document.families[0].variants[0].ready, true);

      await ownerView.evaluate("window.dispatchEvent(new Event('focus'))");
      await waitFor(() => ownerView.evaluate(includes(query(".share-workflow"), "The earlier prepared snapshot is in Link activity")), "earlier snapshot separated from handoff");
      assert.equal(await ownerView.evaluate(includes(query(".link-activity"), "Earlier prepared snapshot")), true);
      assert.equal(await ownerView.visible(preview), false);
      await ownerView.click(button("Preview buyer view"));
      await waitFor(() => ownerView.evaluate(includes(preview, updatedName)), "fresh buyer preview shows updated Ready product");
      assert.equal(await ownerView.visible(query(".prepared-link")), false);
      assert.equal(await ownerView.visible(query(".share-whatsapp")), false);
      assert.doesNotMatch(await ownerView.evaluate(`${preview}.innerText`), /₹|purchase/);
      const earlierToken = new URL(earlierUrl).hash.slice(1);
      const openEarlier = await app.request("/api/shared", { method: "POST", headers: {
        Origin: app.origin, "Content-Type": "application/json",
      }, body: JSON.stringify({ token: earlierToken }) });
      assert.equal(openEarlier.status, 200);
      assert.equal((await openEarlier.json()).items[0].name, originalName);
      assert.equal(earlier.revokedAt, null);

      await ownerView.click(button("Prepare link"));
      await waitFor(() => ownerView.visible(button("Copy link")), "fresh snapshot handoff");
      assert.equal(await ownerView.visible(query(".share-whatsapp")), true);
      assert.notEqual(await ownerView.evaluate(`${query('.prepared-link input')}.value`), earlierUrl);
      assert.equal(app.shares.get(owner.id)[0].payload.items[0].name, updatedName);
      assert.equal(earlier.payload.items[0].name, originalName);
      assert.equal(await ownerView.evaluate("document.documentElement.scrollWidth <= innerWidth"), true);
      for (const page of [ownerView, editor]) {
        assert.deepEqual(page.outside, []);
        assert.deepEqual(page.errors, []);
      }
    } finally {
      await editor.close();
      await ownerView.close();
    }
  }
});
