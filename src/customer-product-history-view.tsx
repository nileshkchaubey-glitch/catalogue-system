import {useMemo,useState} from "react";
import type {Workspace} from "./model";
import {customerProductHistory} from "./customer-product-history";

export function CustomerProductHistory({workspace,customerId,close}:{workspace:Workspace;customerId:string;close:()=>void}){
 const [search,setSearch]=useState("");
 const [limit,setLimit]=useState(25);
 const customer=workspace.customers.find(c=>c.id===customerId);
 const rows=useMemo(()=>customerProductHistory(workspace,customerId),[workspace,customerId]);
 const filtered=rows.filter(row=>[row.name,row.variant,row.brand,row.unit,row.currentLabel].filter(Boolean).join(" ").toLowerCase().includes(search.trim().toLowerCase()));
 return <section className="fields" aria-label="Customer product history">
  <h3>{customer?.name??"Customer unavailable"}</h3>
  <p className="muted">Previously quoted products only. A confirmed quotation is not a verified purchase. Verified purchases are not recorded here. Manage preferences in the separate Buying list.</p>
  <label>Search quoted products<input data-dialog-focus value={search} onChange={e=>{setSearch(e.target.value);setLimit(25)}} placeholder="Product, brand or size"/></label>
  <small aria-live="polite">{filtered.length} of {rows.length} quoted variants</small>
  {!rows.length?<p>No confirmed quotations for this customer.</p>:!filtered.length?<p>No matching quoted products.</p>:<div className="fields">
   {filtered.slice(0,limit).map(row=><article key={row.variantId} className="fields sizebox" aria-label={row.name+" "+row.variant}>
    <strong>{row.name}</strong>
    <small>{[row.brand||"Unbranded",row.variant||"Size not specified",row.unit].join(" / ")}</small>
    <small>Last quoted: {new Date(row.lastQuotedAt).toLocaleDateString("en-IN")} · {row.quoteCount} {row.quoteCount===1?"quotation":"quotations"}</small>
    <small>Current catalogue: {row.currentStatus}</small>
    {row.currentLabel&&row.currentLabel!==[row.name,row.brand,row.variant,row.unit].filter(Boolean).join(" / ")&&<small>Current details: {row.currentLabel}</small>}
   </article>)}
  </div>}
  {filtered.length>limit&&<button type="button" className="secondary" onClick={()=>setLimit(n=>n+25)}>Show more quoted products</button>}
  <footer><button type="button" className="secondary" onClick={close}>Close</button></footer>
 </section>;
}
