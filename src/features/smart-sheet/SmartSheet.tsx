import { useMemo, useState, useEffect, useRef, type RefObject } from "react";
import { Camera, Plus, Table2, WandSparkles } from "lucide-react";
import { english, fullCatalog, preparePhoto, photoFileIssue, uploadImage, type Workspace } from "../../model";
import { confirmAction } from "../../confirm";
import { saveCollectionOrder } from "../../../shared/collection-order.mjs";
import { ruleMatches } from "../../../shared/catalogue-rules.mjs";
import { sellingUnits } from "../../../shared/units.mjs";
import { belowCost } from "../../pricing";
import { blankRow, groupNewRows, labelSuggestion, key, productRows, stageRows, suggestPhoto, type Row } from "./rows";
import "./sheet.css";

type Props = {
  workspace: Workspace; profileId: string; ids: string[]; name: string; current?: string;
  dirty: boolean; back: () => void; close: () => void; cancel: () => void;
  formRef: RefObject<HTMLFormElement|null>;
  save: (next: Workspace, message: string) => Promise<void>;
};

function Photo({row, choose}: {row: Row; choose: (file: File) => void}) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    if (!row.file) { setUrl(""); return; }
    const ref = URL.createObjectURL(row.file);
    setUrl(ref);
    return () => URL.revokeObjectURL(ref);
  }, [row.file]);
  const picker = useRef<HTMLInputElement>(null);
  return <>
    <input hidden type="file" accept="image/jpeg,image/webp,image/png" ref={picker}
      onChange={e => { const f = e.target.files?.[0]; if (f) choose(f); e.target.value=""; }}/>
    <button type="button" className="sheet-photo secondary" aria-label={"Choose photo for " + row.name + " " + row.size}
      onClick={() => picker.current?.click()}>{url || row.photo ? <img alt="" src={url || row.photo}/> : <Camera size={19}/>}</button>
  </>;
}

export function SmartSheet(props: Props) {
  // Keep a stable editing snapshot. The parent's revision guard rejects concurrent writes.
  const [workspace] = useState(props.workspace);
  const [name, rename] = useState(props.name);
  const title = name.trim();
  const categories = useMemo(() => Object.values(workspace.departments).flat(), [workspace]);
  const library = useMemo(() => workspace.families.flatMap(productRows), [workspace]);
  const families = useMemo(() => new Map(workspace.families.map(f => [f.id,f])), [workspace]);
  const original = useMemo(() => new Map(library.map(r => [r.id,r])), [library]);
  const initialRule = workspace.catalogueRules?.find(r => r.name === props.current)?.category || "";
  const [rule, setRule] = useState(initialRule);
  const [category, setCategory] = useState(initialRule);
  const [rows, setRows] = useState(() => props.ids.flatMap(id => productRows(families.get(id)!)));
  const [selection, select] = useState<string[]>([]);
  const [extra, setExtra] = useState<Record<string,string[]>>(Object.create(null));
  const [defaultUnit,setUnit]=useState("");
  const scan = useRef<AbortController|null>(null);
  const [target, setTarget] = useState("");
  const [search, find] = useState("");
  const [limit, show] = useState(30);
  const [busy, setBusy] = useState(false);
  const [error, warn] = useState("");
  const [notice, tell] = useState("");
  const [missing, filter] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const saving = useRef(false);
  const grouped = useMemo(()=>groupNewRows(rows),[rows]);
  const order = new Map(props.ids.map((id,index)=>[id,index]));
  const ids = [...new Set(grouped.map(r=>r.familyId))].sort((a,b)=>(order.get(a)??Infinity)-(order.get(b)??Infinity));
  const included = new Set(ids);
  const changed = grouped.filter(r => r.fresh || r.file || (["name","category","size","rate","unit"] as const)
    .some(field => r[field] !== original.get(r.id)?.[field]));
  const dirty = !!changed.length || name !== props.name || rule !== initialRule || !!Object.keys(extra).length ||
    ids.length !== props.ids.length || ids.some((id,i) => props.ids[i] !== id);
  const matches = workspace.families.filter(f => !included.has(f.id) && ruleMatches(f, category));
  const available = workspace.families.filter(f => !included.has(f.id) && (!category || f.category === category) &&
    [f.name, f.category, ...f.variants.map(v => v.variant)].join(" ").toLowerCase().includes(search.toLowerCase()));
  const noPhoto = rows.filter(r => !r.file && !r.photo);
  const visible = (missing ? noPhoto : rows).slice(0,limit);
  const duplicates = new Map<string,number>();
  for (const r of [...library,...rows.filter(r=>r.fresh)]) {
    const k = key(r.name) + ":" + key(r.size);
    duplicates.set(k,(duplicates.get(k) || 0)+1);
  }
  const choices = categories.map(cat => <option key={cat}>{cat}</option>);
  function update(row: Row, change: Partial<Row>) {
    setRows(prev => prev.map(r => r.id === row.id ? {...r,...change} :
      r.familyId === row.familyId && (change.name !== undefined || change.category !== undefined) ? {...r,...change} : r));
  }
  function add(list: Row[]) {
    filter(false); show(30); setRows(prev => [...list,...prev]); warn("");
    tell(list.length + " sizes added for review.");
  }
  function newLine() {
    add([{...blankRow(category),unit:defaultUnit}]);
    requestAnimationFrame(() => props.formRef.current?.querySelector<HTMLInputElement>(".sheet-row input[data-name]")?.focus());
  }
  function assign(row: Row, file: File) {
    const issue = photoFileIssue(file);
    warn(issue || "");
    if (!issue) update(row, {file, hint:"Photo pending"});
  }
  function photos(files: File[]) {
    if (!files.length) return;
    if (files.length > 50) { warn("Choose up to 50 photos at a time."); return; }
    for (const file of files) {
      const problem = photoFileIssue(file);
      if (problem) { warn(file.name + " — " + problem); return; }
    }
    const batch: Row[] = [];
    let rest = [...rows];
    for (const file of files) {
      const s = suggestPhoto(file, library, categories, category);
      const match = s.match.length === 1 ? s.match[0] : undefined;
      const existing = match && (rest.find(r => r.id === match.id) || match);
      if (existing && !existing.photo && !existing.file && !batch.some(r => r.id === existing.id)) {
        if (!rest.some(r => r.familyId === existing.familyId) && !batch.some(r=>r.familyId===existing.familyId))
          rest.push(...productRows(families.get(existing.familyId)!));
        rest = rest.filter(r => r.id !== existing.id);
        batch.push({...existing, file, hint:"Existing · check match"});
      } else {
        batch.push({...blankRow(s.category), unit:defaultUnit, name:s.name, size:s.size, file,
          hint:s.match.length ? "Possible duplicate" : "New · check details"});
      }
    }
    setRows([...batch,...rest]); filter(false); show(Math.max(30,batch.length)); warn("");
    tell(files.length + (files.length===1?" photo":" photos") + " staged. Check filename matches before saving.");
  }
  const unnamed = rows.filter(r=>r.fresh && r.file && !r.name.trim());
  async function scanLabels() {
    if (busy || scan.current) return;
    const controller=new AbortController();
    scan.current=controller;setBusy(true);warn("");
    let count=0;
    try {
      const {recognizeLocalPage}=await import("../product-entry/local-ocr");
      for(const [i,row] of unnamed.entries()){
        if(controller.signal.aborted)break;
        tell("Reading label "+(i+1)+" of "+unnamed.length+" on this device…");
        const image=(await preparePhoto(row.file!)).image;
        const result=await recognizeLocalPage(new Uint8Array(await image.arrayBuffer()),controller.signal,()=>{});
        const suggestion=labelSuggestion(result.text,library,categories,row.category);
        if(!suggestion?.name)continue;
        update(row,{name:suggestion.name, size:row.size || suggestion.size, category:row.category || suggestion.category,
          hint:suggestion.match.length?"Possible duplicate":"Label suggestion · check details"});
        count++;
      }
      tell(count+" names suggested. Check the labels before saving.");
    } catch { tell(controller.signal.aborted?"Reading stopped.":"Could not read this label. Enter the name manually."); }
    finally {scan.current=null;setBusy(false)}
  }
  async function remove(id: string) {
    if (!await confirmAction("Remove this product and all its sizes from this sheet? Pending edits for it will be discarded. The original product stays in your library.")) return;
    setRows(prev=>prev.filter(r=>r.familyId!==id));
    select(prev=>prev.filter(x=>x!==id));
    setExtra(prev=>{const next={...prev}; delete next[id]; return next});
  }
  async function submit() {
    if (busy || saving.current) return;
    saving.current = true; warn(""); setBusy(true);
    try {
      if (!title || !english(title) || (!props.current && [fullCatalog,...workspace.collections].some(n=>n.toLowerCase()===title.toLowerCase())))
        throw Error("Enter a unique catalogue name in English.");
      const edits = stageRows(workspace, changed, new Date().toISOString());
      const affected = [...edits.values()].filter(f => families.has(f.id));
      const files = changed.filter(r=>r.file);
      const also: Record<string,string[]>=Object.create(null);
      grouped.forEach((row,i)=>{
        const targets=extra[rows[i].familyId];
        if(targets)also[row.familyId]=[...new Set([...(also[row.familyId]||[]),...targets])];
      });
      const low = affected.flatMap(f=>f.variants).filter(v=>original.get(v.id)?.rate!==v.rate && belowCost(v.rate,v.purchase)).length;
      const other = [...new Set([...affected.flatMap(f=>f.collections),...Object.values(extra).flat()])].filter(n=>n!==title);
      const reset = affected.flatMap(f=>f.variants).filter(v=>!v.ready && original.get(v.id)?.ready).length;
      const message = ['Save "' + title + '" with ' + ids.length + ' products and ' + files.length + ' photo changes?',
        low && low + " selling rates are below purchase cost.",
        rows.length > ids.length && "Sizes with the same new product name and category are grouped. Catalogue assignments include all sizes.",
        affected.length && affected.length + " shared product records will change in the library and all their catalogues.",
        other.length && "Also affects " + other.join(", ") + ".",
        reset && reset + " Ready sizes will return to Draft.",
        rule && "Automatically add future Ready products from " + rule + ".",
        initialRule && !rule && "Stop automatic additions. Existing members stay.",
        "New products stay in Draft. No message will be sent."].filter(Boolean).join(" ");
      if (!await confirmAction(message)) return;
      let uploaded = 0;
      for (const row of files) {
        tell("Uploading photo " + (++uploaded) + " of " + files.length);
        const ref = await uploadImage(row.file!, props.profileId);
        const family = edits.get(row.familyId)!;
        if (row.fresh && family.variants.length===1) family.photo=ref;
        else family.variants.find(v=>v.id===row.id)!.overridePhoto=ref;
      }
      const products = [...workspace.families.map(f=>edits.get(f.id) || f), ...[...edits.values()].filter(f=>!families.has(f.id))]
        .map(f=>also[f.id] ? {...f, collections:[...new Set([...f.collections,...also[f.id]])]} : f);
      const next = saveCollectionOrder({...workspace, families:products},title,ids);
      const rules = (workspace.catalogueRules || []).filter(r=>r.name!==title);
      if (rule) rules.push({name:title,category:rule});
      if (rule || initialRule) next.catalogueRules=rules;
      await props.save(next,"Catalogue and sheet saved.");
      props.close();
    } catch(e) { warn(e instanceof Error ? e.message : "Save failed. Check your connection."); tell(""); }
    finally { setBusy(false); saving.current=false; }
  }
  return <form className="smart-sheet" ref={props.formRef} data-dirty={dirty || props.dirty} data-working={busy}
    onSubmit={e=>e.preventDefault()} onKeyDown={e=>{
      if ((e.ctrlKey||e.metaKey) && e.key.toLowerCase()==="s") {e.preventDefault(); void submit()}
      if (e.key==="Enter" && e.target instanceof HTMLInputElement && e.target.matches(".sheet-row input:not([type=checkbox])")) {
        e.preventDefault();
        const inputs=[...e.currentTarget.querySelectorAll<HTMLElement>(".sheet-row :is(input:not([type=file],[type=checkbox]),select)")];
        const next=inputs[inputs.indexOf(e.target)+1];
        if (next) next.focus(); else newLine();
      }
    }} onPaste={e=>{
      const images=Array.from(e.clipboardData.files);
      if (!busy && images.length) {
        e.preventDefault();
        const id=(e.target as HTMLElement).closest<HTMLElement>(".sheet-row")?.dataset.row;
        const row=rows.find(r=>r.id===id);
        if (row && images.length===1) assign(row,images[0]); else photos(images);
      }
    }} onDragOver={e=>e.preventDefault()} onDrop={e=>{
      e.preventDefault(); if(busy)return;
      const id=(e.target as HTMLElement).closest<HTMLElement>(".sheet-row")?.dataset.row;
      const files=Array.from(e.dataTransfer.files), row=rows.find(r=>r.id===id);
      if(row && files.length===1) assign(row,files[0]); else photos(files);
    }}>
    <div className="sheet-head">
      <label>Editing catalogue<input aria-required="true" maxLength={100} value={name} disabled={busy} readOnly={!!props.current}
        placeholder="Enter catalogue name" onChange={e=>rename(e.target.value)}/></label>
      <small>{ids.length} products · {rows.length} sizes · {noPhoto.length} missing photos</small>
      <button type="button" className="primary" disabled={busy} onClick={()=>void submit()}>Save sheet</button>
      {busy && <small role="status">{notice}</small>}
      {scan.current && <button type="button" className="secondary stop-scan" onClick={()=>scan.current?.abort()}>Stop reading</button>}
      {error && <strong role="alert">{error}</strong>}
    </div>
    <fieldset disabled={busy}>
      <div className="sheet-line">
        <button type="button" className="secondary" onClick={()=>picker.current?.click()}><Camera size={17}/> Add photos</button>
        <input hidden ref={picker} type="file" multiple accept="image/jpeg,image/png,image/webp"
          onChange={e=>{photos(Array.from(e.target.files || []));e.target.value=""}}/>
        {!!unnamed.length && <button type="button" className="secondary" onClick={()=>void scanLabels()}>Read {unnamed.length} labels locally</button>}
        <button type="button" className="secondary" onClick={newLine}><Plus size={16}/> New row</button>
        <button type="button" className="secondary" aria-pressed={missing} onClick={()=>filter(!missing)}>{missing?"Show all":"Missing photos"}</button>
      </div>
      <small>Drop or paste up to 50 photos. Filenames suggest products and sizes. Product edits apply to all catalogues.</small>
      <div className="sheet-tools">
        <div className="sheet-line">
          <select aria-label="Category for new rows and rules" value={category} onChange={e=>setCategory(e.target.value)}>
            <option value="">All categories</option>{choices}</select>
          <select value={defaultUnit} aria-label="Unit for new rows" onChange={e=>setUnit(e.target.value)}>
            <option value="">Default unit…</option>{sellingUnits.map(u=><option key={u}>{u}</option>)}</select>
          <input type="search" aria-label="Find existing product" placeholder="Find an existing product" value={search} onChange={e=>find(e.target.value)}/>
        </div>
        {(category||defaultUnit) && rows.some(r=>r.fresh && ((!r.category&&category)||(!r.unit&&defaultUnit))) &&
          <button type="button" className="secondary" onClick={()=>setRows(prev=>prev.map(r=>r.fresh?
            {...r,category:r.category||category,unit:r.unit||defaultUnit}:r))}>Fill blank categories and units</button>}
        {search && <div className="sheet-line">{available.slice(0,8).map(f=><button type="button" key={f.id} className="secondary"
          onClick={()=>{add(productRows(f));find("")}}>+ {f.name} · {f.category}</button>)}{!available.length && "No more matches."}</div>}
        {category && (matches.length>0 || rule!==category) && <div className="sheet-line">
          {!!matches.length && <button type="button" className="secondary" onClick={()=>add(matches.flatMap(productRows))}>
            Add {matches.length} Ready {matches.length===1?"product":"products"}</button>}
          {rule!==category && <button type="button" className="secondary"
            onClick={()=>{setRule(category);if(matches.length)add(matches.flatMap(productRows))}}><WandSparkles size={16}/> {rule && rule!==category?"Replace rule":"Auto-add Ready"}</button>}
        </div>}
        <small>{rule ? "Auto-add · "+rule+" · New Ready products will join this catalogue. Stopping keeps existing members." : "Select a category to add Ready products now or set a rule for future additions."}</small>
        {rule && <button type="button" className="secondary" onClick={()=>setRule("")}>Stop auto-add</button>}
      </div>
      {selection.length>0 && <div className="sheet-line">
        <b>{selection.length} selected</b>
        <select value={target} aria-label="Also add to catalogue" onChange={e=>setTarget(e.target.value)}>
          <option value="">Also add to…</option>{workspace.collections.filter(n=>n!==title).map(n=><option key={n}>{n}</option>)}</select>
        <button type="button" className="secondary" disabled={!target} onClick={()=>{
          const next=Object.assign(Object.create(null),extra);
          for(const id of selection) next[id]=[...new Set([...(extra[id]||[]),target])];
          setExtra(next);select([]);tell("Pending addition to "+target+".");
        }}>Apply</button>
      </div>}
      {!busy && <small role="status">{notice}</small>}
      {!visible.length && <div className="sheet-empty"><Table2 size={24}/>{missing?"No missing photos.":"Start with photos, a new row or an existing product."}</div>}
      {visible.map((r,index)=>{
        const others = [...new Set([...(families.get(r.familyId)?.collections||[]),...(extra[r.familyId]||[])])].filter(n=>n!==title);
        const duplicate = r.fresh && (duplicates.get(key(r.name)+":"+key(r.size))||0)>1;
        return <div className="sheet-row" data-row={r.id} key={r.id}>
          <input type="checkbox" aria-label={"Select product "+r.name+" "+(index+1)} checked={selection.includes(r.familyId)}
            onChange={e=>select(e.target.checked?[...selection,r.familyId]:selection.filter(id=>id!==r.familyId))}/>
          <Photo row={r} choose={file=>assign(r,file)}/>
          <label>Product<input data-name value={r.name} maxLength={100} onChange={e=>update(r,{name:e.target.value})}/></label>
          <label>Category<select value={r.category} onChange={e=>update(r,{category:e.target.value})}><option value="">Choose</option>{choices}</select></label>
          <label>Size<input maxLength={100} value={r.size} onChange={e=>update(r,{size:e.target.value})}/></label>
          <label>Unit<select value={r.unit} onChange={e=>update(r,{unit:e.target.value})}><option value="">Choose</option>{sellingUnits.map(u=><option key={u}>{u}</option>)}</select></label>
          <label>Rate ₹<input inputMode="decimal" value={r.rate} onChange={e=>update(r,{rate:e.target.value})}/></label>
          <button type="button" className="secondary" onClick={()=>void remove(r.familyId)}>Remove</button>
          <small>{[r.brand,duplicate?"Possible duplicate":r.hint,r.file?.name,r.ready?"Previously Ready":"Draft",
            others.length?"Also in "+others.join(", "):"", (families.get(r.familyId)?.variants.length||0)>1?"Name, category and selection apply to every size.":""].filter(Boolean).join(" · ")}</small>
        </div>;
      })}
      {visible.length < (missing?noPhoto:rows).length && <button type="button" className="secondary" onClick={()=>show(limit+50)}>Show more sizes</button>}
      <div className="sheet-line">
        <button type="button" className="secondary" data-dialog-back onClick={async()=>{
          if(!dirty || await confirmAction("Discard sheet changes and return to the builder?")) props.back();
        }}>Back to builder</button>
        <button type="button" className="secondary" onClick={props.cancel}>Cancel</button>
        <small>Enter moves forward · Ctrl+S reviews changes</small>
      </div>
    </fieldset>
  </form>;
}
