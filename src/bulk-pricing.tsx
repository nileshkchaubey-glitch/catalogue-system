import { useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent, RefObject } from "react";
import { applyBulkMarkup, buildBulkPreview } from "../shared/quote-pricing.mjs";
import type { BulkPreview } from "../shared/quote-pricing.mjs";
import { money, variantsOf } from "./model";
import type { Workspace } from "./model";

const pageSize = 30;

export function BulkPricingForm({ workspace, variantIds, search, save, close, cancel }: {
  workspace: Workspace;
  variantIds: string[];
  search: string;
  save: (workspace: Workspace, message: string) => Promise<void | boolean>;
  close: () => void;
  cancel: () => void;
}) {
  const [selected, setSelected] = useState<string[]>([]);
  const [percent, setPercent] = useState("");
  const [selectionPage, setSelectionPage] = useState(0);
  const [previewPage, setPreviewPage] = useState(0);
  const [preview, setPreview] = useState<BulkPreview | null>(null);
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  const previewHeading = useRef<HTMLHeadingElement>(null);
  const markupInput = useRef<HTMLInputElement>(null);
  const returningToSelection = useRef(false);
  const candidates = useMemo(() => {
    const candidateIds = new Set(variantIds);
    return workspace.families.flatMap(variantsOf).filter(product => candidateIds.has(product.id));
  }, [workspace.families, variantIds]);
  const scopeMessage = search ? <>Rates matching <strong>“{search}”</strong></> : "All catalogue rates";
  const selectedIds = new Set(selected);
  const changeCount = preview?.rows.filter((row) => row.status === "change").length ?? 0;

  useEffect(() => {
    if (preview) {
      previewHeading.current?.focus();
    } else if (returningToSelection.current) {
      markupInput.current?.focus();
      returningToSelection.current = false;
    }
  }, [preview]);

  function reviewMarkup(event: FormEvent) {
    event.preventDefault();
    setIssue("");
    try {
      setPreview(buildBulkPreview(workspace, selected, percent));
      setPreviewPage(0);
    } catch (error) {
      setIssue((error as Error).message);
    }
  }

  async function confirmMarkup(event: FormEvent) {
    event.preventDefault();
    if (!preview || busy) return;
    setBusy(true);
    setIssue("");
    try {
      const next = applyBulkMarkup(workspace, preview, new Date().toISOString());
      if (await save(next, `${changeCount} selling ${changeCount === 1 ? "rate" : "rates"} updated.`) !== false) close();
    } catch (error) {
      setIssue((error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function pages(label: string, count: number, page: number, change: (page: number) => void, heading: RefObject<HTMLElement | null>) {
    const total = Math.ceil(count / pageSize);
    if (total < 2) return null;
    function go(next: number) {
      change(next);
      heading.current?.focus();
    }
    return <nav className="card-actions rate-pagination" aria-label={label}>
      <button type="button" className="secondary" disabled={page === 0} onClick={() => go(page - 1)}>Previous</button>
      <span role="status">Page {page + 1} of {total}</span>
      <button type="button" className="secondary" disabled={page + 1 >= total} onClick={() => go(page + 1)}>Next</button>
    </nav>;
  }

  if (preview) return (
    <form data-dirty="true" data-working={busy} onSubmit={confirmMarkup}>
      <h3 ref={previewHeading} tabIndex={-1}>Preview {preview.percent}% markup</h3>
      <p className="scope-note">{scopeMessage}. {changeCount} of {preview.rows.length} selected {preview.rows.length === 1 ? "rate" : "rates"} will change.</p>
      <div className="checks">
        {preview.rows.slice(previewPage * pageSize, (previewPage + 1) * pageSize).map((row) => (
          <div className="sizebox" key={row.id} data-tone={row.status==="missing-cost"||row.status==="out-of-range"?"missing":row.status==="change"?"action":"neutral"}>
            <strong>{[row.name,row.brand, row.variant].filter(Boolean).join(" · ")}</strong>
            {row.status === "missing-cost" && <small>Skipped. Enter a purchase cost to calculate a rate.</small>}
            {row.status === "out-of-range" && <small>Skipped. The calculated rate exceeds the supported range.</small>}
            {row.status === "unchanged" && <small>{money(row.before)} · Unchanged</small>}
            {row.status === "change" && (
              <small>Purchase cost {money(row.purchase)} · Selling rate {money(row.before)} → {money(row.after)}</small>
            )}
          </div>
        ))}
      </div>
      {pages("Markup review pages", preview.rows.length, previewPage, setPreviewPage, previewHeading)}
      {issue && <p role="alert">{issue}</p>}
      <footer>
        <button type="button" className="secondary" data-dialog-back disabled={busy} onClick={() => {
          returningToSelection.current = true;
          setPreview(null);
          setIssue("");
        }}>Back</button>
        <button className="primary" disabled={busy || !changeCount}>
          {busy ? "Saving…" : "Confirm markup"}
        </button>
      </footer>
    </form>
  );

  return (
    <form data-dirty={!!percent.trim()||!!selected.length} data-working={busy} onSubmit={reviewMarkup} noValidate>
      <p className="scope-note">{scopeMessage}. {candidates.length} {candidates.length === 1 ? "variant" : "variants"} available.</p>
      <label>
        Markup on purchase cost (%)
        <input ref={markupInput} inputMode="decimal" maxLength={8} value={percent} required data-field-state={!percent.trim()?(issue?"missing":"required"):"optional"} placeholder="Enter markup %" onChange={(event) => setPercent(event.target.value)} />
      </label>
      <div className="card-actions">
        <button type="button" className="secondary" disabled={!candidates.length} onClick={() => setSelected(candidates.map(({ id }) => id))}>
          Select all {candidates.length}
        </button>
        <button type="button" className="secondary" disabled={!selected.length} onClick={() => setSelected([])}>Clear selection</button>
      </div>
      {candidates.length ? (
        <div className="checks" role="group" aria-label="Items to mark up">
          {candidates.slice(selectionPage * pageSize, (selectionPage + 1) * pageSize).map((product) => (
            <label className="check" key={product.id}>
              <input type="checkbox" checked={selectedIds.has(product.id)} onChange={(event) => {
                const checked = event.target.checked;
                setSelected((ids) => checked ? [...ids, product.id] : ids.filter((id) => id !== product.id));
              }} />
              <span>
                {[product.name, product.brand, product.variant, product.unit].filter(Boolean).join(" · ")}
                <br />
                <small>{product.purchase ? `Purchase cost ${money(product.purchase)}` : "Purchase cost pending"}</small>
              </span>
            </label>
          ))}
        </div>
      ) : <p>No items match this selection.</p>}
      {pages("Markup selection pages", candidates.length, selectionPage, setSelectionPage, markupInput)}
      <p className="muted" role="status">{selected.length} selected</p>
      {issue && <p role="alert">{issue}</p>}
      <footer>
        <button type="button" className="secondary" onClick={cancel}>Cancel</button>
        <button className="primary" disabled={!selected.length}>Preview markup</button>
      </footer>
    </form>
  );
}
