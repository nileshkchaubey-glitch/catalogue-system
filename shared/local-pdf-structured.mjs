import {mergePdfPageResults,pdfBatchSource} from "./pdf-page-proposals.mjs";
import { sellingUnits } from "./units.mjs";

// Only explicit labeled blocks; unsupported layout, missing coverage, or a
// conflicting field stops the whole proposal. No inferred category or price.
export function parseLocalPdfProducts(source,pages,categories){
 const expected=pdfBatchSource(source?.sha256,source?.kind,source?.pageCount);
 const fail=(page)=>{throw Error("Page "+page+": unsupported or incomplete local product layout. Use manual evidence review.")};
 if(!Array.isArray(pages)||pages.length!==expected.pageCount||!Array.isArray(categories)||categories.some(x=>typeof x!=="string"))throw Error("Complete local page evidence is required.");
 const seen=new Set(),results=[];
 const units = sellingUnits;
 const fields={"size":"size","unit":"unit","category":"category","purchase price":"purchase","selling price":"selling"};
 const missing=()=>({value:null,locator:null});
 for(const p of pages){
  if(!p||!Number.isInteger(p.page)||p.page<1||p.page>expected.pageCount||seen.has(p.page))throw Error("Invalid local page coverage.");
  seen.add(p.page);
  if(p.limited||p.unreadable||typeof p.text!=="string"||!p.text.trim()||p.text.length>12000)fail(p.page);
  const products=[];let current=null,used=new Set();
  const finish=()=>{
   if(!current)return;
   if(current.name.value===null||!current.variants.length)fail(p.page);
   products.push(current);
  };
  const lines=p.text.split(/\r?\n/);
  for(let i=0;i<lines.length;i++){
   const line=lines[i].trim();if(!line)continue;
   const match=/^(product(?: name)?|size|unit|category|purchase price|selling price)\s*:\s*(.+)$/i.exec(line);
   if(!match)fail(p.page);
   const label=match[1].toLowerCase(),value=match[2].trim();
   if(!value||value.length>100||/[\u0000-\u001f\u007f]/.test(value)||/\b(?:product(?: name)?|size|unit|category|purchase price|selling price)\s*:/i.test(value))fail(p.page);
   const locator="Line "+(i+1)+" ("+label+(p.ocr?", OCR candidate":"")+")";
   if(label==="product"||label==="product name"){
    finish();used=new Set();
    current={name:{value,locator},category:missing(),variants:[{size:missing(),unit:missing(),purchase:missing(),selling:missing()}]};continue;
   }
   if(!current||used.has(label)||!Object.hasOwn(fields,label))fail(p.page);
   used.add(label);
   const key=fields[label];
   let normalized=value;
   if(key==="unit"){normalized=units.find(u=>u.toLowerCase()===value.toLowerCase());if(!normalized)fail(p.page)}
   if(key==="category"){const matches=categories.filter(c=>c.toLowerCase()===value.toLowerCase());if(matches.length!==1)fail(p.page);normalized=matches[0]}
   if(key==="purchase"||key==="selling"){if(!/^\d{1,12}(?:\.\d{1,2})?$/.test(value)||Number(value)<=0)fail(p.page)}
   if(key==="category")current.category={value:normalized,locator};else current.variants[0][key]={value:normalized,locator};
  }
  finish();if(!products.length)fail(p.page);
  results.push({page:p.page,status:"products",products});
 }
 return mergePdfPageResults(expected,{schemaVersion:1,source:expected,pages:results});
}
