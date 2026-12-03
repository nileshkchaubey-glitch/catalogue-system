import assert from "node:assert/strict";
import test from "node:test";
import {createHash} from "node:crypto";
import {createLocalFixture,owners} from "./local-fixture.mjs";
import {launchChromium,waitFor} from "./chromium.mjs";
const button=label=>'[...document.querySelectorAll("button")].find(e=>e.textContent.trim()==='+JSON.stringify(label)+'&&!e.disabled&&e.getClientRects().length)';
const el=s=>"document.querySelector("+JSON.stringify(s)+")";
// ASCII-only synthetic PDF with real cross-reference offsets and two pages.
function fixturePdf(labels){
 const count=labels.length, font=3+count*2;
 const objects=["<< /Type /Catalog /Pages 2 0 R >>", "<< /Type /Pages /Count "+count+" /Kids ["+labels.map((_,i)=>(3+i*2)+" 0 R").join(" ")+"] >>"];
 labels.forEach((label,i)=>{
  const page=3+i*2,body="BT /F1 16 Tf 20 100 Td ("+label+") Tj ET";
  objects.push("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 240 150] /Resources << /Font << /F1 "+font+" 0 R >> >> /Contents "+(page+1)+" 0 R >>");
  objects.push("<< /Length "+body.length+" >>\nstream\n"+body+"\nendstream");
 });
 objects.push("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");
 let pdf="%PDF-1.4\n";const offsets=[0];
 for(let i=0;i<objects.length;i++){offsets.push(pdf.length);pdf+=(i+1)+" 0 obj\n"+objects[i]+"\nendobj\n"}
 const start=pdf.length;pdf+="xref\n0 "+offsets.length+"\n0000000000 65535 f \n"+offsets.slice(1).map(n=>String(n).padStart(10,"0")+" 00000 n \n").join("")+"trailer\n<< /Size "+offsets.length+" /Root 1 0 R >>\nstartxref\n"+start+"\n%%EOF\n";
 return pdf;
}
test("PDF inspection reads real local pages without provider calls or workspace mutation",{timeout:60000},async t=>{
 const app=await createLocalFixture(t,{relational:true}),browser=await launchChromium(),owner=owners.desktop;
 t.after(()=>browser.close());
 const page=await browser.newPage(app.origin,{width:390,height:844,mobile:true});
 try{
  await page.navigate();await waitFor(()=>page.visible(button("Sign in")),"sign in");
  await page.focus(el("input[name=email]"));await page.type(owner.email);await page.focus(el("input[name=password]"));await page.type(owner.password);
  await page.click(button("Sign in"));await waitFor(()=>page.visible(button("New product")),"workspace");
  await page.click(button("Dashboard"));await waitFor(()=>page.visible(button("Source evidence review")),"evidence shortcut");
  await page.click(button("Source evidence review"));await waitFor(()=>page.visible(el("dialog input[type=file]")),"source selection");
  const before=JSON.stringify(app.rows.get(owner.id).document);
  const setFile=pdf=>page.evaluate(`(()=>{const d=new DataTransfer();d.items.add(new File([${JSON.stringify(pdf)}],"synthetic.pdf",{type:"application/pdf"}));const i=document.querySelector("dialog input[type=file]");i.files=d.files;i.dispatchEvent(new Event("change",{bubbles:true}))})()`);
  const original=fixturePdf(["Synthetic tray 250 ml","Synthetic cup 100 ml"]);
  await setFile(original);
  await page.click(button("Inspect PDF locally"));
  await waitFor(()=>page.evaluate("document.querySelector('textarea[aria-label=\"PDF page text\"]')?.value.includes('Synthetic tray 250 ml')"),"page 1 local text");
  assert.equal(await page.evaluate("document.querySelector('.pdf-page-controls strong').textContent"),"Page 1 of 2");
  assert.equal(await page.evaluate("document.querySelector('.local-pdf-inspection canvas').width>0"),true);
  assert.equal(await page.evaluate("(()=>{const c=document.querySelector('.local-pdf-inspection canvas');const d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;for(let i=0;i<d.length;i+=4){if(d[i]<120&&d[i+1]<120&&d[i+2]<120&&d[i+3]>0)return true}return false})()"),true,"page preview contains rendered ink");
  if(process.env.CATALOGUE_SCREENSHOT_DIR)await page.screenshot(process.env.CATALOGUE_SCREENSHOT_DIR+"/local-pdf-mobile.png");
  await page.click(button("Next page"));
  await waitFor(()=>page.evaluate("document.querySelector('textarea[aria-label=\"PDF page text\"]')?.value.includes('Synthetic cup 100 ml')"),"page 2 local text");
  assert.equal(await page.evaluate("document.querySelector('.pdf-page-controls strong').textContent"),"Page 2 of 2");
  await page.click(button("Prepare all-page prompt"));
  const batchPrompt=el('textarea[aria-label="All-page prompt"]');
  await waitFor(()=>page.visible(batchPrompt),"all-page prompt");
  const hash=createHash("sha256").update(original).digest("hex");
  const prompt=await page.evaluate(batchPrompt+".value");
  assert.ok(prompt.includes(hash));assert.ok(prompt.includes('"pageCount": 2'));
  const known=value=>({value,locator:"Row 1"}),missing={value:null,locator:null};
  const product=name=>({name:known(name),category:missing,variants:[{size:missing,unit:known("Pack"),purchase:missing,selling:missing}]});
  const result={schemaVersion:1,source:{sha256:hash,kind:"supplier-sheet",pageCount:2},pages:[{page:2,status:"products",products:[product("Synthetic cup")]},{page:1,status:"products",products:[product("Synthetic tray")]}]};
  const batchBox=el('textarea[aria-label="Page results JSON"]');
  await page.focus(batchBox);await page.type(JSON.stringify({...result,pages:result.pages.slice(0,1)}));
  await page.click(button("Combine page results"));
  await waitFor(()=>page.evaluate("document.querySelector('.pdf-batch-review').innerText.includes('cover every page')"),"missing page rejected");
  await page.focus(batchBox);await page.evaluate(batchBox+".select()");await page.type(JSON.stringify(result));
  await page.click(button("Combine page results"));
  const proposalBox=el('textarea[aria-label="Proposal JSON"]');
  await waitFor(()=>page.evaluate(proposalBox+".value.includes('Synthetic tray')"),"combined proposal");
  const combined=JSON.parse(await page.evaluate(proposalBox+".value"));
  assert.equal(combined.source.sha256,hash);
  assert.deepEqual(combined.products.map(p=>p.name.evidence[0].locator),["Page 1: Row 1","Page 2: Row 1"]);
  assert.equal(combined.products[0].variants[0].purchase.value,null);
  assert.equal(await page.visible(button("Combine page results")),false,"replacement requires confirmation");
  assert.equal(JSON.stringify(app.rows.get(owner.id).document),before);
  await page.click(button("Close PDF inspection"));
  await setFile(fixturePdf([""]));
  await page.click(button("Inspect PDF locally"));
  await waitFor(()=>page.evaluate("document.querySelector('.local-pdf-inspection').innerText.includes('No embedded text found')"),"blank page warning");
  await page.click(button("Close PDF inspection"));
  await setFile(fixturePdf(Array.from({length:11},(_,i)=>"Page "+i)));
  await page.click(button("Inspect PDF locally"));
  await waitFor(()=>page.evaluate("document.querySelector('.local-pdf-inspection').innerText.includes('up to 10 PDF pages')"),"page limit");
  assert.equal(JSON.stringify(app.rows.get(owner.id).document),before);
  assert.equal(await page.evaluate("document.documentElement.scrollWidth<=innerWidth"),true);
  assert.deepEqual(page.outside,[]);assert.deepEqual(page.errors,[]);
 }finally{await page.close()}
});
