import {useEffect,useState,useRef} from "react";
import type {ExtractionProposalV1} from "./extraction-contract";
import {validExtractionProposal} from "../../../shared/extraction-proposal.mjs";
type Profile={id:string;provider:string;label:string;model:string;configured:boolean;available:boolean;dataPolicy:string};
type Usage={daily:number;monthly:number;period:string;providers:{provider:string;requests:number;inputTokens:number|null;outputTokens:number|null;estimatedUsd:number|null}[]};
type Status={profiles:Profile[];quotaConfigured:boolean;automaticExtraction:boolean;usage:Usage|null};
type PilotProps={source:Blob|null;kind:ExtractionProposalV1["source"]["kind"];busy:boolean;setBusy:(busy:boolean)=>void;onProposal:(proposal:ExtractionProposalV1)=>void};
export function AIProviderManager({profileId,compact=false,pilot}:{profileId:string;compact?:boolean;pilot?:PilotProps}){
 const [status,setStatus]=useState<Status|null>(null),[issue,setIssue]=useState(""),[refresh,setRefresh]=useState(0);
 const [consent,setConsent]=useState(false),[sending,setSending]=useState(false),[notice,setNotice]=useState("");
 const pending=useRef<AbortController|null>(null);
 const key="xl.catalogue.ai.preference.v1."+profileId;
 const [selected,setSelected]=useState(()=>{try{return localStorage.getItem(key)||""}catch{return ""}});
 useEffect(()=>{
  const controller=new AbortController();
  setStatus(null);setIssue("");
  void fetch("/api/ai/providers",{headers:{"X-Owner-Profile":profileId},cache:"no-store",signal:controller.signal}).then(async r=>{
   if(!r.ok)throw Error("Provider status unavailable.");
   const result=await r.json() as Status;
   if(!Array.isArray(result.profiles)||typeof result.automaticExtraction!=="boolean")throw Error("Provider status unavailable.");
   setStatus(result);
  }).catch(()=>{if(!controller.signal.aborted)setIssue("Provider status unavailable. Manual evidence review remains available.")});
  return ()=>controller.abort();
 },[profileId,refresh]);
 useEffect(()=>{setConsent(false);setNotice("")},[pilot?.source,pilot?.kind,selected,profileId]);
 useEffect(()=>()=>pending.current?.abort(),[]);
 const preferred=status?.profiles.find(p=>p.id===selected);
 const canSend=!!pilot?.source&&pilot.source.size>0&&pilot.source.size<=1048576&&["image/png","image/jpeg"].includes(pilot.source.type)&&!!preferred?.available;
 function choose(id:string){
  setSelected(id);setConsent(false);try{localStorage.setItem(key,id)}catch{/* Preference is session-only if storage is unavailable. */}
 }
 async function extract(){
  if(!pilot||!pilot.source||!preferred||!canSend||!consent||pilot.busy||sending||pending.current)return;
  const controller=new AbortController();pending.current=controller;
  setSending(true);pilot.setBusy(true);setIssue("");setNotice("");setConsent(false);
  try{
   const bytes=new Uint8Array(await pilot.source.arrayBuffer());
   let binary="";for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));
   const r=await fetch("/api/ai/extract",{method:"POST",headers:{"Content-Type":"application/json","X-Owner-Profile":profileId},
    body:JSON.stringify({profileId:preferred.id,requestId:crypto.randomUUID(),consent:true,image:btoa(binary),format:pilot.source.type==="image/png"?"png":"jpeg",kind:pilot.kind}),cache:"no-store",signal:controller.signal});
   if(!r.ok)throw Error("Extraction unavailable. Check approved source and credits; no automatic retry.");
   const result=await r.json();
   if(!validExtractionProposal(result.proposal)||result.proposal.source.kind!==pilot.kind)throw Error("Invalid extraction proposal.");
   const hash=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),v=>v.toString(16).padStart(2,"0")).join("");
   if(result.proposal.source.sha256!==hash)throw Error("The proposal does not match the source.");
   pilot.onProposal(result.proposal);
   setNotice("Proposal prepared. Review the source and import the proposal before approving drafts.");
  }catch{if(!controller.signal.aborted)setIssue("Extraction unavailable. Check the approved source, credits and quota. Manual evidence review remains available. No automatic retry.")}
  finally{pending.current=null;setSending(false);pilot.setBusy(false)}
 }
 return <section className="ai-provider-manager fields" aria-label="AI Provider Manager">
  <header><div><h3>AI Provider Manager</h3><p className="muted">Choose a preferred provider. This preference alone does not send an API request.</p></div><button type="button" className="secondary" disabled={sending} onClick={()=>setRefresh(n=>n+1)}>Refresh status</button></header>
  <p role="status" className="ai-provider-safety">{status?.automaticExtraction?"Synthetic-image pilot only. AWS allowance and usage limits are checked on each request. No real supplier files.":"Automatic extraction is disabled until provider credentials, free allowance, data policy and quota enforcement are verified."}</p>
  {issue&&<p role="alert">{issue}</p>}
  {!status&&!issue&&<p role="status">Checking provider status.</p>}
  {status&&<>
   <label>Preferred AI provider<select aria-label="Preferred AI provider" disabled={sending||pilot?.busy} value={preferred?.id??""} onChange={e=>choose(e.target.value)}><option value="">Manual evidence review</option>{status.profiles.map(p=><option key={p.id} value={p.id}>{p.label} - {p.model}</option>)}</select></label>
   {!compact&&<div className="ai-provider-grid">{status.profiles.map(p=><article key={p.id} className="ai-provider-card"><b>{p.label}</b><span>{p.model}</span><small>{p.configured?"Credential binding present - verification pending":"Runtime credentials not configured"}</small><small>{p.dataPolicy==="synthetic-only"?"Synthetic sources only":"Owner-approved source policy required"}</small><span data-tone="pending">{p.available?"Pilot configured; allowance checked on request":"Not enabled"}</span></article>)}</div>}
   {pilot&&preferred?.available&&<div className="fields">
    <p>Use only a pre-approved synthetic PNG/JPEG up to 1 MiB. Actual supplier documents and private prices are not permitted in this pilot.</p>
    <label className="check"><input type="checkbox" checked={consent} disabled={!canSend||sending||pilot.busy} onChange={e=>setConsent(e.target.checked)}/>I approve sending this synthetic image to AWS Bedrock for one extraction request.</label>
    <button type="button" className="primary" disabled={!canSend||!consent||sending||pilot.busy} onClick={()=>void extract()}>{sending?"Extracting...":"Extract with AWS AI"}</button>
   </div>}
   {notice&&<p role="status">{notice}</p>}
   <p className="muted">{status.quotaConfigured?"Quota binding present.":"Persistent quota binding not configured."} No paid fallback or automatic retries.</p>
   {status.usage&&<div className="ai-provider-usage"><b>Recorded request reservations ({status.usage.period})</b><span>{status.usage.daily} today · {status.usage.monthly} this month</span>{status.usage.providers.map(p=><small key={p.provider}>{p.provider}: {p.requests} requests · {p.estimatedUsd===null?"Cost unavailable":"Estimated USD "+p.estimatedUsd.toFixed(5)}</small>)}</div>}
  </>}
  {!compact&&<p className="muted">API keys must be configured as server secrets, never pasted into the catalogue or stored in this browser. Free-tier data policies differ between providers.</p>}
 </section>;
}
