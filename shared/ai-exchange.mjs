import { validBrand, variantKey } from "./brands.mjs";
import { sameValue } from "./workspace-records.mjs";
import { planTaxonomy } from "../src/features/taxonomy/taxonomy.mjs";
import { sellingUnits } from "./units.mjs";

export const maxProposalBytes = 480_000;
const maxOperations = 400;
const maxVariants = 200;
const fieldsByType = {
  "create-department": ["name", "firstCategory"],
  "map-department": ["alias", "department"],
  "create-category": ["name", "department"],
  "map-category": ["alias", "category"],
  "create-family": ["name", "category", "size", "brand", "unit"],
  "add-variant": ["size", "brand", "unit"],
  "update-variant": ["size", "brand", "unit"],
  reclassify: ["category"],
  "assign-collection": ["collection"],
  "remove-collection": ["collection"],
  "normalize-name": ["name"],
  flag: ["reason"],
};
const familyTypes = new Set(["add-variant", "update-variant", "reclassify", "assign-collection", "remove-collection", "normalize-name", "flag"]);
const units = sellingUnits;
const flags = ["possible duplicate", "missing name", "missing category", "missing brand", "missing size", "missing unit", "missing photo", "missing rate"];
const identifier = /^[A-Za-z0-9-]{1,64}$/;
const opId = /^[A-Za-z0-9]{1,24}$/;
const batchId = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const normalized = value => value.trim().toLowerCase().replace(/\s+/g, " ");
const plain = value => value && typeof value === "object" && !Array.isArray(value);
const exact = (value, keys) => plain(value) && Object.keys(value).length === keys.length &&
  keys.every(key => Object.hasOwn(value, key));
const bounded = (value, limit) => typeof value === "string" && value.length > 0 && value.length <= limit &&
  value === value.trim() && !/[\p{Cc}\p{Cf}\u2028\u2029]/u.test(value);
const validName = value => bounded(value, 100) &&
  [...value].every(c => !/\p{L}/u.test(c) || /\p{Script=Latin}/u.test(c));
const reference = value => typeof value === "string" && (identifier.test(value) || /^@[A-Za-z0-9]{1,24}$/.test(value));

export const evidenceUrlGuidance = "Use a durable HTTPS evidence URL without credentials, a query string or a fragment, or cite a page with the URL set to null.";

export function durableEvidenceUrl(url) {
  if (!bounded(url, 700) || /[?#\\]/.test(url) || !/^https:\/\/[^/@]+(?:\/|$)/i.test(url)) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" && !!parsed.hostname && !parsed.username && !parsed.password;
  } catch { return false; }
}

function validSource(source) {
  if (!exact(source, ["url", "page", "date"])) return false;
  const { url, page, date } = source;
  if (url !== null && !durableEvidenceUrl(url)) return false;
  if (page !== null && !bounded(page, 80)) return false;
  if (date !== null) {
    if (typeof date !== "string" || !/^\d{4}-\d\d-\d\d$/.test(date)) return false;
    const time = new Date(date);
    if (!Number.isFinite(+time) || time.toISOString().slice(0, 10) !== date) return false;
  }
  return url !== null || page !== null;
}

function validField(field) {
  return exact(field, ["value", "evidence"]) &&
    (field.value === null || validName(field.value)) &&
    Array.isArray(field.evidence) && field.evidence.length <= 3 &&
    (field.value === null || field.evidence.length > 0) && field.evidence.every(validSource);
}

export function validProposal(proposal) {
  if (!exact(proposal, ["schemaVersion", "kind", "proposalId", "workspaceRevision", "operations"]) ||
      proposal.schemaVersion !== 1 || proposal.kind !== "catalogue-ai-proposal" ||
      typeof proposal.proposalId !== "string" || !batchId.test(proposal.proposalId) ||
      typeof proposal.workspaceRevision !== "string" || !batchId.test(proposal.workspaceRevision) ||
      !Array.isArray(proposal.operations) || proposal.operations.length < 1 ||
      proposal.operations.length > maxOperations) return false;
  const ids = new Set();
  for (const op of proposal.operations) {
    if (!plain(op) || typeof op.type !== "string" || !Object.hasOwn(fieldsByType, op.type) ||
        typeof op.id !== "string" || !opId.test(op.id) || ids.has(op.id)) return false;
    const keys = ["id", "type", "fields"];
    if (familyTypes.has(op.type)) {
      keys.push("familyId");
      if (!reference(op.familyId)) return false;
    }
    if (op.type === "update-variant") {
      keys.push("variantId");
      if (!reference(op.variantId)) return false;
    }
    if (!exact(op, keys) || !exact(op.fields, fieldsByType[op.type]) || !Object.values(op.fields).every(validField)) return false;
    ids.add(op.id);
  }
  return true;
}

export function parseProposal(source) {
  if (new TextEncoder().encode(source).length > maxProposalBytes)
    throw Error("Choose a JSON proposal under 480 KB.");
  let proposal;
  try { proposal = JSON.parse(source); } catch { throw Error("Enter valid JSON."); }
  if (!validProposal(proposal)) throw Error("Use a version 1 catalogue AI proposal with supported fields and source evidence. " + evidenceUrlGuidance);
  return proposal;
}

const requireValue = (value, label) => {
  if (value === null) throw Error(label + " is required.");
  return value;
};
const describeVariant = ({ brand, variant, unit }) => ({ brand: brand ?? null, size: variant || null, unit });
const describeFamily = ({ name, category, collections }) => ({ name, category, collections });

export function planProposal(workspace, proposal, selectedIds) {
  if (!validProposal(proposal)) throw Error("Invalid proposal.");
  if (!Array.isArray(selectedIds) || new Set(selectedIds).size !== selectedIds.length ||
      selectedIds.some(id => !proposal.operations.some(op => op.id === id))) throw Error("Choose distinct proposal operations.");
  const selected = new Set(selectedIds);
  const aliases = { category: new Map(), department: new Map() };
  const familyRefs = new Map();
  const variantRefs = new Map();
  const reserved = new Set(workspace.families.flatMap(family => [family.id, ...family.variants.map(variant => variant.id)]));
  let current = workspace;
  const edits = new Set();

  function taxonomyName(kind, value) {
    const input = requireValue(value, kind === "category" ? "Category" : "Department");
    const name = aliases[kind].get(normalized(input)) ?? input;
    const names = kind === "category" ? Object.values(current.departments).flat() : Object.keys(current.departments);
    if (!names.includes(name)) throw Error("Choose an existing " + kind + " or include its create or map operation first.");
    return name;
  }

  function checkFamilyName(name, category, exceptId) {
    if (current.families.some(family => family.id !== exceptId &&
      family.category === category && normalized(family.name) === normalized(name)))
      throw Error("Possible duplicate product in this category. Review the existing product.");
  }

  function newVariant(id, fields) {
    const unit = requireValue(fields.unit, "Selling unit");
    if (!units.includes(unit)) throw Error("Choose a supported selling unit.");
    if (fields.brand !== null && !validBrand(fields.brand)) throw Error("Enter a valid brand.");
    return { id, variant: fields.size ?? "", unit, ...(fields.brand ? { brand: fields.brand } : {}),
      ready: false, purchase: "", rate: "", history: [], overridePhoto: "" };
  }

  function replaceFamily(family, next) {
    if (next.variants.length > maxVariants) throw Error("A product can have up to 200 variants in AI Exchange.");
    if (next.variants.length > 1 && next.variants.some(variant => !variant.variant.trim()))
      throw Error("Each size needs a name when a product has multiple variants.");
    if (new Set(next.variants.map(variantKey)).size !== next.variants.length)
      throw Error("Possible duplicate brand and size within this product.");
    current = { ...current, families: current.families.map(item => item.id === family.id ? next : item) };
  }

  function apply(op, values) {
    const createdId = proposal.proposalId + "-" + op.id;
    const { name, category, department, collection, alias } = values;
    switch (op.type) {
      case "create-department":
        current = planTaxonomy(current, { kind: "department", action: "create", name, firstCategory: values.firstCategory }).next;
        return { category: values.firstCategory, after: { department: name, category: values.firstCategory } };
      case "create-category": {
        const parent = taxonomyName("department", department);
        current = planTaxonomy(current, { kind: "category", action: "create", name, department: parent }).next;
        return { category: name, after: { department: parent, category: name } };
      }
      case "map-department":
      case "map-category": {
        const kind = op.type === "map-category" ? "category" : "department";
        const target = taxonomyName(kind, values[kind]);
        const from = requireValue(alias, "Source label");
        const key = normalized(from);
        const names = kind === "category" ? Object.values(current.departments).flat() : Object.keys(current.departments);
        if (names.some(item => normalized(item) === key && item !== target) ||
            (aliases[kind].has(key) && aliases[kind].get(key) !== target))
          throw Error("This source label conflicts with another taxonomy entry.");
        aliases[kind].set(key, target);
        return { category: kind === "category" ? target : null, before: { label: from }, after: { [kind]: target } };
      }
      case "create-family": {
        const title = requireValue(name, "Product name");
        const target = taxonomyName("category", category);
        const variantId = createdId + "-v";
        if (reserved.has(createdId) || reserved.has(variantId)) throw Error("This product or variant ID is already in use.");
        checkFamilyName(title, target);
        const variant = newVariant(variantId, values);
        const family = { id: createdId, name: title, category: target, photo: "", gallery: [], collections: [], variants: [variant] };
        current = { ...current, families: [...current.families, family] };
        reserved.add(createdId); reserved.add(variantId);
        familyRefs.set("@" + op.id, createdId); variantRefs.set("@" + op.id, variantId);
        return { category: target, product: title, familyId: createdId, variantId,
          after: { ...describeFamily(family), ...describeVariant(variant) } };
      }
    }

    const family = current.families.find(item => item.id === (familyRefs.get(op.familyId) ?? op.familyId));
    if (!family) throw Error("The product is unavailable. Select its create operation first or refresh the context.");
    if (op.type === "flag") {
      if (!flags.includes(values.reason)) throw Error("Choose a supported review flag.");
      return { category: family.category, product: family.name, familyId: family.id, after: { flag: values.reason } };
    }
    if (family.variants.some(variant => variant.ready)) throw Error("Review mixed or Ready products manually to preserve buyer visibility.");

    if (op.type === "add-variant" || op.type === "update-variant") {
      const adding = op.type === "add-variant";
      const prior = !adding && family.variants.find(variant => variant.id === (variantRefs.get(op.variantId) ?? op.variantId));
      if (!adding && !prior) throw Error("The variant is unavailable in this product.");
      if (adding && reserved.has(createdId)) throw Error("This variant ID is already in use.");
      const next = adding ? newVariant(createdId, values) : {
        ...prior, variant: values.size ?? prior.variant, unit: values.unit ?? prior.unit,
        ...(values.brand === null ? {} : { brand: values.brand }),
      };
      if (!units.includes(next.unit) || (next.brand && !validBrand(next.brand))) throw Error("Review brand and selling unit.");
      if (prior && next.unit !== prior.unit &&
          (prior.rate || prior.purchase || prior.mrp || prior.history.length || prior.mrpHistory?.length || prior.piecesPerUnit !== undefined))
        throw Error("Edit this selling unit manually because the variant has a recorded price, history or pieces per unit.");
      const editKeys = prior ? Object.keys(values).filter(key => values[key] !== null)
        .map(key => "variant:" + prior.id + ":" + key) : [];
      if (editKeys.some(key => edits.has(key))) throw Error("Two selected operations modify the same variant field.");
      replaceFamily(family, { ...family, variants: adding ? [...family.variants, next] :
        family.variants.map(item => item.id === prior.id ? next : item) });
      editKeys.forEach(key => edits.add(key));
      if (adding) { reserved.add(createdId); variantRefs.set("@" + op.id, createdId); }
      return { category: family.category, familyId: family.id, variantId: next.id, before: prior ? describeVariant(prior) : null,
        after: describeVariant(next), product: family.name };
    }

    let next = family;
    if (op.type === "reclassify") next = { ...family, category: taxonomyName("category", category) };
    else if (op.type === "normalize-name") next = { ...family, name: requireValue(name, "Product name") };
    else {
      if (!current.collections.includes(collection)) throw Error("Choose an existing collection.");
      next = { ...family, collections: op.type === "assign-collection" ?
        [...new Set([...family.collections, collection])] : family.collections.filter(group => group !== collection) };
    }
    if (next.name !== family.name || next.category !== family.category) checkFamilyName(next.name, next.category, family.id);
    const editKey = "family:" + family.id + ":" + (collection !== undefined ? "collection:" + collection : op.type);
    if (edits.has(editKey)) throw Error("Two selected operations modify the same product field or membership.");
    replaceFamily(family, next);
    edits.add(editKey);
    return { category: next.category, product: family.name, familyId: family.id, before: describeFamily(family), after: describeFamily(next) };
  }

  const review = proposal.operations.map(op => {
    const base = { id: op.id, type: op.type, selected: selected.has(op.id), category: op.fields.category?.value ?? null };
    if (!base.selected) return base;
    const values = Object.fromEntries(Object.entries(op.fields).map(([key, field]) => [key, field.value]));
    try {
      const result = apply(op, values);
      return { ...base, ...result, ...(result.before && sameValue(result.before, result.after) ? { warning: "No change." } : {}), fields: op.fields };
    } catch (error) { return { ...base, fields: op.fields, issue: error.message }; }
  });
  return { workspace: current, review };
}
