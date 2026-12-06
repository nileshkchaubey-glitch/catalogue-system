import { Camera, ImagePlus, Images } from "lucide-react";
import { useId, useRef, useState, useSyncExternalStore } from "react";
import type { ChangeEvent, DragEvent } from "react";
import "../../styles/photo-controls.css";

const formats = "image/jpeg,image/png,image/webp";
const touchPicker = "(max-width: 620px), (pointer: coarse)";
function subscribePicker(callback: () => void) {
  const media = matchMedia(touchPicker);
  media.addEventListener("change", callback);
  return () => media.removeEventListener("change", callback);
}
const useTouchPicker = () => useSyncExternalStore(subscribePicker, () => matchMedia(touchPicker).matches, () => false);

/** The drop region is explicit. Other drags retain their normal behavior. */
export function PhotoDropPicker({
  onFiles, disabled, multiple = false, limit, reject, galleryLabel = "Choose photos",
  cameraLabel = "Take photo", inputLabel = "Choose gallery photos", buttonLabel, dropLabel,
}: {
  onFiles: (files: File[]) => void;
  disabled?: boolean;
  multiple?: boolean;
  limit?: number;
  reject?: (message: string) => void;
  galleryLabel?: string;
  cameraLabel?: string;
  inputLabel?: string;
  buttonLabel?: string;
  dropLabel?: string;
}) {
  const cameraInput = useRef<HTMLInputElement>(null);
  const galleryInput = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const hint = useId();
  const touch = useTouchPicker();
  const browse = touch ? galleryLabel : multiple ? "Browse photos" : "Browse photo";

  function pick(files: File[]) {
    if (disabled || files.length === 0) return;
    if (!multiple && files.length !== 1) {
      reject?.("Choose one photo for this size.");
      return;
    }
    onFiles(files);
  }

  function picked(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.currentTarget.files ?? []);
    event.currentTarget.value = "";
    pick(files);
  }

  function draggedFiles(event: DragEvent) {
    return Array.from(event.dataTransfer.types).includes("Files");
  }

  return <div className="upload photo-drop-picker" data-file-hover={over && !disabled}
    onDragOver={event => {
      if (!draggedFiles(event)) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = disabled ? "none" : "copy";
      setOver(!disabled);
    }}
    onDragLeave={event => {
      if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) setOver(false);
    }}
    onDrop={event => {
      setOver(false);
      if (!draggedFiles(event)) return;
      event.preventDefault();
      event.stopPropagation();
      pick(Array.from(event.dataTransfer.files));
    }}>
    <input hidden ref={galleryInput} type="file" accept={formats} multiple={multiple} aria-label={inputLabel} disabled={disabled} onChange={picked}/>
    <input hidden ref={cameraInput} type="file" accept="image/*" capture="environment" aria-label="Rear camera photo" disabled={disabled} onChange={picked}/>
    <div className="photo-drop-heading"><ImagePlus size={18} aria-hidden="true"/><strong>{dropLabel ?? (multiple ? "Drop photos here" : "Drop photo here")}</strong></div>
    <div className="photo-drop-buttons">
      <button type="button" className="secondary photo-camera-button" disabled={disabled} onClick={() => cameraInput.current?.click()}><Camera size={16} aria-hidden="true"/>{cameraLabel}</button>
      <button type="button" className="secondary photo-browse-button" aria-describedby={hint} aria-label={buttonLabel && (touch ? buttonLabel : browse + " · " + buttonLabel)} disabled={disabled} onClick={() => galleryInput.current?.click()}>
        <Images size={16} aria-hidden="true"/>{browse}
      </button>
    </div>
    <small id={hint} className="photo-drop-limit">JPG, PNG or WebP · up to 16 MB each{limit ? ` · up to ${limit} photos` : ""}</small>
  </div>;
}
