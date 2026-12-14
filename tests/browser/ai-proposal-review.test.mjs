import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { createLocalFixture, owners } from "./local-fixture.mjs";
import { launchChromium, waitFor } from "./chromium.mjs";

const query = selector => `document.querySelector(${JSON.stringify(selector)})`;
const scope = '[aria-label="Structured AI proposals"]';
const button = (label, selector = "body") => `[...document.querySelectorAll(${JSON.stringify(selector + " button")})]
  .find(button => button.textContent.trim() === ${JSON.stringify(label)} && !button.disabled && button.getClientRects().length)`;
const field = query(scope + " textarea");
const hasText = text => `${query(scope)}?.innerText.includes(${JSON.stringify(text)})`;
const operation = id => `[...document.querySelectorAll(${JSON.stringify(scope + " details")})]
  .find(row => row.querySelector('label')?.textContent.trim().endsWith(${JSON.stringify("(" + id + ")")}))`;

async function openProposal(page, label) {
  await page.click(button(label, scope));
  await waitFor(() => page.evaluate("document.activeElement?.textContent === 'Review private changes'"), "review heading focused");
}
async function openReview(page) {
  await page.click(query(".heading-actions > .more-menu > button:enabled"));
  await page.click(button("AI-assisted import"));
  await waitFor(() => page.visible(field), "structured proposal JSON");
}

test("structured AI proposal applies once, recovers a lost receipt, displays evidence and reverses on desktop and 390px", { timeout: 90_000 }, async t => {
  const app = await createLocalFixture(t, { relational: true });
  const browser = await launchChromium();
  t.after(() => browser.close());
  const owner = owners.desktop;
  const legacyId = randomUUID();
  app.proposals.set(owner.id, new Map([[legacyId, {
    id: legacyId, revision: randomUUID(), appliedAt: "2026-01-01T00:00:00Z", reversedAt: null,
    review: [{ id: "legacy", type: "update-variant", selected: true, product: "Legacy fixture bowl", category: "Silver foil containers",
      before: { size: "Small" }, after: { size: "Large" }, fields: { size: { value: "Large", evidence: [
        { url: "https://supplier.example.invalid/archive", page: "7", date: null },
      ] } } }],
  }]]));
  const row = () => app.rows.get(owner.id);
  const batches = () => app.proposals.get(owner.id);
  const count = command => app.audit.filter(event => event.command === command).length;
  const select = async (page, id) => {
    await page.click(`${operation(id)}?.querySelector('summary')`);
    await page.click(`${operation(id)}?.querySelector('input')`);
  };

  for (const viewport of [{ width: 1366, height: 900 }, { width: 390, height: 844, mobile: true }]) {
    const page = await browser.newPage(app.origin, viewport);
    try {
      await page.navigate();
      await page.focus(query('input[name="email"]')); await page.type(owner.email);
      await page.focus(query('input[name="password"]')); await page.type(owner.password);
      await page.click(button("Sign in"));
      await openReview(page);

      const before = structuredClone(row());
      const proposalId = randomUUID();
      const name = `Synthetic receipt tray ${viewport.width}`;
      const sourceUrl = "https://supplier.example.invalid/catalogue";
      const fields = values => Object.fromEntries(Object.entries(values).map(([key, value]) => [key, {
        value, evidence: value === null ? [] : [{ url: key === "name" ? sourceUrl : null, page: "4", date: null }],
      }]));
      const category = before.document.families[0].category;
      const input = { schemaVersion: 1, kind: "catalogue-ai-proposal", proposalId, workspaceRevision: before.revision,
        operations: [
          { id: "draft", type: "create-family", fields: fields({ name, category, size: "Small", brand: null, unit: "Pack" }) },
          { id: "size", type: "update-variant", familyId: "@draft", variantId: "@draft", fields: fields({ size: "Mini", brand: null, unit: null }) },
          { id: "invalid", type: "normalize-name", familyId: "unavailable", fields: fields({ name: "Unapplied" }) },
        ] };
      const source = JSON.stringify(input);
      const unsafe = source.replace(sourceUrl, sourceUrl + "?token=synthetic");
      await page.focus(field); await page.type(unsafe);
      await page.click(button("Review proposal", scope));
      await waitFor(() => page.evaluate(hasText("durable HTTPS evidence URL")), "evidence privacy guidance");
      await page.focus(field); await page.key("KeyA", 2); await page.key("Backspace");
      await page.type(source);
      await openProposal(page, "Find previous receipt");
      await select(page, "draft");
      await page.click(button("Check previous application", scope));
      await waitFor(() => page.evaluate(hasText("No matching application receipt was found")), "unapplied proposal receipt is absent");
      assert.deepEqual(row(), before);
      await page.click(button("Back to proposal JSON", scope));
      await openProposal(page, "Review proposal");
      await select(page, "invalid");
      await waitFor(() => page.evaluate(hasText("1 selected conflicts")), "invalid selection");
      assert.equal(await page.visible(button("Confirm selected operations", scope)), false);
      await page.click(button("Select valid operations", scope));
      await waitFor(() => page.evaluate(hasText("2 selected")), "valid selection");
      await page.click(button("Back to proposal JSON", scope));
      assert.equal(await page.evaluate(`${field}.value`), source);
      await openProposal(page, "Review proposal");
      await waitFor(() => page.evaluate(hasText("2 selected")), "selection survives Back");

      const previousApplies = count("apply");
      const previousBatches = batches()?.size ?? 0;
      await page.click(button("Confirm selected operations", scope));
      await waitFor(() => page.evaluate(`${query("dialog[data-confirm] p")}?.textContent.includes('Apply 2 reviewed operations')`), "owner confirmation");
      await page.click(button("Cancel", "dialog[data-confirm]"));
      assert.equal(count("apply"), previousApplies);
      assert.deepEqual(row(), before);

      // The real app and Worker submit to the fake Data API. Discard only the committed reply at the browser boundary.
      await page.evaluate(`(() => {
        const original = window.fetch.bind(window);
        window.fetch = async (url, options) => {
          const response = await original(url, options);
          if (url === '/api/ai/exchange' && options?.body && JSON.parse(options.body).action === 'apply' && response.ok) {
            window.fetch = original;
            throw new TypeError('Synthetic response dropped after apply');
          }
          return response;
        };
      })()`);
      await page.click(button("Confirm selected operations", scope));
      await page.click(button("Confirm", "dialog[data-confirm]"));
      await waitFor(() => page.evaluate(hasText("Could not reach AI Exchange")), "lost apply response");
      assert.equal(batches().size, previousBatches + 1);
      assert.equal(count("apply"), previousApplies + 1);
      await page.evaluate("window.dispatchEvent(new Event('focus'))");
      await waitFor(() => page.evaluate(hasText("older workspace revision")), "workspace refreshed after the committed response was lost");
      assert.equal(await page.visible(button("Check previous application", scope)), true);
      assert.match(await page.evaluate(`${query(scope)}.innerText`), /[1-9] selected conflicts/);
      await page.click(button("Back to proposal JSON", scope));
      assert.equal(await page.evaluate(`${field}.value`), source);
      assert.equal(await page.evaluate(`${field}.readOnly`), true);
      await openProposal(page, "Find previous receipt");
      const applied = structuredClone(row());
      const familyId = proposalId + "-draft";
      assert.equal(applied.document.families.filter(family => family.id === familyId).length, 1);
      assert.equal(applied.document.families.find(family => family.id === familyId).variants.length, 1);
      await page.click(button("Check previous application", scope));
      await waitFor(() => page.evaluate(hasText("Receipt found. This proposal was applied.")), "receipt via retained selection");

      // A full document reload requires the owner to supply the original JSON and operation selection again.
      await page.navigate();
      await openReview(page);
      assert.equal(await page.evaluate(`${field}.value`), "");
      await page.focus(field); await page.type(source);
      await openProposal(page, "Find previous receipt");
      await select(page, "draft");
      await page.click(button("Check previous application", scope));
      await waitFor(() => page.evaluate(hasText("different proposal content or selected operations")), "changed selection receipt conflict");
      await select(page, "size");
      await page.click(button("Check previous application", scope));
      await waitFor(() => page.evaluate(hasText("Receipt found. This proposal was applied.")), "receipt after document reload");
      assert.equal(count("apply"), previousApplies + 1);
      assert.equal(batches().size, previousBatches + 1);
      assert.deepEqual(row(), applied);

      await page.click(button("Load private proposal history", scope));
      await page.click(button("Review saved evidence", scope));
      const auditRow = `[...document.querySelectorAll(${JSON.stringify(scope + " summary")})].find(e => e.textContent.includes(${JSON.stringify(name)}) && e.textContent.includes('update variant'))`;
      await page.click(auditRow);
      assert.match(await page.evaluate(`${auditRow}.textContent`), new RegExp(`${name} · ${category}`));
      assert.match(await page.evaluate(`${auditRow}.parentElement.innerText`), new RegExp(familyId + "-v"));
      assert.match(await page.evaluate(`${auditRow}.parentElement.innerText`), /Page 4/);
      assert.equal(await page.evaluate("document.querySelector('dialog[open]').scrollWidth <= document.querySelector('dialog[open]').clientWidth + 2"), true);
      await page.click(button("Back to proposal history", scope));
      const legacyAudit = `[...document.querySelectorAll(${JSON.stringify(scope + " button")})].find(e =>
        e.textContent === 'Review saved evidence' && e.parentElement.textContent.includes('1 operations'))`;
      await page.click(legacyAudit);
      const legacyRow = `[...document.querySelectorAll(${JSON.stringify(scope + " summary")})].find(e => e.textContent.includes('Legacy fixture bowl'))`;
      await page.click(legacyRow);
      assert.match(await page.evaluate(`${legacyRow}.parentElement.innerText`), /supplier\.example\.invalid\/archive · Page 7/);
      assert.doesNotMatch(await page.evaluate(`${legacyRow}.parentElement.innerText`), /Product ID|Variant ID/);
      await page.click(button("Back to proposal history", scope));
      await page.click(button("Reverse batch", scope));
      await page.click(button("Confirm", "dialog[data-confirm]"));
      await waitFor(() => page.evaluate(hasText("Batch reversed.")), "reversal receipt");
      assert.deepEqual(row().document, before.document);
      assert.ok(app.archivedFamilies.get(owner.id).some(record => record.id === familyId));
      // Receipt text is shown before the asynchronous workspace/history refresh completes.
      await waitFor(() => page.evaluate(`${field} && !${field}.disabled && !${field}.readOnly`), "proposal input enabled after reversal refresh");
      await page.focus(field); await page.type(source);
      assert.equal(await page.evaluate(`${field}.value`), source);
      await openProposal(page, "Find previous receipt");
      await select(page, "draft"); await select(page, "size");
      await page.click(button("Check previous application", scope));
      await waitFor(() => page.evaluate(hasText("Receipt found. This proposal was applied and later reversed.")), "reversed receipt");
      assert.equal(count("apply"), previousApplies + 1);
      assert.deepEqual(page.errors, []);
      assert.deepEqual(page.outside, []);
    } finally { await page.close(); }
  }
});
