import { ArrowRight, Camera, Check, FolderOpen, ImagePlus, Undo2 } from "lucide-react";
import { useLayoutEffect, useRef } from "react";
import type { Ref } from "react";
import type { Family, Variant } from "../../model";
import type { usePendingSizePhotos } from "./pending-size-photos";
import { PhotoDropPicker } from "./PhotoDropPicker";
import { effectiveMedia } from "../../../shared/brands.mjs";
import "./size-photo-run.css";

export type PhotoTarget = { familyId: string; ids: string[] };
export type PhotoRun = { targets: PhotoTarget[]; total: number };
export type AfterSave = { edit: string; variantId?: string } | { add: true } | { advance: true };

// Freeze the original search scope. Never add a photo to a new or already filled size on refresh.
export function nextPhotoTarget(families: Family[], run: PhotoRun) {
  const byId = new Map(families.map(f => [f.id, f]));
  for (const [index, target] of run.targets.entries()) {
    const family = byId.get(target.familyId);
    if (!family) continue;
    const scope = new Set(target.ids);
    const ids = family.variants.filter(v => scope.has(v.id) && !effectiveMedia(family, v).photo).map(v => v.id);
    if (ids.length) return { family, variantId: ids[0], run: {
      total:run.total, targets:[{familyId:family.id,ids}, ...run.targets.slice(index+1)]
    }};
  }
}

type Props = {
  run: PhotoRun; family: Family; variant: Variant; department: string; select: (id:string)=>void;
  photos: ReturnType<typeof usePendingSizePhotos>; busy:boolean; error:string; skip:()=>void;
  save:()=>void; formRef:Ref<HTMLFormElement>;
};

export function SizePhotoRun({run, family, variant, department, select, photos, busy, error, skip, save, formRef}:Props) {
  const active = useRef<HTMLButtonElement>(null);
  const id = variant.id;
  const file = photos.files.get(id);
  const pending = photos.files.size;
  const checking = photos.checks.size > 0;
  const target = run.targets[0];
  const scope = new Set(target.ids);
  const choices = family.variants.filter(item => scope.has(item.id) || effectiveMedia(family,item).photo);
  const index = run.total - run.targets.length + 1;
  const hasNext = run.targets.length > 1 || pending < target.ids.length;
  const label = (item:Variant) => [item.brand,item.variant || item.sku || item.unit].filter(Boolean).join(" · ");
  const enabled = !busy && !checking && pending > 0;
  useLayoutEffect(() => {
    const button = active.current;
    if (!button) return;
    const strip = button.parentElement!;
    strip.scrollLeft = button.offsetLeft - (strip.clientWidth - button.offsetWidth) / 2;
  }, [id]);
  useLayoutEffect(() => {
    active.current?.closest("dialog")?.scrollTo(0,0);
    active.current?.focus({preventScroll:true});
  }, []);
  function stage(files:File[]) {
    if (busy || !scope.has(id)) return;
    if (files.length !== 1) return photos.setWarning({id,message:"Choose one photo for this size."});
    void photos.stage(id,files[0]);
  }
  return <form ref={formRef} className="size-run" data-working={busy} data-dirty={pending>0||checking}
    onSubmit={event=>event.preventDefault()} onKeyDown={event=>{
      if ((event.ctrlKey||event.metaKey) && event.key.toLowerCase()==="s") {
        event.preventDefault();
        if (enabled && !event.repeat) save();
      }
    }}>
    <div className="run-progress"><span>Product {index} of {run.total}</span>
      <button className="link" type="button" disabled={busy||checking||!!pending} onClick={skip}>Skip product</button>
    </div>
    <progress max={run.total} value={index} aria-label="Product progress"/>
    <div className="run-context" aria-live="polite">
      <h3>{family.name}</h3>
      <span>{[department,family.category].filter(Boolean).join(" / ")}</span>
      <strong><FolderOpen size={17} aria-hidden="true"/>{family.collections.join(" · ") || "No catalogue"}</strong>
    </div>
    <div className="run-sizes" role="group" aria-label="Choose a size">
      {choices.map(item=>{
        const filled = !scope.has(item.id);
        const staged = photos.files.has(item.id);
        return <button type="button" key={item.id} disabled={busy||filled} ref={item.id===id?active:undefined}
          className="secondary" aria-pressed={id===item.id} onClick={()=>select(item.id)}
          title={filled?"Already has a photo":staged?"Not saved":"Needs a photo"}>
          {label(item)}{filled||staged?<Check size={16} aria-label={filled?"Photo saved":"Photo staged"}/>:<Camera size={16} aria-hidden="true"/>}
        </button>;
      })}
    </div>
    <div className="run-image" onDragOver={event=>event.preventDefault()} onDrop={event=>{
      event.preventDefault(); event.stopPropagation(); stage(Array.from(event.dataTransfer.files));
    }}>
      {file?<><img src={file.url} alt={family.name+" · "+label(variant)}/>
        <strong>Not saved</strong>
        <button disabled={busy||checking} className="secondary" type="button" onClick={()=>photos.clear(id)}><Undo2 size={16}/>Undo</button></>:
        <div><ImagePlus size={36} aria-hidden="true"/><b>{label(variant)}</b><span>Drop or choose a photo</span></div>}
    </div>
    <PhotoDropPicker key={id} disabled={busy||photos.checks.has(id)} galleryLabel="Gallery" inputLabel={"Gallery for "+label(variant)}
      onFiles={stage} reject={message=>photos.setWarning({id,message})}/>
    <footer>
      {photos.warning && <p role="alert">{label(family.variants.find(item=>item.id===photos.warning?.id)??variant)} · {photos.warning.message}</p>}
      {error && <p role="alert">{error}</p>}
      <small role="status">{checking?"Checking photo…":pending?pending+" of "+target.ids.length+" missing size photos selected":"Only sizes without photos can be changed here."}</small>
      <button className="primary" type="button" disabled={!enabled} onClick={save}>
        {busy?"Saving…":hasNext?"Save draft & next":"Save draft"}<ArrowRight size={18} aria-hidden="true"/>
      </button>
    </footer>
  </form>;
}
