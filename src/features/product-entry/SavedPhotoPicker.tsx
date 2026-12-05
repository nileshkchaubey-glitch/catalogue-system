import { useEffect, useState } from "react";
import { privatePhotoPage } from "../../private-photo-page";
import type { SavedPhotoSeed } from "./photo-queue";

type PhotoPage = Awaited<ReturnType<typeof privatePhotoPage>>;

export function SavedPhotoPicker({ profileId, onChoose }: { profileId: string; onChoose: (photo: SavedPhotoSeed) => void }) {
  const [offset, setOffset] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const [page, setPage] = useState<PhotoPage | null>(null);
  const [issue, setIssue] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    void privatePhotoPage(profileId, offset, controller.signal)
      .then(result => { if (!controller.signal.aborted) setPage(result); })
      .catch(() => { if (!controller.signal.aborted) setIssue(true); });
    return () => controller.abort();
  }, [profileId, offset, attempt]);

  function openPage(next: number) {
    setPage(null);
    setIssue(false);
    setOffset(next);
  }

  if (issue) return <div className="collection-saved-photos">
    <p role="alert">Could not load saved photos.</p>
    <button type="button" className="secondary" onClick={() => { setIssue(false); setAttempt(value => value + 1); }}>Retry</button>
  </div>;
  if (!page) return <p className="collection-saved-photos" role="status">Loading saved photos…</p>;
  return <div className="collection-saved-photos">
    {page.photos.length ? <ul className="collection-photo-library">
      {page.photos.map((ref, index) => {
        const name = "Saved photo " + (offset + index + 1);
        return <li key={ref}><button type="button" className="secondary" onClick={() => onChoose({ ref, name })}>
          <img src={ref} alt="" width="72" height="64" loading="lazy" decoding="async"/><span>{name}</span>
        </button></li>;
      })}
    </ul> : <p role="status">No saved photos. Take a photo or choose one from your device.</p>}
    {(offset > 0 || page.nextOffset !== null) && <div className="top-actions">
      <button type="button" className="secondary" disabled={!offset} onClick={() => openPage(Math.max(0, offset - 24))}>Previous photos</button>
      <button type="button" className="secondary" disabled={page.nextOffset === null}
        onClick={() => { if (page.nextOffset !== null) openPage(page.nextOffset); }}>More photos</button>
    </div>}
  </div>;
}
