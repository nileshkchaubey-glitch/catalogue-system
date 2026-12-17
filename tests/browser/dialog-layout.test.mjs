import assert from "node:assert/strict";
import test from "node:test";
import { launchChromium, waitFor } from "./chromium.mjs";
import { createLocalFixture, owners } from "./local-fixture.mjs";

const element = selector => `document.querySelector(${JSON.stringify(selector)})`;
const button = (text, selector = "dialog[open] button") => `[...document.querySelectorAll(${JSON.stringify(selector)})]
  .find(element => element.textContent.trim() === ${JSON.stringify(text)} && element.getClientRects().length && !element.disabled)`;
const editor = element("dialog[data-edit-workspace='fast-entry'][open]");
const name = `[...${editor}.querySelectorAll("label")].find(label => label.textContent.startsWith("Product name"))?.querySelector("input")`;
const layoutSelect = element("dialog[open] .dialog-size-select");

async function signIn(page) {
  await page.navigate();
  await page.focus(element("input[name=email]"));
  await page.type(owners.desktop.email);
  await page.focus(element("input[name=password]"));
  await page.type(owners.desktop.password);
  await page.click(button("Sign in", "button"));
}

async function openEntry(page) {
  await page.click(button("New product", "button"));
  await waitFor(() => page.visible(editor), "Fast Entry workspace");
}

async function choosePreset(page, preset) {
  await page.focus(layoutSelect);
  await page.evaluate(`(() => {
    const select = ${layoutSelect};
    select.value = ${JSON.stringify(preset)};
    select.dispatchEvent(new Event("change", { bubbles: true }));
  })()`);
  await waitFor(() => page.evaluate(`${editor}.dataset.layout === ${JSON.stringify(preset)}`), `${preset} preset`);
}

async function bounds(page, workspace = editor, footerSelector = ".entry-savebar") {
  return page.evaluate(`(() => {
    const editor = ${workspace};
    const rect = editor.getBoundingClientRect();
    const footer = editor.querySelector(${JSON.stringify(footerSelector)}).getBoundingClientRect();
    return { width: rect.width, height: rect.height, top: rect.top, bottom: rect.bottom,
      left: rect.left, right: rect.right, footerBottom: footer.bottom, footerTop: footer.top,
      dialogOverflow: editor.scrollWidth > editor.clientWidth,
      pageOverflow: document.documentElement.scrollWidth > innerWidth };
  })()`);
}

function checkFooter(frame) {
  assert.ok(frame.footerTop >= frame.top && frame.footerBottom <= frame.bottom + 1, JSON.stringify(frame));
  assert.equal(frame.dialogOverflow, false, "the resized dialog does not scroll sideways");
  assert.equal(frame.pageOverflow, false, "the workspace does not scroll sideways");
}

test("Desktop dialog presets and drag/keyboard resizing preserve input, modal nesting and safe layout preferences", { timeout: 60000 }, async t => {
  const fixture = await createLocalFixture(t, { relational: true });
  const longName = "Stackable heavy-duty takeaway container with matching clear lid";
  const family = fixture.rows.get(owners.desktop.id).document.families[0];
  family.name = longName;
  family.variants[0].variant = "750 ml net capacity · extra deep";
  const browser = await launchChromium();
  const page = await browser.newPage(fixture.origin, { width: 1366, height: 900 });
  t.after(async () => { try { await page.close(); } finally { await browser.close(); } });
  await signIn(page);
  await openEntry(page);
  const initial = await bounds(page);
  assert.ok(initial.width > 800);
  await choosePreset(page, "compact");
  const compact = await bounds(page);
  assert.equal(compact.width, 540);
  checkFooter(compact);
  await page.click(button("Save Draft"));
  await waitFor(() => page.evaluate(`${name}.getAttribute("aria-invalid") === "true"`), "invalid name highlighted");
  await choosePreset(page, "wide");
  assert.ok((await bounds(page)).width > initial.width);
  assert.equal(await page.evaluate(`${name}.getAttribute("aria-invalid")`), "true");
  await choosePreset(page, "compact");
  const draftName = "Synthetic resize tray with a long product name and a matching visual fixture";
  await page.focus(name);
  await page.type(draftName);
  const cursorBeforeDrag = await page.evaluate(`${name}.selectionStart`);

  const edge = element("dialog[open] .dialog-resize-width");
  await page.drag(edge, `(() => { const bounds = ${edge}.getBoundingClientRect(); return {
    getBoundingClientRect: () => ({ x: bounds.x + 140, y: bounds.y, width: bounds.width, height: bounds.height })
  }; })()`);
  const widened = await bounds(page);
  assert.equal(widened.width, compact.width + 280);
  assert.equal(await page.evaluate(`document.activeElement === ${name}`), true, "drag leaves draft focus in place");
  assert.equal(await page.evaluate(`${name}.selectionStart`), cursorBeforeDrag);

  const corner = element("dialog[open] .dialog-resize-corner");
  assert.ok(await page.evaluate(corner + ".getBoundingClientRect().width >= 24 && " + corner + ".getBoundingClientRect().height >= 24"), "resize handle is at least 24 CSS pixels");
  await page.drag(corner, `(() => { const bounds = ${corner}.getBoundingClientRect(); return {
    getBoundingClientRect: () => ({ x: bounds.x - 20, y: bounds.y + 40, width: bounds.width, height: bounds.height })
  }; })()`);
  const dragged = await bounds(page);
  assert.equal(dragged.width, widened.width - 40);
  assert.equal(dragged.height, widened.height - 80);
  await page.focus(corner);
  await page.key("ArrowDown");
  const keyboard = await bounds(page);
  assert.equal(keyboard.height, dragged.height - 32);
  assert.equal(await page.evaluate(`${name}.value`), draftName);

  await page.click(button("Expand"));
  const full = await bounds(page);
  assert.equal(full.width, 1366);
  assert.equal(full.height, 900);
  await page.click(button("Restore"));
  assert.equal((await bounds(page)).width, keyboard.width);
  assert.equal((await bounds(page)).height, keyboard.height);

  await page.resize(655, 510);
  const narrow = await bounds(page);
  assert.ok(narrow.width <= 623 && narrow.height <= 478);
  checkFooter(narrow);
  await page.click(button("Save Draft"));
  await waitFor(() => page.visible(element("dialog[data-confirm][open]")), "nested save confirmation");
  await page.key("Escape");
  await waitFor(() => page.evaluate("!document.querySelector('dialog[data-confirm][open]')"), "one modal level closes");
  assert.equal(await page.evaluate(`${name}.value`), draftName);
  await page.key("Escape");
  await page.click(button("Discard"));
  await waitFor(() => page.evaluate(`!${editor}`), "explicitly discarded draft");

  await page.resize(1366, 900);
  await page.navigate();
  await openEntry(page);
  assert.equal(await page.evaluate(`${layoutSelect}.value`), "custom");
  assert.equal((await bounds(page)).width, keyboard.width, "layout survives reload");
  assert.equal(await page.evaluate(`${name}.value`), "", "layout preference stores no draft fields");
  const stored = await page.evaluate(`JSON.parse(localStorage.getItem("catalogue-studio:dialog-layout:v1:fast-entry"))`);
  assert.deepEqual(stored, { size: { preset: "custom", width: keyboard.width, height: keyboard.height }, full: false });
  await page.key("Escape");
  await page.click(button("Manage organization", "button"));
  assert.equal(await page.evaluate(`${layoutSelect}.value`), "default", "layout is per form type");
  await page.key("Escape");

  await page.click(button("More", ".heading-actions button"));
  await page.click(button("Add photos", "button"));
  const toolPicker = element(".tool-selector select");
  const changeTool = async tool => {
    await page.evaluate(`(() => { const select = ${toolPicker}; select.value = ${JSON.stringify(tool)};
      select.dispatchEvent(new Event("change", { bubbles: true })); })()`);
    await waitFor(() => page.evaluate(`${toolPicker}.value === ${JSON.stringify(tool)}`), tool);
  };
  await page.click(button("Expand"));
  assert.equal(await page.evaluate(`${layoutSelect}.value`), "full");
  await changeTool("Bulk collections");
  assert.equal(await page.evaluate(`${layoutSelect}.value`), "default", "tool preferences are independent");
  await changeTool("Image manager");
  assert.equal(await page.evaluate(`${layoutSelect}.value`), "full", "the selected tool restores its size");
  await page.key("Escape");

  await page.click(button("Rates", ".rail nav button"));
  await page.click(button("Update rates", "button"));
  const rateGrid = element("dialog[data-edit-workspace='rate-grid'][open]");
  await waitFor(() => page.visible(rateGrid), "rate grid");
  await page.click(button("Expand"));
  await page.resize(655, 510);
  const rateFrame = await bounds(page, rateGrid, "form > footer");
  assert.equal(rateFrame.width, 655, "expanded rate grid uses the narrower viewport");
  assert.equal(rateFrame.height, 510);
  checkFooter(rateFrame);
  const info = element(".rate-grid-row strong");
  assert.match(await page.evaluate(`${info}.textContent`), /Stackable heavy-duty takeaway container with matching clear lid 750 ml net capacity · extra deep/);
  await page.key("Escape");
  assert.deepEqual(page.errors, []);
});

for (const width of [320, 390]) test(`Touch dialog at ${width}px fills the viewport and keeps Save visible as height shrinks`, { timeout: 45000 }, async t => {
  const fixture = await createLocalFixture(t, { relational: true });
  const browser = await launchChromium();
  const page = await browser.newPage(fixture.origin, { width, height: 760, mobile: true });
  t.after(async () => { try { await page.close(); } finally { await browser.close(); } });
  await signIn(page);
  await openEntry(page);
  assert.equal(await page.evaluate(`getComputedStyle(${element(".dialog-layout-controls")}).display`), "none");
  const initial = await bounds(page);
  assert.equal(initial.width, width);
  assert.equal(initial.height, 760);
  checkFooter(initial);
  await page.focus(name);
  await page.type("Synthetic touch tray");
  await page.resize(width, 460);
  const reduced = await bounds(page);
  assert.equal(reduced.height, 460);
  checkFooter(reduced);
  assert.equal(await page.evaluate(`${name}.value`), "Synthetic touch tray");
  assert.deepEqual(page.errors, []);
});
