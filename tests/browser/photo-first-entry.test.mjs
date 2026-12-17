import assert from "node:assert/strict";
import test from "node:test";
import { join } from "node:path";
import axe from "axe-core";
import { buyerProducts } from "../../shared/buyer-projection.mjs";
import { createLocalFixture, owners } from "./local-fixture.mjs";
import { launchChromium, waitFor } from "./chromium.mjs";

const el = selector => "document.querySelector(" + JSON.stringify(selector) + ")";
const button = (text, scope = "body") => "[...document.querySelectorAll(" + JSON.stringify(scope + " button") +
  ")].find(e => e.textContent.trim() === " + JSON.stringify(text) + " && !e.disabled && e.getClientRects().length)";
const editor = ".photo-first-dialog";
const name = editor + ' input[placeholder="Enter product name"]';
const row = (index, field) => editor + ' .fast-entry-row:nth-child(' + index + ') [data-field="' + field + '"]';
const ready = page => page.evaluate("document.querySelector('.photo-first-form')?.dataset.working === 'false'");
const selected = (page, selector, value) => page.evaluate("(" + el(selector) + ")?.value === " + JSON.stringify(value));

async function fill(page, selector, value) {
  await page.focus(el(selector));
  await page.type(value);
}
async function setSelect(page, selector, value) {
  await waitFor(() => page.evaluate("!"+el(selector)+"?.disabled && !!"+el(selector)), selector);
  await page.evaluate("(() => { const input = " + el(selector) + "; input.value = " + JSON.stringify(value) +
    "; input.dispatchEvent(new Event('change', { bubbles: true })); })()");
}
async function signIn(page, owner = owners.desktop) {
  await page.navigate();
  await waitFor(() => page.visible(button("Sign in")), "sign in");
  await fill(page, "input[name=email]", owner.email);
  await fill(page, "input[name=password]", owner.password);
  await page.click(button("Sign in"));
  await waitFor(() => page.visible(button("New product")), "products");
}
async function pick(page, input, trigger, files) {
  await page.evaluate(el(input) + ".addEventListener('click', event => { window.pickerOpened = true; event.preventDefault(); }, { once: true })");
  await page.click(trigger);
  assert.equal(await page.evaluate("window.pickerOpened"), true, input + " picker opened");
  await page.evaluate("window.pickerOpened = false");
  await page.evaluate("(async () => { const transfer = new DataTransfer(); for (const { name, color, width = 80, height = 60, margin = false } of " +
    JSON.stringify(files) + ") { let file; if (!color) file = new File(['damaged'], name, { type: 'image/jpeg' });" +
    "else { const canvas = document.createElement('canvas'); canvas.width = width; canvas.height = height;" +
    "const ctx = canvas.getContext('2d'); ctx.fillStyle = margin ? '#fff' : color; ctx.fillRect(0, 0, width, height); if(margin){ctx.fillStyle=color;ctx.fillRect(width*.3,height*.25,width*.4,height*.5);}" +
    "if(!margin){ctx.fillStyle = '#fff'; ctx.fillRect(8, 8, 20, 18);}" +
    "const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', .95));" +
    "file = new File([blob], name, { type: 'image/jpeg' }); } transfer.items.add(file); } const picker = " + el(input) +
    "; picker.files = transfer.files; picker.dispatchEvent(new Event('change', { bubbles: true })); })()");
  await waitFor(() => page.visible(el(name)), "product details opened after picker");
  await waitFor(() => ready(page), "photo preparation completed");
}
async function save(page, label) {
  await page.click(button(label, editor));
  await page.click(button("Confirm", "dialog[data-confirm]"));
}
async function resume(page) {
  await page.click(el(".heading-actions > .more-menu button[aria-haspopup=menu]"));
  await page.click(el('[role=menuitem][data-label="Resume photo entry"]') +
    " || [...document.querySelectorAll('[role=menuitem]')].find(e => e.textContent.trim()==='Resume photo entry')");
  await waitFor(() => page.visible(el(editor + " .photo-entry-panel")), "resume entry");
}
async function manage(page, index) {
  await page.evaluate("document.querySelector('.photo-queue-details').open = true");
  await page.click(el('[aria-label="Manage Photo ' + index + '"]'));
}
async function snap(page, file) {
  if (process.env.CATALOGUE_SCREENSHOT_DIR) await page.screenshot(join(process.env.CATALOGUE_SCREENSHOT_DIR, file + ".png"));
}
async function audit(page) {
  await page.evaluate(axe.source);
  const issues = await page.evaluate("(async () => (await axe.run('.photo-first-dialog', { runOnly:['wcag2a','wcag2aa','wcag21a','wcag21aa'] })).violations" +
    ".map(rule => [rule.id, rule.nodes.map(node => node.target)]))()");
  assert.deepEqual(issues, []);
  assert.deepEqual(page.errors, []);
  assert.deepEqual(page.outside, []);
}

test("Rear-camera handoff and single-photo draft on 390px touch", { timeout: 60000 }, async t => {
  const app = await createLocalFixture(t, { relational: true });
  const browser = await launchChromium();
  t.after(() => browser.close());
  const page = await browser.newPage(app.origin, { width: 390, height: 844, mobile: true });
  try {
    await signIn(page);
    assert.equal(await page.evaluate(el('[aria-label="Rear camera photo"]') + ".getAttribute('capture')"), "environment");
    const input = ".heading-actions input[capture]";
    await pick(page, input, button("Take photo", ".heading-actions"), [{ name: "synthetic-camera.jpg", color: "#4338ca", width: 2400, height: 1800 }]);
    await waitFor(() => page.visible(el(".entry-cover-preview img")), "local preview");
    await fill(page, name, "Synthetic camera-first tray");
    await page.click(el(".entry-variant-more summary"));
    await fill(page, row(1, "brand"), "Synthetic Brand");
    await page.focus(el(row(1, "size")));
    await page.type("500 ml");
    await setSelect(page, row(1, "unit"), "Pack");
    await fill(page, row(1, "rate"), "45.50");
    await page.click(button("Packing and stock", editor));
    await fill(page, '[aria-label="Items per Pack for variant 1"]', "12");
    await fill(page, '[aria-label="Packs per Carton for variant 1"]', "4");
    await page.evaluate(el(name) + ".focus()");
    await snap(page, "photo-entry-390-camera");
    const layout = await page.evaluate("(() => { const dlg = document.querySelector('.photo-first-dialog');" +
      "const footer = dlg.querySelector('.entry-savebar'); return { overflow:dlg.scrollWidth>dlg.clientWidth+1," +
      "sticky:getComputedStyle(footer).position, target:footer.querySelector('.primary').offsetHeight," +
      "visible:footer.getBoundingClientRect().bottom<=dlg.getBoundingClientRect().bottom }; })()");
    assert.deepEqual(layout, { overflow: false, sticky: "sticky", target: 44, visible: true });
    assert.equal(await page.evaluate("Math.abs(document.querySelector('.photo-first-dialog').getBoundingClientRect().width-innerWidth)<2"), true, "Phone entry fills the screen");
    await audit(page);
    await save(page, "Save Draft");
    await waitFor(async () => !await page.visible(el(editor)), "saved camera draft");
    const product = app.rows.get(owners.desktop.id).document.families.find(item => item.name === "Synthetic camera-first tray");
    assert.match(product.photo, /^\/api\/photos\/[a-f0-9]{64}$/);
    assert.deepEqual(product.variants.map(({ brand, variant, unit, rate, itemsPerPack, packsPerCarton, ready }) =>
      [brand, variant, unit, rate, itemsPerPack, packsPerCarton, ready]), [["Synthetic Brand", "500 ml", "Pack", "45.50", 12, 4, false]]);
    const dimensions = await page.evaluate("(async () => { const p = await fetch(" + JSON.stringify(product.photo) +
      "); const image = await createImageBitmap(await p.blob()); const result = [image.width,image.height]; image.close(); return result; })()");
    assert.deepEqual(dimensions, [1600, 1600]);
  } finally { await page.close(); }
});

for (const viewport of [{ width: 1366, height: 900 }, { width: 320, height: 700, mobile: true }]) {
  test("Bulk queue assignment, defaults, replace, retry, reorder and resume at " + viewport.width + "px", { timeout: 100000 }, async t => {
    const app = await createLocalFixture(t, { relational: true });
    const browser = await launchChromium();
    t.after(() => browser.close());
    const page = await browser.newPage(app.origin, viewport);
    const productName = "Synthetic grouped trays";
    try {
      await signIn(page);
      assert.equal(await page.evaluate(el(".heading-actions input[multiple]") + ".multiple"), true);
      await pick(page, ".heading-actions input[multiple]", el(".heading-actions .photo-browse-button:enabled"), [
        { name: "cover.jpg", color: "#7c3aed" }, { name: "side.jpg", color: "#15803d" },
        { name: "large.jpg", color: "#a16207" }, { name: "separate.jpg", color: "#0284c7" }, { name: "damaged.jpg" },
      ]);
      assert.deepEqual(await page.evaluate("[...document.querySelectorAll('[data-photo-status]')].map(e => e.dataset.photoStatus)"),
        ["In Progress", "Pending", "Pending", "Pending", "Failed"]);
      await fill(page, name, productName);
      await page.click(el(".entry-variant-more summary"));
      await fill(page, row(1, "brand"), "Test Brand");
      await fill(page, row(1, "size"), "250 ml");
      await setSelect(page, row(1, "unit"), "Box");
      await fill(page, row(1, "rate"), "12");
      await page.click(button("Add size", editor));
      await fill(page, row(2, "size"), "500 ml");
      await manage(page, 2);
      await setSelect(page, '[aria-label="Assignment for Photo 2"]', "shared");
      await manage(page, 3);
      const size = await page.evaluate(el(editor + " .fast-entry-row:nth-child(2)") + ".dataset.rowId");
      await setSelect(page, '[aria-label="Assignment for Photo 3"]', size);
      await waitFor(() => page.visible(el(".fast-entry-row:nth-child(2) .entry-variant-photo img")), "variant thumbnail appears before saving");
      await page.click(el('.photo-queue-details input[type="checkbox"]:enabled'));
      await snap(page, "photo-entry-" + viewport.width + "-queue");
      await audit(page);
      await page.click(button("Skip for now", editor));
      await waitFor(() => selected(page, name, ""), "skipped first entry");
      await fill(page, name, "Synthetic separate tray");
      await page.click(button("Pause photo entry", editor));
      await waitFor(async () => !await page.visible(el(editor)), "paused");
      await page.navigate();
      await waitFor(() => page.visible(button("New product")), "products after reload");
      await resume(page);
      await waitFor(() => selected(page, name, "Synthetic separate tray"), "separate draft resumed");
      await page.click(el('[data-file-name="cover.jpg"]'));
      await waitFor(() => selected(page, name, productName), "group draft resumed");
      assert.equal(await selected(page, row(1, "rate"), "12"), true);
      await page.evaluate("(() => { const fetchOriginal = window.fetch; window.fetch = (...args) => {" +
        "if (args[0] === '/api/photos' && args[1]?.method === 'POST') { window.fetch = fetchOriginal; return Promise.resolve(new Response(null, { status: 503 })); }" +
        "return fetchOriginal(...args); }; })()");
      await save(page, "Save & Next");
      await waitFor(() => page.evaluate(el(".photo-first-form") + ".textContent.includes('Photo upload failed')"), "upload error");
      assert.equal(app.rows.get(owners.desktop.id).document.families.filter(item => item.name === productName).length, 0);
      await page.evaluate("document.querySelector('.photo-queue-details').open = true; document.querySelector('[data-photo-status=Failed] details')?.setAttribute('open','')");
      await page.evaluate("[...document.querySelectorAll('.photo-queue-item')].find(e => e.textContent.includes('cover.jpg')).querySelector('details').open = true");
      await page.click(button("Retry upload", editor));
      await waitFor(async () => !await page.visible(button("Retry upload", editor)), "upload retry succeeds");
      await save(page, "Save & Next");
      await waitFor(() => selected(page, name, "Synthetic separate tray"), "next unfinished draft opened");
      const group = app.rows.get(owners.desktop.id).document.families.find(item => item.name === productName);
      assert.equal(group.gallery.length, 1);
      assert.equal(group.variants[0].overridePhoto, "");
      assert.match(group.variants[1].overridePhoto, /^\/api\/photos\//);
      assert.equal(new Set([group.photo, group.gallery[0], group.variants[1].overridePhoto]).size, 3);
      assert.equal(await selected(page, row(1, "brand"), ""), true, "stored draft is never overwritten by defaults");
      await page.click(el(".entry-variant-more summary"));
      await fill(page, row(1, "brand"), "Carry Brand");
      await setSelect(page, row(1, "unit"), "Pack");
      await fill(page, row(1, "rate"), "75");
      await manage(page, 2);
      await page.click(el('[aria-label="Move Photo 2 earlier"]:enabled'));
      await waitFor(() => page.evaluate(el(".photo-queue-list li:first-child") + ".textContent.includes('damaged.jpg')"), "reordered pending photo");
      await pick(page, '[aria-label="Replace queued photo"]', el('[aria-label="Replace Photo 1"]:enabled'),
        [{ name: "replacement.jpg", color: "#be123c" }]);
      await save(page, "Save & Next");
      await waitFor(() => selected(page, name, ""), "replacement opened");
      assert.equal(await page.evaluate(el(".photo-first-dialog") + ".scrollWidth <= " + el(".photo-first-dialog") + ".clientWidth+1"), true);
      assert.equal(await selected(page, row(1, "unit"), "Pack"), true);
      assert.equal(await selected(page, row(1, "brand"), "Carry Brand"), true);
      assert.equal(await selected(page, row(1, "rate"), ""), true);
      await fill(page, name, "Synthetic replacement tray");
      await save(page, "Save & Next");
      await waitFor(() => page.visible(button("Close", editor)), "queue completed");
      assert.equal(app.rows.get(owners.desktop.id).document.families.filter(item => item.name.startsWith("Synthetic ")).length, 3);
      assert.equal(await page.evaluate("document.querySelectorAll('[data-photo-status=Saved]').length"), 5);
      await page.click(button("Close", editor));
      await page.navigate();
      await waitFor(() => page.visible(button("New product")), "products after save");
      await resume(page);
      await waitFor(() => page.evaluate("document.querySelectorAll('[data-photo-status=Saved]').length === 5"), "saved queue restored");
      assert.deepEqual(page.errors, []);
      assert.deepEqual(page.outside, []);
    } finally { await page.close(); }
  });
}

test("Fresh photo batch offers one product or separate products without extra entry steps", { timeout: 60000 }, async t => {
  const app = await createLocalFixture(t, { relational: true });
  const browser = await launchChromium();
  t.after(() => browser.close());
  const page = await browser.newPage(app.origin, { width: 390, height: 844, mobile: true });
  try {
    await signIn(page);
    await pick(page, ".heading-actions input[multiple]", el(".heading-actions .photo-browse-button:enabled"),
      [{ name: "front.jpg", color: "#451a03" }, { name: "back.jpg", color: "#065f46" }]);
    await waitFor(() => page.visible(el(".photo-group-choice")), "group choice visible");
    await snap(page, "photo-entry-390-group-choice");
    await page.click(el(".photo-group-options button:nth-child(2):enabled"));
    await waitFor(() => ready(page), "group stored");
    assert.deepEqual(await page.evaluate("[...document.querySelectorAll('[data-photo-status]')].map(e=>e.dataset.photoStatus)"), ["In Progress", "In Progress"]);
    await fill(page, name, "Synthetic two-photo cup");
    await save(page, "Save & Next");
    await waitFor(() => page.visible(button("Close", editor)), "single product saved");
    const products = app.rows.get(owners.desktop.id).document.families.filter(f => f.name === "Synthetic two-photo cup");
    assert.equal(products.length, 1);
    assert.equal(products[0].gallery.length, 1);
    assert.notEqual(products[0].photo, products[0].gallery[0]);
    await page.click(button("Close", editor));
    await pick(page, ".heading-actions input[multiple]", el(".heading-actions .photo-browse-button:enabled"),
      [{ name: "small.jpg", color: "#7c3aed" }, { name: "large.jpg", color: "#a16207" }]);
    await page.click(el(".photo-group-options button:first-child:enabled"));
    assert.deepEqual(await page.evaluate("[...document.querySelectorAll('[data-photo-status]')].filter(e=>e.dataset.photoStatus!=='Saved').map(e=>e.dataset.photoStatus)"), ["In Progress", "Pending"]);
    await fill(page, name, "Synthetic separate small cup");
    await save(page, "Save & Next");
    await waitFor(() => selected(page, name, ""), "next separate photo opened");
    assert.equal(app.rows.get(owners.desktop.id).document.families.find(f=>f.name==="Synthetic separate small cup").gallery.length, 0);
    assert.deepEqual(page.errors, []);
  } finally { await page.close(); }
});

test("Reopening after a lost save response reconciles the saved product ID", { timeout: 60000 }, async t => {
  const app = await createLocalFixture(t, { relational: true });
  const browser = await launchChromium();
  t.after(() => browser.close());
  const page = await browser.newPage(app.origin, { width: 1366, height: 900 });
  const productName = "Synthetic response lost";
  try {
    await signIn(page);
    await pick(page, ".heading-actions input[multiple]", el(".heading-actions .photo-browse-button:enabled"),
      [{ name: "first.jpg", color: "#451a03" }, { name: "next.jpg", color: "#065f46" }]);
    await fill(page, name, productName);
    await page.click(el(".entry-variant-more summary"));
    await fill(page, row(1, "brand"), "Carry Brand");
    await setSelect(page, row(1, "unit"), "Box");
    await page.evaluate("document.querySelector('.photo-queue-details').open = true");
    await page.click(el('.photo-queue-details input[type="checkbox"]:enabled'));
    await page.evaluate("(() => { const fetchOriginal = window.fetch; window.fetch = async (...args) => {" +
      "const response = await fetchOriginal(...args); if (args[0] === '/api/workspace' && args[1]?.method === 'PATCH' && response.ok) {" +
      "window.fetch=fetchOriginal; throw Error('Synthetic response lost after save'); } return response; }; })()");
    await save(page, "Save & Next");
    await waitFor(() => page.evaluate(el(".photo-first-form") + ".textContent.includes('Synthetic response lost after save')"), "lost response surfaced");
    assert.equal(app.rows.get(owners.desktop.id).document.families.filter(item => item.name === productName).length, 1);
    await page.click(button("Pause photo entry", editor));
    await waitFor(async () => !await page.visible(el(editor)), "paused after response loss");
    await page.navigate();
    await waitFor(() => page.visible(button("New product")), "fresh workspace");
    await resume(page);
    await waitFor(() => selected(page, name, ""), "next item after reconciliation");
    assert.equal(await page.evaluate("document.querySelectorAll('[data-photo-status=Saved]').length"), 1);
    assert.equal(app.rows.get(owners.desktop.id).document.families.filter(item => item.name === productName).length, 1);
    assert.deepEqual(page.errors, []);
    assert.deepEqual(page.outside, []);
  } finally { await page.close(); }
});

test("Single gallery photo from Dashboard and queue lock or failed replacement safety", { timeout: 60000 }, async t => {
  const app = await createLocalFixture(t, { relational: true });
  const browser = await launchChromium();
  t.after(() => browser.close());
  const page = await browser.newPage(app.origin, { width: 1366, height: 900 });
  try {
    await signIn(page);
    await page.evaluate("(async () => { const { profile } = await (await fetch('/api/session')).json();" +
      "void navigator.locks.request('catalogue-photo-entry:' + profile.id, () => new Promise(resolve => {" +
      "window.releasePhotoLock = resolve; })); })()");
    await waitFor(() => page.evaluate("typeof window.releasePhotoLock === 'function'"), "other editor holds queue lock");
    await resume(page);
    await waitFor(() => page.evaluate(el(editor) + ".textContent.includes('already open in another tab')"), "existing session protected");
    await page.click(button("Close", editor));
    await page.evaluate("window.releasePhotoLock()");
    await page.click(button("Dashboard", ".rail nav"));
    await pick(page, ".smart-dashboard-actions input[multiple]", el(".smart-dashboard-actions .photo-browse-button:enabled"),
      [{ name: "original.jpg", color: "#0369a1" }]);
    await fill(page, name, "Synthetic gallery-first tray");
    await manage(page, 1);
    await pick(page, '[aria-label="Replace queued photo"]', el('[aria-label="Replace Photo 1"]:enabled'),
      [{ name: "broken-replacement.jpg" }]);
    await waitFor(() => page.evaluate(el(editor) + ".textContent.includes('Replacement could not be used')"), "invalid replacement rejected");
    assert.equal(await page.evaluate(el(".photo-queue-list li") + ".textContent.includes('original.jpg')"), true);
    await save(page, "Save Draft");
    await waitFor(async () => !await page.visible(el(editor)), "saved gallery draft");
    const product = app.rows.get(owners.desktop.id).document.families.find(item => item.name === "Synthetic gallery-first tray");
    assert.match(product.photo, /^\/api\/photos\/[a-f0-9]{64}$/);
    assert.deepEqual(page.errors, []);
    assert.deepEqual(page.outside, []);
  } finally { await page.close(); }
});


test("Auto Fit trims blank white margins, preserves content and restores the uncropped frame after resume", { timeout:60000 }, async t => {
  const app=await createLocalFixture(t,{relational:true});
  const browser=await launchChromium();
  t.after(()=>browser.close());
  const page=await browser.newPage(app.origin,{width:390,height:844,mobile:true});
  try {
    await signIn(page);
    await pick(page, ".heading-actions input[multiple]",el(".heading-actions .photo-browse-button:enabled"),[
      {name:"white-margin-tray.png",color:"#7c2d12",width:400,height:200,margin:true},
      {name:"full-frame-tray.png",color:"#14532d",width:400,height:200}
    ]);
    await page.click(el(".photo-group-options button:first-child:enabled"));
    const info=()=>page.evaluate("(async()=>{const img=document.querySelector('.entry-cover-preview img');await img.decode();const c=document.createElement('canvas');c.width=img.naturalWidth;c.height=img.naturalHeight;const x=c.getContext('2d');x.drawImage(img,0,0);const d=x.getImageData(0,0,c.width,c.height).data;let l=c.width,r=-1;for(let i=0;i<d.length;i+=4){if(d[i]<200&&d[i+1]<150&&d[i+2]<150){const p=i/4%c.width;l=Math.min(l,p);r=Math.max(r,p)}}return {w:c.width,h:c.height,content:r-l+1}})()");
    await waitFor(()=>page.visible(button("Use original",editor)),"auto fit available");
    await waitFor(()=>page.evaluate("(() => { const img = document.querySelector('.entry-cover-preview img'); return img?.naturalHeight > 120 && img.naturalHeight === img.naturalWidth; })()"),"full-size square preview decoded");
    const fitted=await info();
    assert.equal(fitted.w,fitted.h);
    await page.click(button("Use original",editor));
    await waitFor(()=>page.visible(button("Auto fit",editor)),"original frame");
    await waitFor(()=>page.evaluate("document.querySelector('.entry-cover-preview img')?.naturalWidth===400"),"original preview decoded");
    const original=await info();
    assert.ok(original.w>original.h);
    assert.ok(fitted.content / fitted.w > original.content / original.w, "Blank margins are reduced.");
    await fill(page,name,"Synthetic fitted tray");
    await page.click(button("Pause photo entry",editor));
    await waitFor(async()=>!await page.visible(el(editor)),"paused");
    await page.navigate();
    await waitFor(()=>page.visible(button("New product")),"workspace reloaded");
    await resume(page);
    await waitFor(()=>page.visible(button("Auto fit",editor)),"original choice restored");
    assert.equal(await selected(page,name,"Synthetic fitted tray"),true);
    await page.click(button("Auto fit",editor));
    await waitFor(()=>page.visible(button("Use original",editor)),"auto fit restored");
    await snap(page,"photo-entry-auto-fit");
    await save(page,"Save & Next");
    await waitFor(()=>selected(page,name,""),"next photo");
    const product=app.rows.get(owners.desktop.id).document.families.find(f=>f.name==="Synthetic fitted tray");
    assert.ok(product?.photo);
    const dims=await page.evaluate("(async()=>{const b=await createImageBitmap(await fetch("+JSON.stringify(product.photo)+").then(r=>r.blob()));const d=[b.width,b.height];b.close();return d})()");
    assert.equal(dims[0],dims[1]);
    assert.ok(dims[0]<400,"safe blank margins trimmed");
    assert.ok(dims[0]>=200,"trim bound");
    await page.click(button("Use original",editor));
    await waitFor(()=>page.visible(button("Auto fit",editor)),"full frame preserved");
    await fill(page,name,"Synthetic original tray");
    await save(page,"Save Draft");
    await waitFor(async()=>!await page.visible(el(editor)),"saved original");
    const second=app.rows.get(owners.desktop.id).document.families.find(f=>f.name==="Synthetic original tray");
    const raw=await page.evaluate("(async()=>{const b=await createImageBitmap(await fetch("+JSON.stringify(second.photo)+").then(r=>r.blob()));const d=[b.width,b.height];b.close();return d})()");
    assert.deepEqual(raw,[400,200]);
    assert.deepEqual(page.errors,[]);
  } finally {await page.close();}
});

test("Optional photo editor applies rotation and crop, cancels without changes and restores the edit after pause", {timeout:60000},async t=>{
  const app=await createLocalFixture(t,{relational:true});
  const browser=await launchChromium();
  t.after(()=>browser.close());
  const page=await browser.newPage(app.origin,{width:320,height:700,mobile:true});
  const adjust=".photo-adjust-dialog";
  const zoom=adjust+' input[aria-label="Crop zoom"]';
  try{
    await signIn(page);
    await pick(page,".heading-actions input[capture]",button("Take photo",".heading-actions"),[{name:"adjustable-camera.jpg",color:"#14532d",width:400,height:200,margin:true}]);
    await fill(page,name,"Synthetic adjusted camera");
    await page.click(button("Edit",".photo-fit-actions"));
    await waitFor(()=>page.visible(button("Apply",adjust)),"photo editor ready");
    const pixels=()=>page.evaluate(el(adjust+" canvas")+".toDataURL()");
    const before=await pixels();
    await page.click(button("Right",adjust));
    assert.ok(await pixels()!==before,"rotate changes actual preview");
    await page.focus(el(zoom));
    await page.key("End");
    assert.equal(await page.evaluate(el(zoom)+".value"),"3");
    const moved=await pixels();
    await page.focus(el('[aria-label="Horizontal crop position"]'));
    await page.key("End");
    assert.ok(await pixels()!==moved,"crop position changes actual preview");
    await snap(page,"photo-adjust-320");
    assert.ok(await page.evaluate(el(adjust)+".scrollWidth<="+el(adjust)+".clientWidth+1"));
    await page.evaluate(axe.source);
    const violations=await page.evaluate("(async()=> (await axe.run('.photo-adjust-dialog',{runOnly:['wcag2a','wcag2aa','wcag21a','wcag21aa']})).violations.map(v=>[v.id,v.nodes.map(n=>n.target)]))()");
    assert.deepEqual(violations,[]);
    await page.click(button("Apply",adjust));
    await waitFor(async()=>!await page.visible(el(adjust)),"edit applied");
    await waitFor(()=>page.evaluate(el(".photo-fit-control")+".textContent.includes('Adjusted')"),"adjusted indicator");
    await waitFor(()=>ready(page),"queue stored");
    await page.click(button("Pause photo entry",editor));
    await waitFor(async()=>!await page.visible(el(editor)),"paused");
    await page.navigate();
    await waitFor(()=>page.visible(button("New product")),"workspace reloaded");
    await resume(page);
    await waitFor(()=>page.visible(button("Edit",".photo-fit-actions")),"edit resumed");
    assert.equal(await selected(page,name,"Synthetic adjusted camera"),true);
    await page.click(button("Edit",".photo-fit-actions"));
    await waitFor(()=>page.visible(button("Apply",adjust)),"adjusted editor reopened");
    assert.equal(await page.evaluate(el(zoom)+".value"),"3");
    await page.click(button("Reset",adjust));
    assert.equal(await page.evaluate(el(zoom)+".value"),"1");
    await page.key("Escape");
    await waitFor(async()=>!await page.visible(el(adjust)),"cancel editor only");
    assert.equal(await page.visible(el(editor)),true);
    await page.click(button("Edit",".photo-fit-actions"));
    await waitFor(()=>page.visible(button("Apply",adjust)),"cancel did not replace edit");
    assert.equal(await page.evaluate(el(zoom)+".value"),"3");
    await page.click(button("Cancel",adjust));
    await page.click(button("Use original",".photo-fit-actions"));
    await waitFor(()=>page.visible(button("Use edit",".photo-fit-actions")),"original available");
    await page.click(button("Use edit",".photo-fit-actions"));
    await waitFor(()=>ready(page),"edit restored");
    await save(page,"Save Draft");
    await waitFor(async()=>!await page.visible(el(editor)),"saved edited photo");
    const product=app.rows.get(owners.desktop.id).document.families.find(f=>f.name==="Synthetic adjusted camera");
    assert.ok(product?.photo);
    const dimensions=await page.evaluate("(async()=>{const b=await createImageBitmap(await fetch("+JSON.stringify(product.photo)+").then(r=>r.blob()));const d=[b.width,b.height];b.close();return d})()");
    assert.deepEqual(dimensions,[400,400]);
    assert.deepEqual(page.errors,[]);
  }finally{await page.close();}
});

test("Desktop file drops use explicit queue, shared and size targets", { timeout: 60000 }, async t => {
  const app = await createLocalFixture(t, { relational: true });
  const browser = await launchChromium();
  t.after(() => browser.close());
  const page = await browser.newPage(app.origin, { width: 1366, height: 900 });
  const intake = ".heading-actions .photo-drop-picker";
  const sizePhoto = ".fast-entry-row:nth-child(2) .entry-size-photo-control";
  const shared = ".photo-queue-shared";
  async function drop(selector, colors, target = true) {
    return page.evaluate(`(async () => {
      const node = ${el(selector)};
      const transfer = new DataTransfer();
      for (const [i, color] of ${JSON.stringify(colors)}.entries()) {
        const picture = document.createElement('canvas');
        picture.width = 160;
        picture.height = 100;
        const ctx = picture.getContext('2d');
        ctx.fillStyle = color;
        ctx.fillRect(0, 0, 160, 100);
        const blob = await new Promise(resolve => picture.toBlob(resolve, 'image/jpeg'));
        transfer.items.add(new File([blob], 'synthetic-drop-' + i + '.jpg', { type: 'image/jpeg' }));
      }
      const over = node.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: transfer }));
      for (let frame = 0; frame < 8 && !over && node.dataset.fileHover !== 'true'; frame++)
        await new Promise(requestAnimationFrame);
      const hovered = node.dataset.fileHover === 'true';
      const dropped = node.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: transfer }));
      return [!over, hovered, !dropped];
    })()`).then(result => assert.deepEqual(result, [target, target, target]));
  }
  try {
    await signIn(page);
    assert.equal(await page.evaluate(el(intake + " .photo-browse-button") + ".innerText.trim()"), "Browse photos");
    assert.equal(await page.visible(el(intake + " .photo-drop-heading")), true);
    await drop(".heading-actions", ["#111827"], false);
    assert.equal(await page.visible(el(editor)), false);
    await drop(intake, ["#0f766e"]);
    await waitFor(() => page.visible(el(".entry-cover-preview img")), "desktop drop enters queue");
    await waitFor(() => ready(page), "initial photo ready");
    await fill(page, name, "Synthetic drop sizes");
    await fill(page, row(1, "size"), "250 ml");
    await page.click(button("Add size", editor));
    await fill(page, row(2, "size"), "500 ml");
    await page.click(el(".fast-entry-row:nth-child(2) .entry-size-photo-fold summary"));
    await drop(sizePhoto + " .photo-drop-picker", ["#e11d48", "#991b1b"]);
    await waitFor(() => page.visible(el(sizePhoto + " [role=alert]")), "multiple files rejected on one size");
    await drop(sizePhoto + " .photo-drop-picker", ["#a21caf"]);
    await waitFor(() => page.visible(el(sizePhoto + " .entry-variant-photo img")), "photo placed on intended size");
    await waitFor(() => ready(page), "size photo assigned");
    assert.equal(await page.evaluate(el(sizePhoto + " .entry-variant-photo small") + ".textContent"), "Size photo");
    await page.click(el(".photo-queue-details summary"));
    await page.click(el(shared + " summary"));
    await drop(shared + " .photo-drop-picker", ["#0ea5e9", "#f59e0b"]);
    await waitFor(() => ready(page), "shared photos queued");
    assert.equal(await page.evaluate(el(".fast-entry-row:first-child .entry-variant-photo small") + ".textContent"), "Shared photo");
    await snap(page, "photo-entry-desktop-drop-targets");
    await page.click(el(sizePhoto + ' button[aria-label="Reset photo override for variant 2"]'));
    await page.click(button("Cancel", "dialog[data-confirm]"));
    assert.equal(await page.evaluate(el(sizePhoto + " .entry-variant-photo small") + ".textContent"), "Size photo");
    await manage(page, 1);
    await page.click(button("Remove photo only", editor));
    await page.click(button("Confirm", "dialog[data-confirm]"));
    await waitFor(() => page.evaluate("document.querySelectorAll('.photo-queue-list li').length === 3"), "cover removed without discarding details");
    assert.equal(await selected(page, name, "Synthetic drop sizes"), true);
    await save(page, "Save Draft");
    await waitFor(async () => !await page.visible(el(editor)), "queued photos saved");
    const result = app.rows.get(owners.desktop.id).document.families.find(item => item.name === "Synthetic drop sizes");
    assert.equal(result.gallery.length, 1, "One of the two remaining shared images is used as the cover.");
    assert.equal(result.variants[0].overridePhoto, "");
    assert.match(result.variants[1].overridePhoto, /^\/api\/photos\/[a-f0-9]{64}$/);
    assert.ok(![result.photo, ...result.gallery].includes(result.variants[1].overridePhoto));
    assert.deepEqual(page.errors, []);
    assert.deepEqual(page.outside, []);
  } finally { await page.close(); }
});

test("Web image paste uses the private queue and carries the chosen category through Save & Next", { timeout: 60000 }, async t => {
  const app = await createLocalFixture(t, { relational: true });
  const browser = await launchChromium();
  t.after(() => browser.close());
  const page = await browser.newPage(app.origin, { width: 1366, height: 900 });
  const intake = ".heading-actions .photo-drop-picker";
  const queuePicker = editor + " .entry-photo-pickers .photo-drop-picker";
  const department = editor + " .product-details .pair label:nth-child(1) select";
  const category = editor + " .product-details .pair label:nth-child(2) select";
  const nameStatus = editor + " .product-details [role=status]";
  const record = () => app.rows.get(owners.desktop.id).document;

  async function paste(selector, type, oversized = false) {
    await page.focus(el(selector));
    return page.evaluate("(async () => {" +
      "const target = document.activeElement, data = new DataTransfer();" +
      "data.setData('text/plain', 'https://example.invalid/reference-only');" +
      "if (" + JSON.stringify(type) + ") {" +
        "let bytes;" +
        "if (" + oversized + ") bytes = new Uint8Array(16 * 1024 * 1024 + 1);" +
        "else if (" + JSON.stringify(type) + " === 'image/png') {" +
          "const canvas = document.createElement('canvas'); canvas.width = 240; canvas.height = 180;" +
          "const ctx = canvas.getContext('2d'); ctx.fillStyle='#ffffff'; ctx.fillRect(0,0,240,180);" +
          "ctx.fillStyle = '#14626a'; ctx.fillRect(38,32,158,100); ctx.fillStyle='#6ff4ce'; ctx.fillRect(52,46,130,12);" +
          "bytes = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));" +
        "} else bytes = '<svg xmlns=\"http://www.w3.org/2000/svg\"/>';" +
        "data.items.add(new File([bytes], 'synthetic-source', { type: " + JSON.stringify(type) + " }));" +
      "}" +
      "return !target.dispatchEvent(new ClipboardEvent('paste', { clipboardData:data, bubbles:true, cancelable:true }));" +
    "})()");
  }

  try {
    await signIn(page);
    assert.equal(await paste(intake, ""), false, "A copied link keeps default paste behavior.");
    await waitFor(() => page.evaluate(el(intake + " [role=alert]") + "?.textContent.includes('Copy image')"), "copied URL guidance");
    assert.equal(await paste(intake, "image/svg+xml"), true);
    await waitFor(() => page.evaluate(el(intake + " [role=alert]") + "?.textContent.includes('JPG, PNG or WebP')"), "unsupported image feedback");
    assert.equal(await paste(intake, "image/png", true), true);
    await waitFor(() => page.evaluate(el(intake + " [role=alert]") + "?.textContent.includes('16 MB')"), "oversize feedback");
    assert.equal(await page.visible(el(editor)), false);

    await page.evaluate("Object.defineProperty(navigator, 'clipboard', { configurable:true, value:{ read: async () => { throw new DOMException('Denied', 'NotAllowedError'); } } })");
    await page.click(el(intake + " .photo-paste-button"));
    await waitFor(() => page.evaluate(el(intake + " [role=alert]") + "?.textContent.includes('Clipboard unavailable')"), "permission denial fallback");
    await page.focus(el(intake + " .photo-browse-button"));
    await page.key("Tab", 8);
    assert.equal(await page.evaluate(el(intake) + ".matches(':focus-visible')"), true);
    await snap(page, "web-photo-paste-desktop-intake");

    await page.evaluate("window.photoPosts = 0; const original = window.fetch; window.fetch = (...args) => {" +
      "if (args[0] === '/api/photos' && args[1]?.method === 'POST') window.photoPosts++;" +
      "return original(...args); }");
    assert.equal(await paste(intake, "image/png"), true);
    await waitFor(() => page.visible(el(".entry-cover-preview img")), "private preview before upload");
    await waitFor(() => ready(page), "pasted photo prepared");
    assert.match(await page.evaluate(el(".entry-cover-preview img") + ".src"), /^blob:/);
    assert.equal(await page.evaluate("window.photoPosts"), 0);

    const originalDepartment = await page.evaluate(el(department) + ".value");
    if (originalDepartment === "Food Packaging") await setSelect(page, department, "Cleaning");
    assert.equal(await paste(name, ""), false, "Product input owns text paste.");
    await fill(page, name, "Desktop   Fixture Tray");
    await waitFor(() => page.evaluate(el(nameStatus) + "?.textContent.includes('Check the product and category')"), "same name under a different category");
    await setSelect(page, department, "Food Packaging");
    await setSelect(page, category, "Silver foil containers");
    await page.click(button("Save Draft", editor));
    await waitFor(() => page.evaluate(el(".photo-save-error") + "?.textContent.includes('already exists')"), "duplicate blocked before a write");
    assert.equal(record().families.length, 1);

    await page.evaluate(el(name) + ".select()");
    await fill(page, name, "Synthetic pasted tray");
    await fill(page, row(1, "size"), "250 ml");
    await page.click(button("Add size", editor));
    await fill(page, row(2, "size"), "500 ml");
    await waitFor(() => page.evaluate("document.querySelectorAll('.entry-variant-photo img').length === 2"), "both size rows show the shared photo");
    const collections = el(editor + " .entry-collections > summary");
    assert.match(await page.evaluate(collections + ".innerText"), /Collections \(0\)/);
    await page.click(collections);
    const suggestion = el(editor + " .entry-collections .checks label:has(small)");
    await waitFor(() => page.visible(suggestion), "collection suggestion shown");
    assert.match(await page.evaluate(suggestion + ".textContent"), /Restaurant & Takeaway.*Suggested/);
    assert.equal(await page.evaluate(suggestion + ".querySelector('input').checked"), false);
    await page.click(suggestion + ".querySelector('input')");

    await page.click(button("Use original", editor));
    await page.click(button("Auto fit", editor));
    await audit(page);
    await page.evaluate("document.querySelector('.photo-first-dialog').scrollTop = 0");
    const desktop = await page.evaluate("(() => {" +
      "const box = selector => document.querySelector(selector).getBoundingClientRect();" +
      "const image = box('.entry-cover-preview img'), details = box('.photo-first-form .product-details');" +
      "return [image.left > details.right, image.width >= 220, !document.querySelector('.photo-queue-details').open," +
      "!document.querySelector('.entry-size-photo-fold').open]; })()");
    assert.deepEqual(desktop, [true, true, true, true]);
    await snap(page, "web-photo-paste-desktop-review");
    await page.click(el(".photo-queue-details summary"));
    assert.equal(await paste(queuePicker, "image/png"), true);
    await waitFor(() => ready(page), "next photo prepared");
    const identities = record().families.map(family => family.id);
    await save(page, "Save & Next");
    await waitFor(() => selected(page, name, ""), "next product opened");
    assert.equal(await selected(page, category, "Silver foil containers"), true);
    assert.equal(await selected(page, row(1, "size"), ""), true);
    assert.equal(await selected(page, row(1, "rate"), ""), true);
    const workspace = record();
    assert.deepEqual(workspace.families.slice(0, -1).map(family => family.id), identities);
    const draft = workspace.families.at(-1);
    assert.equal(draft.name, "Synthetic pasted tray");
    assert.match(draft.photo, /^\/api\/photos\/[a-f0-9]{64}$/);
    assert.deepEqual(draft.collections, ["Restaurant & Takeaway"]);
    assert.deepEqual(draft.variants.map(size => [size.overridePhoto, size.ready, size.rate, size.brand]), [
      ["", false, "", undefined], ["", false, "", undefined],
    ]);
    assert.deepEqual(buyerProducts(workspace, "Restaurant & Takeaway").map(product => product.name), ["Desktop fixture tray"]);
    assert.equal(await page.evaluate("window.photoPosts"), 1, "Variants inherited a single uploaded cover.");
    assert.deepEqual(page.errors, []);
    assert.deepEqual(page.outside, []);
  } finally { await page.close(); }
});

test("Paste image button accepts a browser ClipboardItem and Fast Entry remembers the saved category", { timeout: 45000 }, async t => {
  const app = await createLocalFixture(t, { relational: true });
  const browser = await launchChromium();
  t.after(() => browser.close());
  const page = await browser.newPage(app.origin, { width: 1366, height: 900 });
  const manual = ".fast-editor-dialog";
  const picker = manual + " .photo-drop-picker[tabindex]";
  const category = manual + " .product-details .pair label:nth-child(2) select";
  const department = manual + " .product-details .pair label:nth-child(1) select";
  const product = manual + ' input[placeholder="Enter product name"]';

  try {
    await signIn(page);
    await page.click(button("New product"));
    await setSelect(page, department, "Cleaning");
    await setSelect(page, category, "Dustbins");
    await page.evaluate("(async () => {" +
      "const canvas = document.createElement('canvas'); canvas.width=180; canvas.height=110;" +
      "const ctx=canvas.getContext('2d'); ctx.fillStyle='#5b3db7'; ctx.fillRect(0,0,180,110);" +
      "const blob = await new Promise(resolve=>canvas.toBlob(resolve, 'image/png'));" +
      "Object.defineProperty(navigator, 'clipboard', { configurable:true, value:{" +
      "read: async () => [new ClipboardItem({'image/png':blob})] } }); })()");
    await page.click(el(picker + " .photo-paste-button"));
    await waitFor(() => page.visible(el(manual + ' .photo-gallery img[alt="Cover photo"]')), "gallery shows pasted photo");
    await fill(page, product, "Synthetic dustbin");
    await page.click(button("Save & Next", manual));
    await page.click(button("Confirm", "dialog[data-confirm]"));
    await waitFor(() => selected(page, product, ""), "fast entry reset");
    assert.equal(await selected(page, category, "Dustbins"), true);
    assert.equal(await page.visible(el(manual + " .photo-gallery img")), false);
    await page.click(button("Cancel", manual));
    await waitFor(async () => !await page.visible(el(manual)), "fast entry closed");
    await page.navigate();
    await waitFor(() => page.visible(button("New product")), "workspace reloaded");
    await page.click(button("New product"));
    assert.equal(await selected(page, category, "Dustbins"), true);
    await page.click(button("Cancel", manual));
    await waitFor(async () => !await page.visible(el(manual)), "recent category form closed");
    await page.click(button("Filters"));
    await setSelect(page, '[aria-label="Filter by category"]', "Silver foil containers");
    await page.click(button("New product"));
    assert.equal(await selected(page, category, "Silver foil containers"), true, "An explicit category filter wins over the recent category.");
    assert.deepEqual(page.errors, []);
    assert.deepEqual(page.outside, []);
  } finally { await page.close(); }
});

test("320px gallery fallback opens the queue without horizontal overflow", { timeout: 50000 }, async t => {
  const app = await createLocalFixture(t, { relational: true });
  const browser = await launchChromium();
  t.after(() => browser.close());
  const page = await browser.newPage(app.origin, { width: 320, height: 700, mobile: true });
  try {
    await signIn(page);
    await pick(page, ".heading-actions input[multiple]", el(".heading-actions .photo-browse-button:enabled"),
      [{ name: "synthetic-gallery.jpg", color: "#22605b" }]);
    await fill(page, name, "Synthetic narrow gallery");
    await fill(page, row(1, "size"), "250 ml");
    await page.evaluate("document.querySelector('.photo-first-dialog').scrollTop = 0");
    await snap(page, "web-photo-gallery-320");
    assert.deepEqual(await page.evaluate("(() => {" +
      "const dialog = document.querySelector('.photo-first-dialog');" +
      "const save = dialog.querySelector('.entry-savebar button.primary').getBoundingClientRect();" +
      "const add = dialog.querySelector('.entry-add-row').getBoundingClientRect();" +
      "const image = dialog.querySelector('.entry-cover-preview img').getBoundingClientRect();" +
      "const queue = dialog.querySelector('.photo-queue-details');" +
      "return [dialog.scrollWidth <= dialog.clientWidth + 1, save.height >= 44, save.bottom <= innerHeight + 1," +
      "add.bottom <= dialog.querySelector('.entry-savebar').getBoundingClientRect().top, image.width >= 64," +
      "!queue.open, !dialog.querySelector('.entry-size-photo-fold').open];" +
    "})()"), [true, true, true, true, true, true, true]);
    await page.focus(el(".entry-size-photo-fold summary"));
    await page.key("Enter");
    await waitFor(() => page.evaluate("document.querySelector('.entry-size-photo-fold').open"), "keyboard opens size photo tools");
    await page.key("Enter");
    await waitFor(() => page.evaluate("!document.querySelector('.entry-size-photo-fold').open"), "keyboard closes size photo tools");
    await audit(page);
    await save(page, "Save Draft");
    await waitFor(async () => !await page.visible(el(editor)), "draft saved");
    assert.ok(app.rows.get(owners.desktop.id).document.families.some(family => family.name === "Synthetic narrow gallery"));
  } finally { await page.close(); }
});
