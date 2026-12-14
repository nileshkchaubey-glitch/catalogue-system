import { Camera, ClipboardPaste, ImagePlus, Images } from "lucide-react";
import { useId, useRef, useState, useSyncExternalStore } from "react";
import type { ChangeEvent, ClipboardEvent, DragEvent, MouseEvent } from "react";
import { photoFileIssue, photoFormats } from "../../model";
import "../../styles/photo-controls.css";

const touchPicker = "(max-width: 620px), (pointer: coarse)";
function subscribePicker(callback: () => void) {
  const media = matchMedia(touchPicker);
  media.addEventListener("change", callback);
  return () => media.removeEventListener("change", callback);
}
const useTouchPicker = () => useSyncExternalStore(subscribePicker, () => matchMedia(touchPicker).matches, () => false);

/** The drop region is explicit. Other drags retain their normal behavior. */
export function PhotoDropPicker({
  onFiles, disabled, browseOnly = false, multiple = false, limit, reject, galleryLabel = "Choose photos",
  cameraLabel = "Take photo", inputLabel = "Choose gallery photos", buttonLabel, dropLabel, clipboard = false,
}: {
  onFiles: (files: File[]) => void;
  disabled?: boolean;
  browseOnly?: boolean;
  multiple?: boolean;
  limit?: number;
  reject?: (message: string) => void;
  galleryLabel?: string;
  cameraLabel?: string;
  inputLabel?: string;
  buttonLabel?: string;
  dropLabel?: string;
  clipboard?: boolean;
}) {
  const cameraInput = useRef<HTMLInputElement>(null);
  const galleryInput = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [pasteIssue, setPasteIssue] = useState("");
  const reading = useRef(false);
  const hint = useId();
  const canReadClipboard = clipboard && typeof navigator.clipboard?.read === "function";
  const touch = useTouchPicker();
  const browse = touch && !browseOnly ? galleryLabel : multiple ? "Browse photos" : "Browse photo";

  function pick(files: File[]) {
    if (disabled || files.length === 0) return;
    setPasteIssue("");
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

  function useCopiedPhotos(files: File[]) {
    const issue = files.length ? files.map(photoFileIssue).find(Boolean) : "Copy an image first, or choose a photo file.";
    if (issue) setPasteIssue(issue);
    else pick(files);
  }

  function paste(event: ClipboardEvent<HTMLDivElement>) {
    if (disabled || (event.target instanceof Element && event.target.closest("input, textarea, [contenteditable]"))) return;
    const transfer = event.clipboardData;
    const files = Array.from(transfer.files).filter(file => file.type.startsWith("image/"));
    if (!files.length) {
      for (const item of Array.from(transfer.items)) {
        if (item.kind !== "file" || !item.type.startsWith("image/")) continue;
        const file = item.getAsFile();
        if (file) files.push(file);
      }
    }
    if (!files.length) {
      if (transfer.types.includes("text/plain") || transfer.types.includes("text/uri-list"))
        setPasteIssue("Use Copy image on the photo, or choose a photo file.");
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    useCopiedPhotos(files);
  }

  async function readClipboard(event: MouseEvent<HTMLButtonElement>) {
    const button = event.currentTarget;
    if (reading.current) return;
    reading.current = true;
    setPasteIssue("");
    try {
      const items = await navigator.clipboard.read();
      const files: File[] = [];
      for (const item of items) {
        const type = photoFormats.find(format => item.types.includes(format));
        if (!type) continue;
        const blob = await item.getType(type);
        files.push(new File([blob], "Pasted photo." + type.split("/")[1].replace("jpeg", "jpg"), { type }));
      }
      if (!button.isConnected || button.disabled) return;
      if (!files.length && items.some(item => item.types.some(type => type.startsWith("image/"))))
        setPasteIssue("Choose a JPG, PNG or WebP image.");
      else useCopiedPhotos(files);
    } catch {
      if (button.isConnected && !button.disabled)
        setPasteIssue("Clipboard unavailable. Press Ctrl+V or Command+V in this photo area, or choose a photo file.");
    } finally {
      reading.current = false;
    }
  }

  function draggedFiles(event: DragEvent) {
    return Array.from(event.dataTransfer.types).includes("Files");
  }

  return <div className={"upload photo-drop-picker" + (browseOnly ? " size-photo-drop" : "")} data-file-hover={over && !disabled}
    role={clipboard ? "group" : undefined} aria-label={clipboard ? "Photo input" : undefined}
    tabIndex={clipboard && !disabled ? 0 : undefined} aria-describedby={clipboard ? hint : undefined}
    onPaste={clipboard ? paste : undefined}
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
    <input hidden ref={galleryInput} type="file" accept={photoFormats.join(",")} multiple={multiple} aria-label={inputLabel} disabled={disabled} onChange={picked}/>
    {!browseOnly && <input hidden ref={cameraInput} type="file" accept="image/*" capture="environment" aria-label="Rear camera photo" disabled={disabled} onChange={picked}/>}
    <div className="photo-drop-heading"><ImagePlus size={18} aria-hidden="true"/><strong>{dropLabel ?? (multiple ? "Drop photos here" : "Drop photo here")}</strong></div>
    <div className="photo-drop-buttons">
      {!browseOnly && <button type="button" className="secondary photo-camera-button" disabled={disabled} onClick={() => cameraInput.current?.click()}><Camera size={16} aria-hidden="true"/>{cameraLabel}</button>}
      <button type="button" className="secondary photo-browse-button" aria-describedby={hint} aria-label={buttonLabel && (touch ? buttonLabel : browse + " · " + buttonLabel)} disabled={disabled} onClick={() => galleryInput.current?.click()}>
        <Images size={16} aria-hidden="true"/>{browse}
      </button>
      {canReadClipboard && <button type="button" className="secondary photo-paste-button" disabled={disabled} onClick={readClipboard}>
        <ClipboardPaste size={16} aria-hidden="true"/>Paste image
      </button>}
    </div>
    <small id={hint} className="photo-drop-limit">{clipboard && !touch && "Ctrl+V or ⌘V · "}JPG, PNG or WebP · up to 16 MB each{limit ? ` · up to ${limit} photos` : ""}</small>
    {pasteIssue && <small role="alert" className="photo-paste-error">{pasteIssue}</small>}
  </div>;
}
