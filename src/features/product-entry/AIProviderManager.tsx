import {useEffect,useState} from "react";
type Profile={id:string;provider:string;label:string;model:string;configured:boolean;available:boolean;dataPolicy:string};
type Usage={daily:number;monthly:number;period:string;providers:{provider:string;requests:number;inputTokens:number|null;outputTokens:number|null;estimatedUsd:number|null}[]};
type Status={profiles:Profile[];quotaConfigured:boolean;automaticExtraction:boolean;usage:Usage|null};
export function AIProviderManager({profileId,compact=false}:{profileId:string;compact?:boolean}){
 const [status,setStatus]=useState<Status|null>(null),[issue,setIssue]=useState(""),[refresh,setRefresh]=useState(0);
 const key="xl.catalogue.ai.preference.v1."+profileId;
 const [selected,setSelected]=useState(()=>{try{return localStorage.getItem(key)||""}catch{return ""}});
 useEffect(()=>{
  const controller=new AbortController();
  setStatus(null);setIssue("");
  void fetch("/api/ai/providers",{headers:{"X-Owner-Profile":profileId},cache:"no-store",signal:controller.signal}).then(async r=>{
   if(!r.ok)throw Error("Provider status unavailable.");
   const result=await r.json() as Status;
   if(!Array.isArray(result.profiles)||result.automaticExtraction!==false)throw Error("Provider status unavailable.");
   setStatus(result);
  }).catch(()=>{if(!controller.signal.aborted)setIssue("Provider status unavailable. Manual evidence review remains available.")});
  return ()=>controller.abort();
 },[profileId,refresh]);
 const preferred=status?.profiles.find(p=>p.id===selected);
 function choose(id:string){
  setSelected(id);try{localStorage.setItem(key,id)}catch{/* Preference is session-only if storage is unavailable. */}
 }
 return <section className="ai-provider-manager fields" aria-label="AI Provider Manager">
  <header><div><h3>AI Provider Manager</h3><p className="muted">Choose a preferred provider for future extraction. This preference does not enable API requests.</p></div><button type="button" className="secondary" onClick={()=>setRefresh(n=>n+1)}>Refresh status</button></header>
  <p role="status" className="ai-provider-safety">Automatic extraction is disabled until provider credentials, free allowance, data policy and quota enforcement are verified.</p>
  {issue&&<p role="alert">{issue}</p>}
  {!status&&!issue&&<p role="status">Checking provider status…</p>}
  {status&&<>
   <label>Preferred AI provider<select aria-label="Preferred AI provider" value={preferred?.id??""} onChange={e=>choose(e.target.value)}><option value="">Manual evidence review</option>{status.profiles.map(p=><option key={p.id} value={p.id}>{p.label} — {p.model}</option>)}</select></label>
   {!compact&&<div className="ai-provider-grid">{status.profiles.map(p=><article key={p.id} className="ai-provider-card"><b>{p.label}</b><span>{p.model}</span><small>{p.configured?"Credential binding present — verification pending":"Runtime credentials not configured"}</small><small>{p.dataPolicy==="synthetic-only"?"Synthetic sources only":"Owner-approved source policy required"}</small><span data-tone="pending">Not enabled</span></article>)}</div>}
   <p className="muted">{status.quotaConfigured?"Quota binding present.":"Persistent quota binding not configured."} No paid fallback or automatic retries.</p>
   {status.usage&&<div className="ai-provider-usage"><b>Recorded request reservations ({status.usage.period})</b><span>{status.usage.daily} today · {status.usage.monthly} this month</span>{status.usage.providers.map(p=><small key={p.provider}>{p.provider}: {p.requests} requests · {p.estimatedUsd===null?"Cost unavailable":"Estimated USD "+p.estimatedUsd.toFixed(5)}</small>)}</div>}
  </>}
  {!compact&&<p className="muted">API keys must be configured as server secrets, never pasted into the catalogue or stored in this browser. Free-tier data policies differ between providers.</p>}
 </section>;
}
