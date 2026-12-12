import { useMemo, useState } from "react";
import { confirmAction } from "../../confirm";
import type { Workspace } from "../../model";
import { parseDelimited, previewSheetImport, sheetExportRows, toDelimited, type ImportStatus } from "./sheet-import";
import { loadConnection, parseConnectionCode, readSheet, saveConnection, sendToSheet, type SheetConnection } from "./sheet-sync";

const pageSize = 50;
const rowsText = (n: number) => n + (n === 1 ? " row" : " rows");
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
  const [connection, setConnection] = useState<SheetConnection | null>(() => loadConnection());
  const [code, setCode] = useState("");
  const [fromGoogle, setFromGoogle] = useState(false);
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
  function connect() {
    try { const c = parseConnectionCode(code); saveConnection(code); setConnection(c); setCode(""); setNote("Google Sheet connected on this device."); }
    catch (error) { setNote((error as Error).message); }
  }
  async function send(target: Workspace, force = false): Promise<void> {
    if (!connection) return;
    const result = await sendToSheet(connection, target, force);
    if ("pending" in result) {
      if (!await confirmAction("The Sheet has " + result.pending + " edited cells that are not in the app yet. Replace them with the app data?")) { setNote("Nothing sent. Use Get updates from Google Sheet first."); return; }
      return send(target, true);
    }
    setNote("Sent " + rowsText(result.written) + " to Google Sheet.");
  }
  async function run(task: () => Promise<void>) {
    if (busy) return;
    setBusy(true); setNote("");
    try { await task(); } catch (error) { setNote((error as Error).message); } finally { setBusy(false); }
  }
  const ok = preview && !("error" in preview) ? preview : null;
  const shown = ok ? ok.rows.filter(r => r.status !== "unchanged") : [];
  const writes = ok ? ok.counts.new + ok.counts["new size"] + ok.counts.updated + (includeReview ? ok.counts.review : 0) : 0;
  async function confirm() {
    if (!ok || !writes || busy) return;
    if (!await confirmAction("Save " + rowsText(writes) + " from the sheet? New products are saved as Draft.")) return;
    setBusy(true);
    try {
      await save(ok.workspace, "Sheet import saved: " + rowsText(writes) + ".");
      // Refresh the Sheet so its row checks and change marks match the app, unless rows still need fixing there.
      const left = ok.counts.blocked + (includeReview ? 0 : ok.counts.review);
      if (fromGoogle && connection && !left) { try { await sendToSheet(connection, ok.workspace, true); } catch { /* the save already worked; the owner can send again */ } }
      setTable(null); setFromGoogle(false); close();
    }
    catch (error) { setNote((error as Error).message); }
    finally { setBusy(false); }
  }
  return <details className="fold sheet-import" open={!!table || !!connection || undefined}>
    <summary>Google Sheets or CSV</summary>
    <section className="sizebox sheet-sync" aria-label="Google Sheet">
      <h3>Google Sheet</h3>
      {connection ? <>
        <p className="muted">Edit rates, packing and stock in your Google Sheet, then get the updates here. Nothing is saved until you review it. Purchase prices and photos are not sent.</p>
        <div className="card-actions">
          <button type="button" className="primary" disabled={busy} onClick={() => void run(() => send(workspace))}>Send to Google Sheet</button>
          <button type="button" className="secondary" disabled={busy} onClick={() => void run(async () => { const rows = await readSheet(connection); setPage(0); setFromGoogle(true); setTable(rows); })}>Get updates from Google Sheet</button>
          <button type="button" className="secondary" disabled={busy} onClick={() => { saveConnection(null); setConnection(null); setNote("Google Sheet disconnected on this device."); }}>Disconnect</button>
        </div>
      </> : <>
        <p className="muted">Connect your own Google Sheet once on each device. In the Sheet, open Catalogue Studio &gt; Show connection code and paste it here. Setup steps: docs/GOOGLE-SHEET.md.</p>
        <label>Connection code<input value={code} disabled={busy} autoComplete="off" spellCheck={false} placeholder="https://script.google.com/macros/s/…/exec#key=…" onChange={e => setCode(e.target.value)} /></label>
        <button type="button" className="secondary" disabled={busy || !code.trim()} onClick={connect}>Connect Google Sheet</button>
      </>}
    </section>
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
      try { setPage(0); setFromGoogle(false); setTable(parseDelimited(await file.text())); } catch (error) { setNote((error as Error).message); }
    }} /></label>
    <label>Paste rows from Google Sheets (include the header row)<textarea rows={5} value={paste} disabled={busy} placeholder="Product name	Category	Variant	Unit	Selling price" onChange={e => setPaste(e.target.value)} /></label>
    <button type="button" className="secondary" disabled={busy || !paste.trim()} onClick={() => { try { setPage(0); setFromGoogle(false); setTable(parseDelimited(paste)); } catch (error) { setNote((error as Error).message); } }}>Review sheet rows</button>
    {preview && "error" in preview && <p role="alert">{preview.error}</p>}
    {ok && <section className="sizebox sheet-review">
      <h3>Review sheet import</h3>
      <div className="sheet-counts">{(Object.keys(labels) as ImportStatus[]).filter(k => ok.counts[k]).map(k => <span key={k} data-status={k}>{labels[k]}: {ok.counts[k]}</span>)}</div>
      {ok.ignoredColumns.length > 0 && <p className="muted">Not used: {ok.ignoredColumns.join(", ")}.</p>}
      {ok.reviewCount > 0 && <label className="check"><input type="checkbox" checked={includeReview} onChange={e => setIncludeReview(e.target.checked)} /> Also save the {ok.reviewCount} rows marked Check (read the note first)</label>}
      {!shown.length && <p className="muted">No changes found. Every row matches the app.</p>}
      {shown.length > 0 && <div className="import-review-scroll" tabIndex={0} aria-label="Sheet import rows"><table className="import-review-table">
        <thead><tr>{["Row", "Action", "Product", "Category", "Brand", "Size", "Note"].map(c => <th key={c} scope="col">{c}</th>)}</tr></thead>
        <tbody>{shown.slice(page * pageSize, (page + 1) * pageSize).map(r => <tr key={r.source} data-status={r.status}>
          <td>{r.source}</td><td>{labels[r.status]}</td><td>{r.product || "—"}</td><td>{r.category || "—"}</td><td>{r.brand || "—"}</td><td>{r.size || "—"}</td><td>{r.note || "—"}</td></tr>)}</tbody>
      </table></div>}
      {shown.length > pageSize && <div className="top-actions import-pagination"><small>Rows {page * pageSize + 1}–{Math.min((page + 1) * pageSize, shown.length)} of {shown.length}</small>
        <button type="button" className="secondary" disabled={!page} onClick={() => setPage(p => p - 1)}>Previous</button>
        <button type="button" className="secondary" disabled={(page + 1) * pageSize >= shown.length} onClick={() => setPage(p => p + 1)}>Next</button></div>}
      <div className="card-actions">
        <button type="button" className="secondary" disabled={busy} onClick={() => { setTable(null); setFromGoogle(false); }}>Clear review</button>
        <button type="button" className="primary" disabled={busy || !writes} onClick={() => void confirm()}>{busy ? "Working…" : "Save " + rowsText(writes)}</button>
      </div>
    </section>}
  </details>;
}
