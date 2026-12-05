import taxonomy from "../shared/taxonomy.json" with { type: "json" };
import { effectiveMedia } from "../shared/brands.mjs";
import type { QuoteDraft, QuoteDraftCopy, QuoteSnapshot } from "../shared/quote-pricing.mjs";
import type { ExtractionJob } from "./features/product-entry/extraction-contract";
import type { ProductEntry, SellingUnit } from "./features/product-entry/entry";
export const departments: Record<string, string[]> = taxonomy.departments;
export const categories = Object.values(departments).flat();
// JSONB preserves arrays, not object insertion order. Old workspaces have
// no explicit order; keep their received order until the owner saves it.
export const departmentNames = (tree: Workspace["departments"], order?: string[]) =>
  order ?? Object.keys(tree);
export const departmentOf = (tree: Workspace["departments"], category: string) =>
  Object.entries(tree).find(([, names]) => names.includes(category))?.[0] ?? "";
export const fullCatalog = "Full catalog";
export const featuredCollection = "Restaurant & Takeaway";
export type Collection = string;
export type Variant = {
  id: string;
  variant: string;
  unit: string;
  overridePhoto: string;
  purchase: string;
  ready: boolean;
  rate: string;
  history: { at: string; rate: string }[];
  brand?: string;
  mrp?: string;
  mrpHistory?: { at: string; mrp: string }[];
  sku?: string;
  piecesPerUnit?: number;
  itemsPerPack?: number;
  packsPerCarton?: number;
};
export type BrandImages = { brand: string; pictures: string[] };
export type Family = {
  id: string;
  name: string;
  category: string;
  photo: string;
  gallery: string[];
  brandImages?: BrandImages[];
  collections: string[];
  variants: Variant[];
};
export type Product = Variant & {
  familyId: string;
  name: string;
  category: string;
  photo: string;
  collections: string[];
};
export const variantsOf = (family: Family): Product[] =>
  family.variants.map((v) => ({
    ...v,
    familyId: family.id,
    name: family.name,
    category: family.category,
    collections: family.collections,
    photo: effectiveMedia(family,v).photo,
  }));
export type Customer = {
  id: string;
  name: string;
  phone: string;
  city?: string;
  area?: string;
  businessType?: string;
  customerStatus?: string;
  collection: Collection;
  consent: boolean;
  buyingVariantIds?: string[];
  archive?: { at: string; previousConsent: boolean; restoredAt?: string };
};
export type Workspace = {
  schema: 3;
  departments: Record<string, string[]>;
  departmentOrder?: string[];
  families: Family[];
  customers: Customer[];
  collections: string[];
  collectionOrder?: { name: string; familyIds: string[] }[];
  collectionDrafts?: { id: string; name: string; familyIds: string[] }[];
  quoteDrafts?: QuoteDraft[];
  quoteDraftCopies?: QuoteDraftCopy[];
  quoteSnapshots?: QuoteSnapshot[];
  entryPresets?: { category: string; unit: SellingUnit; sizes: string[] }[];
  entryRecovery?: { entry: ProductEntry; savedAt: string };
  extractionJobs?: ExtractionJob[];
};
export const empty: Workspace = {
  schema: 3,
  departments,
  families: [],
  customers: [],
  collections: Object.keys(taxonomy.legacyCollections),
};
const rupees = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" });
export const money = (rate: string) => rate ? rupees.format(Number(rate)) : "Rate pending";
export const english = (s: string) =>
  !Array.from(s).some(
    (ch) => /\p{L}/u.test(ch) && !/[\p{Script=Latin}]/u.test(ch),
  );
export const digits = (s: string) => {
  const raw = s.replace(/[\s()-]/g, "");
  return /^\d{10}$/.test(raw) ? "91" + raw : raw.replace(/^\+/, "");
};
export const buyerLink = (collection: Collection) =>
  location.origin + "/buyer?collection=" + encodeURIComponent(collection);
export async function preparePhoto(file: File, queued = false): Promise<{ image: Blob; thumb?: Blob }> {
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 16 * 1024 * 1024)
    throw Error("Choose a JPG, PNG or WebP image under 16 MB.");
  const bitmap = await createImageBitmap(file).catch(() => { throw Error("This photo could not be opened. Choose another image."); });
  const canvas = document.createElement("canvas");
  function encode(edge: number, quality: number): Promise<Blob> {
    const scale = Math.min(1, edge / Math.max(bitmap.width, bitmap.height));
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext("2d", { alpha: false });
    if (!context) throw Error("Photo processing is unavailable.");
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return new Promise((resolve, reject) =>
      canvas.toBlob(blob => blob ? resolve(blob) : reject(Error("Photo compression failed.")), "image/jpeg", quality));
  }
  try {
    let image = await encode(queued ? 1600 : 700, queued ? 0.86 : 0.76);
    if (queued && image.size > 900 * 1024) image = await encode(1400, 0.8);
    if (queued && image.size > 900 * 1024) image = await encode(1100, 0.76);
    return { image, thumb: queued ? await encode(120, 0.76) : undefined };
  } finally {
    bitmap.close();
    canvas.width = canvas.height = 0;
  }
}

export async function uploadImage(file: File, profileId: string) {
  return uploadPreparedPhoto((await preparePhoto(file)).image, profileId);
}

export async function uploadPreparedPhoto(bytes: Blob, profileId: string): Promise<string> {
  const res = await fetch("/api/photos", {
    method: "POST",
    headers: { "Content-Type": "image/jpeg", "X-Owner-Profile": profileId },
    body: bytes,
  });
  if (!res.ok) throw Error("Photo upload failed. Retry the selected file.");
  const { photo } = await res.json();
  if (typeof photo !== "string" || !/^\/api\/photos\/[a-f0-9]{64}$/.test(photo))
    throw Error("Photo upload did not return a valid reference.");
  return photo;
}
