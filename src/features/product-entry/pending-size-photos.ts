import { useEffect, useRef, useState } from "react";
import { preparePhoto, uploadPreparedPhoto } from "../../model";
import type { Family } from "../../model";
import { updateFamilyPhotos } from "../../editor";

type Pending = {file: File; image: Blob; url: string; photo: string};
type Receipt = {profileId:string; variantId:string; photo:string; uploadedAt:string; created:true};

async function reference(image: Blob) {
  const bytes = await crypto.subtle.digest("SHA-256", await image.arrayBuffer());
  return "/api/photos/" + Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, "0")).join("");
}

// Local receipts are hints for offline review, never authority to delete.
// A successful upload can outlive this tab, even if the workspace write fails.
function receipts(owner: string, change: (rows: Receipt[]) => Receipt[]) {
  const key = "catalogue:failed-size-uploads:" + owner;
  try {
    const rows = JSON.parse(localStorage.getItem(key) || "[]");
    if (!Array.isArray(rows)) return;
    const next = change(rows);
    if (next.length) localStorage.setItem(key, JSON.stringify(next));
    else localStorage.removeItem(key);
  } catch {
    // An unavailable journal must not turn a confirmed record save into a failure.
    // Untracked files remain private and are never automatic cleanup candidates.
  }
}

export function usePendingSizePhotos(profileId: string) {
  const files = useRef(new Map<string,Pending>()).current;
  const checks = useRef(new Map<string,symbol>()).current;
  const uploaded = useRef(new Set<string>()).current;
  const uncertain = useRef(new Set<string>()).current;
  const [warning, setWarning] = useState<{id:string; message:string}>();
  const [, refresh] = useState(0);
  const render = () => refresh(n => n+1);

  useEffect(() => () => {
    checks.clear();
    for (const item of files.values()) URL.revokeObjectURL(item.url);
    files.clear();
  }, [checks,files]);

  function clear(id:string) {
    checks.delete(id);
    const old = files.get(id);
    if (old) URL.revokeObjectURL(old.url);
    files.delete(id);
    setWarning(undefined);
    render();
  }

  async function stage(id:string, file:File, adjusted = false) {
    const token = Symbol();
    checks.set(id, token);
    setWarning(undefined);
    render();
    try {
      const image = adjusted ? file : (await preparePhoto(file)).image;
      if (!image.size || image.size > 2*1024*1024) throw Error("Choose a smaller photo.");
      const photo = await reference(image);
      if (checks.get(id) !== token) return;
      const url = URL.createObjectURL(image);
      const old = files.get(id);
      files.set(id, {file, image, photo, url});
      if (old) URL.revokeObjectURL(old.url);
    } catch (error) {
      if (checks.get(id) === token) setWarning({id, message:error instanceof Error ? error.message : "Invalid photo."});
    } finally {
      if (checks.get(id) === token) { checks.delete(id); render(); }
    }
  }

  // Project the exact content hashes for validation. No blob URL enters the workspace.
  function project(family:Family) {
    if (!files.size) return family;
    return updateFamilyPhotos(family, {...family, variants:family.variants.map(v => {
      const pending = files.get(v.id);
      return pending ? {...v,overridePhoto:pending.photo} : v;
    })});
  }

  async function upload(family:Family) {
    for (const v of family.variants) {
      const pending = files.get(v.id);
      if (!pending) continue;
      const {photo,image} = pending;
      if (photo !== v.overridePhoto) throw Error("Size photo changed. Review the selected size.");
      if (uploaded.has(photo)) continue;
      // A failed response might have arrived after Storage committed the bytes.
      if (uncertain.has(photo)) {
        const res = await fetch(photo, {cache:"no-store", headers:{"X-Owner-Profile":profileId}});
        if (res.ok && await reference(await res.blob()) === photo) {
          uploaded.add(photo);
          continue;
        }
        if (res.status !== 404) throw Error("Could not verify the previous upload. Retry Save.");
      }
      uncertain.add(photo);
      await uploadPreparedPhoto(image,profileId,(ref,created) => {
        if (ref !== photo) throw Error("The uploaded photo could not be verified. Retry Save.");
        if (created) receipts(profileId, rows => [...rows, {
          profileId, variantId:v.id, photo, created:true, uploadedAt:new Date().toISOString(),
        }]);
      });
      uploaded.add(photo);
      uncertain.delete(photo);
    }
  }

  function committed(family:Family) {
    if (!uploaded.size) return;
    const saved = new Set(family.variants.map(v => v.overridePhoto));
    receipts(profileId, rows => rows.filter(row => !saved.has(row.photo)));
  }

  return {files, checks, stage, clear, project, warning, setWarning, upload, committed};
}
