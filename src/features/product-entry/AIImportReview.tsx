import {useMemo,useState} from "react";
import type {Workspace} from "../../model";
import {aiReviewColumns,aiReviewUnits,categorySuggestions,duplicateRows} from "./ai-import-review";
import type {AIReviewRow} from "./ai-import-review";
import {validPrice} from "../../pricing";
import {NameSuggestion} from "./NameSuggestion";

export function AIImportReview({workspace,rows,change,review,close,busy}:{workspace:Workspace;rows:AIReviewRow[];change:(rows:AIReviewRow[])=>void;review:()=>void;close:()=>void;busy:boolean}){
 const [page,P]=useState(0);
 const warnings=useMemo(()=>duplicateRows(workspace,rows),[workspace,rows]);
 const categories=Object.values(workspace.departments).flat();
 const chosen=rows.filter(r=>r.include);
 function patch(id:number,column:number,value:string){change(rows.map(r=>r.id===id?{...r,cells:r.cells.map((v,i)=>i===column?value:v)}:r))}
 function include(id:number,value:boolean){change(rows.map(r=>r.id===id?{...r,include:value}:r))}
 return <section className="ai-guided-review fields">
  <header><div><h3>Organize proposed products</h3><p>Correct each source row, choose a category and unit, and skip duplicates. No product is saved in this step.</p></div><button type="button" className="secondary" data-dialog-back onClick={close} disabled={busy}>Back to source</button></header>
  <div className="ai-review-counts"><b>{chosen.length} of {rows.length} rows selected</b><span data-tone="pending">{chosen.filter(r=>warnings.get(r.id)).length} possible duplicates</span><span data-tone="missing">{chosen.filter(r=>!r.cells[0]||!r.cells[1]||!r.cells[3]).length} required fields to review</span></div>
  {rows.slice(page*12,(page+1)*12).map(row=>{
   const suggestions=categorySuggestions(workspace,row.cells[0]);
   return <article className="ai-review-row" key={row.id} data-included={row.include}>
    <header><label className="check"><input type="checkbox" checked={row.include} disabled={busy} onChange={e=>include(row.id,e.target.checked)}/>Source row {row.id}</label>{warnings.get(row.id)&&<small data-tone="pending">{warnings.get(row.id)}</small>}</header>
    <div className="ai-row-fields">
     {row.cells.map((value,i)=><label key={i}>{aiReviewColumns[i]}
      {i===1||i===3?<select value={value} disabled={busy||!row.include} data-field-state={!value?"missing":(i===1?categories:aiReviewUnits).includes(value)?"filled":"invalid"} onChange={e=>patch(row.id,i,e.target.value)}><option value="">Choose {i===1?"category":"unit"}</option>{value&&!(i===1?categories:aiReviewUnits).includes(value)&&<option value={value}>{value} (review)</option>}{(i===1?categories:aiReviewUnits).map(v=><option key={v}>{v}</option>)}</select>:<input value={value} disabled={busy||!row.include} data-field-state={i>=4&&i<=6?(value?(validPrice(value)?"filled":"invalid"):i===5?"missing":"optional"):i===0&&!value?"missing":value?"filled":"optional"} onChange={e=>patch(row.id,i,e.target.value)} />}
     </label>)}
    </div>
    <NameSuggestion name={row.cells[0]} brands={[row.cells[7]??""]} apply={name=>patch(row.id,0,name)} disabled={busy||!row.include}/>
    {suggestions.length>0&&<div className="ai-suggestions"><small>Category suggestions (review first):</small>{suggestions.map(c=><button type="button" key={c} className="secondary" disabled={busy||!row.include} onClick={()=>patch(row.id,1,c)}>{c}</button>)}</div>}
   </article>
  })}
  <div className="top-actions"><small>Rows {page*12+1} to {Math.min((page+1)*12,rows.length)} of {rows.length}</small><button type="button" className="secondary" disabled={!page||busy} onClick={()=>P(v=>v-1)}>Previous rows</button><button type="button" className="secondary" disabled={busy||(page+1)*12>=rows.length} onClick={()=>P(v=>v+1)}>Next rows</button></div>
  <button type="button" className="primary" disabled={busy||!chosen.length} onClick={review}>Validate selected rows</button>
 </section>;
}