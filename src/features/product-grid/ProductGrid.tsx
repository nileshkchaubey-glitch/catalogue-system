import { useBackLayer } from "../../workspace-history";
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, Plus, Save, Folder, ChevronDown, Copy, Trash2, Pencil, Search, Undo2, ChevronRight, ChevronLeft, X, Check, ArrowDownUp, ImageOff, Keyboard, CircleCheck, FilePenLine, ImagePlus } from "lucide-react";
import { sellingUnits } from "../../../shared/units.mjs";
import { departmentOf, photoFileIssue, uploadImage, type Family, type Workspace } from "../../model";
import { confirmAction } from "../../confirm";
import { Dialog } from "../../ui";
import { ArchiveProducts } from "../catalogue-browser/ArchiveProducts";
import { blankRow } from "../smart-sheet/rows";
import { bulkChange, changed, clearFilters, filteredLines, linesFor, makeCopies, patchLines, pasteRates, prepareGrid, type Edit, type Filters, type Line } from "./grid";
import { GridPhoto, Membership, BulkEditor } from "./GridTools";
import { focusGridCell, imageFile, imageTransfer, nextMissing, sheetKey, Shortcuts, tone } from "./sheet-controls";
import "./product-grid.css";

type Props={
  workspace:Workspace; revision:string; profileId:string; records:boolean;
  save:(next:Workspace,message:string,revision:string)=>Promise<void>;
  leave:(restore:boolean)=>void;
};
type WindowState={kind:"catalogues";row:Line}|{kind:"photo";row:Line;url:string}|{kind:"bulk"|"archive"|"shortcuts"};
const pageSize=40;
const label=(row:Line)=>[row.name,row.brand,row.size].filter(Boolean).join(" · ");
export function ProductGrid({workspace,revision,profileId,records,save,leave}:Props) {
  const [base,freeze]=useState({workspace,revision});
  const [lines,set]=useState(()=>workspace.families.flatMap(linesFor));
  const [copies,setCopies]=useState<Family[]>([]);
  const [filters,filter]=useState(clearFilters);
  const [selected,select]=useState(new Set<string>());
  const [page,go]=useState(0);
  const [folded,fold]=useState(new Set<string>());
  const [sort,order]=useState<"category"|"name"|"rate"|"default">("category");
  const [dialog,open]=useState<WindowState|null>(null);
  const [busy,lock]=useState(false);
  const [error,warn]=useState(""),[message,tell]=useState("");
  const scroller=useRef<HTMLDivElement>(null), archiveForm=useRef<HTMLFormElement>(null);
  const writing=useRef(false);
  const search=useRef<HTMLInputElement>(null);
  const lastRow=useRef("");
  const dropTarget=useRef<HTMLTableRowElement|null>(null);
  useEffect(()=>{if(window.matchMedia("(pointer:fine)").matches)search.current?.focus()},[]);

  const data=base.workspace;
  const original=useMemo(()=>new Map(data.families.flatMap(linesFor).map(r=>[r.id,r])),[data]);
  const edits=useMemo(()=>lines.filter(r=>changed(r,original.get(r.id))),[lines,original]);
  const dirty=edits.length>0;
  const editIds=useMemo(()=>new Set(edits.map(r=>r.id)),[edits]);
  const stale=base.revision!==revision;
  const categories=useMemo(()=>Object.values(data.departments).flat(),[data]);
  const shown=useMemo(()=>{
    // Use saved values for search and sorting so typing never moves the active cell.
    const view=filters.status==="Changed"?lines:lines.map(r=>original.get(r.id)||r);
    const rows=filteredLines(view,filters,data.departments,editIds);
    const index=new Map(lines.map(r=>[r.id,r]));
    if(sort!=="default")rows.sort((a,b)=>{
      if(a.added!==b.added)return a.added?-1:1;
      if(a.added)return 0;
      const left=original.get(a.id)??a, right=original.get(b.id)??b;
      if(sort==="rate")return Number(left.rate||Infinity)-Number(right.rate||Infinity);
      return (sort==="category"?left.category.localeCompare(right.category):0)||left.name.localeCompare(right.name);
    });
    return rows.map(r=>index.get(r.id)!);
  },[lines,filters,sort,original,data,editIds]);
  const pages=Math.max(1,Math.ceil(shown.length/pageSize)),current=Math.min(page,pages-1);
  // Group this page only, keeping edited rows in their original position until save.
  const start=current*pageSize;
  const pageRows=shown.slice(start,start+pageSize);
  const sections=new Map<string,Line[]>();
  for(const row of pageRows){
    const key=sort!=="category"?"":row.added?"new":"category:"+(original.get(row.id)?.category??row.category);
    if(!sections.has(key))sections.set(key,[]);
    sections.get(key)!.push(row);
  }
  const visible=[...sections].flatMap(([key,rows])=>folded.has(key)?[]:rows);
  function toggleSection(key:string,rows:Line[]){
    const next=new Set(folded);
    if(next.has(key))next.delete(key);
    else {next.add(key);toggle(rows,false)}
    fold(next);
  }
  const selectedProducts=new Set(lines.filter(r=>selected.has(r.id)).map(r=>r.familyId));
  const shownIds=new Set(shown.map(r=>r.id));
  const hidden=[...selected].filter(id=>!shownIds.has(id)).length;
  const totals=new Set(shown.map(r=>r.familyId));
  const missing=lines.filter(r=>!r.photo&&!r.file).length;
  const allPage=visible.length>0&&visible.every(r=>selected.has(r.id));
  const scope=lines.filter(r=>selectedProducts.has(r.familyId)).length;
  const active=Object.values(filters).some(Boolean);
  function reset() {
    freeze({workspace,revision});set(workspace.families.flatMap(linesFor));select(new Set());setCopies([]);
    warn("");open(null);fold(new Set());
  }
  useEffect(()=>{
    if(stale&&!dirty&&!dialog&&!busy)reset();
  },[stale,dirty,dialog,busy,revision]);
  useEffect(()=>{
    const prevent=(e:BeforeUnloadEvent)=>{if(dirty||busy||archiveForm.current?.dataset.working==="true"){e.preventDefault();e.returnValue=""}};
    const keys=(e:KeyboardEvent)=>{
      if(e.defaultPrevented||e.isComposing||dialog||busy||document.querySelector("dialog[open]"))return;
      if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="k"){e.preventDefault();search.current?.focus();search.current?.select();return}
      if((e.ctrlKey||e.metaKey)&&e.key==="Enter"){e.preventDefault();newProduct();return}
      if(e.key==="F8"){e.preventDefault();nextPhoto();return}
      if(e.key==="F1"){e.preventDefault();open({kind:"shortcuts"});return}
      if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="s"){e.preventDefault();void commit()}
      if(e.key==="Escape"){e.preventDefault();void exit(false)}
    };
    window.addEventListener("beforeunload",prevent);window.addEventListener("keydown",keys);
    return ()=>{window.removeEventListener("beforeunload",prevent);window.removeEventListener("keydown",keys)};
  });
  function focusAt(index:number,col:number,expand=false) {
    if(index<0||index>=shown.length)return;
    const pageIndex=Math.floor(index/pageSize);
    if(pageIndex!==current)jump(pageIndex);
    else if(expand)fold(new Set());
    requestAnimationFrame(()=>focusGridCell(scroller.current?.querySelectorAll<HTMLElement>("tbody tr[data-selected]")[index%pageSize],col));
  }
  function move(index:number,col:number) {
    // Keyboard indices count visible rows. Skip the folded rows when crossing pages.
    focusAt(index>=start+visible.length ? index+pageRows.length-visible.length : index,col);
  }
  function nextPhoto(){
    const i=nextMissing(shown,shown.findIndex(r=>r.id===lastRow.current));
    if(i<0){tell("No more missing photos in these results.");return}
    focusAt(i,1,true);
  }
  function newProduct(){
    add([{...blankRow(filters.category),catalogues:filters.catalogue?[filters.catalogue]:[],sku:"",added:true}]);
    tell("Enter product details. New products start in Draft.");
  }
  function highlight(row:HTMLTableRowElement|null){
    if(dropTarget.current===row)return;
    dropTarget.current?.removeAttribute("data-drop");
    dropTarget.current=row;
    if(row)row.dataset.drop="true";
  }
  function transfer(r:Line, data:DataTransfer){
    if(busy||dialog)return;
    try{file(r,imageFile(data))}
    catch(e){warn(e instanceof Error?e.message:"Choose one image.");tell("")}
  }
  function jump(n:number){fold(new Set());go(n);scroller.current?.scrollTo(0,0)}
  function turnPage(n:number) {
    jump(n);
    // On phones the document scrolls, not the table. Start on the first new card.
    const list=scroller.current;
    if(!list || getComputedStyle(list).overflowY!=="visible")return;
    requestAnimationFrame(()=>{
      list.querySelector<HTMLInputElement>("thead input")?.focus({preventScroll:true});
      list.scrollIntoView({block:"start"});
    });
  }
  function changeFilter(next:Partial<Filters>){filter({...filters,...next});jump(0);select(new Set())}
  function patch(r:Line,e:Edit){warn("");tell("");set(old=>patchLines(old,new Set([r.id]),e))}
  function file(r:Line,value:File){
    if(busy)return;
    const issue=photoFileIssue(value);
    if(issue){warn(issue);return}
    patch(r,{file:value});lastRow.current=r.id;
    tell("Photo staged for "+(label(r)||"new product")+". Review before saving.");
  }
  function paste(e:React.ClipboardEvent<HTMLTableRowElement>, r:Line){
    if(busy)return;
    if(e.clipboardData.files.length){e.preventDefault();transfer(r,e.clipboardData);return}
    const text=e.clipboardData.getData("text/plain");
    if(!/[\t\r\n]/.test(text))return;
    e.preventDefault();
    if(!(e.target instanceof HTMLInputElement) || e.target.dataset.cell!=="rate"){
      warn("To paste multiple rows, start in a Rate cell and copy one price column.");return;
    }
    try{
      const updates=pasteRates(visible,r.id,text);
      set(lines.map(line=>updates.has(line.id)?{...line,rate:updates.get(line.id)!}:line));
      warn("");tell(updates.size+" rates pasted. Review changes before saving.");
    }catch(error){warn(error instanceof Error?error.message:"Unable to paste rates.")}
  }
  function toggle(batch:Line[],on:boolean) {
    const next=new Set(selected);
    for(const r of batch)if(on)next.add(r.id);else next.delete(r.id);
    select(next);
  }
  useBackLayer(true, () => void exit(false));
  async function exit(restore:boolean){
    if(busy||dialog)return;
    if(!dirty||await confirmAction("Discard unsaved product sheet changes?"))leave(restore);
  }
  function add(rows:Line[]) {
    set([...rows,...lines]);changeFilter(clearFilters);warn("");
    requestAnimationFrame(()=>scroller.current?.querySelector<HTMLInputElement>("[data-name]")?.focus());
  }
  function duplicate() {
    if(dirty||!selected.size)return;
    const created=makeCopies(data,selectedProducts);
    setCopies(created);
    add(created.flatMap(linesFor).map(r=>({...r,added:true})));
    tell(created.length+" draft copies added with all sizes. Photos, SKUs, rates and catalogues are blank.");
  }
  async function commit(){
    if(!dirty||writing.current||stale||dialog)return;
    writing.current=true;lock(true);warn("");tell("");
    try{
      const {next,updated,reset:demoted,low,affected}=prepareGrid(data,edits,copies,new Date().toISOString());
      const files=edits.filter(r=>r.file);
      const question=["Save changes to "+updated.size+" products ("+edits.length+" sizes)?",
        files.length && files.length+" size photos will change.",
        low && low+" rates are below purchase cost.",
        demoted && demoted+" Ready sizes will return to Draft.",
        affected.length && "Affected catalogues include "+affected.slice(0,6).join(", ")+(affected.length>6?" and "+(affected.length-6)+" more.":"."),
        "Product names, categories and memberships apply to all sizes. No messages will be sent."].filter(Boolean).join(" ");
      if(!await confirmAction(question))return;
      let i=0;
      for(const r of files){
        tell("Uploading photo "+(++i)+" of "+files.length);
        const ref=await uploadImage(r.file!,profileId);
        const f=updated.get(r.familyId)!;
        if(r.fresh)f.photo=ref;
        else f.variants.find(v=>v.id===r.id)!.overridePhoto=ref;
      }
      await save(next,"Product sheet saved.",base.revision);
      fold(new Set());set(next.families.flatMap(linesFor));setCopies([]);select(new Set());
      freeze({workspace:next,revision:base.revision});
      if(filters.status==="Changed")filter(clearFilters);
      tell("Saved "+updated.size+" products.");
    }catch(e){warn(e instanceof Error?e.message:"Unable to save. Check your connection.");tell("")}
    finally{writing.current=false;lock(false)}
  }
  function closeArchive(done:boolean){
    if(!done&&archiveForm.current?.dataset.working==="true")return;
    open(null);
    if(done){select(new Set());tell("Products archived. Use Restore to recover them.")}
  }
  const options=categories.map(n=><option key={n}>{n}</option>);
  return <div className="shell pg-shell">
    <main className="pg" aria-label="Product sheet" onDragOver={e=>{e.preventDefault();highlight(null)}} onDrop={e=>{e.preventDefault();highlight(null);if(imageTransfer(e.dataTransfer))warn("Drop the photo directly on a product row.")}}>
      <header className="pg-top">
        <button className="secondary" disabled={busy} onClick={()=>void exit(false)}><ArrowLeft size={17}/>Products</button>
        <div className="pg-title"><h1>Product sheet</h1><small>{totals.size} {totals.size===1?"product":"products"} · {shown.length} {shown.length===1?"size":"sizes"}</small></div>
        <button className="secondary pg-new" disabled={busy} title="Ctrl+Enter" onClick={newProduct}><Plus size={17}/>Add product</button>
        <button className="primary" disabled={busy||!dirty||stale} onClick={()=>void commit()}><Save size={16}/>{busy?"Saving…":dirty?"Save changes ("+edits.length+")":"Save changes"}</button>
      </header>
      <fieldset disabled={busy} className="pg-body">
        <div className="pg-filter">
          <label><Search size={16}/><input ref={search} type="search" placeholder="Search product, SKU, size or brand" title="Ctrl+K" onKeyDown={e=>{
            if(e.key==="Enter"&&shown.length){e.preventDefault();focusAt(0,2,true)}
            if(e.key==="Escape"){e.preventDefault();if(filters.search)changeFilter({search:""});else search.current?.blur()}
          }} aria-label="Search product sheet" value={filters.search} onChange={e=>changeFilter({search:e.target.value})}/></label>
          <select aria-label="Department filter" value={filters.department} onChange={e=>changeFilter({department:e.target.value,category:""})}>
            <option value="">All departments</option>{Object.keys(data.departments).map(n=><option key={n}>{n}</option>)}</select>
          <select aria-label="Category filter" value={filters.category} onChange={e=>changeFilter({category:e.target.value})}>
            <option value="">All categories</option>{filters.department?data.departments[filters.department]?.map(n=><option key={n}>{n}</option>):options}</select>
          <select aria-label="Catalogue filter" value={filters.catalogue} onChange={e=>changeFilter({catalogue:e.target.value})}>
            <option value="">All catalogues</option>{data.collections.map(n=><option key={n}>{n}</option>)}</select>
          <select aria-label="Status filter" value={filters.status} onChange={e=>changeFilter({status:e.target.value})}>
            <option value="">All sizes</option>{["Missing photo","No catalogue","Ready","Draft","Changed"].map(n=><option key={n}>{n}</option>)}</select>
          {active && <button className="pg-link" onClick={()=>changeFilter(clearFilters)}>Clear filters</button>}
        </div>
        <div className="pg-bar">
          <button className="pg-link pg-missing" aria-pressed={filters.status==="Missing photo"} onClick={()=>changeFilter({status:filters.status==="Missing photo"?"":"Missing photo"})}><ImageOff size={15}/>{missing} missing {missing===1?"photo":"photos"}</button>
          <button className="pg-link pg-next" title="F8" onClick={nextPhoto}><ImagePlus size={16}/>Next photo <kbd>F8</kbd></button>
          <label><ArrowDownUp size={15}/><select aria-label="Sort products" value={sort} onChange={e=>{order(e.target.value as typeof sort);jump(0)}}>
            <option value="category">Category</option><option value="name">Product name</option><option value="rate">Rate ↑</option><option value="default">Original order</option></select></label>
          {!!folded.size&&<button className="pg-link" onClick={()=>fold(new Set())}>Expand all</button>}
          <span className="pg-spacer"/>
          {dirty && <><button className="pg-link" onClick={()=>changeFilter({...clearFilters,status:"Changed"})}>Review {edits.length} {edits.length===1?"change":"changes"}</button>
            <button className="pg-link" onClick={async()=>{if(await confirmAction("Discard all unsaved changes in this sheet?")){reset();tell("");changeFilter(clearFilters)}}}><Undo2 size={15}/>Discard</button></>}
          <button className="pg-link pg-shortcuts" title="F1" onClick={()=>open({kind:"shortcuts"})}><Keyboard size={17}/>Shortcuts</button>
          {records && <button className="pg-link" onClick={()=>void exit(true)}>Restore</button>}
        </div>
        {!!selected.size && <div className="pg-selection">
          <strong>{selected.size} {selected.size===1?"size":"sizes"} · {selectedProducts.size} {selectedProducts.size===1?"product":"products"}{hidden?" · "+hidden+" hidden":""}</strong>
          {shown.length>selected.size && <button className="pg-link" onClick={()=>{fold(new Set());toggle(shown,true)}}>Select all {shown.length} results</button>}
          <button className="secondary" onClick={()=>open({kind:"bulk"})}><Pencil size={15}/>Bulk edit</button>
          <button className="secondary" disabled={dirty||stale} onClick={duplicate}><Copy size={15}/>Duplicate</button>
          {records&&<button className="secondary pg-danger" disabled={dirty||stale} onClick={()=>open({kind:"archive"})}><Trash2 size={15}/>Bulk delete</button>}
          <button className="pg-link" aria-label="Clear selection" onClick={()=>select(new Set())}><X size={18}/></button>
          <small>{dirty?"Save or discard edits before duplicating or deleting.":"Duplicate and delete include all "+scope+" sizes of the selected products."}</small>
        </div>}
        {stale&&dirty&&<p role="alert">The workspace changed elsewhere. Review your edits, then discard and reopen the latest data before saving.</p>}
        {error&&<p role="alert">{error}</p>}{message&&<p role="status">{message}</p>}
        <div className="pg-scroll" ref={scroller}>
          <table aria-label="All product sizes">
            <thead><tr><th><input type="checkbox" aria-label="Select this page" checked={allPage} disabled={!visible.length} onChange={e=>toggle(visible,e.target.checked)}/></th>
              <th>Photo</th><th>Product</th><th>Category</th><th>Size</th><th>Unit</th><th>Rate ₹</th><th>Catalogue</th><th>Status</th></tr></thead>
            {[...sections].map(([key,rows])=>{
              const expanded=!folded.has(key);
              const name=key==="new"?"New products":key.slice("category:".length)||"Uncategorised";
              const pending=rows.filter(r=>editIds.has(r.id)).length;
              return <tbody key={key}>
              {key&&<tr className="pg-group"><th scope="rowgroup" colSpan={9}>
                <button type="button" aria-expanded={expanded} onClick={()=>toggleSection(key,rows)}>
                  <ChevronDown size={17} aria-hidden="true"/><b>{name}</b>
                  <span>({rows.length}{pages>1?" on this page":""})</span>
                  {pending>0&&<small>{pending} edited</small>}
                </button>
              </th></tr>}
              {expanded&&rows.map(r=>{
              const title=label(r)||"New product";
              const department=departmentOf(data.departments,r.category);
              return <tr key={r.id} data-selected={selected.has(r.id)} data-edited={editIds.has(r.id)} data-photo={!!r.file}
                onFocus={()=>{lastRow.current=r.id}}
                onBlur={e=>{if(e.target instanceof HTMLElement)delete e.target.dataset.editing}}
                onPointerDown={e=>{if(e.target instanceof HTMLInputElement||e.target instanceof HTMLSelectElement)e.target.dataset.editing="true"}}
                onInput={e=>{if(e.target instanceof HTMLInputElement)e.target.dataset.editing="true"}}
                onDragOver={e=>{
                  if(!imageTransfer(e.dataTransfer)||busy)return;
                  e.stopPropagation();e.preventDefault();e.dataTransfer.dropEffect="copy";highlight(e.currentTarget);
                }}
                onDragLeave={e=>{if(!(e.relatedTarget instanceof Node&&e.currentTarget.contains(e.relatedTarget)))highlight(null)}}
                onDrop={e=>{e.preventDefault();e.stopPropagation();highlight(null);transfer(r,e.dataTransfer)}}
                onPaste={e=>paste(e,r)}
                onKeyDown={e=>sheetKey(e,start+visible.indexOf(r),move)}>
                <td><input type="checkbox" aria-label={"Select "+title} checked={selected.has(r.id)} onChange={e=>toggle([r],e.target.checked)}/></td>
                <td><GridPhoto row={r} undo={()=>patch(r,{file:undefined})} onFile={f=>file(r,f)} preview={url=>open({kind:"photo",row:r,url})}/></td>
                <td data-label="Product"><input data-name data-cell="name" aria-label={"Product name "+title} placeholder="Product name" maxLength={100} value={r.name} onChange={e=>patch(r,{name:e.target.value})}/>
                  {(r.brand||r.sku)&&<small>{[r.brand,r.sku].filter(Boolean).join(" · ")}</small>}</td>
                <td data-label="Category" data-tone-id={tone(department)}><select aria-label={"Category for "+title} value={r.category} onChange={e=>patch(r,{category:e.target.value})}>
                  <option value="" disabled>Choose category</option>{options}</select><small>{department}</small></td>
                <td data-label="Size" data-size={r.size||"This size"}><input data-cell="size" aria-label={"Size for "+title} maxLength={100} placeholder="Size" value={r.size} onChange={e=>patch(r,{size:e.target.value})}/></td>
                <td data-label="Unit"><select aria-label={"Unit for "+title} value={r.unit} onChange={e=>patch(r,{unit:e.target.value})}>
                  <option value="" disabled>Unit</option>{sellingUnits.map(n=><option key={n}>{n}</option>)}</select></td>
                <td data-label="Rate ₹"><input data-cell="rate" aria-label={"Rate for "+title} onFocus={e=>e.target.select()} placeholder="—" value={r.rate} inputMode="decimal" onChange={e=>patch(r,{rate:e.target.value})}/></td>
                <td data-label="Catalogue"><button className="pg-catalogues" aria-description={"Catalogues for "+title} onClick={()=>open({kind:"catalogues",row:r})}>{r.catalogues.length?r.catalogues.map(n=><span key={n} data-tone-id={tone(n)}><Folder size={15} aria-hidden="true"/>{n}</span>):"+ Assign"}</button></td>
                <td><span className="pg-state" data-ready={r.ready&&!editIds.has(r.id)}>{editIds.has(r.id)?<><FilePenLine size={13}/>Edited</>:r.ready?<><CircleCheck size={13}/>Ready</>:"Draft"}</span>
                  {r.added&&<button className="pg-link" onClick={async()=>{if(await confirmAction("Discard this new product and all its sizes?")){
                    set(lines.filter(v=>v.familyId!==r.familyId));setCopies(copies.filter(f=>f.id!==r.familyId));select(new Set());
                  }}}>Remove draft</button>}</td>
              </tr>;
            })}</tbody>;
            })}
          </table>
          {!pageRows.length&&<div className="pg-empty">{active?"No matching products. Clear filters to see all sizes.":"Add your first product to start the sheet."}</div>}
        </div>
        <div className="pg-foot">
          <button className="pg-link pg-add-row" onClick={newProduct}><Plus size={16}/>Add row</button>
          <small><Check size={14}/> {dirty?"Pending edits · Ctrl+S to review":<><kbd>Enter</kbd> Next row <kbd>Ctrl+S</kbd> Save <span>Drop a photo on its row</span></>}</small>
          <span className="pg-spacer"/><button className="secondary" disabled={current===0} aria-label="Previous page" onClick={()=>turnPage(current-1)}><ChevronLeft size={16}/></button>
          <b>{current+1} / {pages}</b><button className="secondary" aria-label="Next page" disabled={current+1>=pages} onClick={()=>turnPage(current+1)}><ChevronRight size={16}/></button>
        </div>
      </fieldset>
    </main>
    {dialog?.kind==="shortcuts"&&<Shortcuts close={()=>open(null)}/>}
    {dialog?.kind==="catalogues"&&<Membership line={dialog.row} options={data.collections} close={()=>open(null)} apply={catalogues=>{patch(dialog.row,{catalogues});open(null)}}/>}
    {dialog?.kind==="photo"&&<Dialog title={label(dialog.row)||"Product photo"} close={()=>open(null)}><img className="pg-large" src={dialog.url} alt={label(dialog.row)}/></Dialog>}
    {dialog?.kind==="bulk"&&<BulkEditor count={selected.size} products={selectedProducts.size} categories={categories} options={data.collections}
      close={()=>open(null)} apply={(cat,catName,remove,rate)=>{set(bulkChange(lines,selected,cat,catName,remove,rate));select(new Set());open(null);warn("");tell("Edits staged. Review changes before saving.")}}/>}
    {dialog?.kind==="archive"&&<Dialog title="Bulk delete · Move to archive" close={()=>closeArchive(false)}>
      <ArchiveProducts formRef={archiveForm} workspace={data} ids={[...selectedProducts]} close={closeArchive} save={(next,msg)=>save(next,msg,base.revision)}/>
    </Dialog>}
  </div>;
}
