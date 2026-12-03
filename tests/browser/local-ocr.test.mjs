import assert from "node:assert/strict";
import test from "node:test";
import {createHash} from "node:crypto";
import {createLocalFixture,owners} from "./local-fixture.mjs";
import {launchChromium,waitFor} from "./chromium.mjs";
const button=label=>'[...document.querySelectorAll("button")].find(e=>e.textContent.trim()==='+JSON.stringify(label)+'&&!e.disabled&&e.getClientRects().length)';
const el=s=>"document.querySelector("+JSON.stringify(s)+")";
function scanPdf(jpeg){
 const image=jpeg.toString("hex")+">",body="q 600 200 0 0 0 200 cm Q\nq 600 0 0 200 0 0 cm /Scan Do Q";
 const objects=["<< /Type /Catalog /Pages 2 0 R >>","<< /Type /Pages /Count 1 /Kids [3 0 R] >>","<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 200] /Resources << /XObject << /Scan 5 0 R >> >> /Contents 4 0 R >>","<< /Length "+body.length+" >>\nstream\n"+body+"\nendstream","<< /Type /XObject /Subtype /Image /Width 600 /Height 200 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter [/ASCIIHexDecode /DCTDecode] /Length "+image.length+" >>\nstream\n"+image+"\nendstream"];
 let pdf="%PDF-1.4\n";const offsets=[0];
 objects.forEach((obj,i)=>{offsets.push(pdf.length);pdf+=(i+1)+" 0 obj\n"+obj+"\nendobj\n"});
 const start=pdf.length;
 return pdf+"xref\n0 "+offsets.length+"\n0000000000 65535 f \n"+offsets.slice(1).map(n=>String(n).padStart(10,"0")+" 00000 n \n").join("")+"trailer\n<< /Size "+offsets.length+" /Root 1 0 R >>\nstartxref\n"+start+"\n%%EOF\n";
}
test("actual same-origin English OCR recognizes a scanned synthetic PDF without writing catalogue data",{timeout:120000},async t=>{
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
  const data=await page.evaluate('(()=>{const c=document.createElement("canvas");c.width=600;c.height=200;const x=c.getContext("2d");x.fillStyle="white";x.fillRect(0,0,600,200);x.fillStyle="black";x.font="bold 42px Arial";x.fillText("SAMPLE TRAY",30,70);x.fillText("SIZE 250 ML",30,140);return c.toDataURL("image/jpeg",0.95).split(",")[1]})()');
  const pdf=scanPdf(Buffer.from(data,"base64")),hash=createHash("sha256").update(pdf).digest("hex");
  await page.evaluate('(()=>{const d=new DataTransfer();d.items.add(new File(['+JSON.stringify(pdf)+'],"scan.pdf",{type:"application/pdf"}));const i=document.querySelector("dialog input[type=file]");i.files=d.files;i.dispatchEvent(new Event("change",{bubbles:true}))})()');
  await page.click(button("Inspect PDF locally"));
  await waitFor(()=>page.evaluate("document.querySelector('.local-pdf-inspection').innerText.includes('No embedded text found')"),"no PDF embedded text");
  await page.click(button("Run local OCR on this page"));
  const result=el('textarea[aria-label="Recognized page text"]');
  const end=Date.now()+65000;
  while(Date.now()<end&&!await page.visible(result)){
   const issue=await page.evaluate("document.querySelector('.local-pdf-inspection [role=alert]')?.textContent||''");
   if(issue)throw Error(issue);
   await new Promise(r=>setTimeout(r,250));
  }
  assert.equal(await page.visible(result),true,"local OCR completed");
  const text=(await page.evaluate(result+".value")).toUpperCase().replace(/\s+/g," ");
  assert.match(text,/SAMPLE TRAY/);assert.match(text,/250 ML/);
  assert.equal(await page.evaluate("document.querySelector('[aria-label=\"Local OCR result\"]').textContent.includes("+JSON.stringify(hash)+")"),true);
  assert.equal(JSON.stringify(app.rows.get(owner.id).document),before);
  assert.equal(await page.evaluate("document.documentElement.scrollWidth<=innerWidth"),true);
  assert.deepEqual(page.outside,[]);assert.deepEqual(page.errors,[]);
 }finally{await page.close()}
});
