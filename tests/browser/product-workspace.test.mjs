import assert from "node:assert/strict";
import test from "node:test";
import axe from "axe-core";
import {createLocalFixture, owners} from "./local-fixture.mjs";
import {launchChromium, waitFor} from "./chromium.mjs";

const el = selector => "document.querySelector(" + JSON.stringify(selector) + ")";
const button = (name, scope = "body") =>
  '[...document.querySelectorAll('+JSON.stringify(scope+" button")+')].find(b=>b.textContent.trim()==='+JSON.stringify(name)+'&&!b.disabled&&b.getClientRects().length)';

test("product issues, memberships and exact size review across desktop and touch", {timeout:120000}, async t => {
  const app = await createLocalFixture(t,{relational:true});
  const owner = owners.desktop;
  const doc = app.rows.get(owner.id).document;
  const base = doc.families[0];
  doc.collections.push("Cafe service", "Bakery counter", "Small events", "Lunch service", "Market", "Office");
  const sample = {...base, name:"Paper cup", id:"cup", photo:"", collections:["Cafe service","Market"],
    variants:[{...base.variants[0],id:"cup1",variant:"150 ml",ready:false},
      {...base.variants[0],id:"cup2",variant:"220 ml",rate:"",history:[],ready:false}]};
  doc.families.push(sample);
  const browser = await launchChromium();
  t.after(()=>browser.close());
  for (const width of [1500,1024,390,320]) {
    const page = await browser.newPage(app.origin,{width,height:840,mobile:width<600});
    const fit = async label => assert.ok(await page.evaluate(
      "document.documentElement.scrollWidth<=innerWidth && [...document.querySelectorAll('dialog[open]')].every(d=>d.scrollWidth<=d.clientWidth+2)"),label+" at "+width);
    const focus = selector => page.evaluate("document.activeElement.matches("+JSON.stringify(selector)+")");
    const audit = async () => {
      if (width!==1500 && width!==390) return;
      const issues = await page.evaluate(`(async()=> (await axe.run({runOnly:["wcag2a","wcag2aa","wcag21a","wcag21aa"]})).violations.map(v=>[v.id,v.nodes[0].target]))()`);
      assert.deepEqual(issues,[]);
    };
    try {
      await page.navigate();
      await waitFor(()=>page.visible(button("Sign in")),"sign in",15000);
      for (const key of ["email","password"]) {
        await page.focus(el("input[name="+key+"]"));
        await page.type(owner[key]);
      }
      await page.click(button("Sign in"));
      await waitFor(()=>page.visible(el(".catalogue-card")),"product list",15000);
      await page.evaluate(axe.source);
      await fit("list");
      assert.equal(await page.visible(el(".catalogue-bulk")),false);
      await page.click(el("[data-issue=missing-photo]"));
      assert.equal(await page.evaluate("document.querySelectorAll('.catalogue-card').length"),1);
      await page.click(el(".membership-list summary"));
      assert.match(await page.evaluate(el(".membership-list")+".innerText"),/Market/);
      await page.click(el("[data-issue=missing-rate]"));
      assert.equal(await page.evaluate(el(".catalogue-card h3")+".textContent"),"Paper cup");
      await fit("filtered list");
      await page.click(button("Clear filters"));
      await page.click(button("More",".heading-actions"));
      await audit();
      await page.click(button("Review catalogue","[role=menu]"));
      await waitFor(()=>page.visible(el(".health-metric")),"checks");
      await page.click(el(".health-metric:nth-child(2)"));
      await page.focus(el(".health-actions input"));
      await page.type("220");
      await fit("health");
      await audit();
      await page.click(el(".health-product"));
      await waitFor(()=>focus(".entry-identity input[placeholder='Enter size']"),"affected size focused");
      assert.equal(await page.evaluate("document.activeElement.value"),"220 ml");
      assert.match(await page.evaluate(el(".entry-collections summary")+".innerText"),/Cafe service/);
      await page.click(el(".entry-collections summary"));
      await page.focus(el(".entry-collections input[type=search]"));
      await page.type("Cafe");
      assert.equal(await page.evaluate("document.querySelectorAll('.entry-collections .checks label').length"),1);
      await fit("product edit");
      await page.key("Escape");
      await page.key("Escape");
      await page.click(button("New product",".heading-actions"));
      await page.focus(el("input[placeholder='Enter product name']"));
      await page.key("Enter");
      assert.ok(await focus("[data-field=size]"));
      await fit("product entry");
      await page.key("Escape");
      assert.deepEqual(page.errors,[]);
      assert.deepEqual(page.outside,[]);
    } finally {await page.close()}
  }
});
