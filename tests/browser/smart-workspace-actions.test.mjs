import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";
import { createLocalFixture, owners } from "./local-fixture.mjs";
import { launchChromium, waitFor } from "./chromium.mjs";

const el = selector => `document.querySelector(${JSON.stringify(selector)})`;
const button = (label, scope = "body") => `[...document.querySelectorAll(${JSON.stringify(scope + " button")})]
  .find(e => e.textContent.trim() === ${JSON.stringify(label)} && !e.disabled && e.getClientRects().length)`;
const openDialog = el("dialog[open]");
const owner = owners.desktop;

async function signIn(browser, origin, viewport) {
  const page = await browser.newPage(origin, viewport);
  await page.navigate();
  await waitFor(() => page.visible(button("Sign in")), "sign in");
  await page.focus(el("input[name=email]"));
  await page.type(owner.email);
  await page.focus(el("input[name=password]"));
  await page.type(owner.password);
  await page.click(button("Sign in"));
  await waitFor(() => page.visible(el(".catalogue-card")), "product cards");
  return page;
}

test("product actions preserve source records and create private drafts on desktop and touch", { timeout: 70000 }, async t => {
  const app = await createLocalFixture(t, { relational: true });
  const browser = await launchChromium();
  t.after(() => browser.close());
  const initialRow = app.rows.get(owner.id);
  const initial = structuredClone(initialRow.document);
  initial.families[0].variants[0].sku = "SYN-ORIGINAL";
  initial.families[0].variants[0].brand = "Fixture Brand";
  const source = initial.families[0];

  for (const mobile of [false, true]) {
    app.rows.set(owner.id, { ...initialRow, document: structuredClone(initial) });
    const page = await signIn(browser, app.origin, { width: mobile ? 390 : 1366, height: 870, mobile });
    const productActions = el('[aria-label="Actions for Desktop fixture tray"]');
    const activeText = "document.activeElement.textContent.trim()";
    const document = () => app.rows.get(owner.id).document;
    try {
      if (mobile) await page.click(productActions);
      else {
        await page.focus(productActions);
        await page.key("ArrowDown");
        assert.equal(await page.evaluate(activeText), "Update product rates");
        await page.key("Escape");
        assert.equal(await page.evaluate(`document.activeElement === ${productActions}`), true);
        await page.key("Enter");
      }
      const bounds = await page.evaluate(`(() => {
        const trigger = ${productActions}.getBoundingClientRect();
        const menu = document.querySelector('[role=menu]').getBoundingClientRect();
        return [trigger.width, trigger.height, menu.left >= 0 && menu.right <= innerWidth];
      })()`);
      assert.ok(bounds[0] >= 44 && bounds[1] >= 44 && bounds[2], JSON.stringify(bounds));
      await page.click(button("Duplicate as draft", "[role=menu]"));
      await waitFor(() => page.visible(el("dialog.smart-edit-drawer[open]")), "copy editor");
      assert.equal(document().families.length, 1, "opening duplicate has no write");
      assert.equal(await page.evaluate(`${el('dialog input[placeholder="Enter product name"]')}.value`), source.name + " (copy)");
      assert.equal(await page.evaluate(`${el('dialog input[type=checkbox][disabled]')}.checked`), false);
      await page.click(button("Save product", "dialog"));await page.click(button("Confirm", "dialog[data-confirm]"));
      await waitFor(async () => !await page.visible(openDialog), "saved duplicate");
      const draft = document().families.find(family => family.id !== source.id);
      assert.deepEqual(document().families[0], source);
      assert.deepEqual([draft.photo, draft.gallery, draft.collections], ["", [], []]);
      assert.deepEqual(draft.variants, [{
        id: draft.variants[0].id, variant: "250 ml", brand: "Fixture Brand", unit: "Pack",
        overridePhoto: "", ready: false, purchase: "", rate: "", history: [],
      }]);
      assert.notEqual(draft.variants[0].id, source.variants[0].id);

      await page.click(el('[aria-label="Edit Desktop fixture tray"]'));
      await page.click(el('[aria-label="Variant actions"]'));
      await page.click(button("Duplicate size as draft", "[role=menu]"));
      await page.click(el('[aria-label="Variant actions"]'));
      await page.click(button("Move size earlier", "[role=menu]"));
      await page.click(button("Save product", "dialog"));await page.click(button("Confirm", "dialog[data-confirm]"));
      await waitFor(async () => !await page.visible(openDialog), "saved duplicate size");
      const variants = document().families[0].variants;
      assert.equal(variants[0].variant, "250 ml (copy)");
      assert.equal(variants[0].ready, false);
      assert.deepEqual(variants[1], source.variants[0]);
      const buyer = await page.evaluate(`(async () => {
        const r = await fetch('/api/buyer?collection=Full%20catalog');
        return {status: r.status, doc: await r.json()};
      })()`);
      assert.equal(buyer.status, 200);
      assert.deepEqual(buyer.doc.products.map(item => item.id), [source.variants[0].id]);

      if (!mobile) {
        await page.click(el('[aria-label="Edit Desktop fixture tray"]'));
        await page.click(el('[aria-label="Variant actions"]'));
        await page.click(button("Archive variant", "[role=menu]"));
        await page.click(button("Confirm", "dialog[data-confirm]"));
        await page.click(button("Save product", "dialog"));await page.click(button("Confirm", "dialog[data-confirm]"));
        await waitFor(async () => !await page.visible(openDialog), "archived variant");
        assert.deepEqual(document().families[0].variants, [source.variants[0]]);
        await page.click(button("More", ".heading-actions"));
        await page.click(button("Archive and restore", "[role=menu]"));
        await page.click(button("Restore Desktop fixture tray · Fixture Brand · 250 ml (copy)", "dialog"));
        await waitFor(() => document().families[0].variants.length === 2, "restored variant");
        assert.deepEqual(document().families[0].variants, variants);
        await page.key("Escape");
      }

      await page.click(el('[aria-label="Actions for Desktop fixture tray (copy)"]'));
      const archiveItem = button("Archive product", "[role=menu]");
      const hit = await page.evaluate(`(() => {
        const item = ${archiveItem};
        const r = item.getBoundingClientRect();
        const target = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
        return {matches: item.contains(target), target: target?.outerHTML.slice(0, 160), mobile: ${mobile}};
      })()`);
      assert.ok(hit.matches, JSON.stringify(hit));
      await page.click(archiveItem);
      await waitFor(() => page.visible(openDialog), "archive confirmation");
      assert.equal(await page.evaluate(activeText), "Cancel");
      await page.key("Escape");
      await waitFor(async () => !await page.visible(openDialog), "cancel archive");
      assert.equal(document().families.length, 2);

      await page.click(button("Board"));
      await waitFor(() => page.visible(el(".production-board")), "board");
      await page.click(el('[aria-label="Select Desktop fixture tray (copy)"]'));
      await page.click(button("Archive selected products (1)"));
      await page.click(button("Archive product", "dialog"));
      await waitFor(async () => !await page.visible(openDialog), "archived");
      assert.equal(document().families.length, 1);
      await waitFor(() => page.evaluate("document.activeElement.tagName !== 'BODY'"), "focus restored after archive");
      await page.click(button("More", ".heading-actions"));
      await page.click(button("Archive and restore", "[role=menu]"));
      const restore = button("Restore Desktop fixture tray (copy)", "dialog");
      await waitFor(() => page.visible(restore), "archive fetched");
      await page.click(restore);
      await waitFor(() => page.evaluate("document.body.innerText.includes('Product restored.')"), "restore saved");
      assert.deepEqual(document().families.find(family => family.id === draft.id), draft);

      if (!mobile) {
        await page.key("Escape");
        await page.click(productActions);
        await page.click(button("Archive product", "[role=menu]"));
        const concurrent = app.rows.get(owner.id);
        app.rows.set(owner.id, { ...concurrent, revision: randomUUID() });
        await page.click(button("Archive product", "dialog"));
        await waitFor(() => page.evaluate("document.querySelector('dialog [role=alert]')?.textContent.includes('workspace changed')"), "stale archive rejected");
        assert.equal(document(), concurrent.document);
        await page.key("Escape");
      }
      assert.deepEqual(page.errors, []);
      assert.deepEqual(page.outside, []);
    } finally { await page.close(); }
  }
});

test("10,000 synthetic products keep rendering bounded and support search, paging and board", { timeout: 55000 }, async t => {
  const app = await createLocalFixture(t, { relational: true });
  const browser = await launchChromium();
  t.after(() => browser.close());
  const row = app.rows.get(owner.id);
  const category = row.document.families[0].category;
  row.document.families = Array.from({ length: 10000 }, (_, i) => ({
    id: "perf-" + i, name: "Synthetic tray " + String(i).padStart(5, "0"), category, photo: "", gallery: [],
    collections: [], variants: [{ id: "perf-v-" + i, variant: "Standard", unit: "Piece", overridePhoto: "", ready: false, purchase: "", rate: "", history: [] }],
  }));
  const page = await signIn(browser, app.origin, { width: 1366, height: 900 });
  try {
    const count = () => page.evaluate("document.querySelectorAll('.catalogue-card').length");
    assert.equal(await count(), 48);
    await page.click(button("Show more products"));
    await waitFor(async () => (await count()) === 96, "next product page");
    assert.equal(await page.evaluate("document.activeElement.closest(\x27[data-product-id]\x27)?.dataset.productId"), "perf-48");
    const search = el('[aria-label="Search products"]');
    let start = performance.now();
    await page.focus(search);
    await page.type("09999");
    await waitFor(() => page.visible(el('[data-product-id="perf-9999"]')), "find last product");
    const searchMs = Math.round(performance.now() - start);
    assert.equal(await count(), 1);
    await page.click(button("Clear filters"));
    await waitFor(async () => (await count()) >= 48, "full catalogue");
    start = performance.now();
    await page.click(button("Board"));
    await waitFor(() => page.visible(el(".production-board")), "large board");
    const boardMs = Math.round(performance.now() - start);
    assert.equal(await page.evaluate("document.querySelectorAll('.production-card').length"), 12);
    assert.equal(await page.evaluate("document.querySelector('.production-lane header span').textContent"), "10000");
    t.diagnostic(JSON.stringify({ products: 10000, searchMs, boardMs, path: "local packaged Worker + synthetic fixture" }));
    assert.deepEqual(page.errors, []);
  } finally { await page.close(); }
});
