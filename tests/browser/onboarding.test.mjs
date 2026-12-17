import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import test from "node:test";
import { launchChromium, waitFor } from "./chromium.mjs";
import { createLocalFixture, owners } from "./local-fixture.mjs";
import { buildQuoteSnapshot } from "../../shared/quote-pricing.mjs";

const button = (text, scope = "body", enabled = true) =>
  '[...document.querySelectorAll(' + JSON.stringify(scope + " button") + ')].find(e => ' +
  'e.textContent.trim() === ' + JSON.stringify(text) +
  (enabled ? ' && !e.disabled' : '') + ' && e.getClientRects().length)';
const element = selector => "document.querySelector(" + JSON.stringify(selector) + ")";
const text = label => "document.body.innerText.includes(" + JSON.stringify(label) + ")";
const dialog = element("dialog[open]");
const guide = ".start-guide";
const menu = element("[role=menu]");
const link = element(".prepared-link input");
const fixtureOwner = owners.mobile;
const date = offset => new Date(Date.now() + offset).toISOString();

async function fixture(t, viewport) {
  const app = await createLocalFixture(t, { relational: true });
  const browser = await launchChromium();
  t.after(() => browser.close());
  const page = await browser.newPage(app.origin, viewport);
  return { app, page };
}

async function signIn(page, owner = fixtureOwner) {
  await page.navigate();
  await page.focus(element("input[name=email]"));
  await page.type(owner.email);
  await page.focus(element("input[name=password]"));
  await page.type(owner.password);
  await page.click(button("Sign in"));
  await waitFor(() => page.visible(button("New product", ".heading-actions")), "workspace loaded");
}

async function screenshot(page, name) {
  const output = process.env.CATALOGUE_SCREENSHOTS_DIR;
  if (!output) return;
  await mkdir(output, { recursive: true });
  await page.screenshot(join(output, name + ".png"));
}

const steps = page => page.evaluate(
  '[...document.querySelectorAll(".start-guide li")].map(step => step.dataset.complete === "true")'
);
const closed = page => waitFor(async () => !(await page.visible(dialog)), "dialog closed");
const select = (page, selector, value) => page.evaluate(
  '(() => { const input = ' + element(selector) + '; input.value = ' +
  JSON.stringify(value) + '; input.dispatchEvent(new Event("change", { bubbles: true })); })()'
);

async function assertLayout(page) {
  assert.ok(await page.evaluate("document.documentElement.scrollWidth <= innerWidth"), "horizontal overflow");
  assert.equal(await page.evaluate("document.querySelectorAll('main .primary').length"), 1);
  assert.deepEqual(await page.evaluate('Array.from(document.querySelectorAll(' +
    '".rail nav button, .top-actions > .secondary, .heading-actions button, ' +
    '.start-guide button, .empty button, .buyer-shares button, .buyer-shares select, .buyer-shares input"))' +
    '.filter(e=>e.getClientRects().length && (e.getBoundingClientRect().height < 44 || e.getBoundingClientRect().width < 44))' +
    '.map(e=>e.textContent.trim())'), [], "all onboarding touch targets are at least 44px");
}

test("desktop onboarding derives all four steps and prepares a valid unsent customer link", { timeout: 60_000 }, async t => {
  const { app, page } = await fixture(t, { width: 1366, height: 900 });
  await signIn(page);
  await waitFor(() => page.visible(element(guide)), "start guide visible");
  await waitFor(async () => !(await page.visible(text("Checking link activity"))), "share history read");
  assert.deepEqual(await steps(page), [false, false, false, false]);
  assert.equal(await page.evaluate("document.documentElement.lang"), "en");
  assert.equal(await page.visible(text("No products yet.")), true);
  assert.equal(await page.evaluate("(" + button("Set rate", guide, false) + ").disabled"), true);
  await assertLayout(page);
  await screenshot(page, "desktop-empty");

  await page.focus(button("More"));
  await page.key("ArrowDown");
  await waitFor(() => page.visible(menu), "keyboard opens menu");
  assert.equal(await page.evaluate("document.activeElement.textContent.trim()"), "Catalogue Excel");
  assert.equal(await page.evaluate("document.activeElement.matches(':focus-visible')"), true);
  await page.key("End");
  assert.equal(await page.evaluate("document.activeElement.textContent.trim()"), "Add product");
  await page.key("ArrowUp");
  assert.equal(await page.evaluate("document.activeElement.textContent.trim()"), "Tools");
  await page.key("Escape");
  assert.equal(await page.visible(menu), false);
  assert.equal(await page.evaluate("document.activeElement.textContent.trim()"), "More");
  await page.click(button("More"));
  await page.click(element("h1"));
  assert.equal(await page.visible(menu), false);

  await page.click(button("Add first product", guide));
  await page.focus(element("dialog input[maxlength='100']"));
  await page.type("Synthetic sample tray");
  await page.focus(element(".fast-entry-row input[data-field=size]"));
  await page.type("Small");
  await page.click(button("Add size", "dialog"));
  await page.focus(element(".fast-entry-row:nth-child(2) input[data-field=size]"));
  await page.type("Large");
  await page.focus(element("dialog input[placeholder='Enter product name']"));
  await page.key("Enter");
  assert.equal(app.rows.get(fixtureOwner.id)?.document.families.length??0,0);
  assert.equal(await page.visible(element("form.fast-entry-workspace")),true);
  await page.click(button("Save Draft", "dialog"));
  await page.click(button("Cancel", "dialog[data-confirm]"));
  assert.equal(app.rows.get(fixtureOwner.id)?.document.families.length??0,0);
  await page.click(button("Save Draft", "dialog"));
  await page.click(button("Confirm", "dialog[data-confirm]"));
  await closed(page);
  assert.equal(await page.visible(text("Recent products")),true);
  await page.click(button("Open saved product"));
  await waitFor(()=>page.visible(element("dialog input[placeholder='Enter product name']")),"saved product editor opens");
  assert.equal(await page.evaluate(element("dialog input[placeholder='Enter product name']")+".value"),"Synthetic sample tray");
  await page.click(button("Cancel", "dialog"));
  await closed(page);
  await page.navigate();
  const recent = '[aria-label="Latest product additions"]';
  await waitFor(()=>page.visible(element(recent+" summary")),"latest additions after reload");
  await page.click(element(recent+" summary"));
  const savedProduct = element(recent+" button");
  assert.match(await page.evaluate(savedProduct+".textContent"),/Synthetic sample tray/);
  await page.click(savedProduct);
  await waitFor(()=>page.visible(element("dialog input[placeholder='Enter product name']")),"saved product editor opens");
  assert.equal(await page.evaluate(element("dialog input[placeholder='Enter product name']")+".value"),"Synthetic sample tray");
  await page.click(button("Cancel","dialog"));
  await closed(page);
  assert.deepEqual(await steps(page), [true, false, false, false]);

  await page.click(button("Set rate", guide));
  await page.focus(element("input[aria-label='New rate for Synthetic sample tray Small']"));
  await page.type("9.25");
  await page.click(button("Review rates", "dialog"));
  await page.click(button("Confirm rates", "dialog"));
  await closed(page);
  assert.deepEqual(await steps(page), [true, true, false, false]);

  const shareReadCount = app.audit.filter(row => row.pathname.endsWith("/manage_catalogue_buyer_shares")).length;
  await page.click(button("Add customer", guide));
  await page.focus(element("dialog input[maxlength='100']"));
  await page.type("Synthetic sample contact");
  await page.focus(element("dialog input[type=tel]"));
  await page.type("+12025550123");
  await page.click(element("dialog input[type=checkbox]"));
  await page.click(button("Save customer", "dialog"));
  await closed(page);
  assert.deepEqual(await steps(page), [true, true, true, false]);
  assert.equal(app.audit.filter(row => row.pathname.endsWith("/manage_catalogue_buyer_shares")).length, shareReadCount, "Adding a customer must not prepare or send a share");
  await screenshot(page, "desktop-checklist");

  await page.click(button("Prepare link", guide));
  await waitFor(() => page.visible(element(".send-page")), "Send tab opened");
  assert.equal(await page.visible(text("Mark at least one size")), true);
  assert.equal(await page.evaluate("(" + button("Prepare link", ".send-page", false) + ").disabled"), true);
  await page.click(button("Products", ".rail"));
  await page.focus(element(".searchpad input"));
  await page.type("Synthetic sample tray");
  await page.click(button("Mark ready"));
  const verification = element("dialog input[data-dialog-focus]");
  assert.equal(await page.evaluate("document.activeElement.matches('.ready-checklist')"), true);
  assert.equal(await page.visible(text("Add a shared cover photo")), true);
  assert.ok(await page.evaluate(verification + ".disabled"), "Ready is blocked before saving when the photo is missing");
  assert.deepEqual(app.rows.get(fixtureOwner.id).document.families[0].variants.map(size => size.ready), [false, false]);

  await page.evaluate("(async () => {" +
    "const files=new DataTransfer();const canvas=document.createElement('canvas');canvas.width=canvas.height=10;" +
    "const ctx=canvas.getContext('2d');ctx.fillStyle='teal';ctx.fillRect(0,0,10,10);" +
    "const photo=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));" +
    "files.items.add(new File([photo],'synthetic.png',{type:'image/png'}));" +
    "const input=document.querySelector('input[aria-label=\\\"Choose gallery photos\\\"]');" +
    "input.files=files.files;input.dispatchEvent(new Event('change',{bubbles:true}));})()");
  await waitFor(() => page.visible(element(".gallery-photo")), "synthetic photo uploaded");
  await page.click(verification);
  await page.click(button("Save product", "dialog"));
  await page.click(button("Confirm", "dialog[data-confirm]"));
  await closed(page);
  assert.equal(await page.evaluate("document.querySelector('.readiness').textContent"), "Partly ready");
  assert.deepEqual(app.rows.get(fixtureOwner.id).document.families[0].variants.map(size => size.ready), [true, false]);
  await page.click(button("Mark ready"));
  assert.equal(await page.evaluate("document.querySelector('dialog .variant-picker button[aria-pressed=true] b').textContent"), "Large");
  assert.ok(await page.evaluate(verification + ".disabled"));
  await page.click(element("dialog input[name=askForQuote]"));
  await page.click(verification);
  await page.click(button("Save product", "dialog"));
  await page.click(button("Confirm", "dialog[data-confirm]"));
  await closed(page);
  assert.equal(await page.evaluate("document.querySelector('.readiness').textContent"), "Ready");

  await page.click(button("Send", ".rail"));
  assert.equal(await page.evaluate("document.querySelectorAll('.share-workflow form select').length"), 2, "no collection recipient field");
  await select(page, ".send-page .pair label:nth-child(2) select", "3");
  assert.equal(await page.evaluate(element(".share-photo-option input") + ".checked"), false, "private photos require opt-in");
  await page.click(button("Prepare link", ".send-page"));
  await waitFor(() => page.visible(button("Copy link", ".send-page")), "copy action available");
  assert.equal(await page.evaluate("document.activeElement.textContent.trim()"), "Copy link");
  const url = await page.evaluate("(" + link + ").value");
  const hash = new URL(url).hash.slice(1);
  assert.match(hash, /^[a-f0-9]{64}$/);
  const share = app.shares.get(fixtureOwner.id)[0];
  assert.equal(share.customerId, undefined);
  assert.equal(share.recipientDigest, undefined);
  assert.equal(share.payload.items[0].group, share.payload.items[1].group);
  assert.equal(createHash("sha256").update(hash).digest("hex"), share.digest);
  assert.ok(Math.abs(Date.parse(share.expiresAt) - Date.now() - 3 * 86_400_000) < 15_000);
  assert.deepEqual(share.payload.items.map(item => Object.keys(item).sort()), [
    ["category", "group", "name", "unit", "variant"], ["category", "group", "name", "unit", "variant"],
  ]);
  await page.evaluate("Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { " +
    "writeText: async value => { window.fixtureClipboard = value; } } })");
  await page.click(button("Copy link", ".send-page"));
  await waitFor(() => page.visible(text("Link copied.")), "copy success shown");
  assert.equal(await page.evaluate("window.fixtureClipboard"), url);
  assert.equal(share.sentAt, null);
  await waitFor(() => page.visible(text("Awaiting send")), "link remains unsent");
  await assertLayout(page);
  await page.evaluate("window.scrollTo(0,0)");
  await screenshot(page, "desktop-send");
  await select(page, ".send-page .pair label:nth-child(2) select", "7");
  assert.equal(await page.visible(button("Copy link", ".send-page")), false);
  await select(page, ".send-page .pair label:nth-child(2) select", "3");
  assert.equal(await page.visible(button("Copy link", ".send-page")), true);

  await page.click(button("Products", ".rail"));
  assert.equal(await page.visible(element(guide)), false);
  await page.click(element(".heading-actions > .more-menu > button:enabled"));
  await page.click(button("Show guide"));
  assert.equal(await page.evaluate("document.activeElement.textContent.trim()"), "Hide guide");
  assert.deepEqual(await steps(page), [true, true, true, true]);
  await page.click(button("Hide guide"));
  assert.equal(await page.evaluate("document.activeElement.textContent.trim()"), "More");
  assert.equal(await page.visible(element(guide)), false);
  await page.click(button("Share links", ".top"));
  assert.equal(await page.visible(link), true, "matching prepared link stays accessible");
  await page.click(element("dialog .share-photo-option input"));
  assert.equal(await page.visible(link), false, "photo settings must match before copying");
  await page.click(element("dialog .share-photo-option input:checked"));
  await waitFor(() => page.visible(link), "earlier snapshot with matching options");
  assert.equal(await page.evaluate("(" + link + ").value"), url, "same owner can copy in either view");
  await page.click(button("Revoke link", "dialog"));
  await page.click(button("Confirm", "dialog"));
  await waitFor(() => page.visible(text("Link revoked.")), "revocation acknowledged");
  await waitFor(() => page.visible(element("dialog .buyer-shares[data-working=false]")), "revocation refresh finished");
  await page.key("Escape");
  await closed(page);
  assert.equal(await page.visible(element(guide)), false, "revocation keeps the guide complete");
  await page.click(button("Send", ".rail"));
  assert.equal(await page.visible(link), false);
  assert.equal(await page.visible(text("Revoked")), true);

  await page.click(button("Customers", ".rail"));
  await page.click(button("Quotation", ".rows"));
  const { customers: [contact], families: [family] } = app.rows.get(fixtureOwner.id).document;
  await select(page, "dialog form select", family.variants[0].id);
  await page.click(button("Add item", "dialog"));
  await page.click(button("Save draft", "dialog"));
  await page.click(button("Preview quotation", "dialog"));
  await page.click(element("dialog input[type=checkbox]"));
  await page.click(button("Confirm quotation", "dialog"));
  await waitFor(() => page.visible(button("Copy quotation", "dialog")), "confirmed quotation available");
  await page.key("Escape");
  await closed(page);
  await page.click(button("Send", ".rail"));
  const [quote] = app.rows.get(fixtureOwner.id).document.quoteSnapshots;
  await select(page, ".send-page select", "quote:" + quote.id);
  assert.equal(await page.visible(text("For the quoted customer.")), true);
  await page.click(button("Prepare link", ".send-page"));
  await waitFor(() => page.visible(button("Copy link", ".send-page")), "quotation link prepared");
  const quoteShare = app.shares.get(fixtureOwner.id)[0];
  assert.equal(quoteShare.customerId, contact.id);
  assert.equal(quoteShare.recipientDigest, createHash("sha256").update(contact.phone).digest("hex"));
  assert.deepEqual(quoteShare.payload.items[0], {
    name: family.name, variant: "Small", unit: "Piece", quantity: "1", rate: "9.25", subtotal: "9.25",
  });
  assert.equal(quoteShare.sentAt, null);
  const quoteHandoff = '[aria-label="Customer WhatsApp handoff"]';
  const quoteLink = await page.evaluate(link+".value");
  await select(page,quoteHandoff+" select","international");
  await page.focus(element(quoteHandoff+" input[inputmode=numeric]"));
  await page.type("1");
  await page.click(element(quoteHandoff+' input[type="checkbox"]'));
  await page.evaluate("window.fixtureQuoteUrls=[];window.open=()=>({opener:null,closed:false,close(){this.closed=true},location:{replace(url){window.fixtureQuoteUrls.push(url)}}})");
  await page.click(button("Open customer WhatsApp",quoteHandoff));
  await waitFor(()=>page.evaluate("window.fixtureQuoteUrls.length===1"),"targeted quotation draft");
  const quoteWhatsApp = new URL(await page.evaluate("window.fixtureQuoteUrls[0]"));
  assert.equal(quoteWhatsApp.origin,"https://wa.me");
  assert.equal(quoteWhatsApp.pathname,"/"+contact.phone);
  assert.equal(quoteWhatsApp.searchParams.get("text"),"View your quotation: "+quoteLink);
  assert.equal(quoteShare.sentAt,null);
  assert.equal(quoteShare.openedAt,null);

  // The same confirmed quote becomes ineligible after the saved contact withdraws consent.
  await page.click(button("Customers", ".rail"));
  await page.click(element(".rows button[aria-label^=Edit]"));
  await page.click(element("dialog input[type=checkbox]"));
  await page.click(button("Save customer", "dialog"));
  await closed(page);
  await page.click(button("Send", ".rail"));
  assert.equal(await page.visible(element(".send-page optgroup[label='Confirmed quotations']")), false);
  assert.equal(await page.visible(link), false);
  assert.deepEqual(page.errors, []);
  assert.deepEqual(page.outside, []);
});

test("customer archive and draft copies preserve history, suspend sharing and support touch recovery", { timeout: 45_000 }, async t => {
  const { app, page } = await fixture(t, { width: 390, height: 844, mobile: true });
  const owner = owners.desktop;
  const workspace = app.rows.get(owner.id).document;
  const customer = { id: "fixture-customer-archive", name: "Archive fixture", phone: "910000000001", collection: "Full catalog", consent: true };
  const variant = workspace.families[0].variants[0];
  const originalDraft = { id: "fixture-active-quote", customerId: customer.id,
    lines: [{ variantId: variant.id, quantity: "2", rateOverride: "5.50" }] };
  workspace.customers = [customer];
  const snapshot = buildQuoteSnapshot(workspace, { ...originalDraft, id: "fixture-historic-quote" }, new Date().toISOString());
  workspace.quoteSnapshots = [snapshot];
  workspace.quoteDrafts = [originalDraft];
  const savedWorkspace = () => app.rows.get(owner.id).document;

  await signIn(page, owner);
  await page.click(button("Send", ".rail"));
  await select(page, ".send-page select", "quote:" + snapshot.id);
  await page.click(button("Prepare link", ".send-page"));
  await waitFor(() => page.visible(button("Copy link", ".send-page")), "owner link ready");
  const buyerUrl = await page.evaluate(element(".prepared-link input") + ".value");
  const token = new URL(buyerUrl).hash.slice(1);
  const publicOpen = () => app.request("/api/shared", { method: "POST",
    headers: { Origin: app.origin, "Content-Type": "application/json" }, body: JSON.stringify({ token }) });
  assert.equal((await publicOpen()).status, 200);
  assert.equal(await page.visible(element(".prepared-link a[href*='/share#']")), true);

  await page.click(button("Customers", ".rail"));
  await page.click(button("Quotation", ".customer-row"));
  await page.click(element('dialog button[aria-label="Quotation draft actions"]'));
  await page.click(button("Save a draft copy", "[role=menu]"));
  await waitFor(() => savedWorkspace().quoteDraftCopies?.length === 1, "draft copy saved");
  const [draftCopy] = savedWorkspace().quoteDraftCopies;
  assert.notEqual(draftCopy.id, originalDraft.id);
  assert.deepEqual(draftCopy.lines, originalDraft.lines);
  await page.click(element("dialog summary"));
  await page.click(button("Open draft copy", "dialog"));
  await page.click(button("Confirm", "dialog[data-confirm]"));
  await waitFor(() => savedWorkspace().quoteDrafts[0].id === draftCopy.id, "draft copy became active");
  assert.equal(savedWorkspace().quoteDraftCopies[0].id, originalDraft.id);
  await waitFor(() => page.visible(element('dialog form[data-working="false"][data-dirty="false"]')), "draft copy UI settled");
  await page.key("Escape");
  await closed(page);

  await page.click(element('.customer-row button[aria-label="Actions for Archive fixture"]'));
  await page.click(button("Archive customer", "[role=menu]"));
  await page.click(button("Cancel", "dialog"));
  await closed(page);
  assert.equal(savedWorkspace().customers[0].archive, undefined);
  await page.click(element('.customer-row button[aria-label="Actions for Archive fixture"]'));
  await page.click(button("Archive customer", "[role=menu]"));
  await page.click(button("Archive customer", "dialog"));
  await closed(page);
  assert.equal(savedWorkspace().customers[0].consent, false);
  assert.equal(savedWorkspace().customers[0].archive.previousConsent, true);
  assert.deepEqual(savedWorkspace().quoteSnapshots, [snapshot]);
  assert.equal((await publicOpen()).status, 404);

  await select(page, '[aria-label="Filter customer status"]', "Archived");
  await page.click(button("Quotations and drafts", ".customer-row"));
  assert.equal(await page.visible(button("Save draft", "dialog")), false);
  await page.key("Escape");
  await closed(page);
  await page.click(button("Restore", ".customer-row"));
  await page.click(button("Restore customer", "dialog"));
  await closed(page);
  await select(page, '[aria-label="Filter customer status"]', "");
  await page.click(element('button[aria-label="Edit Archive fixture"]'));
  await page.click(element('dialog input[type="checkbox"]'));
  await page.click(button("Save customer", "dialog"));
  await closed(page);
  assert.equal(savedWorkspace().customers[0].consent, true);
  assert.equal((await publicOpen()).status, 404);
  assert.equal(savedWorkspace().quoteDrafts[0].id, draftCopy.id);
  await page.click(button("Send", ".rail"));
  await page.click(button("Revoked", '[aria-label="Filter link activity"]'));
  assert.equal(await page.visible(element(".link-activity article")), true);
  assert.equal(await page.visible(button("Copy link", ".send-page")), false);
  assert.deepEqual(page.errors, []);
});

test("touch layout, unavailable share history, More, Help, and manual clipboard fallback", { timeout: 45_000 }, async t => {
  const { app, page } = await fixture(t, { width: 390, height: 844, mobile: true });
  app.shareControl.listUnavailable = true;
  await signIn(page);
  await waitFor(() => page.visible(text("Link activity unavailable")), "unknown history reported");
  assert.deepEqual(await steps(page), [false, false, false, false]);
  await assertLayout(page);
  await page.click(button("Send", ".rail"));
  await waitFor(() => page.visible(button("Retry", ".send-page")), "retry available on Send");
  app.shareControl.listUnavailable = false;
  await page.click(button("Retry", ".send-page"));
  await waitFor(() => page.visible(text("No links in recent history.")), "owner link history loaded");
  await page.click(button("Products", ".rail"));
  await screenshot(page, "mobile-checklist");
  await page.evaluate("document.querySelector('.empty').scrollIntoView({ block: 'center' })");
  await screenshot(page, "mobile-empty");
  await page.click(button("More", ".heading-actions"));
  assert.equal(await page.visible(menu), true);
  await assertLayout(page);
  await page.click(element("h1"));
  assert.equal(await page.visible(menu), false);
  await page.click(button("Rates", ".rail"));
  assert.equal(await page.visible(text("No rates yet.")), true);
  await assertLayout(page);
  await page.click(button("Customers", ".rail"));
  assert.equal(await page.visible(text("No customers yet.")), true);
  await page.click(button("More", ".heading-actions"));
  assert.equal(await page.visible(button("Import customers", "[role=menu]")), true);
  await page.key("Escape");
  await page.click(button("Help", ".top"));
  await waitFor(() => page.visible(dialog), "Help dialog opened");
  assert.equal(await page.evaluate("document.querySelectorAll('dialog[open] .team-help li').length"), 4);
  assert.equal(await page.evaluate("document.activeElement.getAttribute('aria-label')"), "Close dialog");
  assert.equal(await page.evaluate("document.activeElement.getBoundingClientRect().height"), 44);
  assert.equal(await page.evaluate("document.querySelectorAll('dialog[open] .advanced-help details').length"),4);
  await page.click(element(".advanced-help details:last-child summary"));
  assert.equal(await page.evaluate("document.querySelector('.advanced-help details:last-child').open"),true);
  assert.equal(await page.evaluate("document.querySelector('.advanced-help details:last-child').innerText.includes('Never enter API keys')"),true);
  assert.equal(await page.evaluate("document.documentElement.scrollWidth<=innerWidth"),true);
  await page.key("Tab");
  assert.ok(await page.evaluate("!document.activeElement.closest('.top, main, .rail')"), "focus remains outside the background");
  await page.key("Escape");
  await closed(page);
  assert.equal(await page.evaluate("document.activeElement.textContent.trim()"), "Help");
  assert.equal(await page.evaluate("document.documentElement.lang"), "en");
  assert.equal(await page.evaluate("[...document.querySelectorAll('button')].some(b => /[\\u0900-\\u097F]/.test(b.textContent))"), false);

  // Use the other synthetic owner, whose fixture already contains a Ready size.
  await page.click(button("Sign out", ".top"));
  await page.click(button("Confirm"));
  await waitFor(() => page.visible(button("Sign in")), "sign-out response and sign-in form");
  await signIn(page, owners.desktop);
  const workspace = app.rows.get(owners.desktop.id).document;
  const category = workspace.families[0].category;
  const department = Object.keys(workspace.departments).find(name => workspace.departments[name].includes(category));
  assert.ok(await page.visible(element(".catalogue-products .catalogue-card")), "all products visible without entering a folder");
  await page.click(button("Collections", ".catalogue-switch"));
  assert.ok(await page.visible(element(".catalogue-collections")), "visual collection browser");
  await page.click(button("Products", ".catalogue-switch"));
  await page.click(button("Departments", ".catalogue-switch"));
  const folder = name => '[...document.querySelectorAll(".folder")].find(e => e.querySelector("b").textContent === ' + JSON.stringify(name) + ')';
  await page.click(element("[aria-label='Grid view']"));
  await page.click(folder(department));
  assert.equal(await page.evaluate("document.activeElement === document.querySelector('main h1')"), true);
  await page.click(folder(category));
  assert.equal(await page.evaluate("document.activeElement.textContent.trim()"), category);
  assert.ok(await page.evaluate("document.querySelector('.product-row .thumb').getBoundingClientRect().width >= 60"));
  await assertLayout(page);
  await page.click(button("New product", ".heading-actions"));
  const lastInput = element(".fast-entry-row input[data-field=rate]");
  await page.click(lastInput);
  await page.type("12.50");
  assert.equal(await page.evaluate("(" + lastInput + ").value"), "12.50");
  assert.ok(await page.evaluate("(() => { const d = document.querySelector('dialog[open]'); return d.scrollWidth <= d.clientWidth && " +
    "document.activeElement.getBoundingClientRect().top >= d.querySelector('header').getBoundingClientRect().bottom; })()"));
  await page.key("Escape");
  await page.click(button("Discard", "dialog[data-confirm]"));
  await closed(page);
  await page.click(button("Send", ".rail"));
  await page.click(button("Prepare link", ".send-page"));
  await waitFor(() => page.visible(button("Copy link", ".send-page")), "prepared on touch");
  await page.evaluate("window.scrollTo(0,0)");
  await screenshot(page, "mobile-send");
  await page.evaluate("Object.defineProperty(navigator, 'clipboard', { configurable: true, value: undefined })");
  await page.click(button("Copy link", ".send-page"));
  await waitFor(() => page.visible(text("Copy the selected link")), "manual fallback shown");
  assert.equal(await page.evaluate("document.activeElement === " + link), true);
  assert.equal(await page.evaluate("(" + link + ").selectionEnd - (" + link + ").selectionStart"),
    await page.evaluate("(" + link + ").value.length"));
  const share = app.shares.get(owners.desktop.id)[0];
  assert.equal(share.sentAt, null);
  await assertLayout(page);

  app.shareControl.listUnavailable = true;
  await page.evaluate("window.dispatchEvent(new Event('focus'))");
  await waitFor(() => page.visible(text("Status unknown")), "current link status becomes unknown");
  assert.equal(await page.visible(link), false);
  app.shareControl.listUnavailable = false;
  await page.click(button("Retry", ".send-page"));
  await waitFor(() => page.visible(button("Copy link", ".send-page")), "verified link restored after retry");

  // Another session changed the record after the URL was displayed. Copy must recheck before using it.
  share.preparedAt = date(-20_000);
  share.expiresAt = date(-10_000);
  await page.evaluate("Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { " +
    "writeText: async value => { window.fixtureClipboard = value; } } })");
  await page.click(button("Copy link", ".send-page"));
  await waitFor(() => page.visible(text("This link is no longer active")), "expired copy blocked");
  assert.equal(await page.evaluate("window.fixtureClipboard"), undefined);
  assert.equal(await page.visible(link), false);
  assert.equal(await page.visible(button("Mark sent", ".send-page")), false);

  await page.click(button("Prepare link", ".send-page"));
  await waitFor(() => page.visible(button("Copy link", ".send-page")), "new link prepared");
  const replacement = app.shares.get(owners.desktop.id)[0];
  await page.click(button("Mark sent", ".send-page"));
  await waitFor(() => page.visible(text("Link marked as sent")), "explicit send event acknowledged");
  assert.ok(replacement.sentAt);
  await page.click(button("Sign out", ".top"));
  await page.click(button("Confirm"));
  await waitFor(() => page.visible(button("Sign in")), "sign-out response and sign-in form");
  await signIn(page, fixtureOwner);
  await page.click(button("Send", ".rail"));
  await waitFor(() => page.visible(text("No links in recent history.")), "new account history shown");
  assert.equal(await page.visible(link), false);
  assert.deepEqual(page.errors, []);
  assert.deepEqual(page.outside, []);
});

test("recorded expired and revoked preparations complete the guide without copying or marking sent", { timeout: 35_000 }, async t => {
  const { app, page } = await fixture(t, { width: 1366, height: 900 });
  const retired = [
    { id: randomUUID(), title: "Expired fixture", preparedAt: date(-120_000), expiresAt: date(-60_000), sentAt: null, openedAt: null, revokedAt: null },
    { id: randomUUID(), title: "Revoked fixture", preparedAt: date(-60_000), expiresAt: date(86_400_000), sentAt: null, openedAt: null, revokedAt: date(-10_000) },
  ];
  await signIn(page);
  for (const share of retired) {
    app.shares.set(fixtureOwner.id, [share]);
    await page.navigate();
    await waitFor(async () => (await steps(page))[3], "retired preparation credited");
    assert.deepEqual(await steps(page), [false, false, false, true]);
    await page.click(button("Send", ".rail"));
    assert.equal(await page.visible(text("Latest 100 prepared links")), true);
    assert.equal(await page.visible(button("Copy link", ".send-page")), false);
    assert.equal(await page.visible(button("Mark sent", ".send-page")), false);
  }
  app.shareControl.listUnavailable = true;
  await page.evaluate("window.dispatchEvent(new Event('focus'))");
  await waitFor(() => page.visible(text("Link activity unavailable")), "history failure visible on Send");
  assert.equal(await page.visible(text("Revoked")), true, "recorded revocation survives the outage");
  await page.click(button("Products", ".rail"));
  assert.deepEqual(await steps(page), [false, false, false, true], "known preparation survives a failed history read");
  assert.deepEqual(page.errors, []);
});

test("organization management renames active records, blocks archived dependencies and safely deletes collections", {timeout:45000}, async t=>{
  const {app,page}=await fixture(t,{width:1366,height:900});
  const owner=owners.desktop;
  const row=app.rows.get(owner.id);
  const initial=structuredClone(row.document);
  row.document.customers=[{id:"org-customer",name:"Synthetic contact",phone:"12025550123",collection:"Restaurant & Takeaway",consent:false}];
  await signIn(page,owner);
  const openManager=async()=>{await page.click(button("Manage organization",".catalogue-switch"));await waitFor(()=>page.visible(element(".taxonomy-manager")),"organization dialog");};
  await openManager();
  await page.click(button("Categories",".taxonomy-kinds"));
  await page.click(element("button[aria-label='Rename Silver foil containers']"));
  await page.focus(element(".taxonomy-operation input"));
  await page.evaluate("(() => { const e=document.querySelector('.taxonomy-operation input'); const set=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set; set.call(e,'Synthetic trays'); e.dispatchEvent(new Event('input',{bubbles:true})); })()");
  await page.click(button("Review rename",".taxonomy-operation"));
  await page.click(button("Confirm","dialog[data-confirm]"));
  await closed(page);
  assert.equal(app.rows.get(owner.id).document.families[0].category,"Synthetic trays");
  assert.deepEqual(app.rows.get(owner.id).document.families[0].variants,initial.families[0].variants);
  await openManager();
  await page.click(button("Collections",".taxonomy-kinds"));
  app.archivedFamilies.set(owner.id,[{id:"archived-fixture",value:{category:"Synthetic trays",collections:["Restaurant & Takeaway"]}}]);
  await page.click(element("button[aria-label='Actions for Restaurant & Takeaway']"));
  await page.click(button("Delete Restaurant & Takeaway","[role=menu]"));
  await select(page,".taxonomy-operation select","Tea & Café");
  await page.click(button("Review delete",".taxonomy-operation"));
  await waitFor(()=>page.visible(text("Archived products use this entry")),"archive prevents delete");
  assert.ok(app.rows.get(owner.id).document.collections.includes("Restaurant & Takeaway"));
  app.archivedFamilies.set(owner.id,[]);
  await page.click(button("Review delete",".taxonomy-operation"));
  await page.click(button("Confirm","dialog[data-confirm]"));
  await closed(page);
  const saved=app.rows.get(owner.id).document;
  assert.equal(saved.customers[0].collection,"Tea & Café");
  assert.equal(saved.families[0].collections.includes("Restaurant & Takeaway"),false);
  assert.deepEqual(saved.families[0].variants,initial.families[0].variants);
  assert.equal(saved.collections.includes("Restaurant & Takeaway"),false);
  assert.deepEqual(page.errors,[]);
});

test("saved customer buying list prepares a selected catalogue on desktop and touch", { timeout: 60_000 }, async t => {
  const app = await createLocalFixture(t, { relational: true });
  const browser = await launchChromium();
  t.after(() => browser.close());
  const owner = owners.desktop;
  const workspace = app.rows.get(owner.id).document;
  const family = workspace.families[0], variant = family.variants[0];
  family.variants.push({ ...variant, id: "fixture-other-size", variant: "Other size", ready: false });
  const customer = { id: "selected-list-fixture", name: "Selected list fixture", phone: "910000000001",
    collection: "Full catalog", consent: true };
  workspace.customers = [customer];
  const original = JSON.stringify(workspace.families);
  const list = 'dialog section[aria-label="Customer buying list"]';
  for (const [index, viewport] of [{ width:1366, height:900 }, { width:390, height:844, mobile:true }].entries()) {
    const page = await browser.newPage(app.origin, viewport);
    try {
      await signIn(page, owner);
      await page.click(button("Customers", ".rail"));
      await page.click(button(index ? "Buying list (2)" : "Buying list (0)", ".customer-row"));
      await waitFor(() => page.visible(element(list)), "buying list dialog");
      if (!index) {
        const boxes = list + " label.sizebox input";
        await page.click(button("Add 1 Ready variant", list));
        assert.deepEqual(await page.evaluate("Array.from(document.querySelectorAll(" + JSON.stringify(boxes) + ")).map(item=>item.checked)"), [true,false]);
        await page.click("document.querySelectorAll(" + JSON.stringify(boxes) + ")[1]");
        await page.click(button("Save buying list", list));
        await page.click(button("Confirm", "dialog[data-confirm]"));
        await waitFor(() => page.visible(text("Buying list saved.")), "saved selection");
      }
      assert.deepEqual(app.rows.get(owner.id).document.customers[0].buyingVariantIds, [variant.id,"fixture-other-size"]);
      await page.click(button("Prepare customer catalogue", list));
      await waitFor(() => page.visible(element(".send-page")), "selected send view");
      assert.equal(await page.evaluate(element(".share-workflow select") + ".value"), "customer:" + customer.id);
      assert.equal(await page.evaluate("(" + button("Prepare link", ".share-workflow", false) + ").disabled"), true);
      await page.click(button("Preview", ".share-workflow"));
      await waitFor(() => page.visible(element('[aria-label="Buyer preview"]')), "preview ready");
      await page.click(button("Prepare link", ".share-workflow"));
      await page.click(button("Confirm", "dialog[data-confirm]"));
      await waitFor(() => page.visible(button("Copy link", ".share-workflow")), "selected link prepared");
      const share = app.shares.get(owner.id)[0];
      assert.equal(share.customerId, customer.id);
      assert.equal(share.sourceKind, "customer");
      await waitFor(() => page.visible(text("Selected list fixture - Selected catalogue - 1 items")), "customer history metadata");
      assert.equal(await page.evaluate(element(".link-activity select") + ".value"), customer.id);
      assert.equal(await page.evaluate("Array.from(document.querySelectorAll('.link-activity article')).every(e=>e.textContent.includes('Selected list fixture'))"),true);
      assert.equal(share.sentAt, null);
      assert.equal(share.payload.items.length, 1);
      assert.equal(share.payload.items[0].variant, variant.variant);
      assert.equal(Object.hasOwn(share.payload.items[0], "rate"), false);
      assert.equal(JSON.stringify(app.rows.get(owner.id).document.families), original);
      const token = new URL(await page.evaluate(link + ".value")).hash.slice(1);
      const response = await app.request("/api/shared", {method:"POST", headers:{Origin:app.origin,"Content-Type":"application/json"},body:JSON.stringify({token})});
      assert.equal(response.status,200);
      assert.deepEqual(await response.json(),share.payload);
      // Use a synthetic reserved tab; never navigate to external WhatsApp in QA.
      const handoff = '[aria-label="Customer WhatsApp handoff"]';
      assert.equal(await page.evaluate("(" + button("Open customer WhatsApp",handoff,false) + ").disabled"),true);
      await select(page,handoff+" select","international");
      await page.focus(element(handoff+" input[inputmode=numeric]"));
      await page.type("91");
      await page.click(element(handoff+' input[type="checkbox"]'));
      await page.evaluate("window.fixtureHandoffUrls=[];window.open=()=>({opener:null,closed:false,close(){this.closed=true},location:{replace(url){window.fixtureHandoffUrls.push(url)}}})");
      await page.click(button("Open customer WhatsApp",handoff));
      await waitFor(()=>page.evaluate("window.fixtureHandoffUrls.length===1"),"targeted WhatsApp draft");
      const whatsapp = new URL(await page.evaluate("window.fixtureHandoffUrls[0]"));
      assert.equal(whatsapp.origin,"https://wa.me");
      assert.equal(whatsapp.pathname,"/"+customer.phone);
      assert.equal(whatsapp.searchParams.get("text"),"View your selected catalogue: "+app.origin+"/share#"+token);
      assert.equal(share.sentAt,null);
      assert.equal(await page.visible(text("WhatsApp launch requested. Sending and delivery are unverified.")),true);
      // Exercise withdrawal/re-grant, then a fresh link and phone change/reversion.
      // The fixture emulates the pending database trigger; real SQL remains a separate gate.
      if (index === 1) {
        const open = token => app.request("/api/shared", {method:"POST",headers:{Origin:app.origin,"Content-Type":"application/json"},body:JSON.stringify({token})});
        await page.click(button("Customers", ".rail"));
        await page.click(element('button[aria-label="Edit Selected list fixture"]'));
        await page.click(element('dialog input[type="checkbox"]'));
        await page.click(button("Save customer","dialog"));
        await closed(page);
        assert.equal((await open(token)).status,404);
        await page.click(element('button[aria-label="Edit Selected list fixture"]'));
        await page.click(element('dialog input[type="checkbox"]'));
        await page.click(button("Save customer","dialog"));
        await closed(page);
        assert.equal((await open(token)).status,404);
        assert.ok(share.revokedAt);
        await page.click(button("Buying list (2)",".customer-row"));
        await page.click(button("Prepare customer catalogue",list));
        await page.click(button("Preview",".share-workflow"));
        await page.click(button("Prepare link",".share-workflow"));
        await page.click(button("Confirm","dialog[data-confirm]"));
        await waitFor(()=>page.visible(button("Copy link",".share-workflow")),"fresh selected link");
        const nextToken=new URL(await page.evaluate(link+".value")).hash.slice(1);
        assert.notEqual(nextToken,token);
        assert.equal((await open(nextToken)).status,200);
        await page.click(button("Customers",".rail"));
        await page.click(element('button[aria-label="Edit Selected list fixture"]'));
        await page.focus(element('dialog input[type="tel"]'));
        await page.key("KeyA",2);
        await page.type("910000000002");
        assert.equal(await page.evaluate(element('dialog input[type="checkbox"]')+".checked"),false);
        assert.equal(await page.evaluate(element('dialog input[type="checkbox"]')+".disabled"),true);
        await page.click(button("Save customer","dialog"));
        await closed(page);
        assert.equal((await open(nextToken)).status,404);
        await page.click(element('button[aria-label="Edit Selected list fixture"]'));
        await page.focus(element('dialog input[type="tel"]'));
        await page.key("KeyA",2);
        await page.type(customer.phone);
        await page.click(button("Save customer","dialog"));
        await closed(page);
        assert.equal((await open(nextToken)).status,404);
        assert.equal((await open(token)).status,404);
        assert.equal(app.rows.get(owner.id).document.customers[0].phone,customer.phone);
        assert.equal(app.rows.get(owner.id).document.customers[0].consent,false);
      }
      assert.deepEqual(page.errors,[]);
      assert.deepEqual(page.outside,[]);
    } finally { await page.close(); }
  }
});
