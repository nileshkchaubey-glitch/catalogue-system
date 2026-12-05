import { Camera, Images } from "lucide-react";
import { useRef } from "react";
import type { ChangeEvent } from "react";

export function EntryPhotoPickers({ onFiles, disabled, more = false }: {
  onFiles: (files: File[]) => void;
  disabled?: boolean;
  more?: boolean;
}) {
  const camera = useRef<HTMLInputElement>(null);
  const gallery = useRef<HTMLInputElement>(null);
  function picked(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.currentTarget.files ?? []);
    event.currentTarget.value = "";
    if (files.length) onFiles(files);
  }
  return <div className="entry-photo-pickers">
    <input ref={camera} hidden type="file" accept="image/*" capture="environment" aria-label="Rear camera photo" onChange={picked}/>
    <input ref={gallery} hidden type="file" accept="image/jpeg,image/png,image/webp" multiple aria-label="Gallery photos" onChange={picked}/>
    <button type="button" className="secondary" disabled={disabled} onClick={() => camera.current?.click()}><Camera size={16} aria-hidden="true"/>Take photo</button>
    <button type="button" className="secondary" disabled={disabled} onClick={() => gallery.current?.click()}><Images size={16} aria-hidden="true"/>{more ? "Add photos" : "Choose photos"}</button>
  </div>;
}
