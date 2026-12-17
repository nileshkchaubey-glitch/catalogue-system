import { Crop, Trash2 } from "lucide-react";
import type { ReactNode } from "react";
import type { Family, Variant } from "../../model";
import { PhotoDropPicker } from "./PhotoDropPicker";
import { VariantImage } from "./EntryPreview";

export function SizePhotoControl({ product, variant, pending, label, disabled, onFiles,
  browseOnly, clipboard, changeLabel = "Add photo", reject, edit, remove, children,
}: {
  product: Pick<Family, "photo" | "gallery" | "brandImages">;
  variant: Pick<Variant, "brand" | "variant" | "rate" | "overridePhoto">;
  pending?: Blob | string;
  label: string;
  disabled: boolean;
  onFiles: (files: File[]) => void;
  browseOnly?: boolean;
  clipboard?: boolean;
  changeLabel?: string;
  reject: (message: string) => void;
  edit?: () => void;
  remove?: () => void;
  children?: ReactNode;
}) {
  return <div className="entry-size-photo-control" role="group" aria-label={"Photo for " + label}>
    <VariantImage product={product} variant={variant} pending={pending}/>
    <PhotoDropPicker browseOnly={browseOnly} clipboard={clipboard} dropLabel="Drop size photo here" onFiles={onFiles} disabled={disabled} reject={reject}
      galleryLabel={changeLabel} inputLabel={"Choose size photo for " + label} buttonLabel={browseOnly ? undefined : changeLabel + " for " + label}/>
    {(edit || remove) && <div className="size-photo-actions">
      {edit && <button type="button" className="secondary size-photo-action" disabled={disabled}
        aria-label={"Edit photo for " + label} onClick={edit}><Crop size={15} aria-hidden="true"/>Edit</button>}
      {remove && <button type="button" className="link size-photo-action" disabled={disabled}
        aria-label={"Reset photo override for " + label} onClick={remove}><Trash2 size={15} aria-hidden="true"/>Reset photo</button>}
    </div>}
    {children}
  </div>;
}
