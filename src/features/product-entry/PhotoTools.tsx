import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { photoTypes, type PhotoType } from "../../../shared/ready-gate.mjs";
import { uploadImage, type Family, type Workspace } from "../../model";
import { matchPhotoName } from "./photo-name-match";

type Save = (workspace: Workspace, message: string) => Promise<void>;
const errorText = (e: unknown) => e instanceof Error ? e.message : String(e);
const maxGallery = 30;

// Put a new photo on a family or one of its sizes without replacing an existing photo.
function attach(family: Family, ref: string, type: PhotoType, variantId?: string): Family {
  const variant = variantId ? family.variants.find(v => v.id === variantId) : undefined;
  const photoTypesNext = { ...family.photoTypes, [ref]: type };
  if (variant && !variant.overridePhoto)
    return { ...family, photoTypes: photoTypesNext, variants: family.variants.map(v => v.id === variant.id ? { ...v, overridePhoto: ref } : v) };
  if (!family.photo) return { ...family, photo: ref, photoTypes: photoTypesNext };
  if (family.gallery.includes(ref) || family.photo === ref) return { ...family, photoTypes: photoTypesNext };
  if (family.gallery.length >= maxGallery) throw Error(family.name + " already has the most photos allowed.");
  return { ...family, gallery: [...family.gallery, ref], photoTypes: photoTypesNext };
}

type Row = { key: string; file: File; url: string; familyId: string; variantId: string; confidence: string; use: boolean };

export function PhotoNameMatch({ workspace, profileId, save, formRef }: { workspace: Workspace; profileId: string; save: Save; formRef?: RefObject<HTMLFormElement | null> }) {
  const [rows, setRows] = useState<Row[]>([]);
  const [type, setType] = useState<PhotoType | "">("");
  const [busy, setBusy] = useState(false);
  const [state, setState] = useState("");
  const saving = useRef(false);
  useEffect(() => () => rows.forEach(r => URL.revokeObjectURL(r.url)), [rows]);
  const families = workspace.families;
  function choose(files: File[]) {
    if (files.length > 30) { setState("Choose up to 30 photos at a time."); return; }
    setState("");
    setRows(old => [...old, ...files.map((file, i) => {
      const match = matchPhotoName(file.name, families);
      return { key: file.name + ":" + file.size + ":" + Date.now() + ":" + i, file, url: URL.createObjectURL(file), familyId: match?.familyId ?? "",
        variantId: match?.variantId ?? "", confidence: match?.confidence ?? "No match", use: !!match };
    })]);
  }
  const patch = (key: string, next: Partial<Row>) => setRows(old => old.map(r => r.key === key ? { ...r, ...next } : r));
  const chosen = rows.filter(r => r.use && r.familyId);
  async function apply() {
    if (busy || saving.current || !chosen.length) return;
    if (!type) { setState("Choose what kind of photos these are first."); return; }
    saving.current = true; setBusy(true); setState("");
    try {
      let next = workspace.families;
      const done: string[] = [];
      for (const [i, row] of chosen.entries()) {
        setState("Uploading photo " + (i + 1) + " of " + chosen.length + "…");
        const ref = await uploadImage(row.file, profileId);
        next = next.map(f => f.id === row.familyId ? attach(f, ref, type, row.variantId || undefined) : f);
        done.push(row.key);
      }
      await save({ ...workspace, families: next }, done.length + " photos matched and saved.");
      setRows(old => old.filter(r => !done.includes(r.key)));
      setState(done.length + " photos saved. Unmatched photos stay in this list.");
    } catch (e) { setState(errorText(e)); }
    finally { saving.current = false; setBusy(false); }
  }
  return <form ref={formRef} className="fields photo-match" data-dirty={rows.length > 0} data-working={busy} onSubmit={e => { e.preventDefault(); void apply(); }}>
    <p className="hint">Drop or choose many photos. Each file name is matched to a product and size. Nothing is saved until you tick rows and press Save. An existing photo is never replaced; extra photos go to the product gallery.</p>
    <label>Photos<input type="file" accept="image/jpeg,image/png,image/webp" multiple disabled={busy} onChange={e => { choose([...(e.target.files ?? [])]); e.target.value = ""; }} /></label>
    <label>These photos are<select value={type} onChange={e => setType(e.target.value as PhotoType)} disabled={busy}><option value="">Choose photo type</option>{photoTypes.map(t => <option key={t}>{t}</option>)}</select></label>
    {rows.length > 0 && <div className="scroll"><table className="stack">
      <thead><tr><th>Use</th><th>Photo</th><th>Product</th><th>Size</th><th>Match</th></tr></thead>
      <tbody>{rows.map(r => { const family = families.find(f => f.id === r.familyId); return <tr key={r.key}>
        <td><input type="checkbox" aria-label={"Use " + r.file.name} checked={r.use && !!r.familyId} disabled={busy || !r.familyId} onChange={e => patch(r.key, { use: e.target.checked })} /></td>
        <td><img className="thumb" src={r.url} alt="" /><small>{r.file.name}</small></td>
        <td><select aria-label={"Product for " + r.file.name} value={r.familyId} disabled={busy} onChange={e => patch(r.key, { familyId: e.target.value, variantId: "", use: !!e.target.value })}>
          <option value="">No product</option>{families.map(f => <option key={f.id} value={f.id}>{f.name}</option>)}</select></td>
        <td><select aria-label={"Size for " + r.file.name} value={r.variantId} disabled={busy || !family} onChange={e => patch(r.key, { variantId: e.target.value })}>
          <option value="">Whole product</option>{family?.variants.map(v => <option key={v.id} value={v.id}>{v.variant || "Single size"}</option>)}</select></td>
        <td>{r.confidence}</td>
      </tr>; })}</tbody>
    </table></div>}
    {state && <p role="status">{state}</p>}
    <button type="submit" className="primary" disabled={busy || !chosen.length}>{busy ? "Saving…" : "Save " + chosen.length + " photos"}</button>
  </form>;
}

export function PhotoTypeReview({ workspace, save, formRef }: { workspace: Workspace; save: Save; formRef?: RefObject<HTMLFormElement | null> }) {
  const items = useMemo(() => workspace.families.flatMap(f => [...new Set([f.photo, ...f.gallery, ...f.variants.map(v => v.overridePhoto)].filter(Boolean))]
    .map(ref => ({ family: f, ref, type: f.photoTypes?.[ref] }))), [workspace.families]);
  const [edits, setEdits] = useState<Record<string, PhotoType>>({});
  const [confirmAll, setConfirmAll] = useState(false);
  const [busy, setBusy] = useState(false);
  const [state, setState] = useState("");
  const key = (f: Family, ref: string) => f.id + "|" + ref;
  const unset = items.filter(i => !i.type && !edits[key(i.family, i.ref)]);
  async function apply() {
    const changes = { ...edits };
    if (confirmAll) for (const i of unset) changes[key(i.family, i.ref)] = "Real product";
    if (busy || !Object.keys(changes).length) return;
    setBusy(true); setState("");
    try {
      const families = workspace.families.map(f => {
        const mine = Object.entries(changes).filter(([k]) => k.startsWith(f.id + "|"));
        return mine.length ? { ...f, photoTypes: { ...f.photoTypes, ...Object.fromEntries(mine.map(([k, t]) => [k.slice(f.id.length + 1), t])) } } : f;
      });
      await save({ ...workspace, families }, Object.keys(changes).length + " photo types saved.");
      setEdits({}); setConfirmAll(false);
    } catch (e) { setState(errorText(e)); }
    finally { setBusy(false); }
  }
  if (!items.length) return <p className="hint">No product photos yet.</p>;
  return <form ref={formRef} className="fields photo-types" data-dirty={Object.keys(edits).length > 0 || confirmAll} data-working={busy} onSubmit={e => { e.preventDefault(); void apply(); }}>
    <p className="hint">Mark each photo as a real product photo, a stock or illustration picture, or an AI sample. AI samples never reach buyers. Products whose cover is not a real photo show "Photo needs review".</p>
    {unset.length > 0 && <label className="check"><input type="checkbox" checked={confirmAll} disabled={busy} onChange={e => setConfirmAll(e.target.checked)} /> I checked them: mark the {unset.length} photos without a type as Real product</label>}
    <div className="photo-type-grid">{items.map(i => { const k = key(i.family, i.ref); return <figure key={k}>
      <img className="thumb" src={i.ref} alt={i.family.name} loading="lazy" />
      <figcaption>{i.family.name}{i.family.photo === i.ref ? " · cover" : ""}</figcaption>
      <select aria-label={"Photo type for " + i.family.name} value={edits[k] ?? i.type ?? ""} disabled={busy} onChange={e => setEdits(old => ({ ...old, [k]: e.target.value as PhotoType }))}>
        <option value="" disabled>Not set</option>{photoTypes.map(t => <option key={t}>{t}</option>)}</select>
    </figure>; })}</div>
    {state && <p role="alert">{state}</p>}
    <button type="submit" className="primary" disabled={busy || (!Object.keys(edits).length && !confirmAll)}>{busy ? "Saving…" : "Save photo types"}</button>
  </form>;
}
