import {useMemo,useState,useRef} from "react";
import type {Workspace} from "./model";
import {buyingListRows,maxBuyingListItems,saveBuyingList,selectedCataloguePreview} from "../shared/customer-buying-list.mjs";
import {isCustomerArchived} from "../shared/customer-archive.mjs";
import {customerProductHistory} from "./customer-product-history";
import {confirmAction} from "./confirm";

export function CustomerBuyingList({workspace,customerId,save,close,onPrepare}:{workspace:Workspace;customerId:string;save:(next:Workspace,message:string)=>Promise<void|boolean>;close:()=>void;onPrepare?:()=>void}){
 const customer=workspace.customers.find(c=>c.id===customerId);
 const [initial,setInitial]=useState(()=>customer?.buyingVariantIds??[]);
 const [ids,setIds]=useState<string[]>(()=>[...initial]);
 const [query,setQuery]=useState(""),[category,setCategory]=useState(""),[selectedOnly,setSelectedOnly]=useState(false),[limit,setLimit]=useState(30);
 const [readyOnly,setReadyOnly]=useState(false);
 const [preview,setPreview]=useState(false),[busy,setBusy]=useState(false),[issue,setIssue]=useState(""),[notice,setNotice]=useState("");
 const lock=useRef(false);
 const rows=useMemo(()=>buyingListRows(workspace),[workspace]);
 const byId=useMemo(()=>new Map(rows.map(row=>[row.id,row])),[rows]);
 const chosen=useMemo(()=>new Set(ids),[ids]);
 const suggested=useMemo(()=>customerProductHistory(workspace,customerId).filter(row=>byId.has(row.variantId)),[workspace,customerId,byId]);
 const unavailable=ids.filter(id=>!byId.has(id));
 const searchIndex = useMemo(() => rows.map(row => ({
   row, text: [row.name,row.category,row.brand,row.size,row.unit,row.sku].join(" ").toLowerCase(),
 })), [rows]);
 const filtered = useMemo(() => {
   const tokens = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
   return searchIndex.filter(({row,text}) => (!category || row.category === category) &&
     (!selectedOnly || chosen.has(row.id)) && (!readyOnly || row.ready) &&
     tokens.every(token => text.includes(token))).map(({row}) => row);
 }, [searchIndex, query, category, selectedOnly, readyOnly, chosen]);
 const readyMatches = filtered.filter(row => row.ready && !chosen.has(row.id));
 const dirty=JSON.stringify(ids)!==JSON.stringify(initial);
 const archived=!customer||isCustomerArchived(customer);
 const projection=useMemo(()=>selectedCataloguePreview(workspace,ids),[workspace,ids]);
 function toggle(id:string,checked:boolean){
  setIds(old => {
   if (!checked) return old.filter(value => value !== id);
   return old.includes(id) || old.length >= maxBuyingListItems ? old : [...old, id];
  });
  setPreview(false);setIssue("");setNotice("");
 }
 function addReadyMatches() {
  if (busy || archived || ids.length + readyMatches.length > maxBuyingListItems) return;
  setIds(old => {
   const next = [...new Set([...old, ...readyMatches.map(row => row.id)])];
   return next.length <= maxBuyingListItems ? next : old;
  });
  setPreview(false);setIssue("");setNotice("");
 }
 async function persist(){
  if(lock.current||archived||!dirty)return;
  lock.current=true;setBusy(true);setIssue("");setNotice("");
  try{
   if(!await confirmAction("Save "+ids.length+" selected variants to this customer's private buying list?"))return;
   if(await save(saveBuyingList(workspace,customerId,ids),"Customer buying list saved.")!==false){setInitial([...ids]);setNotice("Buying list saved.");}
  }catch(e){setIssue(e instanceof Error?e.message:"Could not save the list.");}
  finally{lock.current=false;setBusy(false);}
 }
 return <section className="fields" aria-label="Customer buying list" data-dirty={dirty} data-working={busy}>
  <h3>{customer?.name??"Customer unavailable"}</h3>
  <p>Save exact product variants this customer is interested in. This is a manually maintained preference list, not purchase evidence. Master products and rates stay unchanged.</p>
  {archived&&<p>Archived customers have read-only lists. Restore the customer before editing.</p>}
  <div className="top-actions"><strong aria-live="polite">{ids.length} selected / {maxBuyingListItems}</strong><small>{projection.items.length} Ready · {projection.blocked.length} unavailable or Draft</small></div>
  {suggested.length>0&&<details className="fold"><summary>Previously quoted suggestions ({suggested.length})</summary>
   <small>Quoted does not mean purchased. Select only the variants you want to keep.</small>
   {suggested.slice(0,30).map(row=><label className="check" key={row.variantId}><input type="checkbox" checked={chosen.has(row.variantId)} disabled={busy||archived||(!chosen.has(row.variantId)&&ids.length>=maxBuyingListItems)} onChange={e=>toggle(row.variantId,e.target.checked)}/>{[row.name,row.brand,row.variant,row.unit].filter(Boolean).join(" / ")}</label>)}
   {suggested.length>30&&<small>Search the product library below for additional previously quoted variants.</small>}
  </details>}
  <label>Search products<input data-dialog-focus value={query} onChange={e=>{setQuery(e.target.value);setLimit(30)}} placeholder="Name, brand, size or SKU"/></label>
  <label>Category<select value={category} onChange={e=>{setCategory(e.target.value);setLimit(30)}}><option value="">All categories</option>{Object.values(workspace.departments).flat().map(name=><option key={name}>{name}</option>)}</select></label>
  <label className="check"><input type="checkbox" checked={selectedOnly} onChange={e=>{setSelectedOnly(e.target.checked);setLimit(30)}}/>Show selected only</label>
  <label className="check"><input type="checkbox" checked={readyOnly} onChange={e=>{setReadyOnly(e.target.checked);setLimit(30)}}/>Ready variants only</label>
  <div className="top-actions">
   <small aria-live="polite">{filtered.length} matching variants</small>
   <button type="button" className="secondary" disabled={busy||archived||!readyMatches.length||ids.length+readyMatches.length>maxBuyingListItems}
     onClick={addReadyMatches}>{readyMatches.length === 1 ? "Add 1 Ready variant" : "Add " + readyMatches.length + " Ready variants"}</button>
  </div>
  {ids.length + readyMatches.length > maxBuyingListItems && <small>Narrow your search to add Ready matches within the list limit.</small>}
  {unavailable.length>0&&<section className="fields sizebox"><strong>Unavailable saved variants ({unavailable.length})</strong><small>These references are retained until you remove them. They cannot be shared.</small>{unavailable.map(id=><label className="check" key={id}><input type="checkbox" checked disabled={busy||archived} onChange={()=>toggle(id,false)}/>{id}</label>)}</section>}
  {!filtered.length&&<p>No matching variants.</p>}
  {filtered.slice(0,limit).map(row=><label className="check sizebox" key={row.id}><input type="checkbox" checked={chosen.has(row.id)} disabled={busy||archived||(!chosen.has(row.id)&&ids.length>=maxBuyingListItems)} onChange={e=>toggle(row.id,e.target.checked)}/><span><strong>{row.name}</strong><br/><small>{[row.brand||"Unbranded",row.size||"Size not specified",row.unit,row.category].join(" / ")}</small><br/><small>{row.ready?"Ready":"Draft"}</small></span></label>)}
  {filtered.length>limit&&<button type="button" className="secondary" onClick={()=>setLimit(n=>n+30)}>Show more products</button>}
  <div className="top-actions"><button type="button" className="secondary" disabled={busy||!ids.length} onClick={()=>setPreview(p=>!p)}>{preview?"Hide catalogue preview":"Preview selected catalogue"}</button>
  <button type="button" className="primary" disabled={busy||archived||!dirty} onClick={()=>void persist()}>Save buying list</button></div>
  {preview&&<section className="fields sizebox" aria-label="Selected catalogue preview"><h4>Selected catalogue preview</h4><small>Private preview only. No link, prices or messages are generated. Draft and unavailable items are excluded.</small>
   <p>{projection.items.length} eligible · {projection.blocked.length} excluded</p>{projection.items.slice(0,100).map((row,i)=><small key={i}>{[row.name,row.brand,row.size,row.unit].filter(Boolean).join(" / ")}</small>)}{projection.items.length>100&&<small>First 100 items shown here.</small>}</section>}
  {onPrepare&&<button type="button" className="secondary" disabled={busy||archived||dirty||!customer?.consent||!projection.items.length} onClick={onPrepare}>Prepare customer catalogue</button>}
  {onPrepare&&dirty&&<small>Save changes before preparing a customer catalogue.</small>}
  {onPrepare&&!dirty&&!archived&&ids.length>0&&(!customer?.consent||!projection.items.length)&&
    <small>{!customer?.consent?"Record current consent in Edit customer to prepare a link.":"Review a saved variant and mark it Ready to prepare a link."}</small>}
  {issue&&<p role="alert">{issue}</p>}{notice&&<p role="status">{notice}</p>}
  <footer><button type="button" className="secondary" disabled={busy} onClick={close}>Close</button></footer>
 </section>
}
