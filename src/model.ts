import taxonomy from "../shared/taxonomy.json" with { type: "json" };
import { catalogueBounds, drawCataloguePhoto } from "./features/product-entry/photo-framing.ts";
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
  askForQuote?: boolean;
  lidIncluded?: boolean;
  minOrder?: number;
  minOrderUnit?: string;
  stockStatus?: "In stock" | "On order" | "Discontinued";
};
export type BrandImages = { brand: string; pictures: string[] };
export type Family = {
  id: string;
  name: string;
  category: string;
  photo: string;
  gallery: string[];
  brandImages?: BrandImages[];
  photoTypes?: Record<string, "Real product" | "Stock or illustration" | "AI sample">;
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
  buyerContact?: import("../shared/buyer-projection.mjs").BuyerContact;
  families: Family[];
  customers: Customer[];
  collections: string[];
  catalogueRules?: { name: string; category: string }[];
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
export const photoFormats = ["image/jpeg", "image/png", "image/webp"];
export function photoFileIssue(file: File): string | undefined {
  if (!photoFormats.includes(file.type)) return "Choose a JPG, PNG or WebP image.";
  if (file.size > 16 * 1024 * 1024) return "The photo exceeds 16 MB. Choose a smaller image.";
}

export async function preparePhoto(file: File, queued = false): Promise<{ image: Blob; thumb?: Blob; alternateImage?: Blob; alternateThumb?: Blob; autoFit?: boolean }> {
  const issue = photoFileIssue(file);
  if (issue) throw Error(issue);
  const bitmap = await createImageBitmap(file).catch(() => { throw Error("This photo could not be opened. Choose another image."); });
  const canvas = document.createElement("canvas");
  function encode(edge: number, quality: number, bounds?: ReturnType<typeof catalogueBounds>): Promise<Blob> {
    drawCataloguePhoto(bitmap,canvas,edge,bounds);
    return new Promise((resolve, reject) =>
      canvas.toBlob(blob => blob ? resolve(blob) : reject(Error("Photo compression failed.")), "image/jpeg", quality));
  }
  try {
    if (!queued) return { image: await encode(700,0.76) };
    async function bounded(bounds?: ReturnType<typeof catalogueBounds>) {
      let image = await encode(1600,0.86,bounds);
      if(image.size>900*1024)image=await encode(1400,0.8,bounds);
      if(image.size>900*1024)image=await encode(1100,0.76,bounds);
      return image;
    }
    const bounds = catalogueBounds(bitmap);
    const image = await bounded(bounds);
    const thumb = await encode(120,0.76,bounds);
    const alternateImage = await bounded();
    const alternateThumb = await encode(120,0.76);
    return {image,thumb,alternateImage,alternateThumb,autoFit:true};
  } finally {
    bitmap.close();
    canvas.width = canvas.height = 0;
  }
}

export async function uploadImage(file: File, profileId: string) {
  return uploadPreparedPhoto((await preparePhoto(file)).image, profileId);
}

export async function uploadPreparedPhoto(bytes: Blob, profileId: string, receipt?: (photo:string, created:boolean)=>void): Promise<string> {
  const res = await fetch("/api/photos", {
    method: "POST",
    headers: { "Content-Type": "image/jpeg", "X-Owner-Profile": profileId, ...(receipt ? {"X-Size-Photo":"1"} : {}) },
    body: bytes,
  });
  if (!res.ok) throw Error("Photo upload failed. Retry the selected file.");
  const { photo, created } = await res.json();
  if (typeof photo !== "string" || !/^\/api\/photos\/[a-f0-9]{64}$/.test(photo))
    throw Error("Photo upload did not return a valid reference.");
  receipt?.(photo, created === true);
  return photo;
}
