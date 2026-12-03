import { effectiveMedia, restoreArchivedVariant } from "../shared/brands.mjs";
import { useEffect, useState } from "react";
import type {RefObject} from "react";
import {applyPhotoAssignments,targetId} from "./photo-assignments";
import type {PhotoAssignment,PhotoTarget} from "./photo-assignments";
import {PhotoDrag,PhotoTargets,PhotoDragWorkspace,PhotoQueue} from "./visual-photo-assignment";
import type { Customer, Family, Variant, Workspace } from "./model";
import { confirmAction } from "./confirm";
import { uploadImage } from "./model";
import { parseCustomers } from "./features/customer-import";
import { ExtractionReview } from "./features/product-entry/ExtractionReview";
import { AIProviderManager } from "./features/product-entry/AIProviderManager";

type Save = (workspace: Workspace, message: string) => Promise<void>;
const toggle = (ids: string[], id: string, on: boolean) => on ? [...ids, id] : ids.filter(value => value !== id);
const message = (error: unknown) => error instanceof Error ? error.message : "Could not complete this operation.";

function ProductSelection({ workspace, chosen, pick }: { workspace: Workspace; chosen: string[]; pick: (ids: string[]) => void }) {
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);
  const matches = workspace.families.filter(item => `${item.name} ${item.category}`.toLowerCase().includes(search.toLowerCase().trim()));
  const pageSize = 30;
  return <fieldset className="sizebox">
    <legend>Choose products</legend>
    <label>Find products<input value={search} onChange={event => { setSearch(event.target.value); setPage(0); }} /></label>
    <div className="top-actions"><button type="button" className="link" disabled={!matches.length}
      onClick={() => pick([...new Set([...chosen, ...matches.map(item => item.id)])])}>Select all matches</button>
      <button type="button" className="link" disabled={!chosen.length} onClick={() => pick([])}>Clear selection</button></div>
    <p>{chosen.length} selected</p>
    <div className="checks">{matches.slice(page * pageSize, (page + 1) * pageSize).map(item =>
      <label className="check" key={item.id}><input type="checkbox" checked={chosen.includes(item.id)}
        onChange={event => pick(toggle(chosen, item.id, event.target.checked))} />{item.name} · {item.category}</label>)}</div>
    {matches.length > pageSize && <div className="top-actions">
      <button type="button" className="secondary" disabled={!page} onClick={() => setPage(page - 1)}>Previous products</button>
      <button type="button" className="secondary" disabled={(page + 1) * pageSize >= matches.length} onClick={() => setPage(page + 1)}>More products</button>
    </div>}
  </fieldset>;
}

export function CustomerImport({ workspace, save, close }: { workspace: Workspace; save: Save; close: () => void }) {
  const [text, setText] = useState("");
  const [review, setReview] = useState<Customer[] | null>(null);
  const [issue, setIssue] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit() {
    if (busy) return;
    setIssue("");
    try {
      if (review) {
        setBusy(true);
        await save({ ...workspace, customers: [...workspace.customers, ...review] }, `Imported ${review.length} customers.`);
        close();
      } else setReview(parseCustomers(text, workspace));
    } catch (error) { setIssue(message(error)); }
    finally { setBusy(false); }
  }
  return <form className="fields" onSubmit={event => { event.preventDefault(); void submit(); }}>
    <p>Paste Name, international phone number, Collection, City, Area, Business Type, and Customer Status from a spreadsheet (last five columns optional). Confirm consent individually before preparing a quotation.</p>
    {review ? <section className="checks" aria-label="Customers to import">
      {review.map(customer => <p key={customer.id}>{customer.name} · +{customer.phone} · {customer.collection}{[customer.businessType,customer.area,customer.city,customer.customerStatus].filter(Boolean).map(value=>" · "+value).join("")}</p>)}
    </section> : <label>Customer rows<textarea autoFocus rows={6} maxLength={200000} data-field-state={text.trim()?"filled":"missing"} placeholder="Paste customer rows here" value={text} onChange={event => setText(event.target.value)} /></label>}
    {issue && <p role="alert">{issue}</p>}
    <footer>{review && <button className="secondary" type="button" disabled={busy} onClick={() => setReview(null)}>Back to paste</button>}
      <button className="primary" disabled={busy || !text.trim()}>{review ? `Import ${review.length} customers` : "Review import"}</button></footer>
  </form>;
}

function Health({ workspace, edit, images }: { workspace: Workspace; edit: (family: Family) => void; images: () => void }) {
  const checks = [
    { title: "Missing effective photo", match: (family: Family, variant: Variant) => !effectiveMedia(family,variant).photo },
    { title: "Unverified sizes", match: (_: Family, variant: Variant) => !variant.ready },
    { title: "Missing selling rate", match: (_: Family, variant: Variant) => !variant.rate },
  ];
  return <div className="fields catalogue-health"><div className="health-overview">{checks.map(({title,match}) => <div key={title} className="health-metric" data-tone={workspace.families.some(f=>f.variants.some(v=>match(f,v)))?(title==="Unverified sizes"?"pending":"missing"):"success"}><small>{title}</small><strong>{workspace.families.filter(f=>f.variants.some(v=>match(f,v))).length}</strong><small>products</small></div>)}</div><button className="secondary" onClick={images}>Open image manager</button>
    {checks.map(({ title, match }) => {
      const affected = workspace.families.filter(family => family.variants.some(variant => match(family, variant)));
      return <details className="fold" key={title} data-tone={affected.length?(title==="Unverified sizes"?"pending":"missing"):"success"}><summary>{title} ({affected.length} products)</summary>
        {affected.length === 0 ? <p>No products need attention.</p> : affected.map(family =>
          <button className="health-product" key={family.id} onClick={() => edit(family)}><span><b>{family.name}</b><small>{family.category}</small></span><span>Review</span></button>)}
      </details>;
    })}
  </div>;
}

function BulkCollections({ workspace, save }: { workspace: Workspace; save: Save }) {
  const [group, setGroup] = useState(workspace.collections[0] ?? "");
  const [mode, setMode] = useState("add");
  const [chosen, pick] = useState<string[]>([]);
  const [state, setState] = useState("");
  const [busy, setBusy] = useState(false);
  async function apply() {
    if (busy || !group || !chosen.length) return;
    if (!await confirmAction(`${mode === "add" ? "Add" : "Remove"} ${chosen.length} selected products ${mode === "add" ? "to" : "from"} ${group}?`)) return;
    setBusy(true); setState("");
    try {
      const selected = new Set(chosen);
      const families = workspace.families.map(family => !selected.has(family.id) ? family : { ...family,
        collections: mode === "add" ? [...new Set([...family.collections, group])] : family.collections.filter(item => item !== group) });
      await save({ ...workspace, families }, "Collection membership updated.");
      pick([]);
    } catch (error) { setState(message(error)); }
    finally { setBusy(false); }
  }
  return <form className="fields" onSubmit={event => { event.preventDefault(); void apply(); }}>
    <div className="pair"><label>Collection<select value={group} onChange={event => setGroup(event.target.value)}>
      {workspace.collections.map(item => <option key={item}>{item}</option>)}
    </select></label><label>Operation<select value={mode} onChange={event => setMode(event.target.value)}>
      <option value="add">Add selected</option><option value="remove">Remove selected</option>
    </select></label></div>
    <ProductSelection workspace={workspace} chosen={chosen} pick={pick} />
    {state && <p role="alert">{state}</p>}
    <button className="primary" disabled={busy || !group || !chosen.length}>Update collection</button>
  </form>;
}

function ImageManager({ workspace, profileId, save, formRef }: { workspace: Workspace; profileId: string; save: Save; formRef?:RefObject<HTMLFormElement|null> }) {
  const [queue,setQueue]=useState<PhotoAssignment[]>([]);
  function stage(target:PhotoTarget,photos:string[]){
    if(busy||!photos.length)return;
    setQueue(old=>{const existing=old.find(item=>targetId(item.target)===targetId(target));const next={target,photos:target.scope==="variant"?photos.slice(0,1):[...new Set([...(existing?.photos||[]),...photos])]};return [...old.filter(item=>targetId(item.target)!==targetId(target)),next]});
  }
  const [photos, setPhotos] = useState<string[]>([]);
  const [offset, setOffset] = useState(0);
  const [next, setNext] = useState<number | null>(null);
  const [reload, setReload] = useState(0);
  const [unassigned, setUnassigned] = useState(false);
  const [picked, pick] = useState<string[]>([]);
  const [chosen, choose] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [issue, setIssue] = useState("");
  const used = new Set(workspace.families.flatMap(family => [family.photo, ...family.gallery, ...family.variants.map(item => item.overridePhoto),...(family.brandImages??[]).flatMap(set=>set.pictures)]));
  useEffect(() => {
    const abort = new AbortController();
    setLoading(true);
    void fetch(`/api/media?offset=${offset}`, { headers: { "X-Owner-Profile": profileId }, signal: abort.signal }).then(async response => {
      if (!response.ok) throw Error("Could not list private images.");
      const page = await response.json();
      setPhotos(page.photos); setNext(page.nextOffset);
    }).catch(error => { if (!abort.signal.aborted) setIssue(message(error)); })
      .finally(() => { if (!abort.signal.aborted) setLoading(false); });
    return () => abort.abort();
  }, [profileId, offset, reload]);

  async function upload(files: File[]) {
    if (busy || !files.length) return;
    if (files.length > 12) { setIssue("Choose up to 12 images at a time."); return; }
    setBusy(true); setIssue("");
    try {
      for (const file of files) {
        const ref = await uploadImage(file, profileId);
        pick(old => [...new Set([...old, ref])]);
      }
    } catch (error) { setIssue(message(error)); }
    finally { setBusy(false); setOffset(0); setReload(value => value + 1); }
  }

  async function assign() {
    if (busy || !queue.length) return;
    setBusy(true); setIssue("");
    try {
      const next=applyPhotoAssignments(workspace,queue);
      await save(next, "Photos assigned. Review any affected branded variants.");
      setQueue([]); choose([]); pick([]);
    } catch (error) { setIssue(message(error)); }
    finally { setBusy(false); }
  }

  const shown = unassigned ? photos.filter(ref => !used.has(ref)) : photos;
  return <form className="fields image-manager-workspace" ref={formRef} data-dirty={queue.length>0} data-working={busy} onSubmit={e=>e.preventDefault()}>
    <div className="photo-workflow-banner"><p className="muted">Drag a photo onto its product, brand or size destination. Or select images and use Queue selected photos. Review before saving.</p><button type="button" className="secondary" disabled={!queue.length||busy} onClick={()=>document.querySelector(".photo-queue")?.scrollIntoView({block:"start",behavior:"instant"})}>Review queue ({queue.length})</button></div>
    <PhotoDragWorkspace stage={stage} busy={busy}>
    <div className="image-manager-layout"><div className="fields media-library-pane">
    <div className="media-upload"><label>Add private images<input type="file" multiple accept="image/jpeg,image/png,image/webp" disabled={busy}
      onChange={event => { void upload(Array.from(event.target.files ?? [])); event.target.value = ""; }} /></label><small>{busy ? "Working…" : "JPEG, PNG or WebP · up to 12 images per upload"}</small></div>
    <label className="check"><input type="checkbox" checked={unassigned} onChange={event => setUnassigned(event.target.checked)} />Show images unused by active products</label>
    {loading ? <p role="status">Loading images…</p> : <div className="media-manager-grid">
      {shown.map((ref,index)=><PhotoDrag key={ref} refPath={ref} index={offset+index+1} selected={picked.includes(ref)} used={used.has(ref)} busy={busy} onPick={on=>pick(old=>toggle(old,ref,on))}/>)}
      {!shown.length && <p className="media-empty">{issue ? "Image list unavailable. Try loading it again." : "No matching images on this page."}</p>}
    </div>}
    <div className="top-actions"><button className="secondary" disabled={!offset || loading} onClick={() => setOffset(offset - 24)}>Previous images</button>
      <button className="secondary" disabled={next === null || loading} onClick={() => next !== null && setOffset(next)}>More images</button>
      <button className="link" disabled={!picked.length} onClick={() => pick([])}>Clear {picked.length} selected images</button>{issue && <button className="secondary" disabled={busy||loading} onClick={()=>{setIssue("");setReload(v=>v+1)}}>Reload images</button>}</div>
    </div><div className="fields media-assignment-pane">
    <PhotoTargets workspace={workspace} picked={picked} chosen={chosen} choose={choose} busy={busy} stage={stage}/>
    <div className="assignment-summary"><b>{picked.length} images selected</b><small>{chosen.length} products selected. Bulk assignment uses shared product galleries.</small></div>
    <button type="button" className="secondary" disabled={busy||!picked.length||!chosen.length} onClick={()=>{for(const familyId of chosen)stage({familyId,scope:"family",key:""},picked)}}>Queue images for {chosen.length} products</button>
    </div></div>
    </PhotoDragWorkspace>
    {issue && <p role="alert">{issue}</p>}
    <PhotoQueue workspace={workspace} queue={queue} busy={busy} remove={target=>setQueue(old=>old.filter(item=>targetId(item.target)!==targetId(target)))} clear={()=>setQueue([])} save={()=>void assign()}/>
  </form>;
}

type Archived<T> = { id: string; parent: string | null; position: number; value: T; archiveBatch: string };
type ArchivedPage<T> = { items: Archived<T>[]; nextCursor: string | null };

async function archivedPage<T>(kind: string, profileId: string, cursor?: string, parent?: string, signal?: AbortSignal): Promise<ArchivedPage<T>> {
  const query = new URLSearchParams({ kind, archived: "true", limit: "50" });
  if (cursor) query.set("after", cursor);
  if (parent) query.set("parent", parent);
  const response = await fetch(`/api/records?${query}`, { headers: { "X-Owner-Profile": profileId }, signal });
  if (!response.ok) throw Error("Could not load archived records.");
  return response.json();
}

function Archive({ workspace, profileId, save }: { workspace: Workspace; profileId: string; save: Save }) {
  const [chosen, choose] = useState<string[]>([]);
  const [families, setFamilies] = useState<ArchivedPage<Omit<Family, "variants">>>({ items: [], nextCursor: null });
  const [variants, setVariants] = useState<ArchivedPage<Variant>>({ items: [], nextCursor: null });
  const [page, setPage] = useState<{ family?: string; variant?: string }>({});
  const [reload, setReload] = useState(0);
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  useEffect(() => {
    const abort = new AbortController();
    void Promise.all([archivedPage<Omit<Family, "variants">>("family", profileId, page.family, undefined, abort.signal),
      archivedPage<Variant>("variant", profileId, page.variant, undefined, abort.signal)])
      .then(([products, sizes]) => { setFamilies(products); setVariants(sizes); })
      .catch(error => { if (!abort.signal.aborted) setIssue(message(error)); });
    return () => abort.abort();
  }, [profileId, page, reload]);

  async function change(action: () => Promise<Workspace>, result: string) {
    if (busy) return;
    setBusy(true); setIssue("");
    try { await save(await action(), result); choose([]); setReload(value => value + 1); }
    catch (error) { setIssue(message(error)); }
    finally { setBusy(false); }
  }

  async function restoreFamily(row: Archived<Omit<Family, "variants">>) {
    return change(async () => {
      const restored: Archived<Variant>[] = [];
      const seen=new Set<string>();
      let cursor: string | undefined;
      if (!row.archiveBatch) throw Error("The archive batch could not be verified.");
      for (let pages=0;;pages++) {
        if(pages>=100)throw Error("Too many archived variants to verify safely. No changes were saved.");
        const results = await archivedPage<Variant>("variant", profileId, cursor, row.id);
        if(!Array.isArray(results.items)||results.items.length>50 ||
          !(results.nextCursor===null||typeof results.nextCursor==="string"&&/^[A-Za-z0-9-]{1,64}$/.test(results.nextCursor)))
          throw Error("The archived variant page could not be verified.");
        for(const item of results.items) {
          if(!item||!item.value||item.value.id!==item.id||item.parent!==row.id||seen.has(item.id))
            throw Error("The archived variant page could not be verified.");
          seen.add(item.id);
          if(item.archiveBatch===row.archiveBatch)restored.push(item);
        }
        if(results.nextCursor===null)break;
        if(!results.items.length||results.nextCursor!==results.items.at(-1)?.id||results.nextCursor===cursor)
          throw Error("The archive cursor could not be verified.");
        cursor=results.nextCursor;
      }
      if (!restored.length) throw Error("The archived product has no restorable variants.");
      if (!Object.values(workspace.departments).flat().includes(row.value.category)) throw Error("Restore the product’s category first.");
      if (row.value.collections.some(collection => !workspace.collections.includes(collection))) throw Error("Restore the product’s original collections first.");
      const family = { ...row.value, variants: restored.sort((a, b) => a.position - b.position).map(item => restoreArchivedVariant(item.value)) };
      const products = [...workspace.families];
      products.splice(row.position, 0, family);
      return { ...workspace, families: products };
    }, "Product restored. Recheck any branded variants before marking Ready.");
  }

  return <section className="fields">
    <ProductSelection workspace={workspace} chosen={chosen} pick={choose} />
    <button className="secondary" disabled={busy || !chosen.length} onClick={async () => {
      if (!await confirmAction(`Archive ${chosen.length} selected products?`)) return;
      const ids = new Set(chosen);
      await change(async () => ({ ...workspace, families: workspace.families.filter(family => !ids.has(family.id)) }), "Products archived.");
    }}>Archive selected products</button>
    <h3>Archived products</h3>
    <p className="muted">Branded variants are restored as Draft. Review their current photos and availability before marking Ready again.</p>
    {families.items.map(row => <button className="secondary" key={row.id} disabled={busy} onClick={() => void restoreFamily(row)}>Restore {row.value.name}</button>)}
    {families.nextCursor && <button className="link" onClick={() => setPage({ ...page, family: families.nextCursor! })}>More archived products</button>}
    <h3>Archived variants</h3>
    {variants.items.map(row => {
      const parent = workspace.families.find(family => family.id === row.parent);
      if (!parent) return null;
      return <button className="secondary" key={row.id} disabled={busy} onClick={() => void change(async () => {
        const sizes = [...parent.variants];
        sizes.splice(row.position, 0, restoreArchivedVariant(row.value));
        return { ...workspace, families: workspace.families.map(family => family.id === parent.id ? { ...family, variants: sizes } : family) };
      }, row.value.brand ? "Branded variant restored. Review it before marking Ready." : "Variant restored.")}>Restore {parent.name} · {[row.value.brand,row.value.variant||row.value.unit].filter(Boolean).join(" · ")}</button>;
    })}
    {variants.nextCursor && <button className="link" onClick={() => setPage({ ...page, variant: variants.nextCursor! })}>More archived variants</button>}
    {(page.family || page.variant) && <button className="link" onClick={() => setPage({})}>Back to first archive page</button>}
    {issue && <p role="alert">{issue}</p>}
  </section>;
}

export function WorkspaceTools({ workspace, profileId, save, edit, records, initialTool, formRef }: { workspace: Workspace; profileId: string;
  save: Save; edit: (family: Family) => void; records: boolean; initialTool?: "Catalogue health" | "Image manager" | "Extraction review"; formRef?:RefObject<HTMLFormElement|null> }) {
  const [tool, setTool] = useState<string>(() => records && (initialTool === "Image manager" || initialTool === "Extraction review") ? initialTool : "Catalogue health");
  const options = ["Catalogue health", "Bulk collections", ...(records ? ["Image manager", "Archive and restore", "Extraction review", "AI providers"] : [])];
  return <div className="fields workspace-tools-body">
    <label className="tool-selector">Tool<select value={tool} onChange={async event => {const next=event.target.value;if(formRef?.current?.dataset.working==="true")return;if(formRef?.current?.dataset.dirty==="true"&&!await confirmAction("Discard pending photo assignments?"))return;setTool(next)}}>{options.map(option => <option key={option}>{option}</option>)}</select></label>
    {tool === "Catalogue health" && <Health workspace={workspace} edit={edit} images={() => records && setTool("Image manager")} />}
    {tool === "Bulk collections" && <BulkCollections workspace={workspace} save={save} />}
    {tool === "Image manager" && <ImageManager workspace={workspace} profileId={profileId} save={save} formRef={formRef} />}
    {tool === "Archive and restore" && <Archive workspace={workspace} profileId={profileId} save={save} />}
    {tool === "Extraction review" && <ExtractionReview workspace={workspace} profileId={profileId} save={save} />}
    {tool === "AI providers" && <AIProviderManager profileId={profileId} />}
  </div>;
}
