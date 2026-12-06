import type { ProductEntry, SellingUnit } from "./entry";
import type { PhotoAdjustment } from "./photo-adjustment";

export const photoQueueLimit = 24;
export type SavedPhotoSeed = { ref: string; name: string };
export type PhotoSeed = File | SavedPhotoSeed;
export type QueuedPhoto = {
  id: string;
  productId: string;
  target?: string;
  name: string;
  image?: Blob;
  thumb?: Blob;
  alternateImage?: Blob;
  alternateThumb?: Blob;
  autoFit?: boolean;
  adjustment?: PhotoAdjustment;
  ref?: string;
  error?: string;
  saved?: boolean;
};
export type PhotoDraft = { entry: ProductEntry; unit: SellingUnit; paste: string; remember: boolean; touched?: boolean };
export type PhotoQueue = {
  revision: number;
  items: QueuedPhoto[];
  active?: string;
  drafts: Record<string, PhotoDraft>;
  carry: boolean;
  defaults?: { category: string; brand: string; unit: SellingUnit };
};

export const emptyQueue = (): PhotoQueue => ({ revision: 0, items: [], drafts: {}, carry: false });
export const nextProduct = (items: QueuedPhoto[], current?: string) =>
  items.find(item => !item.saved && item.productId !== current && !item.error)?.productId ??
  items.find(item => !item.saved && item.productId !== current)?.productId;

// Group only a fresh selection; never discard an edited draft or existing assignment.
export function freshPhotoGroup(queue: PhotoQueue, ids: readonly string[]): PhotoQueue | undefined {
  if (ids.length < 2 || queue.active !== ids[0] || new Set(ids).size !== ids.length) return;
  const selected = new Set(ids);
  const draft = queue.drafts[ids[0]];
  if (!draft || ids.length + draft.entry.gallery.length + Number(!!draft.entry.photo) > 31) return;
  if (ids.some(id => !queue.items.some(item => item.id === id && item.productId === id && !item.target && !item.saved))) return;
  if (queue.items.some(item => selected.has(item.productId) && item.productId !== item.id)) return;
  if (ids.slice(1).some(id => queue.drafts[id]?.touched)) return;
  const drafts = { ...queue.drafts };
  for (const id of ids.slice(1)) delete drafts[id];
  return { ...queue, drafts, items: queue.items.map(item => selected.has(item.id)
    ? { ...item, productId: ids[0], target: undefined } : item) };
}

export function finishProduct(queue: PhotoQueue, id: string): PhotoQueue {
  const drafts = { ...queue.drafts };
  delete drafts[id];
  return {
    ...queue,
    drafts,
    active: nextProduct(queue.items, id),
    items: queue.items.map(item => item.productId === id
      ? { id: item.id, productId: id, name: item.name, thumb: item.thumb, ref: item.thumb ? undefined : item.ref, saved: true }
      : item),
  };
}

function openQueueDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("catalogue-photo-entry", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("by-owner");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(Error("Close other Catalogue Studio tabs to open the photo queue."));
  });
}

export async function readPhotoQueue(owner: string): Promise<PhotoQueue> {
  const db = await openQueueDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const request = db.transaction("by-owner").objectStore("by-owner").get(owner);
      request.onsuccess = () => resolve(request.result ?? emptyQueue());
      request.onerror = () => reject(request.error);
    });
  } finally { db.close(); }
}

export async function writePhotoQueue(owner: string, queue: PhotoQueue): Promise<number> {
  const db = await openQueueDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = db.transaction("by-owner", "readwrite");
      const store = transaction.objectStore("by-owner");
      const request = store.get(owner);
      const revision = queue.revision + 1;
      let conflict = false;
      request.onsuccess = () => {
        if ((request.result?.revision ?? 0) !== queue.revision) {
          conflict = true;
          transaction.abort();
        } else {
          store.put({ ...queue, revision }, owner);
        }
      };
      transaction.oncomplete = () => resolve(revision);
      transaction.onabort = () => reject(conflict
        ? Error("The photo queue changed in another tab. Keep this tab open and reopen the queue in the tab with the latest changes.")
        : transaction.error ?? Error("The photo queue could not be stored on this device."));
    });
  } finally { db.close(); }
}
