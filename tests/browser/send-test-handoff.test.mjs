import assert from "node:assert/strict";
import test from "node:test";
import { createLocalFixture, owners } from "./local-fixture.mjs";
import { launchChromium, waitFor } from "./chromium.mjs";
import { testCatalogueMessage, testHandoffMessage } from "../../shared/buyer-projection.mjs";

const el = selector => "document.querySelector(" + JSON.stringify(selector) + ")";
const button = label => '[...document.querySelectorAll("button")].find(e=>e.textContent.trim()===' +
  JSON.stringify(label) + ' && !e.disabled && e.getClientRects().length)';

test("zero Ready membership and synthetic TEST handoff on desktop and 390px touch", { timeout: 75_000 }, async t => {
  const app = await createLocalFixture(t, { relational: true });
  const owner = owners.desktop;
  const document = app.rows.get(owner.id).document;
  document.families[0].variants[0].ready = false;
  document.families[0].photo = "";
  document.customers = [{ id: "sample-quote-contact", name: "Synthetic quote contact", phone: "00000000008",
    collection: "Full catalog", consent: false }];
  const browser = await launchChromium();
  t.after(() => browser.close());
  for (const viewport of [{ width: 1366, height: 900 }, { width: 390, height: 844, mobile: true }]) {
    const page = await browser.newPage(app.origin, viewport);
    const select = async (selector, value) => page.evaluate(
      "(() => {const e=" + el(selector) + ";e.value=" + JSON.stringify(value) + ";e.dispatchEvent(new Event('change',{bubbles:true}));})()");
    try {
      await page.navigate();
      await waitFor(() => page.visible(button("Sign in")), "sign in");
      await page.focus(el("input[name=email]")); await page.type(owner.email);
      await page.focus(el("input[name=password]")); await page.type(owner.password);
      await page.click(button("Sign in"));
      await waitFor(() => page.visible(button("New product")), "workspace");
      await page.click(button("Send"));
      const eligibility = el('[aria-label="Selected collection eligibility"]');
      await waitFor(() => page.visible(eligibility), "eligibility summary");
      assert.match(await page.evaluate(eligibility + ".innerText"), /0 eligible sizes/);
      assert.match(await page.evaluate(eligibility + ".innerText"), /1 missing a photo/);
      const content = ".share-workflow form select";
      await select(content, "collection:Catering & Events");
      await waitFor(() => page.evaluate(eligibility + '.innerText.includes("no member products")'), "empty collection");
      await select(content, "collection:Restaurant & Takeaway");
      await waitFor(() => page.evaluate(eligibility + '.innerText.includes("1 member product")'), "populated Draft collection");
      await page.click(el('[aria-label="Selected collection eligibility"] summary'));
      assert.equal(await page.evaluate(el(content) + ".value"), "collection:Restaurant & Takeaway");
      assert.equal(await page.visible(button("Prepare link")), false);
      await page.click(el('[aria-label="TEST sample handoff"]') + ".parentElement.querySelector('summary')");
      await select('[aria-label="TEST sample handoff"] select', "sample");
      await page.click(button("Prepare TEST preview"));
      const exactMessage = el('[aria-label="TEST sample handoff"] textarea');
      await waitFor(() => page.visible(exactMessage), "TEST message preview");
      assert.equal(await page.evaluate(exactMessage + ".value"), testCatalogueMessage);
      assert.doesNotMatch(await page.evaluate(el('[aria-label="TEST sample handoff"]') + ".innerText"), /Desktop fixture tray|₹/);
      await page.click(button("Simulate WhatsApp handoff"));
      assert.match(await page.evaluate(el('[aria-label="TEST sample handoff"] [role=status]') + ".innerText"), /handoff simulated/);
      assert.equal(app.shares.get(owner.id)?.length ?? 0, 0);
      assert.equal(await page.evaluate("document.documentElement.scrollWidth<=innerWidth"), true);
      await page.click(button("Customers"));
      await page.click(button("Quotation"));
      await waitFor(() => page.evaluate("document.querySelector('dialog')?.innerText.includes('No verified items')"), "empty priced quote picker");
      assert.equal(await page.evaluate("document.querySelector('dialog select').options.length"), 1);
      assert.deepEqual(page.outside, []);
    } finally { await page.close(); }
  }
});

test("designated TEST link and explicit WhatsApp request on desktop and 390px touch", { timeout: 90_000 }, async t => {
  const app = await createLocalFixture(t, { relational: true });
  const owner = owners.desktop;
  const row = app.rows.get(owner.id);
  const phone = "12025550123";
  row.document.families[0].variants[0].ready = false;
  row.document.customers = [
    { id: "synthetic-designated", name: "Synthetic designated contact", phone, collection: "Full catalog", consent: true },
    { id: "synthetic-denied", name: "Synthetic consent denied", phone: "12025550124", collection: "Full catalog", consent: false },
  ];
  const before = structuredClone(row);
  const browser = await launchChromium();
  t.after(() => browser.close());
  const section = '[aria-label="Designated TEST handoff"]';
  const select = el(section + " select");
  const prepare = button("Prepare TEST link");
  const signIn = async (page, account) => {
    await page.navigate();
    await waitFor(() => page.visible(button("Sign in")), "sign in");
    await page.focus(el("input[name=email]")); await page.type(account.email);
    await page.focus(el("input[name=password]")); await page.type(account.password);
    await page.click(button("Sign in"));
    await waitFor(() => page.visible(button("New product")), "workspace");
  };
  const requestTest = (page, body) => page.evaluate(`(async () => {
    const { profile } = await fetch('/api/session').then(r => r.json());
    const revision = (await fetch('/api/workspace')).headers.get('X-Revision');
    const response = await fetch('/api/shares/test', { method: 'POST',
      headers: { 'X-Owner-Profile': profile.id, 'Content-Type': 'application/json' },
      body: JSON.stringify({ ${body.action === "prepare" ? "revision," : ""} ...${JSON.stringify(body)} }) });
    return response.status;
  })()`);
  for (const viewport of [{ width: 1366, height: 900 }, { width: 390, height: 844, mobile: true }]) {
    const page = await browser.newPage(app.origin, viewport);
    const guest = await browser.newPage(app.origin, viewport);
    try {
      await signIn(page, owner);
      await page.evaluate(`window.testNavigations = []; window.open = () => ({
        opener: window, closed: false, close() { this.closed = true; },
        location: { replace(url) { window.testNavigations.push(url); } }
      }); true`);
      await page.click(button("Send"));
      const eligibility = el('[aria-label="Selected collection eligibility"]');
      await waitFor(() => page.visible(eligibility), "eligibility summary");
      assert.match(await page.evaluate(eligibility + ".innerText"), /0 eligible sizes/);
      assert.equal(await page.visible(button("Prepare link")), false);
      await page.click('[...document.querySelectorAll("summary")].find(e=>e.textContent==="TEST link for a designated contact")');
      await waitFor(() => page.evaluate(select + " && !" + select + ".disabled"), "test contacts loaded");
      assert.equal(await page.evaluate(select + ".value"), "");
      assert.equal(await page.evaluate(select + ".options.length"), 2);
      assert.match(await page.evaluate(select + ".options[1].textContent"), /\+••• ••• 0123/);
      assert.equal(await requestTest(page, { action: "prepare", confirmed: true, contactId: "synthetic-denied" }), 422);
      assert.equal(await page.visible(prepare), false);
      await page.evaluate(`(() => { const input = ${select}; input.value = 'synthetic-designated'; input.dispatchEvent(new Event('change',{ bubbles: true })); })()`);
      assert.equal(await page.visible(prepare), false);
      await page.click(el(section + ' input[type="checkbox"]'));
      await page.click(prepare);
      const linkField = el(section + " a");
      await waitFor(() => page.visible(linkField), "prepared TEST guest link");
      const link = new URL(await page.evaluate(linkField + ".href"));
      assert.equal(link.origin, app.origin);
      assert.equal(link.pathname, "/share/test");
      assert.ok(/^#[a-f0-9]{64}$/.test(link.hash), "Expected a fragment capability");
      const expression = el(section + " textarea");
      assert.ok(await page.evaluate(expression + ".value") === testHandoffMessage(link.href), "Exact TEST message differs");
      assert.match(await page.evaluate(el(section) + ".innerText"), /Destination \+••• ••• 0123/);
      assert.equal(await page.evaluate("testNavigations.length"), 0);

      await guest.navigate(link.pathname + link.hash);
      assert.equal(await guest.evaluate("fetch('/api/workspace').then(response => response.status)"), 401);
      await guest.click(button("Open TEST sample catalogue"));
      await waitFor(() => guest.visible(el(".shared-items")), "signed-out TEST sample");
      assert.deepEqual(await guest.evaluate("[...document.querySelectorAll('.shared-items strong')].map(e=>e.textContent)"),
        ["TEST sample paper bowl", "TEST sample tray"]);
      assert.doesNotMatch(await guest.evaluate("document.body.innerText"), /verified|Desktop fixture tray|Synthetic designated contact|0123|₹|Buyer catalogue/);
      assert.equal(await guest.evaluate("document.querySelectorAll('.shared-items img').length"), 0);

      await signIn(guest, owners.mobile);
      const otherOwnerAction = { action: "handoff", id: app.testLinks.get(owner.id).id, token: link.hash.slice(1) };
      assert.equal(await requestTest(guest, otherOwnerAction), 404);
      await guest.click(button("Sign out"));
      await waitFor(() => guest.visible(button("Sign in")), "guest context signed out again");

      const whatsapp = button("Open WhatsApp for TEST");
      await page.click(whatsapp);
      await waitFor(() => page.evaluate("testNavigations.length === 1"), "intercepted WhatsApp navigation");
      await waitFor(() => page.evaluate(el(section) + '.innerText.includes("WhatsApp launch requested")'), "launch request status");
      const destination = new URL(await page.evaluate("testNavigations[0]"));
      assert.equal(destination.origin, "https://wa.me");
      assert.ok(destination.pathname === "/" + phone, "Incorrect designated destination");
      assert.ok(destination.searchParams.get("text") === testHandoffMessage(link.href), "Incorrect WhatsApp message");
      assert.match(await page.evaluate(el(section) + ".innerText"), /launch requested.*Delivery is unverified/);
      assert.doesNotMatch(await page.evaluate(el(section) + ".innerText"), /message sent|delivered|Mark sent/i);

      if (viewport.mobile) {
        app.testLinks.get(owner.id).expiresAt = new Date(Date.now() - 1000).toISOString();
        await page.click(whatsapp);
        await waitFor(() => page.visible(el(section + ' [role="alert"]')), "expired handoff rejected");
        assert.equal(await page.evaluate("testNavigations.length"), 1);
      } else {
        // The one-time message is gone after reload, but the owner can still revoke.
        await page.navigate();
        await waitFor(() => page.visible(button("New product")), "restored workspace");
        await page.click(button("Send"));
        await page.click('[...document.querySelectorAll("summary")].find(e=>e.textContent==="TEST link for a designated contact")');
        await waitFor(() => page.visible(button("Revoke TEST link")), "restored revoke control");
        assert.equal(await page.visible(whatsapp), false);
        await page.click(button("Revoke TEST link"));
        await waitFor(() => page.evaluate(el(section) + '.innerText.includes("TEST link revoked")'), "revocation");
        app.testLinks.get(owner.id).preparedAt = Date.now() - 61_000;
      }
      await guest.navigate(link.pathname + "?check=inactive" + link.hash);
      await guest.click(button("Open TEST sample catalogue"));
      await waitFor(() => guest.evaluate('document.querySelector("[role=status]")?.textContent.includes("unavailable")'), "inactive guest link rejected");
      assert.deepEqual(app.rows.get(owner.id), before);
      assert.equal(app.shares.get(owner.id)?.length ?? 0, 0);
      assert.equal(await page.evaluate("document.documentElement.scrollWidth<=innerWidth"), true);
      assert.deepEqual([...page.errors, ...guest.errors, ...page.outside, ...guest.outside], []);
    } finally { await guest.close(); await page.close(); }
  }
});
