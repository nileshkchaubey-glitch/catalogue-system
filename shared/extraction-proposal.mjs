import { packingQuantityError } from "./packing.mjs";
import { validBrandImages } from "./brands.mjs";
import { sellingUnits } from "./units.mjs";
const id = /^[A-Za-z0-9-]{1,64}$/;
const digest = /^[a-f0-9]{64}$/;
const units = sellingUnits;
const sourceKinds = ["supplier-sheet", "invoice", "product-photo"];
const obj = value => value !== null && typeof value === "object" && !Array.isArray(value);
const text = (value, limit) => typeof value === "string" && value.length <= limit;
const timestamp = value => typeof value === "string" && value.length <= 40 && Number.isFinite(Date.parse(value));
const keys = (value, expected) => obj(value) && Object.keys(value).length === expected.length &&
  expected.every(key => Object.hasOwn(value, key));

export function validExtractionProposal(input) {
  if (!keys(input, ["schemaVersion", "proposalId", "source", "products"]) || input.schemaVersion !== 1 ||
      typeof input.proposalId !== "string" || !id.test(input.proposalId) ||
      !keys(input.source, ["id", "kind", "sha256"]) || typeof input.source.id !== "string" || !id.test(input.source.id) ||
      !sourceKinds.includes(input.source.kind) || typeof input.source.sha256 !== "string" || !digest.test(input.source.sha256) ||
      !Array.isArray(input.products) || input.products.length < 1 || input.products.length > 40) return false;

  const field = value => keys(value, ["value", "evidence", "confidence"]) &&
    (value.value === null || text(value.value, 100)) &&
    (value.confidence === null || typeof value.confidence === "number" && Number.isFinite(value.confidence) &&
      value.confidence >= 0 && value.confidence <= 1) &&
    Array.isArray(value.evidence) && value.evidence.length <= 5 &&
    value.evidence.every(evidence => obj(evidence) && evidence.sourceId === input.source.id &&
      text(evidence.locator, 120) && evidence.locator.trim() &&
      (evidence.excerpt === undefined || text(evidence.excerpt, 200)) &&
      Object.keys(evidence).every(key => ["sourceId", "locator", "excerpt"].includes(key)));
  let variants = 0;
  return input.products.every(product => keys(product, ["name", "category", "variants"]) &&
    field(product.name) && field(product.category) && Array.isArray(product.variants) &&
    product.variants.length > 0 && (variants += product.variants.length) <= 200 &&
    product.variants.every(row => keys(row, ["size", "unit", "purchase", "selling"]) && Object.values(row).every(field)));
}

export function validPrivateProductivity(doc) {
  const { entryPresets, entryRecovery, extractionJobs } = doc;
  if (entryPresets !== undefined && (!Array.isArray(entryPresets) || entryPresets.length > 100 ||
      !entryPresets.every(preset => keys(preset, ["category", "unit", "sizes"]) && text(preset.category, 100) &&
        units.includes(preset.unit) && Array.isArray(preset.sizes) && preset.sizes.length <= 40 &&
        preset.sizes.every(size => text(size, 100))) || new Set(entryPresets.map(preset => preset.category)).size !== entryPresets.length)) return false;
  if (entryRecovery !== undefined) {
    if (!keys(entryRecovery, ["savedAt", "entry"]) || !timestamp(entryRecovery.savedAt)) return false;
    const draft = entryRecovery.entry;
    const ref = value => value === "" || typeof value === "string" && /^\/api\/photos\/[a-f0-9]{64}$/.test(value);
    if (!(keys(draft, ["name", "category", "collections", "photo", "gallery", "rows"]) || keys(draft, ["name", "category", "collections", "photo", "gallery", "rows","brandImages"])) || !validBrandImages(draft,ref) || !text(draft.name, 100) ||
      !text(draft.category, 100) || !Array.isArray(draft.collections) || draft.collections.length > 100 ||
      !draft.collections.every(value => text(value, 100)) || !ref(draft.photo) || !Array.isArray(draft.gallery) ||
      draft.gallery.length > 30 || !draft.gallery.every(ref) || !Array.isArray(draft.rows) ||
      draft.rows.length < 1 || draft.rows.length > 200 || !draft.rows.every(row =>
        obj(row) && keys(row, ["id","variant","unit","purchase","rate",...(Object.hasOwn(row,"mrp")?["mrp"]:[]),...(Object.hasOwn(row,"sku")?["sku"]:[]),...(Object.hasOwn(row,"brand")?["brand"]:[]),...(Object.hasOwn(row,"overridePhoto")?["overridePhoto"]:[]),...(Object.hasOwn(row,"itemsPerPack")?["itemsPerPack"]:[]),...(Object.hasOwn(row,"packsPerCarton")?["packsPerCarton"]:[])]) && !packingQuantityError(row) && (!Object.hasOwn(row,"overridePhoto")||ref(row.overridePhoto)) && (!Object.hasOwn(row,"mrp")||text(row.mrp,20)) && (!Object.hasOwn(row,"sku")||text(row.sku,64)) && (!Object.hasOwn(row,"brand")||text(row.brand,100)) && typeof row.id === "string" && id.test(row.id) &&
        text(row.variant, 100) && units.includes(row.unit) && text(row.purchase, 20) && text(row.rate, 20))) return false;
  }
  if (extractionJobs === undefined) return true;
  if (!Array.isArray(extractionJobs) || extractionJobs.length > 100 || !extractionJobs.every(job =>
    obj(job) && typeof job.id === "string" && id.test(job.id) && job.version === 1 && timestamp(job.createdAt) &&
    validExtractionProposal(job.proposal) && (job.state === "review" ? keys(job, ["id", "version", "proposal", "createdAt", "state"]) :
      job.state === "applied" && keys(job, ["id", "version", "proposal", "createdAt", "state", "appliedAt", "appliedFamilyIds"]) &&
      timestamp(job.appliedAt) && Array.isArray(job.appliedFamilyIds) && job.appliedFamilyIds.length > 0 &&
      job.appliedFamilyIds.length <= 40 && job.appliedFamilyIds.every(value => typeof value === "string" && id.test(value))))) return false;
  return new Set(extractionJobs.map(job => job.id)).size === extractionJobs.length &&
    new Set(extractionJobs.map(job => `${job.proposal.source.kind}:${job.proposal.source.sha256}`)).size === extractionJobs.length;
}
