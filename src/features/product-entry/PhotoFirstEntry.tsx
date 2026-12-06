import { useEffect, useRef, useState } from "react";
import type { Ref } from "react";
import { confirmAction } from "../../confirm";
import { departmentOf, preparePhoto, uploadPreparedPhoto } from "../../model";
import type { Workspace } from "../../model";
import { FastEntryForm } from "./FastEntryForm";
import { EntryPhotoPickers } from "./EntryPhotoPickers";
import { useEntryThumbnail } from "./EntryPreview";
import { newEntry } from "./entry";
import type { ProductEntry } from "./entry";
import { emptyQueue, finishProduct, freshPhotoGroup, nextProduct, photoQueueLimit, readPhotoQueue, writePhotoQueue } from "./photo-queue";
import { Images, Layers, ScanLine, Crop } from "lucide-react";
import { PhotoAdjustEditor } from "./PhotoAdjustEditor";
import type { PhotoDraft, PhotoQueue, PhotoSeed, QueuedPhoto } from "./photo-queue";

export type PhotoEntryControls = {
  id: string;
  initial: PhotoDraft;
  busy: boolean;
  checkpointBlocked: boolean;
  checkpointPending: boolean;
  checkpoint: (draft: PhotoDraft) => void;
  pause: () => Promise<void>;
  validate: (draft: ProductEntry) => void;
  upload: (draft: ProductEntry) => Promise<ProductEntry>;
  beforeSave: () => Promise<void>;
  completed: (draft: PhotoDraft) => Promise<void>;
  preview: (draft: ProductEntry) => ProductEntry;
  assignedVariant: (id: string) => boolean;
  variantThumbnail: (id: string) => Blob | string | undefined;
};

function message(error: unknown) {
  return error instanceof Error ? error.message : "The photo entry could not be completed.";
}

function photoStatus(item: QueuedPhoto, active?: string) {
  return item.saved ? "Saved" : item.error ? "Failed" : item.productId === active ? "In Progress" : "Pending";
}

function Thumbnail({ item }: { item: QueuedPhoto }) {
  const localUrl = useEntryThumbnail(item.thumb);
  const url = localUrl || item.ref;
  return url ? <img src={url} alt="" width="48" height="48" decoding="async" loading="lazy"/> : <span className="photo-placeholder" aria-hidden="true"/>;
}

export function PhotoFirstEntry({ seed, consumeSeed, formRef, workspace, profileId, initialCategory, initialCollection, onSave, close, cancel, fromCollection = false }: {
  seed: PhotoSeed[];
  consumeSeed: () => void;
  fromCollection?: boolean;
  formRef: Ref<HTMLFormElement>;
  workspace: Workspace;
  profileId: string;
  initialCategory: string;
  initialCollection?: string;
  onSave: (workspace: Workspace, message: string) => Promise<void>;
  close: () => void;
  cancel: () => void;
}) {
  const [queue, setQueue] = useState<PhotoQueue>(emptyQueue);
  const [groupOffer, setGroupOffer] = useState<string[]>([]);
  const [editingPhoto,setEditingPhoto]=useState<QueuedPhoto>();
  const current = useRef(queue);
  const revision = useRef(0);
  const lastWrite = useRef<Promise<void>>(Promise.resolve());
  const [loading, setLoading] = useState(true);
  const [processing, setProcessing] = useState(false);
  const preparing = useRef(false);
  const [writing, setWriting] = useState(false);
  const [warning, setWarning] = useState("");
  const [storageError, setStorageError] = useState("");
  const [loadError, setLoadError] = useState("");
  const replacePicker = useRef<HTMLInputElement>(null);
  const replaceTarget = useRef<string>(undefined);
  const initial = useRef({ seed, workspace, initialCategory, initialCollection });
  useEffect(() => {
    const viewport = window.visualViewport;
    const dialog = document.querySelector<HTMLElement>(".photo-first-dialog");
    if (!viewport || !dialog) return;
    const fit = () => dialog.style.setProperty("--photo-viewport-height", viewport.height + "px");
    fit();
    viewport.addEventListener("resize", fit);
    return () => viewport.removeEventListener("resize", fit);
  }, []);
  const activeId = queue.active;
  const activeDraft = activeId ? queue.drafts[activeId] : undefined;
  const activePhotos = activeId ? queue.items.filter(item => item.productId === activeId) : [];
  const cover = activePhotos.find(item => !item.target && (item.thumb || item.ref));
  const localCover = useEntryThumbnail(cover?.thumb);
  const activeThumb = localCover || cover?.ref;

  function withActive(state: PhotoQueue, id?: string): PhotoQueue {
    if (!id || state.drafts[id]) return { ...state, active: id };
    const start = initial.current;
    const defaults = state.carry ? state.defaults : undefined;
    const category = defaults && departmentOf(workspace.departments, defaults.category) ? defaults.category : start.initialCategory;
    const unit = defaults?.unit ?? "Piece";
    const entry = newEntry(category, start.initialCollection ? [start.initialCollection] : [], unit);
    if (defaults?.brand) entry.rows[0].brand = defaults.brand;
    return { ...state, active: id, drafts: { ...state.drafts, [id]: { entry, unit, paste: "", remember: false } } };
  }

  function store(update: (state: PhotoQueue) => PhotoQueue): Promise<void> {
    const updated = update(current.current);
    current.current = updated;
    setQueue(updated);
    setWriting(true);
    const write = lastWrite.current.catch(() => {}).then(async () => {
      revision.current = await writePhotoQueue(profileId, { ...updated, revision: revision.current });
    });
    lastWrite.current = write;
    void write.then(() => {
      if (lastWrite.current === write) { setWriting(false); setStorageError(""); }
    }, error => {
      if (lastWrite.current === write) {
        setWriting(false);
        setStorageError(message(error) + " Keep this tab open until your work is stored.");
      }
    });
    return write;
  }

  async function prepare(file: File, id: string) {
    let patch: Partial<QueuedPhoto>;
    try { patch = { ...await preparePhoto(file, true), error: undefined }; }
    catch (error) { patch = { error: message(error) }; }
    await store(state => ({
      ...state,
      items: state.items.map(item => item.id === id ? { ...item, ...patch } : item),
    })).catch(() => {});
  }

  async function addPhotos(files: File[], replace?: string) {
    if (preparing.current || !files.length) return;
    preparing.current = true;
    setProcessing(true);
    setWarning("");
    try {
      if (replace) {
        let replacement: Awaited<ReturnType<typeof preparePhoto>>;
        try { replacement = await preparePhoto(files[0], true); }
        catch (error) { setWarning("Replacement could not be used. " + message(error)); return; }
        await updatePhoto(replace, { ...replacement, name: files[0].name, ref: undefined, error: undefined, adjustment: undefined }).catch(() => {});
        return;
      }
      await addSeeds(files, false);
    } finally {
      preparing.current = false;
      setProcessing(false);
    }
  }

  async function addSeeds(seeds: PhotoSeed[], preferNewSelection: boolean) {
    const pending = current.current.items.filter(item => !item.saved);
    const duplicate = seeds.length === 1 && !(seeds[0] instanceof File) ? seeds[0].ref : undefined;
    const existing = duplicate ? pending.find(item => item.ref === duplicate) : undefined;
    if (existing) {
      await store(state => withActive(state, existing.productId)).catch(() => {});
      return;
    }
    const selected = seeds.slice(0, photoQueueLimit - pending.length);
    if (selected.length < seeds.length) setWarning("The queue holds up to 24 unfinished photos. Finish some entries before adding the remaining photos.");
    if (!selected.length) return;
    const additions = selected.map(seed => {
      const id = crypto.randomUUID();
      return { id, productId: id, name: seed.name, ref: seed instanceof File ? undefined : seed.ref };
    });
    const items = [...pending, ...additions];
    setGroupOffer(!pending.length && additions.length > 1 ? additions.map(item => item.id) : []);
    const savedSlots = photoQueueLimit - items.length;
    const retained = savedSlots ? current.current.items.filter(item => item.saved).slice(-savedSlots) : [];
    await store(old => withActive({ ...old, items: [...retained, ...items] }, preferNewSelection ? additions[0].id : old.active ?? additions[0].id)).catch(() => {});
    for (const [index, seed] of selected.entries()) {
      if (seed instanceof File) await prepare(seed, additions[index].id);
    }
  }

  useEffect(() => {
    let cancelled = false;
    let release: () => void;
    const closed = new Promise<void>(resolve => { release = resolve; });
    async function load() {
      const start = initial.current;
      try {
        const restored = await readPhotoQueue(profileId);
        if (cancelled) return;
        revision.current = restored.revision;
        const savedIds = new Set(start.workspace.families.map(family => family.id));
        const committed = new Set(restored.items.filter(item => !item.saved && savedIds.has(item.productId)).map(item => item.productId));
        let recovered = { ...restored };
        for (const id of committed) {
          const wasActive = recovered.active === id;
          const finished = finishProduct(recovered, id);
          recovered = wasActive ? finished : { ...finished, active: recovered.active };
        }
        const items = recovered.items.map(item => !item.saved && !item.image && !item.ref && !item.error
          ? { ...item, error: "Photo preparation was interrupted. Replace this photo." } : item);
        const restoredState = withActive({ ...recovered, items }, recovered.active ?? nextProduct(items));
        current.current = restoredState;
        setQueue(restoredState);
        if (committed.size || items.some((item, index) => item !== recovered.items[index]))
          void store(() => restoredState).catch(() => {});
        setLoading(false);
        const files = start.seed;
        start.seed = [];
        if (files.length) {
          consumeSeed();
          preparing.current = true;
          setProcessing(true);
          try { await addSeeds(files, fromCollection); }
          finally { preparing.current = false; setProcessing(false); }
        }
      } catch (error) {
        if (!cancelled) { setLoading(false); setLoadError(message(error)); }
      }
    }
    if (navigator.locks) {
      void navigator.locks.request("catalogue-photo-entry:" + profileId, { ifAvailable: true }, async lock => {
        if (cancelled) return;
        if (!lock) {
          setLoading(false);
          setLoadError("Photo entry is already open in another tab for this account.");
          return;
        }
        await load();
        await closed;
      }).catch(error => {
        if (!cancelled) { setLoading(false); setLoadError(message(error)); }
      });
    } else {
      void load();
    }
    return () => { cancelled = true; void lastWrite.current.catch(() => {}).then(() => release()); };
    // The dialog owns one queue session for the owner and its launch files.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profileId]);

  function move(id: string, direction: number) {
    void store(state => {
      const items = [...state.items];
      const index = items.findIndex(item => item.id === id);
      const other = index + direction;
      if (index >= 0 && items[other] && !items[other].saved) [items[index], items[other]] = [items[other], items[index]];
      return { ...state, items };
    }).catch(() => {});
  }

  function assign(item: QueuedPhoto, target: string) {
    const separate = target === "separate";
    void store(state => {
      const productId = separate ? item.id : state.active!;
      const drafts = { ...state.drafts };
      if (!separate && item.productId === item.id && item.productId !== state.active) delete drafts[item.id];
      return {
        ...state, drafts,
        items: state.items.map(photo => photo.id === item.id
          ? { ...photo, productId, target: separate || target === "shared" ? undefined : target } : photo),
      };
    }).catch(() => {});
  }

  function skip() {
    void store(state => {
      const active = state.active;
      const items = [...state.items.filter(item => item.productId !== active), ...state.items.filter(item => item.productId === active)];
      return withActive({ ...state, items }, nextProduct(items, active) ?? active);
    }).catch(() => {});
  }

  async function remove(item: QueuedPhoto) {
    const leader = item.id === item.productId;
    const hasEdits = leader && !!queue.drafts[item.id]?.touched;
    const hasAttachments = leader && queue.items.some(photo => photo.id !== item.id && photo.productId === item.id);
    const question = hasEdits || hasAttachments
      ? "Discard the product entry for " + item.name + "? Any other assigned photos will return to the queue as separate entries."
      : "Remove " + item.name + " from the photo queue?";
    if (!await confirmAction(question)) return;
    void store(state => {
      const items = state.items.filter(photo => photo.id !== item.id).map(photo =>
        leader && photo.productId === item.id ? { ...photo, productId: photo.id, target: undefined } : photo);
      const drafts = { ...state.drafts };
      if (item.id === item.productId) delete drafts[item.id];
      return withActive({ ...state, items, drafts }, item.id === state.active ? nextProduct(items) : state.active);
    }).catch(() => {});
  }

  async function pause() {
    try {
      await store(state => state);
      close();
    } catch { /* The visible storage error keeps the queue open. */ }
  }

  function updatePhoto(id: string, patch: Partial<QueuedPhoto>) {
    return store(state => ({
      ...state,
      items: state.items.map(item => item.id === id ? { ...item, ...patch } : item),
    }));
  }

  function changeFit(item: QueuedPhoto) {
    // Only unsaved local images can change. Keep the alternate until saved,
    // and invalidate any previously uploaded content-addressed reference.
    if (processing || writing || item.saved || !item.image || !item.alternateImage) return;
    void updatePhoto(item.id, { image:item.alternateImage,thumb:item.alternateThumb,
      alternateImage:item.image,alternateThumb:item.thumb,autoFit:!item.autoFit,ref:undefined,error:undefined }).catch(()=>{});
  }

  async function upload(draft: ProductEntry): Promise<ProductEntry> {
    const items = current.current.items.filter(item => item.productId === activeId);
    const ready = new Map<string, string>();
    for (const item of items) {
      if (item.ref) { ready.set(item.id, item.ref); continue; }
      if (!item.image) throw Error("Replace or remove the failed photo before saving this product.");
      let ref: string;
      try { ref = await uploadPreparedPhoto(item.image, profileId); }
      catch (error) { await updatePhoto(item.id, { error: message(error) }).catch(() => {}); throw error; }
      await updatePhoto(item.id, { ref, error: undefined });
      ready.set(item.id, ref);
    }
    const shared = [...new Set([...items.filter(item => !item.target).map(item => ready.get(item.id)!), draft.photo, ...draft.gallery].filter(Boolean))];
    const rows = draft.rows.map(row => {
      const own = items.find(item => item.target === row.id);
      return own ? { ...row, overridePhoto: ready.get(own.id) } : row;
    });
    return { ...draft, photo: shared[0] ?? "", gallery: shared.slice(1), rows };
  }

  const controls: PhotoEntryControls | undefined = activeId && activeDraft ? {
    id: activeId,
    initial: activeDraft,
    busy: processing || !!editingPhoto,
    checkpointBlocked: writing || !!storageError,
    checkpointPending: writing,
    checkpoint(draft) {
      const previous = current.current.drafts[activeId];
      if (previous && previous.entry === draft.entry && previous.unit === draft.unit &&
          previous.paste === draft.paste && previous.remember === draft.remember) return;
      void store(state => ({
        ...state, drafts: { ...state.drafts, [activeId]: { ...draft, touched: true } },
      })).catch(() => {});
    },
    pause,
    validate(draft) {
      if (activePhotos.some(item => !item.image && !item.ref)) throw Error("Replace or remove the failed photo before saving this product.");
      if (activePhotos.some(item => item.target && !draft.rows.some(row => row.id === item.target)))
        throw Error("Assign each size photo to an existing size before saving.");
    },
    upload,
    async beforeSave() {
      await store(state => state);
    },
    async completed(draft) {
      const brand = draft.entry.rows[0]?.brand?.trim() ?? "";
      await store(state => {
        const finished = finishProduct(state, activeId);
        return withActive({
          ...finished,
          defaults: state.carry ? {
            category: draft.entry.category, brand, unit: draft.entry.rows[0]?.unit ?? draft.unit,
          } : undefined,
        }, finished.active);
      });
    },
    preview(draft) { return { ...draft, photo: activeThumb || draft.photo }; },
    assignedVariant(id) { return activePhotos.some(item => item.target === id); },
    variantThumbnail(id) {
      const item = activePhotos.find(photo => photo.target === id);
      return item?.thumb || item?.ref;
    },
  } : undefined;

  function retry(item: QueuedPhoto) {
    if (!item.image || preparing.current) return;
    preparing.current = true;
    setProcessing(true);
    void uploadPreparedPhoto(item.image, profileId)
      .then(ref => updatePhoto(item.id, { ref, error: undefined }),
        error => updatePhoto(item.id, { error: message(error) }))
      .catch(() => {}).finally(() => { preparing.current = false; setProcessing(false); });
  }

  const unfinished = queue.items.filter(item => !item.saved).length;
  const savedCount = queue.items.length - unfinished;
  const failedCount = queue.items.filter(item => !item.saved && item.error).length;
  const locked = processing || writing || !!editingPhoto;
  const offer = freshPhotoGroup(queue, groupOffer);
  const queuePanel = <section className="photo-entry-panel" aria-label="Photo queue">
    <EntryPhotoPickers more disabled={processing || loading || !!loadError} onFiles={files => void addPhotos(files)}/>
    <p className="photo-queue-summary" role="status">{loading ? "Opening photo queue…" : processing ? "Preparing photos…" :
      unfinished ? unfinished + " unfinished · " + savedCount + " saved" + (failedCount ? " · " + failedCount + " failed" : "") :
      savedCount ? "All photos saved." : "Choose photos to start."}</p>
    {loadError && <p role="alert">The photo queue could not be opened. {loadError} Choose your photos again after reopening.</p>}
    {warning && <p role="status">{warning}</p>}
    {storageError && <div role="alert"><p>{storageError}</p><button className="secondary" type="button" disabled={writing} onClick={() => void store(state => state).catch(() => {})}>Retry local storage</button></div>}
    {cover?.alternateImage && <div className="photo-fit-control">
      <span><ScanLine size={16} aria-hidden="true"/>{cover.autoFit?(cover.adjustment?"Adjusted":"Auto fit"):"Original frame"}</span>
      <div className="photo-fit-actions"><button type="button" className="secondary" disabled={locked} onClick={()=>setEditingPhoto(cover)}><Crop size={16} aria-hidden="true"/>Edit</button><button type="button" className="secondary" disabled={locked} onClick={()=>changeFit(cover)}>{cover.autoFit?"Use original":cover.adjustment?"Use edit":"Auto fit"}</button></div>
    </div>}
    {offer && <section className="photo-group-choice" aria-label="Photo grouping">
      <strong>Use {groupOffer.length} photos as</strong>
      <div className="photo-group-options">
        <button className="secondary" type="button" disabled={locked} onClick={() => setGroupOffer([])}>
          <Layers size={18} aria-hidden="true"/><span>{groupOffer.length} products<small>One photo each</small></span>
        </button>
        <button className="secondary" type="button" disabled={locked} onClick={() => {
          void store(state => freshPhotoGroup(state, groupOffer) ?? state).catch(() => {});
          setGroupOffer([]);
        }}><Images size={18} aria-hidden="true"/><span>One product<small>{groupOffer.length} shared photos</small></span></button>
      </div>
    </section>}
    {queue.items.length > 1 && <div className="photo-thumb-strip" aria-label="Queued photo thumbnails">
      {queue.items.map(item => <button key={item.id} type="button" className="secondary"
        aria-label={item.name + ", " + photoStatus(item, activeId)} data-file-name={item.name}
        aria-pressed={item.productId === activeId} disabled={locked || item.saved}
        onClick={() => void store(state => withActive(state, item.productId)).catch(() => {})}>
        <Thumbnail item={item}/><span>{photoStatus(item, activeId)}</span>
      </button>)}
    </div>}
    {!!queue.items.length && <details className="fold photo-queue-details">
      <summary>Manage photos ({queue.items.length})</summary>
      <p className="muted">Unfinished entries resume in this browser. Assign photos to the open product or a size.</p>
      <label className="check"><input type="checkbox" checked={queue.carry} disabled={locked}
        onChange={event => void store(state => ({ ...state, carry: event.target.checked, defaults: undefined })).catch(() => {})}/>
        Use this product’s category, first brand and unit for new entries</label>
      <input ref={replacePicker} hidden type="file" accept="image/jpeg,image/png,image/webp" aria-label="Replace queued photo"
        onChange={event => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = "";
          if (file && replaceTarget.current) void addPhotos([file], replaceTarget.current);
        }}/>
      <ol className="photo-queue-list">{queue.items.map((item, index) => {
        const active = item.productId === activeId;
        const status = photoStatus(item, activeId);
        const leader = item.id === item.productId;
        const hasDraft = queue.drafts[item.productId]?.touched;
        const hasAttachments = queue.items.some(photo => photo.id !== item.id && photo.productId === item.id);
        const canAssign = !!activeDraft && (active || (leader && !hasDraft && !hasAttachments));
        const label = "Photo " + (index + 1);
        return <li key={item.id} data-photo-status={status}>
          <Thumbnail item={item}/>
          <div className="photo-queue-item">
            <div><strong>{item.name}</strong> <small className="state-pill">{status}</small></div>
            {item.error && <small className="photo-queue-error">{item.error}</small>}
            {!item.saved && <details name="photo-entry-manage">
              <summary aria-label={"Manage " + label}>Manage</summary>
              {canAssign && <label>Assignment<select aria-label={"Assignment for " + label} disabled={locked}
                value={active ? item.target ?? "shared" : "separate"} onChange={event => assign(item, event.target.value)}>
                {!active || !leader ? <option value="separate">Separate product</option> : null}
                <option value="shared">Shared with open product</option>
                {activeDraft.entry.rows.map((row, rowIndex) => <option key={row.id} value={row.id}
                  disabled={activePhotos.some(photo => photo.id !== item.id && photo.target === row.id)}>
                  {row.variant.trim() || "Size " + (rowIndex + 1)}{row.brand ? " · " + row.brand : ""}{row.overridePhoto ? " (replace photo)" : ""}
                </option>)}
              </select></label>}
              <div className="photo-queue-actions">
                {item.alternateImage && item.id!==cover?.id && <button type="button" className="secondary" disabled={locked} onClick={()=>changeFit(item)}>{item.autoFit?"Use original":item.adjustment?"Use edit":"Auto fit"}</button>}
                {item.alternateImage && item.id!==cover?.id && <button type="button" className="secondary" disabled={locked} onClick={()=>setEditingPhoto(item)}><Crop size={16} aria-hidden="true"/>Edit photo</button>}
                {!active && <button type="button" className="secondary" disabled={locked}
                  onClick={() => void store(state => withActive(state, item.productId)).catch(() => {})}>Open entry</button>}
                <button type="button" className="secondary" aria-label={"Move " + label + " earlier"} disabled={locked || !queue.items[index - 1] || queue.items[index - 1].saved} onClick={() => move(item.id, -1)}>Earlier</button>
                <button type="button" className="secondary" aria-label={"Move " + label + " later"} disabled={locked || !queue.items[index + 1] || queue.items[index + 1].saved} onClick={() => move(item.id, 1)}>Later</button>
                <button type="button" className="secondary" aria-label={"Replace " + label} disabled={locked}
                  onClick={() => { replaceTarget.current = item.id; replacePicker.current?.click(); }}>Replace</button>
                {item.error && item.image && <button type="button" className="secondary" disabled={locked} onClick={() => retry(item)}>Retry upload</button>}
                <button type="button" className="link" disabled={locked} onClick={() => void remove(item)}>
                {leader && (hasDraft || hasAttachments) ? "Discard entry" : "Remove"}
              </button>
              </div>
            </details>}
          </div>
        </li>;
      })}</ol>
    </details>}
    {editingPhoto && (editingPhoto.autoFit?editingPhoto.alternateImage:editingPhoto.image) && <PhotoAdjustEditor
      source={(editingPhoto.autoFit?editingPhoto.alternateImage:editingPhoto.image)!}
      initial={editingPhoto.adjustment} close={()=>setEditingPhoto(undefined)}
      apply={async(result,adjustment)=>{
        await updatePhoto(editingPhoto.id,{...result,adjustment,autoFit:true,
          alternateImage:editingPhoto.autoFit?editingPhoto.alternateImage:editingPhoto.image,
          alternateThumb:editingPhoto.autoFit?editingPhoto.alternateThumb:editingPhoto.thumb,
          ref:undefined,error:undefined});
      }}/>}
  </section>;

  if (!controls) return <div className="fields photo-entry-empty" data-working={loading || processing || writing} data-dirty={!!storageError}>
    {queuePanel}
    <footer><button type="button" className="secondary" onClick={cancel} disabled={loading || processing || writing}>{fromCollection ? "Back to collection" : "Close"}</button></footer>
  </div>;
  return <FastEntryForm key={controls.id} {...{ formRef, workspace, profileId, initialCategory, initialCollection, onSave, close, cancel }}
    photo={controls} photoPanel={queuePanel} skipPhoto={nextProduct(queue.items, activeId) ? skip : undefined}/>;
}
