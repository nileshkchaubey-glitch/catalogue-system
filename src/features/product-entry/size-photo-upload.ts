import { useRef, useState } from "react";
import { uploadImage } from "../../model";

export function useSizePhotoUpload(profileId: string, setBusy: (busy: boolean) => void,
  assign: (id: string, ref: string) => void) {
  const uploading = useRef(false);
  const failedFile = useRef<{ id: string; file: File } | undefined>(undefined);
  const [status, setStatus] = useState<{ id: string; message: string; failed: boolean }>();

  function clear(id?: string) {
    if (!id || id === failedFile.current?.id) failedFile.current = undefined;
    setStatus(old => !id || old?.id === id ? undefined : old);
  }

  async function upload(id: string, file: File) {
    if (uploading.current) return;
    uploading.current = true;
    setBusy(true);
    failedFile.current = undefined;
    setStatus({ id, message: "Uploading size photo…", failed: false });
    try {
      assign(id, await uploadImage(file, profileId));
      setStatus({ id, message: "Size photo uploaded. Save to apply.", failed: false });
    } catch (error) {
      failedFile.current = { id, file };
      report(id, error instanceof Error ? error.message : "Photo upload failed.");
    } finally {
      uploading.current = false;
      setBusy(false);
    }
  }

  function report(id: string, message: string) {
    setStatus({ id, message, failed: true });
  }

  function retry(id: string) {
    if (failedFile.current?.id === id) void upload(id, failedFile.current.file);
  }

  return { upload, clear, status, retry, report, canRetry: (id: string) => failedFile.current?.id === id };
}
