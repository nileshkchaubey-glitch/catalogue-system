import assert from "node:assert/strict";
import test from "node:test";
import {createLocalFixture, owners} from "./local-fixture.mjs";
import {launchChromium, waitFor} from "./chromium.mjs";

const selector = css => "document.querySelector(" + JSON.stringify(css) + ")";
const button = (label, scope) => "[...document.querySelectorAll(" + JSON.stringify(scope + " button") + ")]" +
  ".find(e=>e.textContent.trim()===" + JSON.stringify(label) + "&&!e.disabled&&e.getClientRects().length)";

test("gallery actions preview, reorder, confirm removal and restore the previous gallery before saving", {timeout:40000}, async t=>{
 const app = await createLocalFixture(t,{relational:true});
 const browser = await launchChromium();
 t.after(()=>browser.close());
 const owner = owners.desktop;
 const page = await browser.newPage(app.origin,{width:1366,height:900});
 try {
  await page.navigate();
  await page.focus(selector("input[name=email]")); await page.type(owner.email);
  await page.focus(selector("input[name=password]")); await page.type(owner.password);
  await page.click(button("Sign in","body"));
  const workspace = () => app.rows.get(owner.id).document;
  const oldCover = workspace().families[0].photo;
  await page.click(selector("button[aria-label='Edit Desktop fixture tray']"));
  await waitFor(()=>page.visible(selector(".photo-gallery .photo-browse-button")),"gallery picker");
  await page.evaluate(`(async ()=>{
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 48;
    const context = canvas.getContext("2d");
    context.fillStyle = "#712f9e";
    context.fillRect(0,0,48,48);
    const blob = await new Promise(resolve=>canvas.toBlob(resolve,"image/jpeg"));
    const files = new DataTransfer();
    files.items.add(new File([blob],"gallery-fixture.jpg",{type:"image/jpeg"}));
    const input = document.querySelector(".photo-gallery .upload input[type=file]:not([capture])");
    input.files = files.files;
    input.dispatchEvent(new Event("change",{bubbles:true}));
  })()`);
  const actions = index => selector("button[aria-label='Actions for photo "+index+" in Product gallery']");
  await page.click(actions(2));
  await page.click(button("Preview photo","[role=menu]"));
  await waitFor(()=>page.visible(selector("dialog.gallery-preview[open] img")),"photo preview");
  await page.key("Escape");
  await waitFor(async()=>!await page.visible(selector("dialog.gallery-preview[open]")),"preview closed");
  assert.equal(await page.evaluate("document.querySelector('dialog.smart-edit-drawer')?.open"),true,"Escape closes only the preview");
  assert.equal(await page.visible(selector("dialog[data-confirm][open]")),false,"Escape does not request discarding the editor draft");
  await page.click(actions(2));
  await page.click(button("Set cover","[role=menu]"));
  await page.click(button("Confirm","dialog[data-confirm]"));
  const image = "[...document.querySelectorAll('.photo-gallery .gallery-photo img')].map(img=>img.getAttribute('src'))";
  const [newCover,previous] = await page.evaluate(image);
  assert.equal(previous,oldCover);
  assert.notEqual(newCover,oldCover);
  await page.click(actions(1));
  await page.click(button("Remove photo","[role=menu]"));
  await page.click(button("Cancel","dialog[data-confirm]"));
  assert.deepEqual(await page.evaluate(image),[newCover,oldCover]);
  await page.click(actions(1));
  await page.click(button("Remove photo","[role=menu]"));
  await page.click(button("Confirm","dialog[data-confirm]"));
  assert.deepEqual(await page.evaluate(image),[oldCover]);
  await page.click(button("Restore previous gallery",".photo-gallery"));
  assert.deepEqual(await page.evaluate(image),[newCover,oldCover]);
  assert.equal(workspace().families[0].photo,oldCover);
  await page.click(button("Save product","dialog"));await page.click(button("Confirm", "dialog[data-confirm]"));
  await waitFor(()=>workspace().families[0].photo === newCover,"gallery saved");
  assert.deepEqual(workspace().families[0].gallery,[oldCover]);
  assert.deepEqual(page.errors,[]);
 } finally{await page.close()}
});
