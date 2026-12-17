import { useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Plus, Search, SlidersHorizontal } from "lucide-react";
import { departmentOf, type Family, type Workspace } from "../../model";
import { CategoryIcon } from "../../ui";
import { brandView, catalogueView, hasIssue, matchingSizes, productPhoto, productReadiness } from "./view.mjs";
import type { CatalogueFilters } from "./view.mjs";
import "./product-rail.css";

export function ProductRail({ workspace, current, initialFilters, choose, add }: {
  workspace: Workspace;
  current: Family;
  initialFilters?: CatalogueFilters;
  choose: (family: Family, variantId?: string) => void;
  add: () => void;
}) {
  const [filters, setFilters] = useState<CatalogueFilters>(() => initialFilters ?? {});
  const [recent, setRecent] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  const [limit, setLimit] = useState(32);
  const list = useRef<HTMLDivElement>(null);
  const filterId = useId();
  const matches = useMemo(() => {
    const rows = catalogueView(workspace, filters);
    if (!recent) return rows;
    const ids = new Set(rows.map(family => family.id));
    return workspace.families.slice(-10).reverse().filter(family => ids.has(family.id));
  }, [workspace, filters, recent]);
  const categories = useMemo(() => [...new Set(workspace.families.map(family => family.category))]
    .sort((first, second) => first.localeCompare(second)), [workspace.families]);
  const scope = [filters.department, filters.brand ? "Brand" : "", filters.collection,
    filters.readiness ? "Status" : "", filters.issue ? "Size issue" : ""].filter(Boolean);
  const rows = matches.slice(0, limit);
  if (!recent && matches.length === workspace.families.length && !rows.some(family => family.id === current.id)) rows.unshift(current);

  useLayoutEffect(() => {
    const item = list.current?.querySelector<HTMLElement>("[aria-current=true]");
    if (!item || !list.current) return;
    const viewport = list.current.getBoundingClientRect();
    const row = item.getBoundingClientRect();
    if (row.bottom > viewport.bottom || row.top < viewport.top) list.current.scrollTop = item.offsetTop - 8;
  }, [current.id]);

  function update(next: CatalogueFilters) {
    setFilters(next);
    setLimit(32);
    if (list.current) list.current.scrollTop = 0;
  }

  function select(family: Family) {
    const words = (filters.query ?? "").toLowerCase().trim().split(/\s+/).filter(Boolean);
    const shown = brandView(family, filters.brand);
    const sizes = matchingSizes(shown, departmentOf(workspace.departments, family.category), words);
    const { issue } = filters;
    const size = issue && sizes.find(variant => hasIssue({ ...family, variants: [variant] }, issue));
    choose(family, (size || sizes[0])?.id);
  }

  return <aside className="product-rail" aria-label="Switch product">
    <div className="product-rail-heading">
      <h3>Products</h3>
      <button type="button" className="primary" onClick={add}><Plus size={16} aria-hidden="true" />New product</button>
    </div>
    <div className="product-rail-toolbar">
      <div className="search"><Search size={17} aria-hidden="true" />
        <input type="search" aria-label="Find another product" placeholder="Search products" value={filters.query ?? ""}
          onChange={event => update({ ...filters, query: event.target.value })} />
      </div>
      <button type="button" className="secondary" aria-label="Workbench filters" aria-expanded={showFilters}
        aria-controls={filterId} data-dialog-back={showFilters ? "" : undefined}
        onClick={() => setShowFilters(!showFilters)}><SlidersHorizontal size={16} aria-hidden="true" />Filters</button>
    </div>
    <div id={filterId} className="product-rail-filters" hidden={!showFilters}>
      <label>Category
        <select value={filters.category ?? ""} onChange={event => update({ ...filters, department: undefined, category: event.target.value })}>
          <option value="">All categories</option>
          {categories.map(category => <option key={category}>{category}</option>)}
        </select>
      </label>
    </div>
    <div className="product-rail-count">
      <button type="button" className="link" aria-pressed={recent} onClick={() => {
        setRecent(!recent);
        update(filters);
      }}>Recent</button>
      <small aria-live="polite">{matches.length} {matches.length === 1 ? "product" : "products"}</small>
      {(scope.length > 0 || filters.category) && <>
        <small className="product-rail-scope">{[filters.category, ...scope].filter(Boolean).join(" · ")}</small>
        <button type="button" className="link" onClick={() => update({ query: filters.query })}>Clear filters</button>
      </>}
    </div>
    <div ref={list} className="product-rail-list">
      {rows.map(family => {
        const photo = productPhoto(family);
        const status = productReadiness(family);
        return <button type="button" key={family.id} aria-current={current.id === family.id} data-product={family.id}
          onClick={() => { if (current.id !== family.id) select(family); }}>
          {photo ? <img loading="lazy" src={photo} alt="" /> : <CategoryIcon category={family.category} />}
          <span><b>{family.name}</b><small>{family.category}</small></span>
          <small data-status={status}>{status === "ready" ? "Ready" : status === "partial" ? "Mixed" : "Draft"}</small>
        </button>;
      })}
      {!rows.length && <p>No products match this search.</p>}
      {matches.length > limit && <button className="link" type="button" onClick={() => setLimit(limit + 32)}>Show more products</button>}
    </div>
  </aside>;
}
