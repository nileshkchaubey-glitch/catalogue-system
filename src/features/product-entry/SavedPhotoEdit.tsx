import { useEffect, useState } from "react";
import { Dialog } from "../../ui";
import { uploadPreparedPhoto } from "../../model";
import { PhotoAdjustEditor } from "./PhotoAdjustEditor";

export const isPrivatePhoto = (value: string) => /^\/api\/photos\/[a-f0-9]{64}$/.test(value);

export function SavedPhotoEdit({ photo, profileId, close, apply, stage }: {
  photo: string;
  profileId: string;
  close: () => void;
} & ({stage: (image:Blob) => Promise<void>; apply?:never} | {apply: (ref:string) => void | Promise<void>; stage?:never})) {
  const [source, setSource] = useState<Blob>();
  const [issue, setIssue] = useState("");
  const [attempt, retry] = useState(0);

  useEffect(() => {
    const abort = new AbortController();
    async function load() {
      try {
        if (!isPrivatePhoto(photo)) throw Error("Only saved private photos can be edited.");
        const response = await fetch(photo, {
          credentials: "same-origin",
          cache: "no-store",
          headers: { "X-Owner-Profile": profileId },
          signal: abort.signal,
        });
        if (!response.ok || response.headers.get("Content-Type") !== "image/jpeg") throw Error("Could not open this saved photo.");
        const image = await response.blob();
        if (image.size === 0 || image.size > 2 * 1024 * 1024) throw Error("This photo cannot be edited.");
        if (!abort.signal.aborted) setSource(image);
      } catch (error) {
        if (!abort.signal.aborted) setIssue(error instanceof Error ? error.message : "Could not open this saved photo.");
      }
    }
    void load();
    return () => abort.abort();
  }, [photo, profileId, attempt]);

  if (!source) return <Dialog title="Edit photo" className="photo-adjust-dialog" close={close}>
    <div className="photo-adjust-body">
      {issue ? <><p role="alert">{issue}</p><button type="button" className="secondary" onClick={() => { setIssue(""); retry(old => old + 1); }}>Retry</button></>
        : <p role="status">Opening photo…</p>}
      <button type="button" className="secondary" onClick={close}>Cancel</button>
    </div>
  </Dialog>;

  return <PhotoAdjustEditor source={source} close={close}
    apply={async result => stage ? stage(result.image) : apply(await uploadPreparedPhoto(result.image, profileId))}/>;
}
