import assert from "node:assert/strict";
import test from "node:test";
import { createLocalFixture, owners, photoRoute } from "./local-fixture.mjs";
import { launchChromium, waitFor } from "./chromium.mjs";

const el = selector => "document.querySelector(" + JSON.stringify(selector) + ")";
const button = label => '[...document.querySelectorAll("button")].find(b=>b.textContent.trim()===' +
  JSON.stringify(label) + '&&!b.disabled&&b.getClientRects().length)';

// Only the loopback Worker fixture receives these two synthetic JPEGs.
async function addPhoto(colour) {
  const c = document.createElement("canvas");
  c.height = c.width = 90;
  const context = c.getContext("2d");
  context.fillStyle = colour;
  context.fillRect(0, 0, 90, 90);
  const body = await new Promise(resolve => c.toBlob(resolve, "image/jpeg"));
  const result = await fetch("/api/photos", {
    method: "POST", body,
    headers: { "Content-Type": "image/jpeg", "X-Owner-Profile": "b0000000-0000-4000-8000-000000000001" },
  });
  if (!result.ok) throw Error("Fixture photo failed");
  return (await result.json()).photo;
}

function instrument() {
  window.handoffs = [];
  window.canvasLabels = [];
  const print = CanvasRenderingContext2D.prototype.fillText;
  CanvasRenderingContext2D.prototype.fillText = function (...args) {
    if (this.canvas.width === 1080) window.canvasLabels.push(args[0]);
    return print.apply(this, args);
  };
  Object.defineProperties(navigator, {
    canShare: { value: input => input.files.length === 1 },
    share: { value: async input => {
      window.handoffs.push([input.files[0].name, input.files[0].type, Object.keys(input)]);
      throw new DOMException("Cancelled", "AbortError");
    } },
    clipboard: { value: { writeText: async text => { window.copied = text; } } },
  });
}

async function colours() {
  const img = document.querySelector(".snapshot img.card-preview");
  await img.decode();
  const canvas = document.createElement("canvas");
  canvas.height = img.naturalHeight;
  canvas.width = img.naturalWidth;
  const ctx = canvas.getContext("2d");
  ctx.drawImage(img, 0, 0);
  const bytes = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  const found = new Set();
  for (let i = 0; i < bytes.length; i += 4 * 31) {
    if (bytes[i] > 220 && bytes[i + 1] < 30 && bytes[i + 2] < 30) found.add("red");
    if (bytes[i + 2] > 220 && bytes[i] < 30 && bytes[i + 1] < 30) found.add("blue");
  }
  return [...found];
}

test("price cards keep exact photos, family, brand and approved draft through cancellation", { timeout: 90000 }, async t => {
  const app = await createLocalFixture(t, { relational: true });
  const browser = await launchChromium();
  t.after(() => browser.close());
  const page = await browser.newPage(app.origin, { width: 390, height: 844, mobile: true });
  const run = (fn, ...args) => page.evaluate("(" + fn.toString() + ")(..." + JSON.stringify(args) + ")");
  const ready = () => waitFor(() => page.evaluate("Boolean(document.querySelector('.snapshot .card-preview')?.naturalWidth)"), "rendered card");
  const read = () => page.evaluate(el(".pc-send textarea") + ".value");
  try {
    await page.navigate();
    const owner = owners.desktop;
    await waitFor(() => page.visible(button("Sign in")), "login");
    for (const field of ["email", "password"]) {
      await page.focus(el("input[name=" + field + "]"));
      await page.type(owner[field]);
    }
    await page.click(button("Sign in"));
    await waitFor(() => page.visible(button("New product")), "workspace");
    const red = await run(addPhoto, "#ff0000");
    const blue = await run(addPhoto, "#0000ff");
    const doc = app.rows.get(owner.id).document;
    const family = doc.families[0];
    const base = { ...family.variants[0], brand: "Example", purchase: "432.25" };
    family.photo = red;
    family.photoTypes = { [photoRoute]: "AI sample" };
    family.variants = [
      base,
      { ...base, id: "blue", variant: "350 ml", overridePhoto: blue, rate: "842.52", askForQuote: true },
      { ...base, id: "private", variant: "Private draft", ready: false },
      { ...base, id: "sample", variant: "AI only", overridePhoto: photoRoute },
      { ...base, id: "brand", brand: "Other brand", variant: "400 ml" },
    ];
    doc.families.push({ ...family, id: "copy", photo: blue, variants: [{ ...base, id: "other", variant: "500 ml" }] });
    const original = structuredClone(doc);
    await page.navigate();
    await waitFor(() => page.visible(button("Rates")), "rates");
    await run(instrument);
    await page.click(button("Rates"));
    await page.click(el('.rate-row[data-variant-id="test-variant-desktop"] .share-product:enabled'));
    await ready();
    assert.deepEqual(await run(colours), ["red"]);
    assert.doesNotMatch(await read(), /₹|432\.25|842\.52|\/api\/photos/);
    assert.doesNotMatch(await page.evaluate(el(".pc-settings select") + ".textContent"), /Private draft|AI only/);
    await page.click(button("With price"));
    await ready();
    assert.match(await read(), /₹10\.00/);
    await page.click(button("Multiple sizes"));
    await waitFor(() => page.visible(button("350 ml")), "second size");
    assert.equal(await page.evaluate("document.querySelectorAll('.pc-sizes button').length"), 1);
    assert.equal(await page.visible(el(".pc-actions a[download]")), false);
    await page.click(button("350 ml"));
    await ready();
    assert.doesNotMatch(await read(), /₹|432\.25|842\.52/);
    await page.click(el(".pc-prices input"));
    await ready();
    assert.deepEqual(await run(colours), ["red", "blue"]);
    const message = await read();
    assert.match(message, /250 ml.*₹10\.00/);
    assert.match(message, /350 ml.*Ask for quote/);
    assert.doesNotMatch(message, /432\.25|842\.52|Other brand|500 ml|\/api\/photos/);
    assert.doesNotMatch(await page.evaluate("canvasLabels.join(' ')"), /432\.25|842\.52/);
    const link = new URL(await page.evaluate(el(".pc-whatsapp") + ".href"));
    assert.equal(link.origin, "https://wa.me");
    assert.equal(link.searchParams.get("text"), message);
    await page.click(button("Copy text"));
    assert.equal(await page.evaluate("window.copied"), message);
    await page.click(button("Share image"));
    await waitFor(() => page.evaluate("document.body.innerText.includes('Sharing cancelled.')"), "cancelled share");
    assert.deepEqual(await page.evaluate("window.handoffs"), [
      [await page.evaluate(el(".pc-actions a[download]") + ".download"), "image/png", ["files"]],
    ]);
    for (const width of [320, 390, 768, 1366]) {
      await page.resize(width, 844);
      assert.ok(await page.evaluate("[document.documentElement,document.querySelector('dialog[open]'),document.querySelector('.pc-panel')].every(n=>n.scrollWidth<=n.clientWidth+2)"), "width " + width);
    }
    await run(() => {
      const select = document.querySelector(".pc-settings select");
      select.value = "other";
      select.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await ready();
    assert.deepEqual(await run(colours), ["blue"]);
    assert.match(await read(), /500 ml/);
    assert.doesNotMatch(await read(), /₹|350 ml|250 ml/);
    assert.deepEqual(app.rows.get(owner.id).document, original);
    assert.equal(app.shares.get(owner.id)?.length ?? 0, 0);
    assert.deepEqual(page.outside, []);
  } finally { await page.close(); }
});
