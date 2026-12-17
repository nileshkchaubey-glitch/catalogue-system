import { validPrice } from "../../../shared/quote-pricing.mjs";
import { brandKey, effectiveMedia } from "../../../shared/brands.mjs";
import { needsReadyReview } from "../../../shared/ready-gate.mjs";

// Scope indicators to the visible brand. Edits still receive the original family.
export function brandView(family, brand) {
  if (!brand) return family;
  const variants = family.variants.filter(v => brand === ":unbranded"
    ? !brandKey(v.brand) : "brand:" + brandKey(v.brand) === brand);
  return {...family, variants};
}

export function needsRate(variant) {
  return !variant.askForQuote && !validPrice(variant.rate);
}

export function hasIssue(family, issue) {
  if (issue === "draft") return family.variants.some(v => !v.ready);
  if (issue === "missing-rate") return family.variants.some(needsRate);
  if (issue === "missing-photo") return family.variants.some(v => !effectiveMedia(family, v).photo);
  if (issue === "review") return family.variants.some(v => needsReadyReview(family, v) || !v.ready && !!effectiveMedia(family, v).photo);
  return true;
}
// Read-only owner catalogue projection. No persistence, public buyer fields or price changes.
export function productReadiness(family) {
  const ready = family.variants.filter(v => v.ready === true).length;
  return ready === 0 ? "draft" : ready === family.variants.length ? "ready" : "partial";
}

export function productPhoto(family) {
  return family.photo || family.variants.map(v=>effectiveMedia(family,v).photo).find(Boolean) || "";
}

export function rateSummary(family, field = "rate") {
  const groups = new Map();
  let missing = 0;
  for (const variant of family.variants) {
    const price = variant[field];
    if (typeof price !== "string" || !/^\d{1,8}(?:\.\d{1,2})?$/.test(price) || Number(price) <= 0) {
      if (field !== "rate" || !variant.askForQuote) missing++;
      continue;
    }
    const range = groups.get(variant.unit);
    if (range) {
      if (Number(price) < Number(range.low)) range.low = price;
      if (Number(price) > Number(range.high)) range.high = price;
    } else groups.set(variant.unit, {unit: variant.unit, low: price, high: price});
  }
  return {ranges: [...groups.values()], missing};
}

// The action next to a search result must target a size that matched the search.
export function matchingSizes(family, department, query) {
  if (!query.length) return family.variants;
  const base = [family.name, family.category, department, ...family.collections].join(" ").toLowerCase();
  return family.variants.filter(variant => {
    const searchable = [base, variant.brand, variant.variant, variant.unit, variant.sku ?? ""].join(" ").toLowerCase();
    return query.every(token => searchable.includes(token));
  });
}

export function catalogueView(workspace, filters = {}) {
  const departments = new Map(Object.entries(workspace.departments)
    .flatMap(([department, categories]) => categories.map(category => [category, department])));
  const query = (filters.query ?? "").trim().toLowerCase().split(/\s+/).filter(Boolean);
  const matches = workspace.families.filter(family => {
    const department = departments.get(family.category) ?? "";
    if (filters.department && department !== filters.department) return false;
    if (filters.category && family.category !== filters.category) return false;
    if (filters.collection && filters.collection !== "Full catalog" && !family.collections.includes(filters.collection)) return false;
    const shown = brandView(family, filters.brand);
    const {variants} = shown;
    if (filters.readiness && productReadiness(shown) !== filters.readiness) return false;
    if (filters.issue && !hasIssue(shown, filters.issue)) return false;
    if (!variants.length) return false;
    return !!matchingSizes(shown, department, query).length;
  });
  const compare = (a, b) => a.localeCompare(b, "en", {numeric: true, sensitivity: "base"});
  return [...matches].sort((a, b) => {
    if (filters.sort === "category") {
      const category = compare(a.category, b.category);
      if (category) return category;
    }
    if (filters.sort === "name-desc") return compare(b.name, a.name);
    return compare(a.name, b.name);
  });
}

export function collectionTiles(workspace) {
  const tiles = new Map(workspace.collections.map(name => [name, {name, count: 0, ready: 0, photo: ""}]));
  for (const family of workspace.families) {
    for (const name of new Set(family.collections)) {
      const tile = tiles.get(name);
      if (!tile) continue;
      tile.count++;
      tile.ready += family.variants.filter(variant => variant.ready).length;
      tile.photo ||= productPhoto(family);
    }
  }
  return [...tiles.values()];
}
