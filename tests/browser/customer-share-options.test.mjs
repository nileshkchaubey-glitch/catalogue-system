import assert from "node:assert/strict";
import test from "node:test";
import { launchChromium, waitFor } from "./chromium.mjs";
import { createLocalFixture, owners, photoRoute } from "./local-fixture.mjs";

const el = selector => "document.querySelector(" + JSON.stringify(selector) + ")";
const button = label => '[...document.querySelectorAll("button")].find(e=>e.textContent.trim()===' +
  JSON.stringify(label) + ' && !e.disabled && e.getClientRects().length)';

test("customer share options are explicit, recipient-bound and leave previous snapshots intact", { timeout: 45000 }, async t => {
  const app = await createLocalFixture(t, { relational: true });
  const owner = owners.desktop;
  const doc = app.rows.get(owner.id).document;
  const family = doc.families[0];
  const [priced] = family.variants;
  family.variants.push({ ...priced, id: "ask-size", variant: "500 ml", rate: "99.00", history: [], askForQuote: true });
  const customer = { id: "sample-buyer", name: "Sample buyer", phone: "2025550100", collection: "Full catalog",
    consent: true, buyingVariantIds: [priced.id, "ask-size"] };
  doc.customers.push(customer);
  const browser = await launchChromium();
  const page = await browser.newPage(app.origin, { width: 390, height: 844, mobile: true });
  t.after(async () => { await page.close(); await browser.close(); });
  await page.navigate();
  await page.focus(el("input[name=email]")); await page.type(owner.email);
  await page.focus(el("input[name=password]")); await page.type(owner.password);
  await page.click(button("Sign in"));
  await waitFor(() => page.visible(button("New product")), "workspace");
  await page.click(button("Send"));
  await page.evaluate("(() => {const s=document.querySelector('.share-workflow select'); s.value='customer:sample-buyer'; s.dispatchEvent(new Event('change',{bubbles:true}));})()");
  const photos = el(".share-photo-option input"), rates = el(".share-rate-option input");
  assert.equal(await page.evaluate(photos + ".checked || " + rates + ".checked"), false);
  const prepare = async () => {
    await page.click(button("Preview"));
    await waitFor(() => page.visible(el('[aria-label="Buyer preview"]')), "preview");
    await page.click(button("Prepare link"));
    await page.click(button("Confirm"));
    await waitFor(() => page.visible(button("Copy link")), "link prepared");
    return new URL(await page.evaluate(el(".prepared-link input") + ".value")).hash.slice(1);
  };
  const plain = await prepare();
  const older = structuredClone(app.shares.get(owner.id)[0].payload);
  assert.equal(older.photos, undefined);
  assert.equal(older.items[0].price, undefined);
  await page.click(el(".buyer-contact-settings summary"));
  const fill = async (selector, value) => {
    await page.focus(el(selector));
    await page.type(value);
  };
  await fill(".business-fields input[placeholder='With country code']", "12025550199");
  await fill(".business-fields input[maxlength='180']", "Sample Road");
  await fill(".business-fields textarea", "Synthetic packaging supplies");
  await page.evaluate(`(() => {
    const c=document.createElement("canvas");
    c.width=c.height=30;
    const g=c.getContext("2d");
    g.fillStyle="#0369a1";g.fillRect(0,0,30,30);
    return new Promise(resolve => c.toBlob(blob => {
      const picker=document.querySelector(".brand-pick input");
      const files=new DataTransfer();
      files.items.add(new File([blob],"sample.png",{type:"image/png"}));
      picker.files=files.files;
      picker.dispatchEvent(new Event("change",{bubbles:true}));
      resolve(true);
    },"image/png"));
  })()`);
  await waitFor(() => page.visible(el(".brand-pick img")), "approved logo preview");
  await page.click(button("Save contact"));
  await page.click(button("Cancel"));
  assert.equal(app.rows.get(owner.id).document.buyerContact, undefined);
  await page.click(button("Save contact"));
  await page.click(button("Confirm"));
  await waitFor(() => app.rows.get(owner.id).document.buyerContact?.address === "Sample Road", "business profile saved");
  await waitFor(() => page.evaluate(el(".buyer-contact-settings p[role=status]") + '?.textContent.includes("Saved.")'), "saved revision applied");
  assert.equal(await page.evaluate("document.documentElement.scrollWidth <= innerWidth"), true);
  await page.click(el(".buyer-contact-settings summary"));
  await page.click(photos); await page.click(rates);
  await page.click(button("Preview"));
  await waitFor(() => page.visible(el('[aria-label="Buyer preview"] img')), "preview with approved photo");
  await page.click(button("Prepare link"));
  await page.click(button("Cancel"));
  assert.equal(app.shares.get(owner.id).length, 1);
  const rich = await prepare();
  const open = token => app.request("/api/shared", { method: "POST",
    headers: { Origin: app.origin, "Content-Type": "application/json" }, body: JSON.stringify({ token }) });
  assert.deepEqual(await (await open(plain)).json(), older);
  const value = await (await open(rich)).json();
  assert.equal(value.items[0].price, "10.00");
  assert.equal(value.items[1].askForRate, true);
  assert.equal(value.items[1].price, undefined);
  assert.equal(value.photos.length, 1);
  assert.equal(value.contact.whatsapp, "12025550199");
  assert.equal(value.contact.description, "Synthetic packaging supplies");
  assert.match(value.contact.logo, /^data:image\/jpeg;base64,/);
  assert.equal(older.contact, undefined);
  assert.ok(!JSON.stringify(value).includes(photoRoute));
  assert.doesNotMatch(JSON.stringify(value), /purchase|2025550100|99\.00|customerId/);
  assert.equal(app.shares.get(owner.id)[0].sentAt, null);
  assert.equal(app.shares.get(owner.id)[0].customerId, customer.id);
  app.rows.get(owner.id).document.customers.find(c => c.id === customer.id).consent = false;
  assert.equal((await open(rich)).status, 404);
  assert.equal((await open(plain)).status, 404);
  assert.deepEqual(page.outside, []);
});
