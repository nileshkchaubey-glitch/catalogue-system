import {useMemo,useState} from "react";
import type {Workspace} from "../../model";
import {createAIContext,maxContextFamilies,maxContextVariants} from "./ai-exchange-context";
import {createAIInstructions} from "./ai-exchange-instructions";

export function AIContextExport({workspace,revision,busy}:{workspace:Workspace;revision:string;busy:boolean}){
 const [search,setSearch]=useState(""),[category,setCategory]=useState(""),[selected,setSelected]=useState<string[]>([]);
 const [limit,setLimit]=useState(30);
 const [prepared,setPrepared]=useState<{revision:string;selection:string;json:string}|null>(null),[notice,setNotice]=useState(""),[issue,setIssue]=useState("");
 const chosen=useMemo(()=>new Set(selected),[selected]);
 const matches=useMemo(()=>workspace.families.filter(f=>(!category||f.category===category)&&[f.name,f.category,...f.variants.flatMap(v=>[v.brand??"",v.variant])].join(" ").toLowerCase().includes(search.trim().toLowerCase())),[workspace.families,category,search]);
 const matchingSelection=[...new Set([...selected,...matches.map(f=>f.id)])];
 const current=prepared?.revision===revision&&prepared.selection===JSON.stringify(selected)?prepared:null;
 const variantCount=workspace.families.reduce((count,f)=>count+(chosen.has(f.id)?f.variants.length:0),0);
 function change(ids:string[]){setSelected(ids);setPrepared(null);setNotice("");setIssue("");}
 function prepare(){
  setIssue("");setNotice("");setPrepared(null);
  try{setPrepared({revision,selection:JSON.stringify(selected),json:JSON.stringify(createAIContext(workspace,revision,selected),null,2)})}
  catch(error){setIssue(error instanceof Error?error.message:"Could not prepare context.")}
 }
 async function copy(instructions=false){
  if(!current)return;
  try{await navigator.clipboard.writeText(instructions?createAIInstructions(current.json):current.json);setNotice(instructions?"AI instructions and reviewed context copied. Open ChatGPT and attach your supplier source.":"Context copied. Share only the data you are authorized to share.")}
  catch{setNotice(instructions?"Clipboard unavailable. Open Review or manually copy AI instructions and select the text.":"Clipboard unavailable. Select the preview text and copy manually.")}
 }
 function download(){
  if(!current)return;
  const url=URL.createObjectURL(new Blob([current.json],{type:"application/json"}));
  const a=document.createElement("a");a.href=url;a.download="catalogue-ai-context.json";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  setNotice("Local context download requested.");
 }
 return <section className="ai-context-export fields" aria-label="AI Exchange context">
  <h4>Prepare a sanitized context</h4>
  <p>Choose products to include. With none selected, only taxonomy and collection names are included. No customer records, private prices, notes, SKU values or image URLs are exported. Review the JSON before sharing it with ChatGPT.</p>
  <label>Find products for context<input value={search} onChange={e=>{setSearch(e.target.value);setLimit(30)}} placeholder="Search product, brand or size"/></label>
  <label>Context category<select value={category} onChange={e=>{setCategory(e.target.value);setLimit(30)}}><option value="">All categories</option>{Object.values(workspace.departments).flat().map(name=><option key={name}>{name}</option>)}</select></label>
  <div className="top-actions"><small>{selected.length} of {maxContextFamilies} products selected · {variantCount} of {maxContextVariants} variants</small><button className="secondary" type="button" disabled={!matches.length||matchingSelection.length>maxContextFamilies||busy} onClick={()=>change(matchingSelection)}>Select matching products</button><button className="secondary" type="button" disabled={!selected.length||busy} onClick={()=>change([])}>Clear selection</button></div>
  {matchingSelection.length>maxContextFamilies&&<small>Refine your search or clear the current selection before selecting all matches. No products will be silently omitted.</small>}
  {variantCount>maxContextVariants&&<small role="status">Reduce the selection before preparing context. The variant limit is 2,000.</small>}
  <div className="ai-context-selection">{matches.slice(0,limit).map(f=><label key={f.id} className="check"><input type="checkbox" disabled={busy||(!chosen.has(f.id)&&selected.length>=maxContextFamilies)} checked={chosen.has(f.id)} onChange={e=>change(e.target.checked?[...selected,f.id]:selected.filter(id=>id!==f.id))}/>{f.name} · {f.category} · {f.variants.length} sizes</label>)}</div>
  {!matches.length&&<p>No matching products.</p>}{matches.length>limit&&<button className="secondary" type="button" onClick={()=>setLimit(n=>n+30)}>Show more matching products</button>}
  <button className="secondary" type="button" disabled={busy||!revision||variantCount>maxContextVariants} onClick={prepare}>Preview context</button>
  {issue&&<p role="alert">{issue}</p>}
  {prepared&&!current&&<p role="status">Workspace changed. Prepare a fresh context before sharing.</p>}
  {current&&<><label>Sanitized JSON<textarea readOnly rows={8} aria-label="Sanitized context JSON" value={current.json} onFocus={e=>e.target.select()}/></label>
   <div className="card-actions"><button className="primary" type="button" onClick={()=>void copy(true)} disabled={busy}>Copy AI instructions</button><a className="secondary" href="https://chatgpt.com/" target="_blank" rel="noopener noreferrer">Open ChatGPT</a><button className="secondary" type="button" onClick={()=>void copy()} disabled={busy}>Copy context</button><button className="secondary" type="button" onClick={download} disabled={busy}>Download context</button></div>
   <details className="fold"><summary>Review or manually copy AI instructions</summary><label>AI instructions and sanitized context<textarea readOnly rows={7} aria-label="AI instructions and sanitized context" value={createAIInstructions(current.json)} onFocus={e=>e.target.select()}/></label></details>
   <small>Copy AI instructions, open ChatGPT, and attach your supplier PDF, website or spreadsheet. Paste the returned JSON into Structured proposals below. Review each change before applying. Use the TSV prompt for simpler new-draft entry.</small></>}
  {notice&&<p role="status">{notice}</p>}
 </section>;
}
