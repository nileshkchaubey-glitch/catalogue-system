import { needsRate } from "./features/catalogue-browser/view.mjs";
import { privatePhotoPage } from "./private-photo-page";
import { effectiveMedia, restoreArchivedVariant } from "../shared/brands.mjs";
import { useEffect, useState, useRef, useMemo, useId } from "react";
import { Activity, Archive as ArchiveIcon, CheckCircle2, ChevronRight, ClipboardCheck, FileSearch, Folders, ImageOff, Images, IndianRupee, Ruler, ScanSearch, Tags } from "lucide-react";
import type {RefObject} from "react";
import {applyPhotoAssignments,targetId} from "./photo-assignments";
import type {PhotoAssignment,PhotoTarget} from "./photo-assignments";
import {PhotoDrag,PhotoTargets,PhotoDragWorkspace,PhotoQueue} from "./visual-photo-assignment";
import type { Customer, Family, Variant, Workspace } from "./model";
import { confirmAction } from "./confirm";
import { uploadImage } from "./model";
import { PhotoDropPicker } from "./features/product-entry/PhotoDropPicker";
import { parseCustomers } from "./features/customer-import";
import { ExtractionReview } from "./features/product-entry/ExtractionReview";
import { ArchiveProducts } from "./features/catalogue-browser/ArchiveProducts";
import { sameValue } from "../shared/workspace-records.mjs";
import { SizeTextCleanup } from "./features/product-entry/SizeTextCleanup";
import { PhotoNameMatch, PhotoTypeReview } from "./features/product-entry/PhotoTools";

type Save = (workspace: Workspace, message: string) => Promise<void>;
const toggle = (ids: string[], id: string, on: boolean) => on ? [...ids, id] : ids.filter(value => value !== id);
const message = (error: unknown) => error instanceof Error ? error.message : "Could not complete this operation.";

type SelectionPosition={search:string;page:number};
function ProductSelection({ workspace, chosen, pick, disabled=false, position, setPosition }: { workspace: Workspace; chosen: string[]; pick: (ids: string[]) => void; disabled?:boolean; position:SelectionPosition;setPosition:(value:SelectionPosition)=>void }) {
  const {search}=position;
  const matches = workspace.families.filter(item => `${item.name} ${item.category}`.toLowerCase().includes(search.toLowerCase().trim()));
  const pageSize = 30;
  const page=Math.min(position.page,Math.max(0,Math.ceil(matches.length/pageSize)-1));
  return <fieldset className="sizebox" disabled={disabled}>
    <legend>Choose products</legend>
    <label>Find products<input value={search} onChange={event => { setPosition({search:event.target.value,page:0}); pick([]); }} /></label>
    <div className="top-actions"><button type="button" className="link" disabled={!matches.length}
      onClick={() => pick(matches.map(item => item.id))}>Select all matches</button>
      <button type="button" className="link" disabled={!chosen.length} onClick={() => pick([])}>Clear selection</button></div>
    <p>{chosen.length} selected · {matches.length} matching products</p><small>Changing search clears selection. Select all matches includes products on every page.</small>
    <div className="checks">{matches.slice(page * pageSize, (page + 1) * pageSize).map(item =>
      <label className="check" key={item.id}><input type="checkbox" checked={chosen.includes(item.id)}
        onChange={event => pick(toggle(chosen, item.id, event.target.checked))} />{item.name} · {item.category}</label>)}</div>
    {matches.length > pageSize && <div className="top-actions">
      <button type="button" className="secondary" disabled={!page} onClick={() => setPosition({...position,page:page-1})}>Previous products</button>
      <button type="button" className="secondary" disabled={(page + 1) * pageSize >= matches.length} onClick={() => setPosition({...position,page:page+1})}>More products</button>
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
  return <form className="fields" data-dirty={!!text.trim()||!!review} data-working={busy} onSubmit={event => { event.preventDefault(); void submit(); }}>
    <p>Paste Name, international phone number, Collection, City, Area, Business Type, and Customer Status from a spreadsheet (last five columns optional). Confirm consent individually before preparing a quotation.</p>
    {review ? <section className="checks" aria-label="Customers to import">
      {review.map(customer => <p key={customer.id}>{customer.name} · +{customer.phone} · {customer.collection}{[customer.businessType,customer.area,customer.city,customer.customerStatus].filter(Boolean).map(value=>" · "+value).join("")}</p>)}
    </section> : <label>Customer rows<textarea data-dialog-focus rows={6} maxLength={200000} data-field-state={text.trim()?"filled":undefined} placeholder="Paste customer rows here" value={text} onChange={event => setText(event.target.value)} /></label>}
    {issue && <p role="alert">{issue}</p>}
    <footer>{review && <button className="secondary" type="button" data-dialog-back disabled={busy} onClick={() => setReview(null)}>Back to paste</button>}
      <button className="primary" disabled={busy || !text.trim()}>{review ? `Import ${review.length} customers` : "Review import"}</button></footer>
  </form>;
}

type ReviewProduct = (family: Family, variantId?: string) => void;
const checks = [
  { title: "Missing photos", Icon: ImageOff, help: "These sizes have no size, brand or shared product photo.",
    match: (family: Family, variant: Variant) => !effectiveMedia(family,variant).photo },
  { title: "Unverified sizes", Icon: ClipboardCheck, help: "Check these draft sizes before marking them Ready.",
    match: (_: Family, variant: Variant) => !variant.ready },
  { title: "Missing rates", Icon: IndianRupee, help: "Add a selling rate or keep Ask for quote where appropriate.",
    match: (_: Family, variant: Variant) => needsRate(variant) },
];
const countLabel = (n: number, noun: string) => n + " " + noun + (n === 1 ? "" : "s");
function sizeLabel(v: Variant, family: Family) {
  return [v.brand, v.variant || "Size " + (family.variants.indexOf(v) + 1), v.unit, v.sku, v.askForQuote && "Ask for quote"].filter(Boolean).join(" · ");
}

function Health({ workspace, edit, images }: { workspace: Workspace; edit: ReviewProduct; images?: () => void }) {
  const listId = useId();
  const [selection, select] = useState<number>();
  const [search, setSearch] = useState("");
  const [limit, setLimit] = useState(30);
  const reports = useMemo(() => checks.map(check => {
    const products = workspace.families.map(family => ({
      family, sizes: family.variants.filter(v => check.match(family, v))
    })).filter(row => row.sizes.length);
    return { ...check, products, total: products.reduce((n, row) => n + row.sizes.length, 0) };
  }), [workspace.families]);
  const active = selection ?? Math.max(0, reports.findIndex(report => report.total));
  const report = reports[active];
  const query = search.trim().toLowerCase();
  const results = useMemo(() => !query ? report.products : report.products.flatMap(row => {
    const {family, sizes} = row;
    if ([family.name, family.category, ...family.collections].some(s => s.toLowerCase().includes(query))) return [row];
    const matching = sizes.filter(v => sizeLabel(v, family).toLowerCase().includes(query));
    return matching.length ? [{family, sizes: matching}] : [];
  }), [report, query]);
  function review(family: Family, variant: Variant) {
    return <button type="button" className="health-product" key={variant.id} onClick={() => edit(family, variant.id)}
      title={"Review " + family.name}>
      <span>{sizeLabel(variant, family)}</span>
      <span>Review <ChevronRight size={15} aria-hidden="true"/></span>
    </button>;
  }
  return <div className="fields catalogue-health">
    <div className="health-overview" role="group" aria-label="Choose a check">
      {reports.map(({title, Icon, products, total}, index) =>
        <button type="button" key={title} className="health-metric" data-tone={!total ? "success" : index === 1 ? "pending" : "missing"} aria-pressed={active === index} aria-controls={listId}
          onClick={() => { select(index); setSearch(""); setLimit(30); }}>
          <span><Icon size={17} aria-hidden="true"/>{title}</span>
          <strong>{products.length}</strong>
          <small>{products.length === 1 ? "product" : "products"} · {countLabel(total, "size")}</small>
        </button>)}
    </div>
    <section className="health-report" id={listId} aria-label={report.title}>
      <p>{report.help}</p>
      <div className="health-actions">
        {!!report.total && <input type="search" value={search} placeholder="Find a product, collection, size or SKU"
          aria-label="Search affected products" onChange={event => { setSearch(event.target.value); setLimit(30); }}/>}
        {images && active === 0 && <button type="button" className="secondary" onClick={images}><Images size={16} aria-hidden="true"/>Open image manager</button>}
      </div>
      <small role="status">{!report.total ? <><CheckCircle2 size={16} aria-hidden="true"/> No products need attention.</> :
        !results.length ? "No matches. Try another search." : countLabel(results.length, "product") + " · " + report.title}</small>
      {results.slice(0, limit).map(({family, sizes}) =>
        <article className="health-row" key={family.id}>
          <div><b>{family.name}</b><small>{family.category}</small></div>
          <div>
            {review(family, sizes[0])}
            {sizes.length > 1 && <details>
              <summary>{countLabel(sizes.length - 1, "more size")}</summary>
              {sizes.slice(1).map(v => review(family, v))}
            </details>}
          </div>
        </article>)}
      {results.length > limit && <button type="button" className="secondary" onClick={() => setLimit(limit + 30)}>Show more products</button>}
    </section>
  </div>;
}

function BulkCollections({ workspace, save, formRef }: { workspace: Workspace; save: Save; formRef?:RefObject<HTMLFormElement|null> }) {
  const [group, setGroup] = useState(workspace.collections[0] ?? "");
  const [mode, setMode] = useState("add");
  const [chosen, pick] = useState<string[]>([]);
  const [position,setPosition]=useState<SelectionPosition>({search:"",page:0});
  const [review, setReview]=useState<{ids:string[];group:string;mode:string;products:Family[]}|null>(null);
  const [reviewPage,setReviewPage]=useState(0);
  const [state, setState] = useState("");
  const [busy, setBusy] = useState(false);
  const saving=useRef(false);
  const selected=new Set(chosen);
  const products=workspace.families.filter(f=>selected.has(f.id));
  const changed=products.filter(f=>f.collections.includes(group)!==(mode==="add"));
  const stale=!!review&&(!workspace.collections.includes(review.group)||!sameValue(products,review.products)||!sameValue(chosen,review.ids)||group!==review.group||mode!==review.mode);
  const next={...workspace,families:workspace.families.map(f=>!selected.has(f.id)||f.collections.includes(group)===(mode==="add")?f:{...f,collections:mode==="add"?[...f.collections,group]:f.collections.filter(c=>c!==group)})};
  const tooLarge=changed.length>1000;
  const pages=Math.max(1,Math.ceil(changed.length/30)), currentPage=Math.min(reviewPage,pages-1);
  async function apply() {
    if(busy||saving.current||!workspace.collections.includes(group)||!changed.length||products.length!==selected.size||stale||tooLarge)return;
    setState("");
    if(!review){setReview({ids:[...chosen],group,mode,products:structuredClone(products)});setReviewPage(0);return;}
    saving.current=true;setBusy(true);
    try{
      await save(next,"Collection membership updated.");
      pick([]);setReview(null);
    }catch(error){setState(message(error));}
    finally{saving.current=false;setBusy(false);}
  }
  return <form ref={formRef} data-dirty={!!chosen.length||!!review} data-working={busy} className="fields" onSubmit={event=>{event.preventDefault();void apply();}}>
    {!review?<><div className="pair"><label>Collection<select value={group} disabled={busy} onChange={event=>{setGroup(event.target.value);setState("");}}>
      <option value="" disabled>Choose collection</option>{workspace.collections.map(item=><option key={item}>{item}</option>)}
    </select></label><label>Operation<select value={mode} disabled={busy} onChange={event=>{setMode(event.target.value);setState("");}}>
      <option value="add">Add selected</option><option value="remove">Remove selected</option>
    </select></label></div>
    <ProductSelection workspace={workspace} chosen={chosen} pick={pick} disabled={busy} position={position} setPosition={setPosition}/>
    <small>{changed.length} products will change; {products.length-changed.length} already match this operation.</small>
    </>:<section className="archive-scope" aria-label="Collection membership review">
      <h3>{mode==="add"?"Add to":"Remove from"} {group}</h3>
      <strong>{changed.length} products will change; {products.length-changed.length} unchanged</strong>
      <p>Only collection membership changes. Products, prices, photos and quotation history are preserved.</p>
      <ul>{changed.slice(currentPage*30,(currentPage+1)*30).map(f=><li key={f.id}>{f.name} — {f.category}</li>)}</ul>
      {pages>1&&<div className="top-actions"><button type="button" className="secondary" disabled={busy||!currentPage} onClick={()=>setReviewPage(currentPage-1)}>Previous products</button><small>Page {currentPage+1} of {pages}</small><button type="button" className="secondary" disabled={busy||currentPage+1>=pages} onClick={()=>setReviewPage(currentPage+1)}>Next products</button></div>}
    </section>}
    {stale&&<p role="alert">The selected products changed. Go back and review again.</p>}
    {tooLarge&&<p role="alert">Select a smaller batch. At most 1,000 product records can change at once.</p>}
    {products.length!==selected.size&&<p role="alert">The selection contains unavailable products. Clear selection and select again.</p>}
    {state&&<p role="alert">{state}</p>}
    <footer>{review&&<button type="button" className="secondary" data-dialog-back disabled={busy} onClick={()=>{setReview(null);setState("");}}>Back to selection</button>}
    <button className="primary" disabled={busy||!workspace.collections.includes(group)||!changed.length||products.length!==selected.size||stale||tooLarge}>{busy?"Saving...":review?"Confirm collection changes":"Review collection changes"}</button></footer>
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
    void privatePhotoPage(profileId, offset, abort.signal).then(page => {
      if (!abort.signal.aborted) { setPhotos(page.photos); setNext(page.nextOffset); }
    }).catch(error => { if (!abort.signal.aborted) setIssue(message(error)); })
      .finally(() => { if (!abort.signal.aborted) setLoading(false); });
    return () => abort.abort();
  }, [profileId, offset, reload]);

  const pendingUpload = useRef(false);
  const [failedFiles, setFailedFiles] = useState<File[]>([]);
  const [uploadStatus, setUploadStatus] = useState("");
  async function upload(files: File[]) {
    if (busy || pendingUpload.current || !files.length) return;
    if (files.length > 12) { setIssue("Choose up to 12 photos at a time."); return; }
    pendingUpload.current = true;
    setBusy(true);
    setIssue("");
    setFailedFiles([]);
    const failures: { file: File; message: string }[] = [];
    try {
      for (const [index, file] of files.entries()) {
        setUploadStatus(`Uploading photo ${index + 1} of ${files.length}…`);
        try {
          const ref = await uploadImage(file, profileId);
          pick(old => [...new Set([...old, ref])]);
        } catch (error) {
          failures.push({ file, message: message(error) });
        }
      }
      if (failures.length) {
        setFailedFiles(failures.map(item => item.file));
        setIssue(failures.map(item => item.file.name + ": " + item.message).join(" "));
      }
      const added = files.length - failures.length;
      setUploadStatus(added ? added + (added === 1 ? " photo uploaded." : " photos uploaded.") : "");
    } finally {
      pendingUpload.current = false;
      setBusy(false);
      setOffset(0);
      setReload(value => value + 1);
    }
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
    <div className="media-upload">
      <PhotoDropPicker multiple limit={12} disabled={busy} galleryLabel="Add private photos"
        inputLabel="Choose private photos" onFiles={files => void upload(files)}/>
      {uploadStatus && <small role="status">{uploadStatus}</small>}
      {failedFiles.length > 0 && <button className="secondary" type="button" disabled={busy} onClick={() => void upload(failedFiles)}>Retry upload</button>}
    </div>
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

function Archive({ workspace, profileId, save, formRef }: { workspace: Workspace; profileId: string; save: Save; formRef?:RefObject<HTMLFormElement|null> }) {
  const [chosen, choose] = useState<string[]>([]);
  const [review,setReview]=useState<string[]|null>(null);
  const [position,setPosition]=useState<SelectionPosition>({search:"",page:0});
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

  if(review)return <ArchiveProducts workspace={workspace} ids={review} formRef={formRef} save={save} isNested close={archived=>{setReview(null);if(archived){choose([]);setReload(n=>n+1)}}}/>;
  return <section className="fields" data-working={busy}>
    <ProductSelection workspace={workspace} chosen={chosen} pick={choose} disabled={busy} position={position} setPosition={setPosition}/>
    <button type="button" className="secondary" disabled={busy || !chosen.length} onClick={()=>setReview([...chosen])}>Review selected archive</button>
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

const localTools = ["Catalogue health", "Bulk collections", "Clean size text", "Photo types"] as const;
const recordTools = ["Match photos by name", "Image manager", "Archive and restore", "Extraction review"] as const;
export type WorkspaceTool = typeof localTools[number] | typeof recordTools[number];

export const isLocalTool = (tool?: WorkspaceTool) => localTools.some(value => value === tool);
const toolGroups: { label: string; items: WorkspaceTool[] }[] = [
  { label: "Review", items: ["Catalogue health", "Clean size text", "Extraction review"] },
  { label: "Photos", items: ["Image manager", "Match photos by name", "Photo types"] },
  { label: "Organize", items: ["Bulk collections", "Archive and restore"] }
];
const toolIcons = {
  "Catalogue health": Activity, "Clean size text": Ruler, "Extraction review": FileSearch,
  "Image manager": Images, "Match photos by name": ScanSearch, "Photo types": Tags,
  "Bulk collections": Folders, "Archive and restore": ArchiveIcon,
};

export function WorkspaceTools({ workspace, profileId, save, edit, records, tool, setTool, formRef }: { workspace: Workspace; profileId: string;
  save: Save; edit: ReviewProduct; records: boolean; tool: WorkspaceTool;
  setTool: (tool: WorkspaceTool) => void; formRef?:RefObject<HTMLFormElement|null> }) {
  const root = useRef<HTMLDivElement>(null);
  const groups = toolGroups.map(group => ({...group, items: group.items.filter(item => records || isLocalTool(item))}));
  async function switchTo(next: WorkspaceTool) {
    const body = root.current;
    if (!body || tool === next || (!records && !isLocalTool(next)) || body.querySelector('[data-working="true"]')) return;
    if (body.querySelector('[data-dirty="true"]') && !await confirmAction("Discard pending workspace changes?")) return;
    if (!body.isConnected || body.querySelector('[data-working="true"]')) return;
    setTool(next);
    requestAnimationFrame(() => {
      if (!body.isConnected) return;
      const current = body.querySelector<HTMLButtonElement>(".tool-nav [aria-current]");
      const control = current?.getClientRects().length ? current : body.querySelector<HTMLSelectElement>(".tool-selector select");
      control?.focus({preventScroll:true});
      body.closest("dialog")?.scrollTo(0, 0);
    });
  }
  return <div className="fields workspace-tools-body" ref={root}>
    <nav className="tool-nav" aria-label="Catalogue tools">
      {groups.map(group => <div key={group.label}>
        <small>{group.label}</small>
        {group.items.map(item => {
          const Icon = toolIcons[item];
          return <button type="button" key={item} aria-current={item === tool ? "page" : undefined}
            onClick={() => void switchTo(item)}><Icon size={17} aria-hidden="true"/>{item}</button>;
        })}
      </div>)}
    </nav>
    <label className="tool-selector">Tool<select value={tool} onChange={event => {
      const next = groups.flatMap(group => group.items).find(item => item === event.currentTarget.value);
      if (next) void switchTo(next);
    }}>{groups.map(group => <optgroup key={group.label} label={group.label}>
      {group.items.map(item => <option key={item}>{item}</option>)}
    </optgroup>)}</select></label>
    <div className="tool-content">
    <h3>{tool}</h3>
    {tool === "Catalogue health" && <Health workspace={workspace} edit={edit} images={records ? () => void switchTo("Image manager") : undefined} />}
    {tool === "Bulk collections" && <BulkCollections workspace={workspace} save={save} formRef={formRef} />}
    {tool === "Clean size text" && <SizeTextCleanup workspace={workspace} save={save} formRef={formRef} />}
    {tool === "Photo types" && <PhotoTypeReview workspace={workspace} save={save} formRef={formRef} />}
    {tool === "Match photos by name" && <PhotoNameMatch workspace={workspace} profileId={profileId} save={save} formRef={formRef} />}
    {tool === "Image manager" && <ImageManager workspace={workspace} profileId={profileId} save={save} formRef={formRef} />}
    {tool === "Archive and restore" && <Archive workspace={workspace} profileId={profileId} save={save} formRef={formRef} />}
    {tool === "Extraction review" && <ExtractionReview workspace={workspace} profileId={profileId} save={save} />}
    </div>
  </div>;
}
