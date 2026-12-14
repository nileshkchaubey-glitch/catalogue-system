import assert from "node:assert/strict";
import test from "node:test";
import axe from "axe-core";
import { createLocalFixture, owners } from "./local-fixture.mjs";
import { launchChromium, waitFor } from "./chromium.mjs";

const element = selector => `document.querySelector(${JSON.stringify(selector)})`;
const button = (name, scope = "body") => `[...document.querySelectorAll(${JSON.stringify(scope + " button")})]
  .find(button => button.textContent.trim() === ${JSON.stringify(name)} && !button.disabled && button.getClientRects().length)`;

for (const mobile of [false, true]) {
  test(`Workspace accessibility on ${mobile ? "touch" : "desktop"}`, { timeout: 60000 }, async t => {
    const fixture = await createLocalFixture(t, { relational: true });
    const browser = await launchChromium();
    t.after(() => browser.close());
    const page = await browser.newPage(fixture.origin, { width: mobile ? 390 : 1366, height: 900, mobile });
    const findings = {};

    async function audit(name) {
      findings[name] = await page.evaluate(`(async () => {
        const result = await axe.run({ runOnly: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] });
        return result.violations.map(rule => ({
          id: rule.id,
          affected: rule.nodes.slice(0, 5).map(node => ({ target: node.target, summary: node.failureSummary })),
        }));
      })()`);
      assert.equal(await page.evaluate("document.documentElement.scrollWidth <= innerWidth"), true, name);
    }

    try {
      await page.navigate();
      await waitFor(() => page.visible(button("Sign in")), "sign in");
      await page.evaluate(axe.source);
      await audit("Sign in");
      await page.focus(element("input[name=email]"));
      await page.type(owners.desktop.email);
      await page.focus(element("input[name=password]"));
      await page.type(owners.desktop.password);
      await page.click(button("Sign in"));
      await waitFor(() => page.visible(element(".catalogue-card")), "product catalogue");
      await audit("Products");
      for (const action of ["Manage organization", "Catalogue builder", "Add photos"]) {
        if (action === "Add photos") await page.click(element(".heading-actions > .more-menu > button:enabled"));
        await page.click(button(action));
        await waitFor(() => page.visible(element("dialog[open]")), action);
        await audit(action);
        await page.key("Escape");
        await waitFor(async () => !await page.visible(element("dialog[open]")), "closed " + action);
      }
      await page.click(button("Board"));
      await waitFor(() => page.visible(element(".production-board")), "board");
      await audit("Product board");
      await page.click(element('[aria-label="Edit Desktop fixture tray"]'));
      await waitFor(() => page.visible(element("dialog[open]")), "product editor");
      await audit("Quick Edit");
      await page.key("Escape");
      await waitFor(async () => !await page.visible(element("dialog[open]")), "closed editor");
      for (const [name, selector] of [
        ["Dashboard", ".smart-dashboard"], ["Rates", ".rate-row"], ["Customers", ".customer-status-filter"], ["Send", ".send-page"],
      ]) {
        await page.click(button(name, ".rail nav"));
        await waitFor(() => page.visible(element(selector)), name);
        await audit(name);
      }
      const violations = Object.fromEntries(Object.entries(findings).filter(([, rules]) => rules.length));
      assert.ok(!Object.keys(violations).length, JSON.stringify(violations, null, 2));
    } finally { await page.close(); }
  });
}
