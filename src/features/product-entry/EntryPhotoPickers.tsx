import { PhotoDropPicker } from "./PhotoDropPicker";
import { photoQueueLimit } from "./photo-queue";

export function EntryPhotoPickers({ onFiles, disabled, more = false, clipboard = false }: {
  onFiles: (files: File[]) => void;
  disabled?: boolean;
  more?: boolean;
  clipboard?: boolean;
}) {
  return <div className="entry-photo-pickers">
    <PhotoDropPicker multiple clipboard={clipboard} onFiles={onFiles} disabled={disabled}
      limit={photoQueueLimit} galleryLabel={more ? "Add photos" : "Choose photos"} inputLabel="Gallery photos"/>
  </div>;
}
