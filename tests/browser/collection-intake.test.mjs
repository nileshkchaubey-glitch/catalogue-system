import assert from "node:assert/strict";
import test from "node:test";
import { join } from "node:path";
import { writeFile } from "node:fs/promises";
import axe from "axe-core";
import { createLocalFixture, owners, photoRoute } from "./local-fixture.mjs";
import { launchChromium, waitFor } from "./chromium.mjs";

const el = selector => "document.querySelector(" + JSON.stringify(selector) + ")";
const button = (name, scope = "body") => "[...document.querySelectorAll(" + JSON.stringify(scope + " button") +
  ")].find(e => e.textContent.trim() === " + JSON.stringify(name) + " && !e.disabled && e.getClientRects().length)";
const builder = ".collection-editor-dialog";
const entry = ".photo-first-dialog";
const collection = "December restaurant and takeaway essentials";
const longProduct = "Reinforced rectangular takeaway containers with secure stackable lids";
const photoProduct = "Synthetic camera-first tray";
const nameInput = '.collection-builder input[placeholder="Enter collection name"]';
const entryName = entry + ' input[placeholder="Enter product name"]';
const selected = id => el(builder + ' [data-builder-lane="builder-selected"] [data-family-id="' + id + '"]');

async function fill(page, selector, value) {
  await page.focus(el(selector));
  await page.type(value);
}
async function enterPhoto(page, camera) {
  const input = el(".collection-intake input" + (camera ? "[capture]" : "[multiple]"));
  await page.evaluate(input + ".addEventListener('click', event => { window.pickerOpened = true; event.preventDefault(); }, { once: true })");
  await page.click(camera ? button("Take photo", ".collection-intake") : el(".collection-intake .photo-browse-button:enabled"));
  assert.equal(await page.evaluate("window.pickerOpened"), true, "collection picker opened");
  await page.evaluate("(async () => { const canvas = document.createElement('canvas'); canvas.width = 160; canvas.height = 120;" +
    "const ctx = canvas.getContext('2d'); ctx.fillStyle = '#4338ca'; ctx.fillRect(0, 0, 160, 120);" +
    "const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', .95));" +
    "const transfer = new DataTransfer(); transfer.items.add(new File([blob], 'synthetic-intake.jpg', { type:'image/jpeg' }));" +
    "const picker = " + input + "; picker.files = transfer.files; picker.dispatchEvent(new Event('change', { bubbles:true })); })()");
  await waitFor(() => page.visible(el(entry + " .entry-cover-preview img")), "nested photo editor thumbnail");
}
async function snapshot(page, file, selector) {
  const folder = process.env.CATALOGUE_SCREENSHOT_DIR;
  if (!folder) return;
  if (selector) await page.evaluate(el(selector) + ".scrollIntoView({block:'center'})");
  await page.evaluate("document.fonts.ready.then(() => true)");
  await page.screenshot(join(folder, file + ".png"));
}
async function checkAxe(page, selector) {
  await page.evaluate(axe.source);
  const violations = await page.evaluate("(async () => (await axe.run(" + JSON.stringify(selector) +
    ", { runOnly:['wcag2a','wcag2aa','wcag21a','wcag21aa'] })).violations.map(rule => [rule.id, rule.nodes.map(node => node.target)]))()");
  assert.deepEqual(violations, []);
}
async function markTop(page, selector) {
  await page.evaluate(el(selector) + ".scrollTop = 0");
}
async function layout(page, selector) {
  return page.evaluate("(() => { const panel = " + el(selector) + "; const bounds = panel.getBoundingClientRect();" +
    "const visible = e => !!e.getClientRects().length; const sample = e => { const r = e.getBoundingClientRect();" +
    "return { text:e.textContent.trim(), x:Math.round(r.x-bounds.x), y:Math.round(r.y-bounds.y)," +
    "width:Math.round(r.width),height:Math.round(r.height),font:getComputedStyle(e).fontFamily,size:getComputedStyle(e).fontSize }; };" +
    "return { box:[Math.round(bounds.x),Math.round(bounds.y),Math.round(bounds.width),Math.round(bounds.height)]," +
    "surface:getComputedStyle(panel).backgroundColor, heading:sample(panel.querySelector('h3'))," +
    "buttons:[...panel.querySelectorAll('button')].filter(visible).map(sample) }; })()");
}

for (const viewport of [{ width: 1366, height: 900 }, { width: 390, height: 844, mobile: true }, { width: 320, height: 700, mobile: true }]) {
  test("Collection intake preserves unsaved membership and Ready-only sharing at " + viewport.width + "px", { timeout: 90000 }, async t => {
    const app = await createLocalFixture(t, { relational: true });
    const browser = await launchChromium();
    t.after(() => browser.close());
    const owner = owners.desktop, current = () => app.rows.get(owner.id).document;
    const base = current().families[0];
    const initial = structuredClone(base);
    const second = { ...initial, id: "audit-second", name: longProduct, collections: [],
      variants: [{ ...initial.variants[0], id: "audit-second-sm", variant: "500 ml", brand: "XL Food Service" },
        { ...initial.variants[0], id: "audit-second-lg", variant: "1,250 ml with lid", brand: "XL Food Service", ready: false }] };
    current().families.push(second);
    const page = await browser.newPage(app.origin, viewport);
    const suffix = String(viewport.width);
    try {
      await page.navigate();
      await waitFor(() => page.visible(button("Sign in")), "sign in");
      await fill(page, "input[name=email]", owner.email);
      await fill(page, "input[name=password]", owner.password);
      await page.click(button("Sign in"));
      await page.click(button("Catalogue builder"));
      await waitFor(() => page.visible(el(".collection-intake")), "builder with intake");
      assert.equal(await page.evaluate(el(nameInput) + ".dataset.fieldState"), "required");
      await page.click(button("Save collection", builder));
      await waitFor(() => page.visible(el("#collection-name-issue[role=alert]")), "required name shown beside field");
      assert.equal(await page.evaluate("document.activeElement === " + el(nameInput)), true);
      if (viewport.width === 390) await snapshot(page, "actual-390-builder-validation");
      await fill(page, nameInput, collection);
      await page.evaluate(el(nameInput) + ".blur()");
      await markTop(page, builder);
      await snapshot(page, "actual-" + suffix + "-intake");
      const geometry = await layout(page, ".collection-intake");
      if (process.env.CATALOGUE_SCREENSHOT_DIR)
        await writeFile(join(process.env.CATALOGUE_SCREENSHOT_DIR, "actual-" + suffix + "-intake.json"), JSON.stringify(geometry, null, 2));
      assert.deepEqual(geometry.buttons.map(control => control.text), viewport.mobile
        ? ["Take photo", "Choose photos", "Photo library", "Resume photo entry"]
        : ["Browse photos", "Photo library", "Resume photo entry"]);
      assert.ok(geometry.buttons.every(control => control.height >= 44 && control.width >= 44), JSON.stringify(geometry.buttons));
      assert.equal(await page.evaluate(el(builder) + ".scrollWidth <= " + el(builder) + ".clientWidth + 1"), true);

      await fill(page, ".builder-filter input", "takeaway");
      await page.key("Enter");
      assert.equal(current().collections.includes(collection), false, "search Enter leaves collection unsaved");
      await page.click(el('button[aria-label=' + JSON.stringify("Add " + longProduct) + "]"));
      await page.evaluate("(() => { const input = document.querySelector('.builder-filter input');" +
        "Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input,'');" +
        "input.dispatchEvent(new Event('input',{bubbles:true})); })()");
      await page.click(el('button[aria-label="Add Desktop fixture tray"]'));
      await page.click(el('button[aria-label="Move Desktop fixture tray earlier"]'));

      if (viewport.width === 390) {
        await page.evaluate("(() => { const fetchOriginal = window.fetch; window.fetch = (...args) => {" +
          "if (String(args[0]).startsWith('/api/media?')) { window.fetch = fetchOriginal; return new Promise(resolve => {" +
          "window.releaseMediaRead = () => resolve(new Response(null, { status: 503 })); }); } return fetchOriginal(...args); }; })()");
        await page.click(button("Photo library", builder));
        await waitFor(() => page.evaluate(el(".collection-saved-photos") + "?.textContent.includes('Loading saved photos')"), "loading state");
        await snapshot(page, "actual-390-library-loading", ".collection-intake");
        await page.evaluate("window.releaseMediaRead()");
        await waitFor(() => page.visible(button("Retry", ".collection-saved-photos")), "gallery read error");
        await snapshot(page, "actual-390-library-error", ".collection-intake");
        await page.click(button("Retry", ".collection-saved-photos"));
        await waitFor(() => page.visible(button("Saved photo 1", ".collection-saved-photos")), "private media reload succeeded");
        await snapshot(page, "actual-390-library-ready", ".collection-intake");
        await checkAxe(page, builder);
        await page.click(button("Saved photo 1", ".collection-saved-photos"));
        await waitFor(() => page.visible(el(entry + ' .entry-cover-preview img[src=' + JSON.stringify(photoRoute) + ']')), "private photo passed to entry");
        await waitFor(() => page.evaluate(el(entry + " .photo-first-form") + "?.dataset.working === 'false'"), "entry checkpoint stored");
        await page.key("Escape");
        await waitFor(async () => !await page.visible(el(entry)), "Escape closes the nested editor only");
        assert.equal(await page.evaluate("document.activeElement.textContent.trim()"), "Saved photo 1");
        await page.click(button("Photo library", builder));
        await page.evaluate("(() => { const old = window.fetch; window.fetch = (...args) => {" +
          "if (String(args[0]).startsWith('/api/media?')) { window.fetch = old; return Promise.resolve(Response.json({photos:[],nextOffset:null})); }" +
          "return old(...args); }; })()");
        await page.click(button("Photo library", builder));
        await waitFor(() => page.evaluate(el(".collection-saved-photos") + "?.textContent.includes('No saved photos')"), "empty library");
        await snapshot(page, "actual-390-library-empty", ".collection-intake");
        await page.click(button("Photo library", builder));
      }
      await enterPhoto(page, viewport.width === 390);
      await fill(page, entryName, photoProduct);
      await page.click(el(entry + " .entry-variant-more summary"));
      await fill(page, entry + ' input[data-field="brand"]', "Synthetic Brand");
      await fill(page, entry + ' input[data-field="size"]', "500 ml");
      await page.evaluate("(() => { const select = " + el(entry + ' select[data-field="unit"]') +
        "; select.value='Pack'; select.dispatchEvent(new Event('change',{bubbles:true})); })()");
      await fill(page, entry + ' input[data-field="rate"]', "45.50");
      await page.click(el(entry + " .packing-toggle[aria-expanded=false]"));
      await fill(page, entry + ' input[aria-label="Items per Pack for variant 1"]', "12");
      await fill(page, entry + ' input[aria-label="Packs per Carton for variant 1"]', "4");
      await markTop(page, entry);
      await snapshot(page, "actual-" + suffix + "-photo-entry");
      if (viewport.width === 390) await checkAxe(page, entry);
      await page.click(button("Pause photo entry", entry));
      await waitFor(async () => !await page.visible(el(entry)), "pause returns to collection");
      assert.equal(await page.evaluate(el(nameInput) + ".value"), collection);
      assert.equal(current().families.length, 2);
      await page.click(button("Resume photo entry", builder));
      await waitFor(() => page.evaluate(el(entryName) + "?.value === " + JSON.stringify(photoProduct)), "resumed photo draft");
      await page.click(button("Save & Next", entry));
      await page.click(button("Confirm", "dialog[data-confirm]"));
      const nextAction = viewport.width === 390 ? "Save Draft" : "Back to collection";
      await waitFor(() => page.visible(button(nextAction, entry)), "next queued entry or back to collection");
      if (viewport.width === 390) {
        await waitFor(() => page.visible(el(entry + ' .entry-cover-preview img[src=' + JSON.stringify(photoRoute) + ']')), "saved private image becomes next");
        await fill(page, entryName, "Synthetic private library bowl");
        await page.evaluate("(() => { const send = window.fetch; window.fetch = (...args) => {" +
          "if (args[0] === '/api/photos' && args[1]?.method === 'POST') throw Error('Saved images must not upload again'); return send(...args); }; })()");
        await page.click(button("Save Draft", entry));
        await page.click(button("Confirm", "dialog[data-confirm]"));
      } else await page.click(button("Back to collection", entry));
      await waitFor(async () => !await page.visible(el(entry)), "product saved and collection remains open");
      const created = current().families.find(family => family.name === photoProduct);
      assert.equal(current().families.filter(family => family.name === photoProduct).length, 1);
      assert.deepEqual(created.collections, [], "collection membership remains unsaved");
      assert.deepEqual(created.variants.map(item => [item.brand, item.variant, item.unit, item.rate, item.itemsPerPack, item.packsPerCarton, item.ready]),
        [["Synthetic Brand", "500 ml", "Pack", "45.50", 12, 4, false]]);
      const libraryDraft = current().families.find(family => family.name === "Synthetic private library bowl");
      if (viewport.width === 390) assert.equal(libraryDraft.photo, photoRoute);
      const expectedIds = [base.id, second.id, created.id, ...(libraryDraft ? [libraryDraft.id] : [])];
      assert.equal(await page.evaluate(el(nameInput) + ".value"), collection);
      assert.ok(await page.visible(selected(created.id)), "new private draft staged into the builder");
      assert.deepEqual(await page.evaluate("[...document.querySelectorAll('.builder-lane[data-builder-lane=builder-selected] [data-family-id]')].map(e=>e.dataset.familyId)"),
        expectedIds);
      await page.click(button("Show preview", builder));
      assert.deepEqual(await page.evaluate("[...document.querySelectorAll('.builder-preview-items b')].map(e=>e.textContent)"), [base.name, second.name]);
      await snapshot(page, "actual-" + suffix + "-preview", ".builder-preview");
      if (viewport.mobile) {
        const footer = await layout(page, ".collection-intake");
        assert.equal(footer.buttons.slice(0, 4).every(button => button.height === 44), true);
        assert.equal(await page.evaluate("(() => { const bar = document.querySelector('.builder-footer'); " +
          "const actions = [...bar.querySelectorAll('button')].map(button => button.getBoundingClientRect().height); " +
          "return getComputedStyle(bar).position === 'sticky' && actions.every(height => height === 44); })()"), true, "even mobile save targets");
      }
      await page.click(button("Save & Share", builder));
      await waitFor(() => page.visible(el(".send-page .buyer-shares")), "Send opens with this collection");
      assert.deepEqual(current().collectionOrder.find(i => i.name === collection).familyIds, expectedIds);
      assert.equal(await page.evaluate(el(".buyer-shares select") + ".value"), "collection:" + collection);
      assert.equal(await page.evaluate(el(".share-collection-name") + ".textContent"), collection);
      assert.equal(await page.visible(el(".send-page .send-save-status[role=status]")), true);
      assert.equal(await page.visible(el(".toast")), false);
      await snapshot(page, "actual-" + suffix + "-send", ".send-page .share-workflow");
      await page.click(button("Prepare link", ".send-page"));
      await waitFor(() => page.visible(button("Copy link", ".send-page")), "link prepared");
      const [share] = app.shares.get(owner.id);
      assert.deepEqual(share.payload.items.map(item => item.name), [base.name, second.name]);
      assert.ok(share.payload.items.every(item => !("rate" in item) && !("purchase" in item)));
      await page.click(button("Products", ".rail nav"));
      await page.click(button("Collections", ".catalogue-switch"));
      const tiles = ".catalogue-collections";
      await waitFor(() => page.visible(el(tiles)), "collection home");
      assert.ok(await page.evaluate("[...document.querySelectorAll('.collection-thumb')].every(thumb => " +
        "thumb.children.length === 1 && thumb.getBoundingClientRect().height === 36)"), "compact collection thumbnails");
      assert.ok(await page.evaluate("[...document.querySelectorAll('.collection-open small')].some(row => row.textContent.trim() === 'Empty')"));
      await snapshot(page, "actual-" + suffix + "-collection-home", tiles);
      assert.deepEqual(page.errors, []);
      assert.deepEqual(page.outside, []);
    } finally { await page.close(); }
  });
}
