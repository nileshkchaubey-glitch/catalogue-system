import { validSku } from "../../editor";
import { belowCost, belowCostMessage, cleanPriceInput, validPrice } from "../../pricing";
import { aboveMrp } from "../../../shared/mrp.mjs";
import { useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { ReactNode, Ref } from "react";
import type { PhotoEntryControls } from "./PhotoFirstEntry";
import { Gallery } from "../../gallery";
import { PackingFields } from "./PackingFields";
import { NameSuggestion } from "./NameSuggestion";
import { EntryPreview } from "./EntryPreview";
import { SizePhotoControl } from "./SizePhotoControl";
import { isPrivatePhoto, SavedPhotoEdit } from "./SavedPhotoEdit";
import { useSizePhotoUpload } from "./size-photo-upload";
import { EntryCollections } from "./EntryCollections";
import { Copy, Trash2, Plus, Package, Tags } from "lucide-react";
import { BrandGallery } from "./BrandGallery";
import { confirmAction } from "../../confirm";
import { departmentNames, departmentOf } from "../../model";
import { useEntryFieldFeedback } from "./field-feedback";
import type { Workspace } from "../../model";
import { copyRowSetup, duplicateEntry, matchingEntryFamilies, newEntry, newRow, parseVariantPaste, prepareNewProduct, rememberEntryCategory, sellingUnits, suggestedEntryCollections } from "./entry";
import type { EntryRow, ProductEntry, SellingUnit } from "./entry";
import { firstPickableCategory, legacyCategoryHint, pickableCategories } from "../taxonomy/master-labels";

export function FastEntryForm({ formRef, workspace, profileId, initialCategory, initialCollection, onSave, close, cancel, photo, photoPanel, skipPhoto }: {
  formRef: Ref<HTMLFormElement>; workspace: Workspace; profileId: string; initialCategory: string;
  initialCollection?: string; photo?: PhotoEntryControls; photoPanel?: ReactNode; skipPhoto?: () => void; onSave: (workspace: Workspace, message: string) => Promise<void>; close: () => void; cancel:()=>void;
}) {
  const [draft, setDraft] = useState(() => photo?.initial.entry ?? newEntry(initialCategory, initialCollection ? [initialCollection] : []));
  const [unit, setUnit] = useState<SellingUnit>(photo?.initial.unit ?? "Piece");
  const [busy, setBusy] = useState(false), [issue, setIssue] = useState(""), [notice, setNotice] = useState("");
  const [dirty, setDirty] = useState(false), [paste, setPaste] = useState(photo?.initial.paste ?? "");
  const [source, setSource] = useState(""), [reuse, setReuse] = useState(false);
  const [recoveryStamp, setRecoveryStamp] = useState<string>();
  const [remember, setRemember] = useState(photo?.initial.remember ?? false);
  useLayoutEffect(() => {
    photo?.checkpoint({ entry: draft, unit, paste, remember });
  }, [photo, draft, unit, paste, remember]);
  const feedback = useEntryFieldFeedback();
  const nameRef = useRef<HTMLInputElement>(null);
  // Only desktop-style pointers get the name box focused on open; on phones it would pop the keyboard up.
  const finePointer = typeof window !== "undefined" && !!window.matchMedia?.("(pointer: fine)").matches;
  const matchHint = useId();
  const gridRef = useRef<HTMLDivElement>(null);
  const addRef = useRef<HTMLButtonElement>(null);
  const pendingFocus = useRef<string | null>(null);
  useLayoutEffect(()=>{
    const target=pendingFocus.current;
    if(!target)return;
    pendingFocus.current=null;
    gridRef.current?.querySelector<HTMLInputElement>(`[data-row-id="${target}"] input[data-field="size"]`)?.focus();
  },[draft.rows]);
  const saving = useRef(false);
  const [editingPhoto, setEditingPhoto] = useState<{ id: string; ref: string }>();
  const [brandRow, setBrandRow] = useState("");
  const [entryVersion, setEntryVersion] = useState(0);
  const patch = (next: Partial<ProductEntry>) => { setDraft(old => ({ ...old, ...next })); setDirty(true); setIssue(""); };
  const rowPatch = (id: string, next: Partial<EntryRow>) => {
    setDraft(old => ({ ...old, rows: old.rows.map(r => r.id === id ? { ...r, ...next } : r) }));
    setDirty(true); setIssue("");
  };
  const sizeUpload = useSizePhotoUpload(profileId, setBusy, (id, overridePhoto) => rowPatch(id, { overridePhoto }));
  function chooseSizePhoto(id: string, file: File) {
    if (busy || saving.current || photo?.busy) return;
    sizeUpload.clear(id);
    if (photo) photo.setVariantPhoto(id, file);
    else void sizeUpload.upload(id, file);
  }
  async function removeSizePhoto(row: EntryRow) {
    if (!await confirmAction("Remove this size photo and use the inherited photo instead?")) return;
    rowPatch(row.id, { overridePhoto: "" });
    sizeUpload.clear(row.id);
  }
  function appendRow(source?:EntryRow) {
    if (busy || saving.current || draft.rows.length>=200) return;
    const row=source?copyRowSetup(source):newRow(unit);
    pendingFocus.current = row.id;
    setDraft(old=>old.rows.length>=200?old:{...old,rows:[...old.rows,row]});setDirty(true);setIssue("");
  }
  const preset = workspace.entryPresets?.find(item => item.category === draft.category);
  function applyPreset() {
    if (!preset) return;
    setUnit(preset.unit);
    if (draft.rows.length === 1 && !draft.rows[0].variant && !draft.rows[0].purchase && !draft.rows[0].rate && !draft.rows[0].mrp)
      rowPatch(draft.rows[0].id, { unit: preset.unit });
  }
  async function keepForLater() {
    if (busy || saving.current) return;
    if (photo) { await photo.pause(); return; }
    saving.current = true; setBusy(true); setIssue("");
    try {
      if (paste.trim()) throw Error("Apply or clear the pasted rows before keeping this entry.");
      const previous = workspace.entryRecovery;
      if(previous && previous.savedAt !== recoveryStamp&&!await confirmAction("Replace the previously saved private entry? Only one recovery entry can be kept at a time."))return;
      await onSave({ ...workspace, entryRecovery: { entry: draft, savedAt: new Date().toISOString() } }, "Private entry saved for later.");
      close();
    } catch (error) { setIssue((error as Error).message); }
    finally { saving.current = false; setBusy(false); }
  }
  async function save(next: boolean) {
    if (busy || saving.current || photo?.busy) return;
    feedback.revealAll();
    setIssue(""); setNotice("");
    if (paste.trim()) { setIssue("Apply or clear the pasted rows before saving."); return; }
    saving.current = true;
    try {
      const timestamp = new Date().toISOString();
      let result = prepareNewProduct(workspace, draft, timestamp, photo?.id);
      photo?.validate(draft);
      const saved = result.families.at(-1)!;
      if (!await confirmAction(`Save draft "${saved.name}"${next ? " and start the next product?" : "?"}`)) return;
      setBusy(true);
      if (photo) {
        await photo.beforeSave();
        result = prepareNewProduct(workspace, await photo.upload(draft), timestamp, photo.id);
      }
      if (recoveryStamp && workspace.entryRecovery?.savedAt === recoveryStamp) delete result.entryRecovery;
      if (remember) result.entryPresets = [...(workspace.entryPresets ?? []).filter(p => p.category !== draft.category), {
        category: draft.category, unit, sizes: [...new Set(draft.rows.map(r => r.variant.trim()).filter(Boolean))].slice(0, 40),
      }];
      await onSave(result, "Product saved as draft.");
      rememberEntryCategory(profileId, draft.category);
      if (photo) {
        await photo.completed({ entry: draft, unit, paste, remember });
        if (!next) close();
        return;
      }
      if (!next) { close(); return; }
      feedback.reset();
      setDraft(newEntry(draft.category, draft.collections, unit));
      setEntryVersion(version => version + 1);
      setPaste(""); setSource(""); setReuse(false); setRecoveryStamp(undefined); setDirty(false);sizeUpload.clear();setBrandRow("");
      setNotice("Saved. Enter the next product.");
      requestAnimationFrame(() => nameRef.current?.focus());
    } catch (error) {
      const message = error instanceof Error ? error.message : "Could not save product.";
      const variantNumber = /^Variant (\d+):/.exec(message)?.[1];
      if (variantNumber) {
        const details = gridRef.current?.querySelectorAll<HTMLDetailsElement>(".entry-variant-more")[Number(variantNumber) - 1];
        if (details) details.open = true;
      }
      setIssue(message);
    }
    finally { saving.current = false; setBusy(false); }
  }
  async function copy() {
    const family = workspace.families.find(f => f.id === source);
    if (!family || busy) return;
    if (draft.rows.some(row => photo?.assignedVariant(row.id))) { setIssue("Move assigned size photos to shared photos before using a template."); return; }
    if ((dirty || paste.trim()) && !await confirmAction("Replace the current entry with a product template?")) return;
    const copy = duplicateEntry(family, reuse);
    feedback.reset();
    sizeUpload.clear();setBrandRow("");setDraft(copy); setRecoveryStamp(undefined); setUnit(copy.rows[0]?.unit ?? "Piece"); setPaste(""); setDirty(true); setIssue("");
    nameRef.current?.focus();
  }
  async function applyPaste() {
    try {
      if (draft.rows.some(row => photo?.assignedVariant(row.id))) throw Error("Move assigned size photos to shared photos before replacing size rows.");
      const rows = parseVariantPaste(paste, unit);
      if (draft.rows.some(r => r.variant || r.unit !== unit || r.sku || r.purchase || r.rate || r.mrp || r.brand || r.overridePhoto || r.itemsPerPack!==undefined || r.packsPerCarton!==undefined) && !await confirmAction("Replace the current variant rows with the pasted rows?")) return;
      sizeUpload.clear();setBrandRow("");patch({ rows }); setPaste("");
    } catch (error) { setIssue(error instanceof Error ? error.message : "Invalid paste."); }
  }
  const department = departmentOf(workspace.departments, draft.category);
  const nameMatches = useMemo(() => matchingEntryFamilies(workspace.families, draft.name), [workspace.families, draft.name]);
  const collectionSuggestions = useMemo(() => suggestedEntryCollections(workspace, draft.category), [workspace, draft.category]);
  const otherCategories = [...new Set(nameMatches.map(family => family.category))].slice(0, 3);
  const matchMessage = nameMatches.some(family => family.category === draft.category)
    ? "This product name already exists in this category. Edit the existing product."
    : otherCategories.length ? "This name also appears in " + otherCategories.join(", ") + ". Check the product and category." : "";
  const preview = photo?.preview(draft) ?? draft;
  const addSize = <button ref={addRef} type="button" className="secondary entry-add-row" disabled={draft.rows.length>=200} onClick={() => appendRow()}><Plus size={17} aria-hidden="true"/>Add size</button>;
  return <form className={"entry-workspace fast-entry-workspace" + (photo ? " photo-first-form" : "")} ref={formRef} noValidate
    data-dirty={photo ? photo.checkpointBlocked : dirty || !!paste.trim()} data-working={busy || !!photo?.busy || !!photo?.checkpointPending}
    onSubmit={e => e.preventDefault()}
    onKeyDown={e => {
      if (e.target instanceof Element && e.target.closest("dialog") !== e.currentTarget.closest("dialog")) return;
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.repeat || document.querySelector("dialog[data-confirm][open]")) return;
      if (e.key.toLowerCase() === "s" || e.key === "Enter") { e.preventDefault(); void save(e.key === "Enter"); }
    }}>

    <fieldset disabled={busy} className="fields">
      {!photo && workspace.entryRecovery && <button type="button" className="secondary" onClick={async () => {
        const recovery = workspace.entryRecovery;
        const recovered = recovery?.entry;
        if (!recovered || ((dirty || !!paste.trim()) && !await confirmAction("Replace the current entry with the saved private entry?"))) return;
        if (!departmentOf(workspace.departments, recovered.category)) { setIssue("The saved category is unavailable."); return; }
        feedback.reset();
        sizeUpload.clear();setBrandRow("");setDraft(recovered); setRecoveryStamp(recovery.savedAt); setUnit(recovered.rows[0]?.unit ?? "Piece"); setDirty(true); setPaste("");
      }}>Restore saved private entry</button>}
      <div className="entry-top"><section className="sizebox product-details" aria-label="Product details">
        <h3 className="entry-title"><Package size={18} aria-hidden="true" />Product details</h3>
        <label>Product name<input enterKeyHint="next" onKeyDown={event => {
          if (event.key === "Enter" && !event.shiftKey && !event.ctrlKey && !event.metaKey && !event.altKey && !event.nativeEvent.isComposing) {
            event.preventDefault();
            gridRef.current?.querySelector<HTMLInputElement>('input[data-field="size"]')?.focus();
          }
        }} required {...feedback.field("name", draft.name, true)} placeholder="Enter product name" aria-describedby={matchMessage ? matchHint : undefined} ref={nameRef} data-dialog-focus={finePointer ? "" : undefined} maxLength={100} value={draft.name} onChange={e => patch({ name: e.target.value })} /></label>
        <NameSuggestion name={draft.name} brands={draft.rows.map(r=>r.brand??"")} apply={name=>patch({name})} disabled={busy}/>
        {matchMessage && <p id={matchHint} className="muted" role="status">{matchMessage}</p>}
        <div className="pair">
          <label>Department<select value={department} onChange={e => patch({ category: firstPickableCategory(workspace.departments, e.target.value) })}>
            {departmentNames(workspace.departments, workspace.departmentOrder).map(d => <option key={d}>{d}</option>)}</select></label>
          <label>Category<select value={draft.category} onChange={e => patch({ category: e.target.value })}>
            {pickableCategories(workspace.departments, department, draft.category).map(c => <option key={c}>{c}</option>)}</select>{legacyCategoryHint(workspace.departments, draft.category) && <small className="mrp-warning">{legacyCategoryHint(workspace.departments, draft.category)}</small>}</label>
        </div>
        <EntryCollections key={entryVersion} choices={workspace.collections} selected={draft.collections}
          suggestions={collectionSuggestions} change={collections => patch({collections})} />
      </section>{!photo && <div className="entry-photo-stack fast-entry-shared">
        <Gallery key={entryVersion} profileId={profileId} pictures={[draft.photo, ...draft.gallery].filter(Boolean)}
          change={([photo = "", ...gallery]) => patch({ photo, gallery })} busy={busy} setBusy={setBusy} heading="Shared photos" clipboard/>
      </div>}</div>
      {photoPanel}
      <section className="sizebox entry-pricing">
        <header>
          <div className="pricing-heading"><h3 className="entry-title"><Tags size={18} aria-hidden="true" />Sizes & pricing</h3><small>INR per selling unit</small></div>
          {photo && addSize}
        </header>
        {preset && <datalist id="entry-size-presets">{preset.sizes.map(size => <option value={size} key={size} />)}</datalist>}
        <div ref={gridRef} className="fast-entry-grid" role="group" aria-label="Variant rows" onKeyDown={event=>{
          if(event.key!=="Enter"||event.ctrlKey||event.metaKey||event.altKey||event.shiftKey||event.nativeEvent.isComposing||!(event.target instanceof HTMLInputElement))return;
          event.preventDefault();
          const cells=Array.from(event.currentTarget.querySelectorAll<HTMLInputElement|HTMLSelectElement>("input[data-field]:enabled,select[data-field]:enabled"))
            .filter(cell => !cell.closest("details:not([open])"));
          const index=cells.indexOf(event.target);
          if(index>=0)(cells[index+1]??addRef.current)?.focus();
        }}>
          {draft.rows.map((r,i) => {
            const queued = photo?.assignedVariant(r.id);
            const pending = photo?.variantThumbnail(r.id);
            const queuedStatus = photo?.variantPhotoStatus(r.id);
            const immediateStatus = sizeUpload.status?.id === r.id ? sizeUpload.status : undefined;
            const status = immediateStatus ?? queuedStatus;
            const retry = queuedStatus?.retry ?? (sizeUpload.canRetry(r.id) ? () => sizeUpload.retry(r.id) : undefined);
            const brandTarget = brandRow === r.id && r.brand?.trim();
            const fit = photo?.variantFitLabel(r.id);
            const edit = queued ? photo?.canEditVariantPhoto(r.id) ? () => photo.editVariantPhoto(r.id) : undefined
              : r.overridePhoto && isPrivatePhoto(r.overridePhoto) ? () => setEditingPhoto({ id: r.id, ref: r.overridePhoto! }) : undefined;
            const sizePhoto = <SizePhotoControl product={preview} variant={{ ...r, overridePhoto: r.overridePhoto ?? "" }}
              pending={pending} label={"variant " + (i + 1)} disabled={busy || !!photo?.busy}
              onFiles={files => chooseSizePhoto(r.id, files[0])} changeLabel={queued || r.overridePhoto ? "Replace photo" : "Add photo"}
              reject={warning => sizeUpload.report(r.id, warning)} edit={edit}
              remove={queued ? () => photo?.removeVariantPhoto(r.id) : r.overridePhoto ? () => void removeSizePhoto(r) : undefined}>
              {fit && <button type="button" className="link entry-size-photo-button" disabled={!!photo?.busy} onClick={() => photo?.toggleVariantFit(r.id)}>{fit}</button>}
              {status && <small role={status.failed ? "alert" : "status"}>{status.message}</small>}
              {status?.failed && retry && <button type="button" className="secondary entry-size-photo-button" aria-label={"Retry photo for variant " + (i + 1)} disabled={!!photo?.busy} onClick={retry}>Retry</button>}
            </SizePhotoControl>;
            return <div className="fast-entry-row" key={r.id} data-row-id={r.id}>
            <label><span className="entry-cell-label">Size {i+1}</span><input aria-label={"Size"+" for variant "+(i+1)} data-field="size" enterKeyHint="next" {...feedback.field(r.id, r.variant, draft.rows.length>1)} placeholder="Size" maxLength={100} list={preset ? "entry-size-presets" : undefined} value={r.variant} onChange={e => rowPatch(r.id,{variant:e.target.value})}/></label>
            <label><span className="entry-cell-label">Unit</span><select data-field="unit" aria-label={"Unit for variant "+(i+1)} value={r.unit} onChange={e => rowPatch(r.id,{unit:e.target.value as SellingUnit})}>{sellingUnits.map(u => <option key={u}>{u}</option>)}</select></label>
            <label><span className="entry-cell-label">Rate (₹)</span><input aria-label={"Selling rate"+" for variant "+(i+1)} data-field="rate" onBlur={e => { const c = cleanPriceInput(e.target.value); if (c !== e.target.value) rowPatch(r.id, {rate: c}); }} data-field-state={r.rate.trim()?(validPrice(r.rate)?"filled":"invalid"):"optional"} placeholder="Pending" enterKeyHint="next" inputMode="decimal" value={r.rate} onChange={e => rowPatch(r.id,{rate:e.target.value})}/></label>
            {photo ? <details className="entry-size-photo-fold" data-error={status?.failed || undefined}>
              <summary>{status?.failed ? "Check size photo" : queued || r.overridePhoto ? "Size photo added" : "Size photo"}</summary>
              {sizePhoto}
            </details> : sizePhoto}
            <details className="entry-variant-more">
              <summary>{r.brand?.trim() ? `More details · ${r.brand.trim()}` : "More details"}{!photo && <small>Brand, cost, MRP, SKU & packing</small>}</summary>
              <div className="entry-variant-fields">
            <label><span className="entry-cell-label">Brand <small>Optional</small></span><input aria-label={"Brand"+" for variant "+(i+1)} data-field="brand" enterKeyHint="next" maxLength={100} value={r.brand??""} onChange={event=>rowPatch(r.id,{brand:event.target.value})}/></label>
            <label><span className="entry-cell-label">Purchase cost</span><input aria-label={"Purchase cost"+" for variant "+(i+1)} data-field="purchase" onBlur={e => { const c = cleanPriceInput(e.target.value); if (c !== e.target.value) rowPatch(r.id, {purchase: c}); }} data-field-state={r.purchase.trim()?(validPrice(r.purchase)?"filled":"invalid"):"optional"} placeholder="Optional cost" enterKeyHint="next" inputMode="decimal" value={r.purchase} onChange={e => rowPatch(r.id,{purchase:e.target.value})}/></label>
            <label><span className="entry-cell-label">MRP <small>Optional</small></span><input aria-label={"MRP"+" for variant "+(i+1)} data-field="mrp" onBlur={e => { const c = cleanPriceInput(e.target.value); if (c !== e.target.value) rowPatch(r.id, {mrp: c}); }} data-field-state={r.mrp?.trim()?(validPrice(r.mrp)?"filled":"invalid"):"optional"} placeholder="Optional" enterKeyHint="next" inputMode="decimal" value={r.mrp??""} onChange={e => rowPatch(r.id,{mrp:e.target.value})}/></label>
            <div className="entry-row-actions"><button type="button" className="secondary iconbtn" title="Copy brand and unit into a new row" aria-label={"Copy setup for variant "+(i+1)} disabled={draft.rows.length>=200} onClick={()=>appendRow(r)}><Copy size={16} aria-hidden="true"/></button><button type="button" className="secondary iconbtn remove-entry" title="Remove draft variant" disabled={draft.rows.length===1} aria-label={"Remove variant "+(i+1)} onClick={async () => { if (photo?.assignedVariant(r.id)) { setIssue("Move this size’s queued photo before removing the size."); return; } if (await confirmAction("Remove this draft variant?")) patch({ rows:draft.rows.filter(x=>x.id!==r.id) }); }}><Trash2 size={16} aria-hidden="true"/></button></div>
            <label className="fast-entry-sku">SKU <small>Optional</small><input aria-label={"SKU for variant "+(i+1)} data-field="sku" maxLength={64} aria-invalid={!!r.sku && !validSku(r.sku)} data-field-state={!r.sku?"optional":validSku(r.sku)?"filled":"invalid"} value={r.sku??""} onChange={event=>rowPatch(r.id,{sku:event.target.value})}/></label>
            <PackingFields value={r} onChange={next=>rowPatch(r.id,next)} label={"variant "+(i+1)} compact/>
            {r.brand?.trim() && <button type="button" className="link entry-brand-photos" aria-expanded={!!brandTarget} onClick={() => setBrandRow(brandTarget ? "" : r.id)}>{brandTarget ? "Close brand photos" : "Brand photos"}</button>}
            {brandTarget && <div className="entry-brand-gallery"><BrandGallery key={brandTarget} brands={[brandTarget]} sets={draft.brandImages} change={brandImages=>patch({brandImages})} profileId={profileId} busy={busy} setBusy={setBusy} target={brandTarget}/></div>}
              </div>
            </details>
            {aboveMrp(r.rate,r.mrp)&&<small className="mrp-warning">Selling rate exceeds MRP. Review both prices.</small>}
            {belowCost(r.rate,r.purchase)&&<small className="mrp-warning">{belowCostMessage}</small>}
          </div>;
          })}
        </div>
        {!photo && addSize}
      </section>
      <details className="fold entry-extra-tools"><summary>Entry tools <small>{photo ? "Defaults & Excel" : "Defaults, templates & Excel"}</small></summary>
        {preset && <button type="button" className="secondary" onClick={applyPreset}>Use saved default unit ({preset.unit})</button>}
        {!photo && <div className="entry-grid-tools"><label>Default selling unit<select value={unit} onChange={e => {
          const selected = e.target.value as SellingUnit;
          setUnit(selected);setDirty(true);
          if (draft.rows.length === 1 && !draft.rows[0].variant && !draft.rows[0].purchase && !draft.rows[0].rate && !draft.rows[0].mrp)
            rowPatch(draft.rows[0].id, {unit:selected});
        }}>{sellingUnits.map(u => <option key={u}>{u}</option>)}</select></label>
        <small className="entry-key-tip">Enter: next cell · Ctrl+S: save · Ctrl+Enter: save &amp; next</small></div>}
        {!photo && <details className="fold"><summary>Use an existing product as a template</summary>
          <label>Existing product<select value={source} onChange={e => setSource(e.target.value)}>
            <option value="">Choose product</option>{workspace.families.map(f => <option key={f.id} value={f.id}>{f.name} · {f.category}</option>)}
          </select></label>
          <label className="check"><input type="checkbox" checked={reuse} onChange={e => setReuse(e.target.checked)} />Reuse shared photos (verify before publishing)</label>
          <button type="button" className="secondary" disabled={!source} onClick={() => void copy()}>Copy as new draft</button>
          <small>Prices, variant photos, readiness and history are never copied.</small>
        </details>}
        {!photo && <details className="fold"><summary>Product overview</summary>
          <EntryPreview product={draft} variants={draft.rows.map(row=>({...row,overridePhoto:row.overridePhoto??""}))}/>
        </details>}
        <label className="check"><input type="checkbox" checked={remember} onChange={event => {setRemember(event.target.checked);setDirty(true)}} />Save these size suggestions and default unit for this category</label>
        <details className="fold"><summary>Paste variant rows from Excel</summary>
          <label>Size, Unit, Purchase, Selling, MRP, Brand, SKU, Items per Pack, Packs per Carton (tab-separated; trailing fields optional)<textarea rows={4} value={paste} onChange={e => setPaste(e.target.value)} /></label>
          <button type="button" className="secondary" disabled={!paste.trim()} onClick={async () => { if (await confirmAction("Clear the unapplied pasted variant rows?")) setPaste(""); }}>Clear pasted rows</button>
          <button type="button" className="secondary" disabled={!paste.trim()} onClick={() => void applyPaste()}>Apply pasted rows</button>
        </details>
      </details>
      {!draft.rows.some(row => row.id === brandRow && row.brand?.trim()) && <BrandGallery brands={draft.rows.map(row=>row.brand??"")} sets={draft.brandImages}
        change={brandImages=>patch({brandImages})} profileId={profileId} busy={busy} setBusy={setBusy}/>}
    </fieldset>
    {editingPhoto && <SavedPhotoEdit photo={editingPhoto.ref} profileId={profileId} close={() => setEditingPhoto(undefined)}
      apply={ref => rowPatch(editingPhoto.id, { overridePhoto: ref })}/>}
    <footer className="entry-savebar">
      {issue && <p className={photo ? "photo-save-error" : "entry-save-error"} role="alert">{issue}</p>}
      {notice && !dirty && !paste.trim() && !issue
        ? <small role="status">{notice}</small>
        : <small>{draft.rows.length} {draft.rows.length===1?"variant":"variants"} · Private draft</small>}
      {photo ? <>
        <button type="button" className="link" data-keep-entry disabled={busy || photo.busy} onClick={() => void keepForLater()}>Pause photo entry</button>
        {skipPhoto && <button type="button" className="link" disabled={busy || photo.busy || photo.checkpointBlocked} onClick={skipPhoto}>Skip for now</button>}
      </> : <>
        <button type="button" className="secondary" disabled={busy} onClick={cancel}>Cancel</button>
        <button type="button" className="secondary" data-keep-entry disabled={busy || (!dirty&&!paste.trim())} onClick={() => void keepForLater()}>Keep for later</button>
      </>}
      <button type="button" className="secondary" aria-keyshortcuts="Control+s Meta+s" disabled={busy || photo?.busy} onClick={() => void save(false)}>Save Draft</button>
      <button type="button" className="primary" aria-keyshortcuts="Control+Enter Meta+Enter" disabled={busy || photo?.busy} onClick={() => void save(true)}>{busy?"Working…":"Save & Next"}</button></footer>
  </form>;
}
