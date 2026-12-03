import {useEffect,useRef,useState} from "react";
import {pdfBatchSource,pdfBatchPrompt,mergePdfPageResults} from "../../../shared/pdf-page-proposals.mjs";
import type {PdfBatchSource} from "../../../shared/pdf-page-proposals.mjs";
import type {ExtractionProposalV1} from "./extraction-contract";
export function PdfBatchReview({source,pages,kind,categories,onProposal,disabled,hasProposal}:{source:Blob;pages:number;kind:ExtractionProposalV1["source"]["kind"];categories:string[];onProposal:(p:ExtractionProposalV1)=>void;disabled:boolean;hasProposal:boolean}){
 const [identity,setIdentity]=useState<PdfBatchSource|null>(null),[prompt,setPrompt]=useState(""),[raw,setRaw]=useState(""),[issue,setIssue]=useState(""),[notice,setNotice]=useState(""),[busy,setBusy]=useState(false);
 const [replace,setReplace]=useState(false);
 const generation=useRef(0),current=useRef({source,pages,kind});
 current.current={source,pages,kind};
 useEffect(()=>{generation.current++;setIdentity(null);setPrompt("");setRaw("");setIssue("");setNotice("");setReplace(false);setBusy(false);return()=>{generation.current++}},[source,pages,kind]);
 async function prepare(){
  const id=++generation.current;setBusy(true);setIssue("");setNotice("");setIdentity(null);setPrompt("");setRaw("");setReplace(false);
  try{
   const digest=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",await source.arrayBuffer())),b=>b.toString(16).padStart(2,"0")).join("");
   if(id!==generation.current||source!==current.current.source||pages!==current.current.pages||kind!==current.current.kind)return;
   const expected=pdfBatchSource(digest,kind,pages);
   setPrompt(pdfBatchPrompt(expected,categories));setIdentity(expected);
  }catch(error){if(id===generation.current)setIssue(error instanceof Error?error.message:"Unable to prepare the PDF batch.")}
  finally{if(id===generation.current)setBusy(false)}
 }
 function combine(){
  setIssue("");setNotice("");
  try{
   if(!identity||identity.kind!==kind||identity.pageCount!==pages||raw.length>240000)throw Error("Prepare a matching batch and use JSON up to 240 KB.");
   if(hasProposal&&!replace)throw Error("Confirm replacement of the existing proposal text.");
   const proposal=mergePdfPageResults(identity,JSON.parse(raw));
   if(JSON.stringify(proposal,null,2).length>240000)throw Error("Combined proposal is too large. Review a smaller source.");
   onProposal(proposal);setReplace(false);
   setNotice("Combined "+pages+" page results. Review page coverage and import the proposal below. Nothing has been saved.");
  }catch(error){setIssue(error instanceof SyntaxError?"Enter valid page-results JSON.":error instanceof Error?error.message:"Unable to combine page results.")}
 }
 async function copy(){
  try{await navigator.clipboard.writeText(prompt);setNotice("Prompt copied. Choose whether to attach the original PDF in your AI service.")}
  catch{setNotice("Select and copy the prompt manually.")}
 }
 return <section className="pdf-batch-review fields" aria-label="Multi-page evidence review">
  <h4>Multi-page evidence review</h4>
  <p>Optional manual AI handoff. Account for every page in one combined proposal. Page status and field evidence are AI claims; check them against the original PDF.</p>
  <button type="button" className="secondary" disabled={busy||disabled} onClick={()=>void prepare()}>Prepare all-page prompt</button>
  {prompt&&identity&&<>
   <label>All-page prompt<textarea aria-label="All-page prompt" value={prompt} readOnly rows={5} onFocus={e=>e.target.select()}/></label>
   <button type="button" className="secondary" disabled={disabled} onClick={()=>void copy()}>Copy all-page prompt</button>
   <label>Page results JSON<textarea aria-label="Page results JSON" value={raw} rows={5} maxLength={240000} disabled={disabled} onChange={e=>{setRaw(e.target.value);setReplace(false);setIssue("");setNotice("")}}/></label>
   {hasProposal&&<label className="check"><input type="checkbox" checked={replace} disabled={disabled} onChange={e=>setReplace(e.target.checked)}/>Replace existing proposal text below</label>}
   <button type="button" className="secondary" disabled={disabled||!raw.trim()||(hasProposal&&!replace)} onClick={combine}>Combine page results</button>
   <small>No API calls. Do not share confidential files with an unapproved provider. Products from different pages remain separate for duplicate review.</small>
  </>}
  {issue&&<p role="alert">{issue}</p>}{notice&&<p role="status">{notice}</p>}
 </section>;
}
