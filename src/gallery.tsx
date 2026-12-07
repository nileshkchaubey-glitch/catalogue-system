import { useRef, useState } from "react";
import { PhotoDropPicker } from "./features/product-entry/PhotoDropPicker";
import { isPrivatePhoto, SavedPhotoEdit } from "./features/product-entry/SavedPhotoEdit";
import { confirmAction } from "./confirm";
import { uploadImage } from "./model";
import { Dialog, MoreMenu } from "./ui";
import "./organization.css";

export function Gallery({ pictures, change, busy, setBusy, profileId, title = "Product gallery", heading, limit = 31, clipboard = false }: {
  title?: string;
  heading?: string;
  limit?: number;
  clipboard?: boolean;
  pictures: string[];
  change: (pictures: string[]) => void;
  busy: boolean;
  setBusy: (busy: boolean) => void;
  profileId: string;
}) {
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [editing, setEditing] = useState("");
  const [failedUpload, setFailedUpload] = useState<{ files: File[]; replace?: string }>();
  const [dropTarget, setDropTarget] = useState<string | null>(null);
  const [source, setSource] = useState<string | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [previous, setPrevious] = useState<{ before: string[]; after: string[] } | null>(null);
  const gallery = useRef<HTMLElement>(null);
  const replacement = useRef<HTMLInputElement>(null);
  const replacingPhoto = useRef<string | null>(null);
  const draggedPhoto = useRef<string | null>(null);
  const uploading = useRef(false);

  function apply(next: string[], message: string) {
    change(next);
    setPrevious({ before: pictures, after: next });
    setStatus(message);
  }

  function focusPhoto(index: number) {
    requestAnimationFrame(() => {
      const container = gallery.current;
      const menus = container?.querySelectorAll<HTMLButtonElement>(".gallery-photo [aria-haspopup=menu]");
      const menu = menus?.[Math.min(index, menus.length - 1)];
      (menu ?? container?.querySelector<HTMLButtonElement>(".photo-browse-button"))?.focus({preventScroll:true});
    });
  }

  async function replacePhoto(file: File, photo: string) {
    if (busy || uploading.current) return;
    const index = pictures.indexOf(photo);
    if (index < 0) return;
    uploading.current = true;
    setBusy(true);
    setError("");
    setFailedUpload(undefined);
    setStatus("Uploading replacement…");
    try {
      const nextFill = await uploadImage(file,profileId);
      if (photo === nextFill) {
        setStatus("This photo already matches the selected file.");
        return;
      }
      if (pictures.includes(nextFill)) throw Error("This photo already appears in the gallery.");
      apply(pictures.map(item => item === photo ? nextFill : item), index === 0
        ? "Cover photo replaced. Save the product to apply." : `Photo ${index + 1} replaced. Save the product to apply.`);
    } catch (error) {
      setStatus("");
      setFailedUpload({ files: [file], replace: photo });
      setError(error instanceof Error ? error.message : "Could not replace the photo.");
    } finally {
      uploading.current = false;
      setBusy(false);
      focusPhoto(index);
    }
  }

  async function upload(files: File[]) {
    if (!files.length || busy || uploading.current) return;
    if (pictures.length + files.length > limit) {
      setError(`This gallery holds up to ${limit} photos. Choose fewer photos or remove one first.`);
      return;
    }
    uploading.current = true;
    setBusy(true);
    setError("");
    setFailedUpload(undefined);
    const added: string[] = [];
    const failed: { file: File; message: string }[] = [];
    try {
      for (const [index, file] of files.entries()) {
        setStatus(`Uploading photo ${index + 1} of ${files.length}`);
        try {
          added.push(await uploadImage(file, profileId));
        } catch (error) {
          failed.push({ file, message: error instanceof Error ? error.message : "Could not upload this photo." });
        }
      }
      const next = [...new Set([...pictures, ...added])];
      const count = next.length - pictures.length;
      if (count) apply(next,`${count} ${count === 1 ? "photo" : "photos"} added.`);
      else setStatus(failed.length ? "" : "The selected photos already appear in this gallery.");
      if (failed.length) {
        setFailedUpload({ files: failed.map(item => item.file) });
        setError(failed.map(item => item.file.name + ": " + item.message).join(" "));
      }
    } finally {
      uploading.current = false;
      setBusy(false);
    }
  }

  function move(from: number, to: number) {
    if (busy || from === to || from < 0 || to < 0 || to >= pictures.length) return;
    const next = pictures.slice();
    const [photo] = next.splice(from, 1);
    next.splice(to, 0, photo);
    apply(next,to === 0 || from === 0 ? "Cover photo changed." : `Photo moved to position ${to + 1}.`);
  }

  function endDrag() {
    draggedPhoto.current = null;
    setDropTarget(null);
    setSource(null);
  }

  const canRestore = previous && previous.after.length === pictures.length && previous.after.every((photo,index)=>photo === pictures[index]);
  return (
    <section className="fold photo-gallery" ref={gallery}>
      <h3>{heading ?? title}</h3>
      {pictures.length > 1 && <small className="muted">Drag to reorder or use a photo’s actions.</small>}
      <PhotoDropPicker multiple clipboard={clipboard} limit={limit} disabled={busy}
        galleryLabel="Add photos" onFiles={files => void upload(files)}/>
      <input type="file" hidden ref={replacement} accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={event=>{
        const file = event.target.files?.[0];
        const photo = replacingPhoto.current;
        replacingPhoto.current = null;
        event.target.value = "";
        if(file && photo) void replacePhoto(file,photo);
      }} />
      {pictures.length > 0 && (
        <div className="media-grid">
          {pictures.map((photo, index) => (
            <div
              key={photo}
              className={dropTarget === photo ? "gallery-photo active-drop" : "gallery-photo"}
              draggable={!busy && pictures.length > 1}
              data-dragging={source === photo}
              onDragStart={(event) => {
                if (busy || (event.target instanceof Element && event.target.closest("button"))) {
                  event.preventDefault();
                  return;
                }
                draggedPhoto.current = photo;
                setSource(photo);
                event.dataTransfer.effectAllowed = "move";
                event.dataTransfer.setData("text/plain", String(index + 1));
              }}
              onDragOver={(event) => {
                if (busy || !draggedPhoto.current || draggedPhoto.current === photo) return;
                event.preventDefault();
                event.dataTransfer.dropEffect = "move";
                setDropTarget(photo);
              }}
              onDragLeave={(event) => {
                if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) setDropTarget(null);
              }}
              onDrop={(event) => {
                if (!draggedPhoto.current) return;
                event.preventDefault();
                move(pictures.indexOf(draggedPhoto.current), index);
                endDrag();
              }}
              onDragEnd={endDrag}
            >
              <img src={photo} draggable={false} alt={index === 0 ? "Cover photo" : `Product photo ${index + 1}`} />
              <small>{index === 0 ? "Cover" : `Photo ${index + 1}`}</small>
              <MoreMenu compact name={`Actions for photo ${index + 1} in ${title}`} actions={[
                {label:"Preview photo",disabled:busy,run:()=>setPreview(photo)},
                ...(isPrivatePhoto(photo) ? [{label:"Edit photo",disabled:busy,run:()=>setEditing(photo)}] : []),
                {label:"Replace photo",disabled:busy,run:()=>{
                  replacingPhoto.current = photo;
                  replacement.current?.click();
                }},
                {label:"Set cover",disabled:busy || index === 0,run:async()=>{
                  if(await confirmAction("Make this the shared cover for sizes without their own photo?")) move(index,0);
                }},
                {label:"Move earlier",disabled:busy || index === 0,run:()=>move(index,index-1)},
                {label:"Move later",disabled:busy || index === pictures.length-1,run:()=>move(index,index+1)},
                {label:"Remove photo",disabled:busy,danger:true,run:async()=>{
                  if(!await confirmAction(`Remove photo ${index + 1} from ${title}? Save changes to apply.`)) return;
                  apply(pictures.filter(item=>item !== photo), "Photo removed from this gallery.");
                  focusPhoto(index);
                }},
              ]} />
            </div>
          ))}
        </div>
      )}
      <div className="gallery-feedback" data-active={!!(dropTarget || status || canRestore)}>
        <small role="status">{dropTarget ? `Release to move to position ${pictures.indexOf(dropTarget) + 1}.` : status}</small>
        {canRestore && <button type="button" className="link" disabled={busy} onClick={()=>{
          change(previous.before);
          setPrevious(null);
          setStatus("Previous gallery restored. Review readiness before saving.");
          focusPhoto(0);
        }}>Restore previous gallery</button>}
      </div>
      {preview && <Dialog title={`${title} photo preview`} close={()=>setPreview(null)} className="workspace-dialog gallery-preview">
        <img src={preview} alt={preview === pictures[0] ? "Cover photo" : "Selected gallery photo"} />
      </Dialog>}
      {editing && <SavedPhotoEdit photo={editing} profileId={profileId} close={() => setEditing("")} apply={next => {
        if (next === editing) return;
        if (pictures.includes(next)) throw Error("This edit already appears in the gallery.");
        apply(pictures.map(item => item === editing ? next : item), "Photo edited. Save the product to apply.");
      }}/>}
      {error && <p role="alert">{error}</p>}
      {failedUpload && <button type="button" className="secondary" disabled={busy} onClick={() => {
        const { files, replace } = failedUpload;
        if (replace) void replacePhoto(files[0], replace);
        else void upload(files);
      }}>Retry upload</button>}
    </section>
  );
}
