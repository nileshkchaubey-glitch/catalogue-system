import { useEffect,useRef,useState } from "react";
import { PdfBatchReview } from "./PdfBatchReview";
import {formatPdfTextEvidence} from "../../../shared/pdf-text-evidence.mjs";
import type {PdfTextPage} from "../../../shared/pdf-text-evidence.mjs";
import type { ExtractionProposalV1 } from "./extraction-contract";
type Reader=Awaited<ReturnType<typeof import("./local-pdf-reader")["openLocalPdf"]>>;
export function LocalPdfInspection({source,kind,categories,onProposal,disabled,hasProposal}:{source:Blob;kind:ExtractionProposalV1["source"]["kind"];categories:string[];onProposal:(p:ExtractionProposalV1)=>void;disabled:boolean;hasProposal:boolean}){
 const [pages,setPages]=useState(0),[page,setPage]=useState(1),[busy,setBusy]=useState(false),[issue,setIssue]=useState(""),[content,setContent]=useState<{text:string;limited:boolean}|null>(null);
 const [opened,setOpened]=useState(false);
 const [batch,setBatch]=useState<ReturnType<typeof formatPdfTextEvidence>|null>(null),[progress,setProgress]=useState(0),[copyNotice,setCopyNotice]=useState("");
 const [readingAll,setReadingAll]=useState(false);
 const canvas=useRef<HTMLCanvasElement>(null),reader=useRef<Reader|null>(null),generation=useRef(0);
 useEffect(()=>()=>{generation.current++;const old=reader.current;reader.current=null;if(old)void old.close().catch(()=>{})},[]);
 async function close(){
  generation.current++;const old=reader.current;reader.current=null;
  setOpened(false);setPages(0);setPage(1);setContent(null);setIssue("");setBusy(false);setBatch(null);setProgress(0);setCopyNotice("");setReadingAll(false);
  if(old)await old.close().catch(()=>{});
 }
 async function open(){
  if(busy)return;
  const id=++generation.current;setBusy(true);setIssue("");setOpened(true);setContent(null);
  let created:Reader|null=null;
  try{
   const mod=await import("./local-pdf-reader");created=await mod.openLocalPdf(source);
   if(id!==generation.current){await created.close();return}
   reader.current=created;setPages(created.pages);setPage(1);
   if(!canvas.current)throw Error("Preview unavailable.");
   const result=await created.read(1,canvas.current);if(id===generation.current)setContent(result);
  }catch(error){
   if(created){if(reader.current===created)reader.current=null;await created.close().catch(()=>{})}
   if(id===generation.current){setPages(0);setIssue("PDF could not be inspected locally. "+(error instanceof Error?error.message:"Use manual evidence review."))}
  }finally{if(id===generation.current)setBusy(false)}
 }
 async function show(number:number){
  if(busy||!reader.current||!canvas.current)return;
  const id=++generation.current;setBusy(true);setIssue("");setContent(null);setPage(number);
  try{const result=await reader.current.read(number,canvas.current);if(id===generation.current)setContent(result)}
  catch{if(id===generation.current)setIssue("This page could not be read. Check the original PDF manually.")}
  finally{if(id===generation.current)setBusy(false)}
 }
 async function readAll(){
  if(busy||disabled||!reader.current)return;
  const active=reader.current,id=++generation.current,count=active.pages;
  setBusy(true);setReadingAll(true);setProgress(0);setBatch(null);setCopyNotice("");setIssue("");
  const scratch=document.createElement("canvas"),results:PdfTextPage[]=[];
  try{
   const digest=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",await source.arrayBuffer())),b=>b.toString(16).padStart(2,"0")).join("");
   for(let n=1;n<=count;n++){
    if(id!==generation.current)return;
    try{const result=await active.read(n,scratch);results.push({page:n,...result,unreadable:false})}
    catch{results.push({page:n,text:"",limited:false,unreadable:true})}
    if(id!==generation.current)return;
    setProgress(n);
   }
   const result=formatPdfTextEvidence(digest,count,results);
   if(id===generation.current)setBatch(result);
  }catch{if(id===generation.current)setIssue("Could not collect local page text. Use manual evidence review.")}
  finally{scratch.width=0;scratch.height=0;if(id===generation.current){setBusy(false);setReadingAll(false)}}
 }
 async function copyAll(){
  if(!batch||busy||disabled)return;
  try{await navigator.clipboard.writeText(batch.text);setCopyNotice("Page text copied locally. Share only with an approved service if you choose.")}
  catch{setCopyNotice("Select and copy the page text manually.")}
 }
 return <section className="local-pdf-inspection" aria-label="Local PDF inspection">
  <button type="button" className="secondary" disabled={busy&&!readingAll} onClick={()=>opened?void close():void open()}>{opened?"Close PDF inspection":"Inspect PDF locally"}</button>
  {opened&&<>
   <small>Local preview and embedded text only. No OCR, AI request, upload or automatic product creation. Compare with the original PDF.</small>
   {busy&&<p role="status">{readingAll?"Reading all PDF pages locally: "+progress+" of "+pages:"Reading PDF locally..."}</p>}
   {issue&&<p role="alert">{issue}</p>}
   {pages>0&&<div className="pdf-page-controls"><button type="button" disabled={busy||page===1} onClick={()=>void show(page-1)}>Previous page</button><strong>Page {page} of {pages}</strong><button type="button" disabled={busy||page===pages} onClick={()=>void show(page+1)}>Next page</button></div>}
   <canvas ref={canvas} aria-label="PDF page preview" hidden={!content}/>
   {content&&<><label>Page {page} extracted text<textarea aria-label="PDF page text" rows={5} value={content.text} readOnly/></label>
    {!content.text&&<p>No embedded text found. This may be a scanned page; check the image and use manual review.</p>}
    {content.limited&&<p role="alert">Text preview is limited to 12,000 characters. Check the complete original page.</p>}
   </>}
   {pages>0&&<section className="fields" aria-label="All-page local text">
    <button type="button" className="secondary" disabled={busy||disabled} onClick={()=>void readAll()}>Read all PDF page text</button>
    {batch&&<><label>All-page extracted text<textarea aria-label="All-page extracted text" rows={7} value={batch.text} readOnly onFocus={e=>e.target.select()}/></label>
     {batch.warnings.length>0&&<p role="alert">{batch.warnings.map(w=>"Page "+w.page+": "+w.status.toLowerCase()).join("; ")}. Inspect these pages manually; scanned pages need OCR.</p>}
     <button type="button" className="secondary" disabled={busy||disabled} onClick={()=>void copyAll()}>Copy all page text</button>
     {copyNotice&&<p role="status">{copyNotice}</p>}
    </>}
   </section>}
   {pages>0&&<PdfBatchReview source={source} pages={pages} kind={kind} categories={categories} onProposal={onProposal} disabled={busy||disabled} hasProposal={hasProposal}/>}
  </>}
 </section>;
}
