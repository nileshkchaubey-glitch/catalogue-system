import { needsRate } from "../catalogue-browser/view.mjs";
import { useMemo, useRef, useState } from "react";
import type { Ref } from "react";
import { ChevronLeft, ChevronRight, Pencil, Plus, Search, Tags } from "lucide-react";
import { ShareProduct, useShareCards } from "../catalogue-browser/ProductAccess";
import { ProductMenu } from "../catalogue-browser/ProductActions";
import type { ProductActions } from "../catalogue-browser/ProductActions";
import { labels } from "../../labels";
import { money } from "../../model";
import type { Family, Product, Workspace } from "../../model";
import { validPrice } from "../../pricing";
import { MoreMenu } from "../../ui";

const pageSize = 30;

type Props = {
  workspace: Workspace;
  products: Product[];
  families: ReadonlyMap<string, Family>;
  departments: Workspace["departments"];
  loaded: boolean;
  issue: string;
  headingRef: Ref<HTMLHeadingElement>;
  refresh: () => void;
  newProduct: () => void;
  editRate: (product: Product) => void;
  editProduct: (family: Family, variantId: string) => void;
  snapshot: (variantId: string) => void;
  reviewRates: (variantIds: string[]) => void;
  applyMarkup: (variantIds: string[], scope: string) => void;
  productActions: ProductActions;
};

function RateAmount({ title, value, empty }: { title: string; value?: string; empty: string }) {
  const hasPrice = validPrice(value);
  return <td className="rate-amount">
    <span className="rate-mobile-label" aria-hidden="true">{title}</span>
    <span data-tone={!hasPrice && empty === "Pending" ? "missing" : undefined}>{hasPrice && value ? money(value) : empty}</span>
  </td>;
}

export function RateRegister({
  workspace, products, families, departments, loaded, issue, headingRef, refresh, newProduct, editRate,
  editProduct, snapshot, reviewRates, applyMarkup, productActions,
}: Props) {
  const cards = useShareCards(workspace);
  const [query, setQuery] = useState("");
  const [pendingOnly, setPendingOnly] = useState(false);
  const [requestedPage, setPage] = useState(0);
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const search = useRef<HTMLInputElement>(null);
  const results = useRef<HTMLHeadingElement>(null);

  const index = useMemo(() => {
    const departmentByCategory = new Map<string, string>();
    for (const [department, categories] of Object.entries(departments))
      for (const category of categories)
        if (!departmentByCategory.has(category)) departmentByCategory.set(category, department);

    return products.map(product => ({
      product,
      pending: needsRate(product),
      text: [product.name, product.brand, product.variant, product.category, product.sku,
        departmentByCategory.get(product.category), product.unit].join(" ").toLowerCase(),
    }));
  }, [products, departments]);
  const pendingCount = useMemo(() => index.filter(entry => entry.pending).length, [index]);
  const term = query.trim().toLowerCase();
  const filtered = useMemo(() => index.filter(entry =>
    (!pendingOnly || entry.pending) && (!term || entry.text.includes(term)),
  ).map(entry => entry.product), [index, pendingOnly, term]);
  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const page = Math.min(requestedPage, pageCount - 1);
  const start = page * pageSize;
  const rows = filtered.slice(start, start + pageSize);
  const count = filtered.length && pageCount > 1
    ? (start + 1) + "–" + (start + rows.length) + " of " + filtered.length
    : (term || pendingOnly) ? filtered.length + " of " + products.length : String(filtered.length);
  const selectedIds = selected.size ? filtered.filter(product => selected.has(product.id)).map(product => product.id) : [];
  const scopeIds = () => selectedIds.length ? selectedIds : filtered.map(product => product.id);
  const pageSelected = !!rows.length && rows.every(product => selected.has(product.id));

  function resetScope() {
    setSelected(new Set());
    setPage(0);
  }

  function select(ids: string[], checked: boolean) {
    setSelected(previous => {
      const next = new Set(previous);
      for (const id of ids) {
        if (checked) next.add(id);
        else next.delete(id);
      }
      return next;
    });
  }

  function goToPage(next: number) {
    setPage(next);
    results.current?.focus();
  }

  return <main className="workspace-page rate-register" id="workspace-content" tabIndex={-1}>
    <div className="heading">
      <div>
        <h1 ref={headingRef} tabIndex={-1}>Product rates</h1>
        <p>Review and update purchase costs and selling rates by size.</p>
      </div>
      <div className="heading-actions">
        <button type="button" className="primary" disabled={!loaded || !filtered.length}
          onClick={() => reviewRates(scopeIds())}>
          <Tags size={17} aria-hidden="true" /> {selectedIds.length ? "Update selected rates" : labels.updateRates}
        </button>
        <MoreMenu actions={[{
          label: labels.bulkMarkup, disabled: !loaded || !filtered.length,
          run: () => applyMarkup(scopeIds(), [
            pendingOnly ? "Pending rates" : "",
            query.trim(),
            selectedIds.length ? selectedIds.length + " selected" : "",
          ].filter(Boolean).join(" · ")),
        }]} />
      </div>
    </div>
    {issue && <div className="notice" role="alert">{issue} <button className="link" onClick={refresh}>Refresh</button></div>}
    <section className="panel rate-register-panel" aria-labelledby="rate-results">
      <div className="rate-register-toolbar">
        <div role="group" aria-label="Rate views" className="rate-presets">
          <button type="button" aria-pressed={!pendingOnly} onClick={() => { if (pendingOnly) { setPendingOnly(false); resetScope(); } }}>
            All sizes <span>{products.length}</span>
          </button>
          <button type="button" aria-pressed={pendingOnly} onClick={() => { if (!pendingOnly) { setPendingOnly(true); resetScope(); } }}>
            Pending rates <span>{pendingCount}</span>
          </button>
        </div>
        <div className="search">
          <Search size={17} aria-hidden="true" />
          <input type="search" ref={search} aria-label="Search variants" placeholder="Search name, size, brand, SKU"
            value={query} onChange={event => { setQuery(event.target.value); resetScope(); }} />
        </div>
        <div className="rate-register-summary">
          <h2 id="rate-results" ref={results} tabIndex={-1}>Rate list</h2>
          {loaded && <small role="status">{count} {count === "1" ? "variant" : "variants"}
            {selectedIds.length > 0 ? " · " + selectedIds.length + " selected" : ""}</small>}
        </div>
        {rows.length > 0 && <div className="rate-scope">
          <label className="rate-page-select">
            <input type="checkbox" checked={pageSelected} onChange={event => select(rows.map(product => product.id), event.target.checked)} />
            Select page
          </label>
          {selectedIds.length > 0
            ? <button type="button" className="link" onClick={() => setSelected(new Set())}>Clear selection</button>
            : <small>Updates all {filtered.length} matches unless you select sizes.</small>}
        </div>}
      </div>
      {!loaded ? <p className="rate-register-empty" role="status">Loading rates…</p>
        : !filtered.length ? <div className="rate-register-empty">
          <p>{products.length === 0 ? labels.empty.rates
            : pendingOnly && !term ? "No variants are waiting for a selling rate." : "No variants match this search."}</p>
          {products.length === 0 ? <button type="button" className="secondary" onClick={newProduct}><Plus size={16} /> {labels.empty.addProduct}</button>
            : <button type="button" className="secondary" onClick={() => { setQuery(""); setPendingOnly(false); resetScope(); search.current?.focus(); }}>{term && !pendingOnly ? "Clear search" : "Clear filters"}</button>}
        </div>
        : <>
          <table className="rate-table" role="table" aria-labelledby="rate-results">
            <thead role="rowgroup"><tr role="row">
              <th scope="col" aria-label="Select"></th>
              <th scope="col">Product</th>
              <th scope="col">Size and unit</th>
              <th scope="col">Purchase cost</th>
              <th scope="col">Selling rate</th>
              <th scope="col">MRP</th>
              <th scope="col">Readiness</th>
              <th scope="col" className="rate-actions-heading">Actions</th>
            </tr></thead>
            <tbody role="rowgroup">{rows.map(product => {
              const family = families.get(product.familyId)!;
              const identity = [product.name, product.brand, product.variant, product.sku].filter(Boolean).join(" · ");
              const checked = selected.has(product.id);
              const size = [product.variant, product.unit].filter(Boolean).join(" · ");
              return <tr role="row" key={product.id} className="rate-row" data-variant-id={product.id} data-selected={checked}>
                <td className="rate-select">
                  <label>
                    <input type="checkbox" aria-label={"Select " + identity} checked={checked}
                      onChange={event => select([product.id], event.target.checked)} />
                  </label>
                </td>
                <th className="rate-product" scope="row">
                  <strong>{product.name}</strong>
                  <small>{[product.sku, product.brand, product.category].filter(Boolean).join(" · ")}</small>
                  <small className="rate-mobile-size" aria-hidden="true">{size}</small>
                </th>
                <td className="rate-size">{size}</td>
                <RateAmount title="Cost" value={product.purchase} empty="Pending" />
                <RateAmount title="Sell rate" value={product.rate} empty={product.askForQuote ? "Ask for quote" : "Pending"} />
                <RateAmount title="MRP" value={product.mrp} empty="Not set" />
                <td className="rate-status">
                  <span className="readiness" data-ready={product.ready}>{product.ready ? "Buyer ready" : labels.readiness.draft}</span>
                </td>
                <td className="rate-actions"><div>
                  <ShareProduct name={product.name} variant={cards.has(product.id) ? product : undefined}
                    snapshot={snapshot} disabled={!loaded} />
                  <button type="button" className="secondary" disabled={!loaded} aria-label={"Edit " + identity}
                    title="Edit rate" onClick={() => editRate(product)}>
                    <Pencil size={16} aria-hidden="true" />
                  </button>
                  <ProductMenu {...productActions} family={family} disabled={!loaded} edit={() => editProduct(family, product.id)} />
                </div></td>
              </tr>;
            })}</tbody>
          </table>
          {pageCount > 1 && <nav className="rate-paging" aria-label="Rate pages">
            <button type="button" className="secondary" disabled={page === 0} onClick={() => goToPage(page - 1)}>
              <ChevronLeft size={16} aria-hidden="true" /> Previous
            </button>
            <small>Page {page + 1} of {pageCount}</small>
            <button type="button" className="secondary" disabled={page === pageCount - 1} onClick={() => goToPage(page + 1)}>
              Next <ChevronRight size={16} aria-hidden="true" />
            </button>
          </nav>}
        </>}
    </section>
  </main>;
}
