import assert from "node:assert/strict";
import test from "node:test";
import {createLocalFixture, owners, photoRoute} from "./local-fixture.mjs";
import {launchChromium, waitFor} from "./chromium.mjs";

const editor = ".family-entry-workspace";
const panel = ".active-variant-photo";
const target = panel + " .size-photo-drop";
const localImage = panel + " img[src^=blob]";
const el = selector => "document.querySelector(" + JSON.stringify(selector) + ")";
const button = (name, scope = "body") =>
  '[...document.querySelectorAll('+JSON.stringify(scope+" button")+')].find(b=>b.textContent.trim().toLowerCase()==='+JSON.stringify(name.toLowerCase())+'&&!b.disabled&&b.getClientRects().length)';

const samples = [
  ["11 L Red", [218, 45, 46]], ["11 L Green", [32, 155, 85]],
  ["20 L Blue", [34, 86, 201]], ["20 L Yellow", [240, 206, 30]],
];

// Block real picker UI. Instrument only the local fixture page. The successful
// requests still reach the packaged Worker and owner-scoped storage fixture.
function instrument() {
  const state = window.photoTest = {pickers:0, revoked:[], uploads:0, saves:0};
  const revoke = URL.revokeObjectURL.bind(URL);
  URL.revokeObjectURL = url => { state.revoked.push(url); revoke(url); };
  document.addEventListener("click", e => {
    if (e.target.matches?.('input[type="file"]')) { e.preventDefault(); state.pickers++; }
  }, true);
  HTMLInputElement.prototype.showPicker = function() {
    if (this.type === "file") state.pickers++;
  };
  const fetch = window.fetch.bind(window);
  window.fetch = async (input, options) => {
    const path = new URL(input.url ?? input, location.href).pathname;
    const method = options?.method ?? input.method;
    if (path === "/api/photos" && method === "POST" && ++state.uploads === 2)
      return Response.json({error:"Synthetic upload failure"}, {status:503});
    if (path === "/api/workspace" && method === "PATCH" && ++state.saves === 1)
      return Response.json({error:"Synthetic record failure"}, {status:503});
    return fetch(input, options);
  };
}

async function drop(selector, colour) {
  const files = new DataTransfer();
  if (colour) {
    const c = document.createElement("canvas");
    c.width = c.height = 120;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "white";
    ctx.fillRect(0,0,120,120);
    ctx.fillStyle = "rgb(" + colour.join(",") + ")";
    ctx.fillRect(15,15,90,90);
    const bytes = await new Promise(resolve => c.toBlob(resolve, "image/png"));
    // Deliberately use identical names to catch filename-based assignment.
    files.items.add(new File([bytes], "item.png", {type:"image/png"}));
  } else files.items.add(new File(["invalid"], "item.txt", {type:"text/plain"}));
  for (const type of ["dragover","drop"])
    document.querySelector(selector).dispatchEvent(new DragEvent(type,{bubbles:true,cancelable:true,dataTransfer:files}));
}

async function readColour(selector) {
  const img = document.querySelector(selector);
  await img.decode();
  const ctx = document.createElement("canvas").getContext("2d");
  ctx.drawImage(img,0,0,11,11);
  return [...ctx.getImageData(5,5,1,1).data].slice(0,3);
}

for (const width of [1366,390]) test("stage, discard and retry four size photos at "+width+" px", {timeout:90000}, async t => {
  const app = await createLocalFixture(t,{relational:true});
  const owner = owners.desktop;
  const row = () => app.rows.get(owner.id);
  const family = () => row().document.families[0];
  const uploads = () => app.audit.filter(e=>e.method==="POST" && e.pathname.startsWith("/storage/v1/object/catalogue-media/"));
  const base = family().variants[0];
  family().photo = "";
  family().variants = samples.map(([variant], i) => ({
    ...base, id:"bin-"+i, variant, ready:false, overridePhoto:i===0 ? photoRoute : "",
  }));
  const original = structuredClone(row());
  const browser = await launchChromium();
  t.after(()=>browser.close());
  const page = await browser.newPage(app.origin,{width,height:844,mobile:width<600});
  const journal = () => page.evaluate("JSON.parse(localStorage.getItem('catalogue:failed-size-uploads:b0000000-0000-4000-8000-000000000001') || '[]')");
  const shown = selector => page.visible(el(selector));
  const run = (fn,...args) => page.evaluate("("+fn.toString()+")("+args.map(arg=>JSON.stringify(arg)).join(",")+")");
  const open = async () => {
    await page.click(el(".edit-action"));
    await waitFor(()=>shown(".variant-picker button"),"variant picker");
  };
  const choose = async i => {
    const selector = ".variant-picker button:nth-child("+(i+1)+")";
    await page.click(el(selector));
    await waitFor(async()=>await shown(selector+'[aria-pressed="true"]') && page.visible(el(target)),"selected size "+i);
    assert.equal(await page.evaluate("document.querySelectorAll('"+target+"').length"),1);
    assert.equal(await page.evaluate("document.querySelectorAll('dialog[open]').length"),1);
  };
  const verify = async (i,selector) => {
    await waitFor(()=>shown(selector),"image for "+samples[i][0]);
    const rgb = await run(readColour,selector);
    assert.ok(rgb.every((n,j)=>Math.abs(n-samples[i][1][j])<15), samples[i][0]+" had RGB "+rgb);
  };
  const stage = async i => {
    await choose(i);
    await run(drop,target,samples[i][1]);
    await waitFor(()=>page.evaluate(el(panel)+".innerText.includes('Not saved')"),"local status");
    await verify(i,localImage);
    return page.evaluate(el(localImage)+".src");
  };
  const save = async () => {
    await page.click(button("Save product",editor));
    await page.click(button("Confirm","dialog[data-confirm]"));
  };
  const failed = async condition => {
    await waitFor(()=>page.evaluate(condition+" && "+el(editor)+".dataset.working==='false'"),"failed attempt "+condition,15000);
    assert.equal(await page.evaluate(el(editor)+".dataset.dirty"),"true");
    assert.notEqual(await page.evaluate(el(editor+" .state-pill")+".textContent"),"Saved");
    assert.deepEqual(row(),original);
  };

  try {
    await page.navigate();
    await waitFor(()=>page.visible(button("Sign in")),"sign in",15000);
    for (const key of ["email","password"]) {
      await page.focus(el("input[name="+key+"]"));
      await page.type(owner[key]);
    }
    await page.click(button("Sign in"));
    await waitFor(()=>shown(".edit-action"),"workspace",15000);
    await run(instrument);
    await open();
    await choose(0);
    await page.evaluate("window.testPanel="+el(panel)+";true");
    for (const i of [0,0,1,2,3,3,0]) {
      await choose(i);
      assert.ok(await page.evaluate("window.testPanel==="+el(panel)));
    }
    assert.equal(await page.evaluate("photoTest.pickers"),0);
    await page.click(button("Browse photo",panel));
    assert.equal(await page.evaluate("photoTest.pickers"),1);
    await run(drop,target,null);
    await waitFor(()=>shown(editor+" [role=alert]"),"invalid file rejected");
    assert.equal(await shown(localImage),false);

    const discarded = [await stage(0), await stage(2)];
    await page.click(button("Cancel",editor+" footer"));
    for (const name of ["Save Draft","Discard","Keep Editing"])
      await waitFor(()=>page.visible(button(name,"dialog[data-confirm]")),name);
    await page.click(button("Keep Editing","dialog[data-confirm]"));
    await choose(0);
    await verify(0,localImage);
    await page.key("Escape");
    await waitFor(()=>page.evaluate("!"+el(target)+"?.getClientRects().length"),"inner photo panel closed");
    assert.ok(await shown(editor));
    assert.equal(await shown("dialog[data-confirm]"),false);
    await page.evaluate("history.back()");
    await page.click(button("Discard","dialog[data-confirm]"));
    await waitFor(()=>page.evaluate("!"+el(editor)),"editor dismissed");
    await waitFor(()=>page.evaluate(JSON.stringify(discarded)+".every(url=>photoTest.revoked.includes(url))"),"discarded previews released");
    assert.deepEqual(row(),original);
    assert.equal(uploads().length,0);
    assert.equal(await page.evaluate("photoTest.uploads"),0);

    await open();
    await choose(0);
    assert.ok(await shown(panel+' img[src*="'+photoRoute+'"]'));
    const pending = [];
    for (const i of [2,0,3,1]) pending.push(await stage(i));
    for (const i of [3,2,1,0]) { await choose(i); await verify(i,localImage); }
    assert.equal(await page.evaluate("photoTest.pickers"),1);
    assert.ok(await page.evaluate("document.querySelector('dialog[open]').scrollWidth<=document.querySelector('dialog[open]').clientWidth+2"));
    if (process.env.SIZE_PHOTO_QA === "1") {
      await page.evaluate(el(panel)+".scrollIntoView({block:'center'})");
      await page.screenshot(".size-"+width+".png");
    }
    assert.equal(await page.evaluate("photoTest.uploads"),0);
    assert.equal(uploads().length,0);
    await save();
    await failed("photoTest.uploads>=2");
    assert.equal(await page.evaluate("photoTest.saves"),0);
    assert.deepEqual((await journal()).map(item=>item.variantId),["bin-0"]);
    await save();
    await failed("photoTest.saves===1");
    assert.equal((await journal()).length,4);
    for (let i=0;i<4;i++) { await choose(i); await verify(i,localImage); }
    assert.equal(uploads().length,4);
    await save();
    await waitFor(()=>page.evaluate("!"+el(editor)),"retry saved and closed",15000);
    assert.equal(await page.evaluate("photoTest.uploads"),5,"one failed upload and four successful uploads");
    assert.equal(uploads().length,4,"retry reuses uploaded bytes");
    assert.equal(await page.evaluate("photoTest.saves"),2);
    assert.deepEqual(await journal(),[]);
    await waitFor(()=>page.evaluate(JSON.stringify(pending)+".every(url=>photoTest.revoked.includes(url))"),"saved previews released");
    assert.equal(family().photo,original.document.families[0].photo);
    const refs = samples.map((_,i)=>family().variants.find(v=>v.id==="bin-"+i).overridePhoto);
    assert.equal(new Set(refs).size,4);
    assert.ok(!refs.includes(photoRoute));
    await page.navigate();
    await waitFor(()=>shown(".edit-action"),"reloaded workspace",15000);
    await open();
    for (let i=0;i<4;i++) {
      await choose(i);
      assert.match(refs[i],/^\/api\/photos\/[a-f0-9]{64}$/);
      await verify(i,panel+' img[src*="'+refs[i]+'"]');
    }
    // Simulate a lost response after Storage has actually accepted the file.
    await page.evaluate(`(() => {
      const request = window.fetch.bind(window);
      let lost = false;
      window.fetch = async (url, options) => {
        const result = await request(url, options);
        if (!lost && url === "/api/photos" && options.method === "POST" && result.ok) {
          lost = true;
          return Response.json({error:"Lost response"}, {status:503});
        }
        return result;
      };
    })()`);
    await choose(2);
    await run(drop,target,[170,30,190]);
    await waitFor(()=>shown(localImage),"draft replacement preview");
    assert.equal(uploads().length,4);
    await page.click(button("Cancel",editor+" footer"));
    await page.click(button("Save Draft","dialog[data-confirm]"));
    await waitFor(()=>shown(editor+" [role=alert]"),"lost receipt, draft still open");
    assert.equal(uploads().length,5);
    assert.deepEqual(await journal(),[], "never infer creation for an unknown upload");
    assert.equal(family().variants[2].overridePhoto,refs[2]);
    assert.ok(await shown(localImage));
    await page.click(button("Cancel",editor+" footer"));
    await page.click(button("Save Draft","dialog[data-confirm]"));
    await waitFor(()=>page.evaluate("!"+el(editor)),"save draft and close",15000);
    assert.equal(uploads().length,5);
    for (const [i,old] of refs.entries()) {
      const current = family().variants.find(v=>v.id==="bin-"+i);
      if (i===2) {
        assert.equal(current.ready,false);
        assert.match(current.overridePhoto,/^\/api\/photos\/[a-f0-9]{64}$/);
        assert.notEqual(current.overridePhoto,old);
      } else assert.equal(current.overridePhoto,old);
    }
    assert.deepEqual(page.errors,[]);
    assert.deepEqual(page.outside,[]);
  } finally { await page.close(); }
});
