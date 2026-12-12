import { useMemo, useState } from "react";
import { confirmAction } from "../../confirm";
import type { Workspace } from "../../model";
import { parseDelimited, previewSheetImport, sheetExportRows, toDelimited, type ImportStatus } from "./sheet-import";

const pageSize = 50;
const labels: Record<ImportStatus, string> = { new: "New product", "new size": "New size", updated: "Update", unchanged: "No change", skipped: "Skipped", blocked: "Blocked", review: "Check" };

// Google Sheets / CSV bridge: copy or download every field, then paste or upload the edited sheet back.
export function SheetImportPanel({ workspace, table, setTable, save, close, busy, setBusy }: {
  workspace: Workspace; table: unknown[][] | null; setTable: (table: unknown[][] | null) => void;
  save: (workspace: Workspace, message: string) => Promise<void>; close: () => void; busy: boolean; setBusy: (busy: boolean) => void;
}) {
  const [paste, setPaste] = useState("");
  const [includeReview, setIncludeReview] = useState(false);
  const [page, setPage] = useState(0);
  const [note, setNote] = useState("");
  const preview = useMemo(() => {
    if (!table) return null;
    try { return previewSheetImport(workspace, table, new Date().toISOString(), includeReview); }
    catch (error) { return { error: (error as Error).message }; }
  }, [workspace, table, includeReview]);
  const exportText = (sep: "\t" | ",") => toDelimited(sheetExportRows(workspace), sep);
  async function copyForSheets() {
    try { await navigator.clipboard.writeText(exportText("\t")); setNote("Copied " + (sheetExportRows(workspace).length - 1) + " rows. In Google Sheets, click cell A1 and paste."); }
    catch { setNote("Copy was blocked by the browser. Use Download CSV instead."); }
  }
  function downloadCsv() {
    const url = URL.createObjectURL(new Blob(["﻿" + exportText(",")], { type: "text/csv" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: "catalogue-sheet-" + new Date().toISOString().slice(0, 10) + ".csv" });
    a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  const ok = preview && !("error" in preview) ? preview : null;
  const writes = ok ? ok.counts.new + ok.counts["new size"] + ok.counts.updated + (includeReview ? ok.counts.review : 0) : 0;
  async function confirm() {
    if (!ok || !writes || busy) return;
    if (!await confirmAction("Save " + writes + " rows from the sheet? New products are saved as Draft.")) return;
    setBusy(true);
    try { await save(ok.workspace, "Sheet import saved: " + writes + " rows."); setTable(null); close(); }
    catch (error) { setNote((error as Error).message); }
    finally { setBusy(false); }
  }
  return <details className="fold sheet-import" open={!!table || undefined}>
    <summary>Google Sheets or CSV</summary>
    <p className="muted">Copy all products into Google Sheets, edit there, then paste the rows back here. Columns are matched by header name. Only a column named "Selling price" fills the selling rate. Blank cells keep existing values. Unknown categories are blocked, never created. The private copy includes purchase prices.</p>
    <div className="card-actions">
      <button type="button" className="secondary" disabled={busy} onClick={() => void copyForSheets()}>Copy for Google Sheets</button>
      <button type="button" className="secondary" disabled={busy} onClick={downloadCsv}>Download CSV</button>
    </div>
    {note && <small role="status">{note}</small>}
    <label>Upload CSV<input type="file" accept=".csv,text/csv" disabled={busy} onChange={async e => {
      const file = e.target.files?.[0]; e.target.value = "";
      if (!file) return;
      if (file.size > 5 * 1024 * 1024) { setNote("Choose a CSV under 5 MB."); return; }
      try { setPage(0); setTable(parseDelimited(await file.text())); } catch (error) { setNote((error as Error).message); }
    }} /></label>
    <label>Paste rows from Google Sheets (include the header row)<textarea rows={5} value={paste} disabled={busy} placeholder="Product name	Category	Variant	Unit	Selling price" onChange={e => setPaste(e.target.value)} /></label>
    <button type="button" className="secondary" disabled={busy || !paste.trim()} onClick={() => { try { setPage(0); setTable(parseDelimited(paste)); } catch (error) { setNote((error as Error).message); } }}>Review sheet rows</button>
    {preview && "error" in preview && <p role="alert">{preview.error}</p>}
    {ok && <section className="sizebox sheet-review">
      <h3>Review sheet import</h3>
      <div className="sheet-counts">{(Object.keys(labels) as ImportStatus[]).filter(k => ok.counts[k]).map(k => <span key={k} data-status={k}>{labels[k]}: {ok.counts[k]}</span>)}</div>
      {ok.ignoredColumns.length > 0 && <p className="muted">Not used: {ok.ignoredColumns.join(", ")}.</p>}
      {ok.reviewCount > 0 && <label className="check"><input type="checkbox" checked={includeReview} onChange={e => setIncludeReview(e.target.checked)} /> Also add the {ok.reviewCount} rows marked Check (same name in another category)</label>}
      <div className="import-review-scroll" tabIndex={0} aria-label="Sheet import rows"><table className="import-review-table">
        <thead><tr>{["Row", "Action", "Product", "Category", "Brand", "Size", "Note"].map(c => <th key={c} scope="col">{c}</th>)}</tr></thead>
        <tbody>{ok.rows.slice(page * pageSize, (page + 1) * pageSize).map(r => <tr key={r.source} data-status={r.status}>
          <td>{r.source}</td><td>{labels[r.status]}</td><td>{r.product || "—"}</td><td>{r.category || "—"}</td><td>{r.brand || "—"}</td><td>{r.size || "—"}</td><td>{r.note || "—"}</td></tr>)}</tbody>
      </table></div>
      {ok.rows.length > pageSize && <div className="top-actions import-pagination"><small>Rows {page * pageSize + 1}–{Math.min((page + 1) * pageSize, ok.rows.length)} of {ok.rows.length}</small>
        <button type="button" className="secondary" disabled={!page} onClick={() => setPage(p => p - 1)}>Previous</button>
        <button type="button" className="secondary" disabled={(page + 1) * pageSize >= ok.rows.length} onClick={() => setPage(p => p + 1)}>Next</button></div>}
      <div className="card-actions">
        <button type="button" className="secondary" disabled={busy} onClick={() => setTable(null)}>Clear review</button>
        <button type="button" className="primary" disabled={busy || !writes} onClick={() => void confirm()}>{busy ? "Saving…" : "Save " + writes + " rows"}</button>
      </div>
    </section>}
  </details>;
}
