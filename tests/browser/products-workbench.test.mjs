import assert from "node:assert/strict";
import test from "node:test";
import { join } from "node:path";
import axe from "axe-core";
import { launchChromium, waitFor } from "./chromium.mjs";
import { createLocalFixture, owners, photoRoute } from "./local-fixture.mjs";

const element = selector => "document.querySelector(" + JSON.stringify(selector) + ")";
const workbench = "dialog.workbench-dialog[open]";
const saveDecision = "dialog[data-confirm][open]";
const productName = workbench + " .workbench-name input";
const back = workbench + " .dialog-return";

for (const width of [320, 390, 1366]) test("Products Workbench at " + width + " px", { timeout: 60000 }, async t => {
  const app = await createLocalFixture(t, { relational: true });
  const owner = owners.desktop;
  const document = () => app.rows.get(owner.id).document;
  const base = document().families[0];
  document().families = [
    { ...base, id: "bowl", name: "Kraft Salad Bowl", category: "Paper plates and bowls", photo: photoRoute,
      variants: ["500 ml", "750 ml"].map((variant, index) => ({ ...base.variants[0], id: "bowl-" + index, variant,
        brand: "Sample Brand", rate: "", ready: false, overridePhoto: index ? photoRoute : "" })) },
    { ...base, id: "cup", name: "Paper Coffee Cup", category: "Paper tea cups", photo: photoRoute,
      variants: [{ ...base.variants[0], id: "cup-0", variant: "250 ml", ready: false }] },
  ];
  const original = structuredClone(document().families);
  const browser = await launchChromium();
  t.after(() => browser.close());
  const page = await browser.newPage(app.origin, { width, height: 844, mobile: width < 800 });
  const click = selector => page.click(element(selector));
  const rendered = selector => page.evaluate("Boolean(" + element(selector) + "?.getClientRects().length)");
  const see = selector => waitFor(() => rendered(selector), selector);
  const button = (selector, label) => "Array.from(document.querySelectorAll(" + JSON.stringify(selector + " button") +
    ")).find(button=>button.textContent.trim()===" + JSON.stringify(label) + ")";
  async function fill(selector, value) {
    await page.focus(element(selector));
    await page.key("KeyA", 2);
    await page.type(value);
  }
  const value = selector => page.evaluate(element(selector) + ".value");

  await page.navigate();
  await see("input[name=email]");
  await fill("input[name=email]", owner.email);
  await fill("input[name=password]", owner.password);
  await page.click(button("body", "Sign in"));
  const opener = '[data-product-id="bowl"] .edit-action';
  await see(opener);
  const browseSearch = 'input[aria-label="Search products"]';
  await fill(browseSearch, "750 ml");
  await click(opener);
  await see(back);
  assert.equal(await value(productName), "Kraft Salad Bowl");
  assert.equal(await page.evaluate(element(workbench + " .size-photo-header strong") + ".textContent"),
    "Photo for 750 ml · Sample Brand");
  assert.equal(await page.evaluate(element(workbench + " .workbench-shared-photos") + ".open"), false);
  assert.ok(await page.evaluate(`(() => {
    const dialog = ${element(workbench)};
    const footer = dialog.querySelector('footer .primary').getBoundingClientRect();
    return dialog.scrollWidth <= innerWidth + 1 && footer.bottom <= innerHeight + 1;
  })()`));
  const rail = ".product-rail";
  if (width === 1366) {
    await see(rail);
    assert.equal(await value(rail + ' input[type="search"]'), "750 ml");
    assert.equal(await page.evaluate("document.querySelectorAll('.product-rail-list button[data-product]').length"), 1);
    await click(rail + ' button[aria-label="Workbench filters"]');
    await see(rail + " select");
    await page.key("Escape");
    assert.equal(await rendered(rail + " select"), false);
  } else {
    assert.equal(await rendered(rail), false);
    assert.ok(await page.evaluate(element(workbench) + ".getBoundingClientRect().width===innerWidth"));
  }
  if (width !== 320) {
    await page.evaluate(axe.source);
    const violations = await page.evaluate(`(async()=> (await axe.run(${JSON.stringify(workbench)},
      {runOnly:["wcag2a","wcag2aa","wcag21a","wcag21aa"]})).violations.map(v=>[v.id,v.nodes[0].target]))()`);
    assert.deepEqual(violations, []);
  }
  if (process.env.CATALOGUE_SCREENSHOT_DIR) {
    await page.evaluate(element(workbench) + ".scrollTop=0");
    await page.screenshot(join(process.env.CATALOGUE_SCREENSHOT_DIR, "products-workbench-" + width + ".png"));
  }

  const organization = workbench + " .workbench-organization";
  await click(organization + " summary");
  await see(organization + " select");
  assert.equal(await value(organization + " select"), "Disposable Items");
  await click(organization + " summary");

  const rate = workbench + " .variant-rate input";
  if (width < 800) {
    await page.click(button(workbench + " .mobile-section-nav", "Rate"));
    assert.equal(await page.evaluate("document.activeElement === " + element(rate)), true);
    assert.ok(await page.evaluate(`(() => {
      const label = ${element(rate)}.closest("label").getBoundingClientRect();
      const navigation = ${element(workbench + " .mobile-section-nav")}.getBoundingClientRect();
      return label.top >= navigation.bottom - 1;
    })()`), "the sticky navigation leaves the rate label visible");
    if (width === 390 && process.env.CATALOGUE_SCREENSHOT_DIR)
      await page.screenshot(join(process.env.CATALOGUE_SCREENSHOT_DIR, "workbench-rate-390.png"));
  }
  await fill(rate, "12.50");
  if (width === 1366) {
    await page.click(button(rail, "New product"));
    await see(saveDecision);
    await page.click(button(saveDecision, "Keep Editing"));
    assert.equal(await value(workbench + " .variant-rate input"), "12.50");
    await page.click(button(rail, "New product"));
    await page.click(button(saveDecision, "Save Draft"));
    await see("dialog.fast-editor-dialog[open]");
    await page.click(button("dialog.fast-editor-dialog[open]", "Cancel"));
    await waitFor(() => page.evaluate("!document.querySelector('dialog[open]')"), "close new entry");
    const saved = document().families.find(family => family.id === "bowl");
    assert.deepEqual(saved.variants[0], original[0].variants[0]);
    assert.equal(saved.variants[1].rate, "12.50");
    assert.equal(saved.variants[1].ready, false);
    assert.deepEqual(document().families.find(family => family.id === "cup"), original[1]);
  } else {
    await click(back);
    await see(saveDecision);
    await page.click(button(saveDecision, "Keep Editing"));
    assert.equal(await value(workbench + " .variant-rate input"), "12.50");
    await click(back);
    await page.click(button(saveDecision, "Discard"));
    await waitFor(() => page.evaluate("!document.querySelector('dialog[open]')"), "back to the filtered Products list");
    assert.deepEqual(document().families, original);
    assert.equal(await page.evaluate("document.activeElement === " + element(opener)), true);
  }
  assert.equal(await value(browseSearch), "750 ml");
  assert.deepEqual(page.errors, []);
  assert.deepEqual(page.outside, []);
});
