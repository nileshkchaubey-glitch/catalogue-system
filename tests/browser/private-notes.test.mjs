import assert from "node:assert/strict";
import test from "node:test";
import { createLocalFixture, owners } from "./local-fixture.mjs";
import { launchChromium, waitFor } from "./chromium.mjs";

const button = (label, selector = "button") => `[...document.querySelectorAll(${JSON.stringify(selector)})].find(
  b => b.textContent.trim() === ${JSON.stringify(label)} && !b.disabled && b.getClientRects().length)`;
const el = selector => `document.querySelector(${JSON.stringify(selector)})`;
const note = el('textarea[aria-label="Private note 1"]');
const values = "[...document.querySelectorAll('.smart-note textarea')].map(note => note.value)";
const label = (page, text) => page.click(button(text));

async function workspace(page, owner) {
  await page.navigate();
  await waitFor(() => page.visible(button("Sign in")), "sign in");
  await page.focus(el("input[name=email]"));
  await page.type(owner.email);
  await page.focus(el("input[name=password]"));
  await page.type(owner.password);
  await label(page, "Sign in");
  await page.click(button("Dashboard", ".rail nav button"));
  await waitFor(() => page.visible(el(".smart-notes")), "open notes");
}

async function edit(page, text) {
  await page.focus(note);
  await page.evaluate(note + ".select()");
  await page.type(text);
}

test("private notes synchronize across signed-in devices and preserve both versions until resolving a conflict", { timeout: 70000 }, async t => {
  const app = await createLocalFixture(t, { relational: true });
  const browser = await launchChromium();
  t.after(() => browser.close());
  const first = await browser.newPage(app.origin, { width: 1366, height: 950 });
  const second = await browser.newPage(app.origin, { width: 390, height: 844, mobile: true });
  const unrelated = await browser.newPage(app.origin, { width: 1200, height: 900 });
  try {
    await workspace(first, owners.desktop);
    await label(first, "Add note");
    await edit(first, "Device reminder");
    await label(first, "Synced notes");
    await waitFor(() => first.visible(button("Copy device notes")), "empty synced notes");
    assert.deepEqual(await first.evaluate(values), []);
    await label(first, "Copy device notes");
    assert.deepEqual(await first.evaluate(values), ["Device reminder"]);
    await first.click(button("Products", ".rail nav button"));
    await first.click(button("Dashboard", ".rail nav button"));
    assert.deepEqual(await first.evaluate(values), ["Device reminder"]);
    await label(first, "Save synced notes");
    await waitFor(() => first.evaluate("document.body.textContent.includes('Notes synced.')"), "save synced note");

    await workspace(second, owners.desktop);
    await label(second, "Synced notes");
    await waitFor(() => second.visible(note), "receive note on touch device");
    assert.deepEqual(await second.evaluate(values), ["Device reminder"]);
    await edit(second, "Second device version");
    await edit(first, "First device saves");
    await label(first, "Save synced notes");
    await waitFor(() => first.evaluate("document.body.textContent.includes('Notes synced.')"), "save new revision");
    await label(second, "Save synced notes");
    await waitFor(() => second.visible(el('[aria-label="Notes sync conflict"]')), "review conflict");
    assert.deepEqual(await second.evaluate(values), ["Second device version"]);
    assert.equal(await second.evaluate(el('[aria-label="Notes sync conflict"] li') + ".textContent"), "First device saves");
    await label(second, "Load synced version");
    await label(second, "Confirm");
    await waitFor(async () => (await second.evaluate(values))[0] === "First device saves", "resolve to saved notes");
    await label(second, "This browser");
    assert.deepEqual(await second.evaluate(values), []);
    assert.equal(await second.evaluate("Object.keys(localStorage).some(key => localStorage[key].includes('First device saves'))"), false);

    await workspace(unrelated, owners.mobile);
    await label(unrelated, "Synced notes");
    await waitFor(() => unrelated.visible(button("Add note")), "load unrelated owner notes");
    assert.deepEqual(await unrelated.evaluate(values), []);

    await edit(first, "Keep pending");
    await label(first, "Sign out");
    await waitFor(() => first.visible(el("dialog[data-confirm]")), "protect unpublished synced edits");
    await label(first, "Cancel");
    assert.deepEqual(await first.evaluate(values), ["Keep pending"]);
    await label(first, "Sign out");
    await label(first, "Confirm");
    await waitFor(() => first.visible(button("Sign in")), "signed out");
    assert.deepEqual(await first.evaluate(values), []);
    assert.deepEqual(first.errors, []);
    assert.deepEqual(second.errors, []);
  } finally {
    await first.close();
    await second.close();
    await unrelated.close();
  }
});
