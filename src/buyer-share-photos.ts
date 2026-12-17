import type { Workspace } from "./model";
import { buyerProducts, customerProducts } from "../shared/buyer-projection.mjs";
import { buyerPhotoLimit, buyerPhotoPrefix, buyerPhotoRefs, maxBuyerPhotoChars, sanitizeBuyerJpeg } from "../shared/buyer-photos.mjs";

const thumbnailSizes = [[320, 0.72], [224, 0.62], [144, 0.52], [80, 0.42]] as const;

export async function loadBuyerPhoto(ref: string, profileId: string): Promise<ImageBitmap> {
  buyerPhotoRefs([ref]);
  const response = await fetch(ref, {
    headers: { "X-Owner-Profile": profileId }, cache: "no-store", redirect: "error",
  });
  if (!response.ok || response.headers.get("Content-Type") !== "image/jpeg") throw Error();
  const blob = await response.blob();
  if (blob.size > 5 * 1024 * 1024) throw Error();
  const hash = await crypto.subtle.digest("SHA-256", await blob.arrayBuffer());
  const digest = Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, "0")).join("");
  if (digest !== ref.slice(-64)) throw Error();

  return createImageBitmap(blob);
}

async function thumbnailCandidates(ref: string, profileId: string, targetChars: number) {
  const bitmap = await loadBuyerPhoto(ref, profileId);
  try {
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d");
    if (!context) throw Error();
    const candidates: (string | null)[] = [];
    for (const [size, quality] of thumbnailSizes) {
      const scale = Math.min(1, size / Math.max(bitmap.width, bitmap.height));
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      context.fillStyle = "#fff";
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const uri = canvas.toDataURL("image/jpeg", quality);
      if (!uri.startsWith(buyerPhotoPrefix)) throw Error();
      const jpeg = sanitizeBuyerJpeg(uri.slice(buyerPhotoPrefix.length));
      candidates.push(jpeg);
      if (jpeg && jpeg.length + buyerPhotoPrefix.length <= targetChars) {
        while (candidates.length < thumbnailSizes.length) candidates.push(jpeg);
        break;
      }
    }
    return candidates;
  } finally {
    bitmap.close();
  }
}

export async function prepareBuyerPhotos(workspace: Workspace, collection: string, profileId: string, customerId?: string) {
  const products = customerId === undefined ? buyerProducts(workspace, collection) : customerProducts(workspace, customerId);
  const refs = buyerPhotoRefs(products.map(variant => variant.photo));
  const targetChars = Math.floor(maxBuyerPhotoChars / refs.length);
  const photos: Awaited<ReturnType<typeof thumbnailCandidates>>[] = [];
  try {
    for (const ref of refs) photos.push(await thumbnailCandidates(ref, profileId, targetChars));
  } catch {
    throw Error("A saved product photo could not be loaded or resized. Check the collection photos and try again.");
  }
  for (const level of thumbnailSizes.keys()) {
    const candidates = photos.map(photo => photo[level]);
    if (candidates.every(jpeg => jpeg !== null) &&
        candidates.reduce((total, jpeg) => total + jpeg.length + buyerPhotoPrefix.length, 0) <= maxBuyerPhotoChars) {
      return Object.fromEntries(refs.map((ref, index) => [ref, candidates[index]]));
    }
  }
  throw Error(buyerPhotoLimit);
}
