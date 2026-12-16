import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { join } from "node:path";
import test from "node:test";
import { buyerPhotoPrefix, sanitizeBuyerJpeg } from "../../shared/buyer-photos.mjs";
import { launchChromium, waitFor } from "./chromium.mjs";
import { createLocalFixture, owners } from "./local-fixture.mjs";

const el = selector => "document.querySelector(" + JSON.stringify(selector) + ")";
const button = label => '[...document.querySelectorAll("button")].find(e=>e.textContent.trim()===' +
  JSON.stringify(label) + ' && !e.disabled && e.getClientRects().length)';
const token = "1".repeat(64);
const path = "/share#" + token;

test("buyer search, photos, enquiry review and legacy links at four widths", { timeout: 90000 }, async t => {
  const app = await createLocalFixture(t, { relational: true });
  const browser = await launchChromium();
  t.after(() => browser.close());
  const base = { name: "Paper bowl", brand: "Sample A", category: "Food packaging", variant: "250 ml", unit: "Pack" };
  const items = [
    { ...base, group: 0, photoIndex: 0, price: "18.00" },
    { ...base, group: 0, photoIndex: 1, variant: "500 ml", askForRate: true },
    { ...base, group: 1, photoIndex: 2 },
    { ...base, group: 0, brand: "Sample B", photoIndex: 3 },
    { ...base, name: "Small tray", category: "Tableware", variant: "5 inch" },
  ];
  for (const width of [320, 390, 768, 1366]) {
    const page = await browser.newPage(app.origin, { width, height: 844, mobile: width <= 768 });
    try {
      const photos = (await page.evaluate(`["#be123c","#4338ca","#059669","#d97706"].map(color => {
        const c=document.createElement("canvas"); c.width=80; c.height=64;
        const ctx=c.getContext("2d"); ctx.fillStyle=color; ctx.fillRect(0,0,80,64);
        return c.toDataURL("image/jpeg").split(",")[1];
      })`)).map(raw => {
        const jpeg = sanitizeBuyerJpeg(raw);
        assert.ok(jpeg);
        return buyerPhotoPrefix + jpeg;
      });
      assert.equal(new Set(photos).size, 4);
      const payload = { title: "Kitchen essentials", businessName: "Sample shop", contact: {
        whatsapp: "12025550123", city: "Sample city", address: "Example road", description: "Synthetic supplies",
      }, items, photos, rates: true };
      const share = { payload, digest: createHash("sha256").update(token).digest("hex"), expiresAt: new Date(Date.now() + 86400000).toISOString() };
      app.shares.set(owners.desktop.id, [share]);
      const open = async () => {
        await page.navigate(path);
        await page.click(button("Open catalogue or quotation"));
        await waitFor(() => page.visible(el(".buyer-cards")), "buyer cards");
      };
      await open();
      assert.equal(await page.evaluate("document.querySelectorAll('.buyer-card').length"), 4);
      assert.deepEqual(await page.evaluate("[...document.querySelectorAll('.buyer-card img')].map(i=>i.src)"), [photos[0], photos[2], photos[3]]);
      assert.match(await page.evaluate(el(".buyer-card") + ".innerText"), /18\.00/);
      assert.equal(await page.evaluate("document.documentElement.scrollWidth<=innerWidth"), true);
      await page.click(button("500 ml"));
      await waitFor(() => page.evaluate(el(".buyer-thumb img") + ".src === " + JSON.stringify(photos[1])), "matching size photo");
      assert.match(await page.evaluate(el(".buyer-card") + ".innerText"), /Ask for quote/);
      await page.click(el(".buyer-thumb"));
      assert.equal(await page.evaluate(el(".buyer-zoom img") + ".src"), photos[1]);
      await page.key("Escape");
      await waitFor(() => page.evaluate("!document.querySelector('dialog[open]')"), "close zoom");
      await page.click(el(".buyer-ask"));
      const getDraft = async () => new URL(await page.evaluate(el(".buyer-review a") + ".href"));
      const first = await getDraft();
      assert.equal(first.origin + first.pathname, "https://wa.me/12025550123");
      assert.match(first.searchParams.get("text"), /Sample A.*500 ml.*1 pack/);
      assert.doesNotMatch(first.searchParams.get("text"), /250 ml|Sample B|₹|api\/|share#/);
      await page.click(button("Cancel"));
      assert.equal(await page.visible(el(".buyer-enquiry")), false);
      await page.click(el(".buyer-add"));
      await page.click(button("250 ml"));
      await page.click(el(".buyer-add"));
      await page.click(button("Review enquiry"));
      await page.click(el('.buyer-review button[aria-label^="Increase"]'));
      assert.match((await getDraft()).searchParams.get("text"), /250 ml.*2 pack[\s\S]*500 ml.*1 pack/);
      assert.equal(await page.evaluate("document.querySelector('.buyer-review').scrollWidth<=document.querySelector('.buyer-review').clientWidth"), true);
      await page.focus(el(".buyer-review textarea"));
      await page.key("KeyA", 2);
      await page.type("Please confirm delivery & stock.");
      assert.equal((await getDraft()).searchParams.get("text"), "Please confirm delivery & stock.");
      await page.key("Escape");
      assert.equal(await page.evaluate(el(".buyer-card input") + ".value"), "1");
      await page.focus(el(".buyer-search input"));
      await page.type("bowl 500ml");
      await waitFor(() => page.evaluate("document.querySelectorAll('.buyer-card').length===1"), "search sizes");
      assert.equal(await page.evaluate(el(".buyer-thumb img") + ".src"), photos[1]);
      await page.evaluate("window.dispatchEvent(new Event('beforeprint'))");
      assert.equal(await page.evaluate("document.querySelectorAll('.buyer-paper li').length"), items.length);
      assert.deepEqual(await page.evaluate("[...document.querySelectorAll('.buyer-paper img')].map(i=>i.src)"), photos);
      await page.evaluate("window.dispatchEvent(new Event('afterprint'))");
      if (process.env.CATALOGUE_SCREENSHOT_DIR)
        await page.screenshot(join(process.env.CATALOGUE_SCREENSHOT_DIR, "buyer-review-" + width + ".png"));
      // Legacy snapshots remain separate, rate-free and photo-free.
      if (width === 390) {
        share.payload = { title: "Legacy", businessName: "Sample shop", items: [base, { ...base, variant: "500 ml" }] };
        await page.navigate();
        await open();
        assert.equal(await page.evaluate("document.querySelectorAll('.buyer-card').length"), 2);
        assert.equal(await page.visible(el(".buyer-card img,.shared-price")), false);
        await page.click(el(".buyer-ask"));
        assert.equal(await page.visible(el(".buyer-review a")), false);
      }
      assert.deepEqual([...page.errors, ...page.outside], []);
    } finally {
      await page.close();
    }
  }
});
