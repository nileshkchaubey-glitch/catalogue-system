import { useMemo, useRef, useState } from "react";
import { aboveMrp } from "../../../shared/mrp.mjs";
import type { Ref } from "react";
import type { Workspace } from "../../model";
import { belowCost, belowCostMessage, validPrice } from "../../pricing";
import { money, variantsOf } from "../../model";
import { applyRateGrid, previewRateGrid } from "./rate-grid";
import type { RateChange, RateEdit } from "./rate-grid";
const pageSize=30;
const variantLabel = (p:{name:string;brand?:string;variant:string}) => [p.name,p.brand,p.variant].filter(Boolean).join(" ");
export function RateGridForm({ workspace, variantIds, formRef, save, close, cancel }: {
  workspace:Workspace; variantIds:string[]; formRef:Ref<HTMLFormElement>;
  save:(workspace:Workspace,message:string)=>Promise<void>; close:()=>void; cancel:()=>void;
}) {
  const [base]=useState(workspace);
  const [query,Q]=useState(""),[page,P]=useState(0),[edits,E]=useState<Record<string,RateEdit>>({});
  const [preview,V]=useState<RateChange[]|null>(null),[issue,I]=useState(""),[busy,B]=useState(false);
  const [previewPage, setPreviewPage] = useState(0);
  const previewHeading = useRef<HTMLHeadingElement>(null);
  const saving=useRef(false);
  const candidates=useMemo(()=>{
    const ids=new Set(variantIds);
    return base.families.flatMap(variantsOf).filter(p=>ids.has(p.id));
  },[base,variantIds]);
  const visible=candidates.filter(p=>[p.name,p.brand,p.variant,p.category,p.unit,p.sku].join(" ").toLowerCase().includes(query.toLowerCase().trim()));
  const pages=Math.max(1,Math.ceil(visible.length/pageSize));
  const editCount=Object.values(edits).filter(e=>e.purchase.trim()||e.rate.trim()||e.mrp?.trim()).length;
  function patch(id:string,field:"purchase"|"rate"|"mrp",value:string) {
    E(old=>({...old,[id]:{...(old[id]??{id,purchase:"",rate:""}),[field]:value}})); I("");
  }
  function review() {
    try {V(previewRateGrid(base,Object.values(edits)));setPreviewPage(0);I("");}
    catch(e){I((e as Error).message);}
  }
  async function confirm() {
    if(!preview?.length||saving.current)return;
    saving.current=true;B(true);I("");
    try {await save(applyRateGrid(workspace,preview,new Date().toISOString()),preview.length+" variant rates updated.");close();}
    catch(e){I((e as Error).message);}finally{saving.current=false;B(false);}
  }
  return <form ref={formRef} data-dirty={editCount>0} data-working={busy} noValidate onSubmit={e=>{e.preventDefault();if(!preview)review();else void confirm();}}>
    {!preview ? <>
      <p className="muted">Enter new prices in INR. Blank fields keep the current prices. Review changes before saving.</p>
      <label>Find variant<input data-dialog-focus value={query} onChange={e=>{Q(e.target.value);P(0);}}/></label>
      <p className="scope-note">{visible.length} of {candidates.length} available variants · {editCount} edited</p>
      {!visible.length && <p className="muted">No variants match this search.</p>}
      <div className="fast-entry-grid">
      {visible.slice(page*pageSize,(page+1)*pageSize).map(p=><div className="rate-grid-row" key={p.id}>
        <div><strong>{variantLabel(p)}</strong><small>{[p.category,p.unit,p.sku].filter(Boolean).join(" · ")}</small></div>
        <label>Purchase cost<input aria-label={"New cost for "+variantLabel(p)} inputMode="decimal" data-field-state={edits[p.id]?.purchase?.trim()?(validPrice(edits[p.id].purchase)?"filled":"invalid"):p.purchase?"optional":"missing"} placeholder={p.purchase||"Pending"} value={edits[p.id]?.purchase??""} onChange={e=>patch(p.id,"purchase",e.target.value)}/></label>
        <label>Selling rate<input aria-label={"New rate for "+variantLabel(p)} inputMode="decimal" data-field-state={edits[p.id]?.rate?.trim()?(validPrice(edits[p.id].rate)?"filled":"invalid"):p.rate?"optional":"missing"} placeholder={p.rate||"Pending"} value={edits[p.id]?.rate??""} onChange={e=>patch(p.id,"rate",e.target.value)}/></label>
        <label>MRP<input aria-label={"New MRP for "+variantLabel(p)} inputMode="decimal" data-field-state={edits[p.id]?.mrp?.trim()?(validPrice(edits[p.id].mrp!)?"filled":"invalid"):"optional"} placeholder={p.mrp||"Unknown"} value={edits[p.id]?.mrp??""} onChange={e=>patch(p.id,"mrp",e.target.value)}/></label>
      </div>)}
      </div>
      {pages > 1 && <div className="card-actions rate-pagination"><button type="button" className="secondary" disabled={!page} onClick={()=>P(p=>p-1)}>Previous</button><span>Page {page+1} of {pages}</span><button type="button" className="secondary" disabled={page+1>=pages} onClick={()=>P(p=>p+1)}>Next</button></div>}
      </> : <><h3 ref={previewHeading} tabIndex={-1}>Review rate changes</h3><p>{preview.length} {preview.length === 1 ? "variant" : "variants"} will change. Confirm to save the prices shown below.</p>
      <div className="checks">{preview.slice(previewPage*pageSize,(previewPage+1)*pageSize).map(r=><div className="sizebox" key={r.id}><strong>{variantLabel(r)} · {r.unit}</strong>
        <small>Cost: {money(r.beforePurchase)} → {money(r.purchase)}</small><small>Rate: {money(r.beforeRate)} → {money(r.rate)}</small><small>MRP: {r.beforeMrp?money(r.beforeMrp):"Unknown"} → {r.mrp?money(r.mrp):"Unknown"}</small>{aboveMrp(r.rate,r.mrp)&&<small className="mrp-warning">Selling rate exceeds MRP. Review both prices.</small>}{belowCost(r.rate,r.purchase)&&<small className="mrp-warning">{belowCostMessage}</small>}</div>)}</div>
      {preview.length > pageSize && <nav className="card-actions rate-pagination" aria-label="Rate review pages">
        <button type="button" className="secondary" disabled={!previewPage} onClick={() => { setPreviewPage(previewPage-1); previewHeading.current?.focus(); }}>Previous</button>
        <span role="status">Page {previewPage+1} of {Math.ceil(preview.length/pageSize)}</span>
        <button type="button" className="secondary" disabled={(previewPage+1)*pageSize>=preview.length}
          onClick={() => { setPreviewPage(previewPage+1); previewHeading.current?.focus(); }}>Next</button>
      </nav>}
      </>}
    {issue&&<p role="alert">{issue}</p>}
    <footer><button type="button" className="secondary" disabled={busy} onClick={cancel}>Cancel</button>
      {preview&&<button type="button" className="secondary" data-dialog-back disabled={busy} onClick={()=>{V(null);I("");}}>Back</button>}
      <button className="primary" disabled={busy||(!preview?!editCount:!preview.length)}>{busy?"Saving…":preview?"Confirm rates":"Review rates"}</button></footer>
  </form>;
}
