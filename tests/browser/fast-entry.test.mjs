import assert from "node:assert/strict";
import test from "node:test";
import { createLocalFixture, owners } from "./local-fixture.mjs";
import { launchChromium, waitFor } from "./chromium.mjs";
const button = label => '[...document.querySelectorAll("button")].find(e=>e.textContent.trim()===' + JSON.stringify(label) + ' && !e.disabled && e.getClientRects().length)';
const dialog = 'document.querySelector("dialog[open]")';
const name = 'document.querySelector("dialog input[autofocus]") || [...document.querySelectorAll("dialog label")].find(e=>e.textContent.trim().startsWith("Product name"))?.querySelector("input")';
test("Fast Entry saves consecutive drafts, preserving category, units and price history", {timeout:45000}, async t=>{
  const app=await createLocalFixture(t);
  const browser=await launchChromium();
  const owner=owners.desktop;
  const page=await browser.newPage(app.origin,{width:1366,height:900});
  t.after(async()=>{try{await page.close();}finally{await browser.close();}});
  await page.navigate();
  await waitFor(()=>page.visible(button("Sign in")),"sign-in form");
  await page.focus('document.querySelector("input[name=email]")');
  await page.type(owner.email);
  await page.focus('document.querySelector("input[name=password]")');
  await page.type(owner.password);
  await page.click(button("Sign in"));
  await waitFor(()=>page.visible(button("New product")),"Fast Entry button");
  await page.click(button("New product"));
  await waitFor(()=>page.visible(dialog),"Fast Entry dialog");
  await page.focus(name);
  await page.type("Synthetic quick tray");
  await page.focus('document.querySelector(".fast-entry-row input[data-field=size]")');
  await page.type("250 ml");
  await page.focus('document.querySelector(".fast-entry-row input[data-field=purchase]")');
  await page.type("4.25");
  await page.focus('document.querySelector(".fast-entry-row input[data-field=rate]")');
  await page.type("5.50");
  await page.click(button("Save & Next"));
  await waitFor(async()=>await page.evaluate('document.body.innerText.includes("Saved. Enter the next product.")'),"save and next");
  assert.equal(await page.evaluate('(' + name + ').value'),"");
  await page.focus(name);
  await page.type("Synthetic second tray");
  await page.click(button("Save Draft"));
  await waitFor(async()=>!(await page.visible(dialog)),"second draft saved");
  const products=app.rows.get(owner.id).document.families;
  const a=products.find(f=>f.name==="Synthetic quick tray"),b=products.find(f=>f.name==="Synthetic second tray");
  assert.ok(a&&b);
  assert.equal(a.category,b.category);
  assert.equal(a.variants[0].purchase,"4.25");
  assert.equal(a.variants[0].rate,"5.50");
  assert.equal(a.variants[0].ready,false);
  assert.equal(a.variants[0].history.length,1);
  assert.equal(b.variants[0].rate,"");
  assert.notEqual(a.variants[0].id,b.variants[0].id);
  assert.deepEqual(page.errors,[]);
});

test("Fast Entry protects unsaved values and recovery on desktop and 390px touch", { timeout: 60_000 }, async t => {
  const app = await createLocalFixture(t, { relational: true });
  const browser = await launchChromium();
  t.after(() => browser.close());
  const owner = owners.desktop;
  for (const viewport of [{ width: 1366, height: 900 }, { width: 390, height: 844, mobile: true }]) {
    const page = await browser.newPage(app.origin, viewport);
    const recovery = "Synthetic recovery " + viewport.width;
    const enter = async (selector, value) => { await page.focus(selector); await page.type(value); };
    const alert = 'document.querySelector(".fast-entry-workspace [role=alert]")';
    try {
      await page.navigate();
      await waitFor(() => page.visible(button("Sign in")), "sign in");
      await enter('document.querySelector("input[name=email]")', owner.email);
      await enter('document.querySelector("input[name=password]")', owner.password);
      await page.click(button("Sign in"));
      await waitFor(() => page.visible(button("New product")), "workspace");
      await page.click(button("New product"));
      await waitFor(() => page.visible(button("Save Draft")), "entry form");
      await page.click(button("Save Draft"));
      assert.match(await page.evaluate(alert + "?.innerText"), /Product name is required/);
      await enter(name, recovery);
      const pasted = 'document.querySelector(".fast-entry-workspace textarea")';
      const pasteSection = "[" + "...document.querySelectorAll('.fast-entry-workspace summary')].find(e=>e.textContent.startsWith('Paste variant rows'))";
      await page.click(pasteSection);
      await enter(pasted, "500 ml\tBox");
      await page.click(button("Save Draft"));
      await waitFor(() => page.evaluate(alert + "?.innerText.includes('Apply or clear')"), "unapplied paste protected");
      assert.equal(await page.evaluate(pasted + ".value"), "500 ml\tBox");
      await page.click(button("Apply pasted rows"));
      await page.click(button("Cancel"));
      await waitFor(() => page.visible(button("Keep editing")), "exit choices");
      await page.key("Escape");
      assert.equal(await page.evaluate("(" + name + ").value"), recovery);
      assert.equal(await page.evaluate("!window.dispatchEvent(new Event('beforeunload',{cancelable:true}))"), true);
      await page.click("document.querySelector("+JSON.stringify('dialog button[aria-label="Close dialog"]')+")");
      await waitFor(() => page.visible(button("Keep editing")), "X uses same exit choices");
      await page.click(button("Keep editing"));
      await page.key("Escape");
      await waitFor(() => page.visible(button("Keep editing")), "Escape offers recovery");
      await page.click('document.querySelector("dialog[data-confirm] button.primary")');
      if (viewport.mobile) {
        await waitFor(() => page.visible(button("Confirm")), "existing recovery overwrite");
        await page.click('document.querySelector("dialog[data-confirm] button.secondary")');
        assert.equal(app.rows.get(owner.id).document.entryRecovery.entry.name, "Synthetic recovery 1366");
        await page.click(button("Keep for later"));
        await waitFor(() => page.visible(button("Confirm")), "explicit overwrite");
        await page.click(button("Confirm"));
      }
      await waitFor(async () => !await page.visible(dialog), "recovery saved");
      assert.equal(app.rows.get(owner.id).document.entryRecovery.entry.name, recovery);
      assert.equal(app.rows.get(owner.id).document.families.some(row => row.name === recovery), false);
      assert.deepEqual(page.errors, []);
    } finally {
      await page.close();
    }
  }
});
