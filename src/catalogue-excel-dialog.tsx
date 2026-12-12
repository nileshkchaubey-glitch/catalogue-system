import { useRef, useState } from "react";
import { confirmAction } from "./confirm";
import type { SheetData } from "write-excel-file/browser";
import type { Workspace } from "./model";
import { excelColumns, excelReferenceRows, fullExcelColumns, legacyExcelColumns, mrpExcelColumns, packingExcelColumns, previewCatalogueExcel, productExcelRows, productsSheet } from "./catalogue-excel";
const isTemplateHeader = (header: unknown[] | undefined) => [fullExcelColumns, packingExcelColumns, excelColumns, mrpExcelColumns, legacyExcelColumns].some(c => header?.length === c.length && c.every((col, i) => header[i] === col));
import type { ExcelPreview } from "./catalogue-excel";
import { previewCataloguePaste } from "./features/product-entry/catalogue-paste";
import { AIImportReview } from "./features/product-entry/AIImportReview";
import { AIProposalReview } from "./features/product-entry/AIProposalReview";
import { AIContextExport } from "./features/product-entry/AIContextExport";
import { readAIReview, aiReviewTSV } from "./features/product-entry/ai-import-review";
import type { AIReviewRow } from "./features/product-entry/ai-import-review";
import { sellingUnitText } from "../shared/units.mjs";
import { SheetImportPanel } from "./features/import/SheetImportPanel";

const maxFileBytes = 5 * 1024 * 1024;
const previewLimit = 25;

function readWorkbook(file: File): Promise<unknown[][]> {
  if (!file.name.toLowerCase().endsWith(".xlsx") || !file.size || file.size > maxFileBytes) {
    return Promise.reject(Error("Choose a non-empty .xlsx file under 5 MB."));
  }
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL("./catalogue-excel.worker.ts", import.meta.url), { type: "module" });
    const fail = (message: string) => finish(() => reject(Error(message)));
    const timer = setTimeout(() => fail("This workbook took too long to read. Try a smaller file."), 15000);
    function finish(complete: () => void) {
      clearTimeout(timer);
      worker.terminate();
      complete();
    }
    worker.onmessage = ({ data }: MessageEvent<{ rows?: unknown[][]; error?: string }>) => {
      if (data.rows) finish(() => resolve(data.rows!));
      else fail(data.error ?? "Could not read this workbook.");
    };
    worker.onerror = () => fail("Could not read this workbook.");
    worker.onmessageerror = () => fail("Could not read this workbook.");
    worker.postMessage(file);
  });
}

function spreadsheetRows(rows: (string | number | null)[][]): SheetData {
  return rows.map((row, index) => row.map((value) => {
    if (value === null) return null;
    if (typeof value === "number") return { value, type: Number, format: "0.00" };
    return index === 0
      ? { value, type: String, fontWeight: "bold", backgroundColor: "#E7EDE8" }
      : { value, type: String };
  }));
}

export function CatalogueExcelDialog({ workspace, revision, profileId, records, refresh, save, close, cancel, assisted = false }: {
  workspace: Workspace;
  revision: string;
  profileId: string;
  records: boolean;
  refresh: () => Promise<void>;
  save: (workspace: Workspace, message: string) => Promise<void>;
  close: () => void;
  cancel: () => void;
  assisted?: boolean;
}) {
  const [preview, setPreview] = useState<ExcelPreview | null>(null);
  const [showPreview, setShowPreview] = useState(false);
  const [showRows, setShowRows] = useState(false);
  const [paste, setPaste] = useState("");
  const [issue, setIssue] = useState("");
  const [busy, setBusy] = useState<"read" | "download" | "save" | "proposal" | null>(null);
  const [copyNotice, setCopyNotice] = useState("");
  const [showAssistant, setShowAssistant] = useState(assisted);
  const [previewPage, setPreviewPage] = useState(0);
  const [aiRows,setAIRows]=useState<AIReviewRow[]|null>(null);
  const [sheetTable,setSheetTable]=useState<unknown[][]|null>(null);
  const [sheetBusy,setSheetBusy]=useState(false);
  const issueRef = useRef<HTMLParagraphElement>(null);
  const previewRef = useRef<HTMLHeadingElement>(null);
  const newProducts = preview?.products.filter((product) => product.isNew).length ?? 0;

  const assistantPrompt = [
    "Convert the attached product list, supplier catalogue, invoice or product photos into a tab-separated table for XL Traders Catalogue Studio.",
    "Return only plain TSV in a code block, with the exact header below and one row per actual product variant. Keep all eight columns, including empty cells. Use English.",
    excelColumns.slice(2).join("\t"),
    "Allowed categories: " + Object.values(workspace.departments).flat().join("; "),
    "Allowed units: " + sellingUnitText + ".",
    "Only extract explicitly supported values. Never invent product names, sizes, brands, prices, MRP, or availability. Leave unknown purchase price, selling price, MRP and brand blank. Do not infer selling rate from MRP. Use blank category or unit when uncertain, so the owner can correct it. Keep prices as positive decimal numbers without currency symbols.",
    "Do not include customer information, business credentials, or private records unrelated to the source product list.",
  ].join("\n\n");
  async function copyAssistantPrompt() {
    try {
      await navigator.clipboard.writeText(assistantPrompt);
      setCopyNotice("Prompt copied. Paste it into ChatGPT with your chosen product source.");
    } catch {
      setCopyNotice("Select and copy the prompt below manually.");
    }
  }
  function showIssue(message: string) {
    setIssue(message);
    requestAnimationFrame(() => issueRef.current?.focus());
  }

  async function download(template: boolean) {
    setBusy("download");
    setIssue("");
    try {
      const { default: writeExcelFile } = await import("write-excel-file/browser");
      const date = new Date().toISOString().slice(0, 10);
      await writeExcelFile([
        {
          sheet: productsSheet, stickyRowsCount: 1,
          columns: [39, 39, 33, 29, 22, 15, 25, 25, 20, 25, 20, 20, 24].map((width) => ({ width })),
          data: spreadsheetRows(productExcelRows(workspace, template, true, true)),
        },
        {
          sheet: "Reference", stickyRowsCount: 1,
          columns: [31, 31, 15].map((width) => ({ width })),
          data: spreadsheetRows(excelReferenceRows(workspace)),
        },
      ]).toFile(template ? "catalogue-import-template.xlsx" : `catalogue-products-${date}.xlsx`);
    } catch {
      showIssue("Could not create the Excel download. Please try again.");
    } finally {
      setBusy(null);
    }
  }

  async function inspect(file: File) {
    if ((preview || aiRows) && !await confirmAction("Replace your current import review with this workbook?")) return;
    setBusy("read");
    setIssue("");
    try {
      const table = await readWorkbook(file);
      // A workbook that is not the Catalogue Studio template goes to the flexible sheet review.
      if (!isTemplateHeader(table[0])) { setSheetTable(table); setPreview(null); setShowPreview(false); return; }
      const next = previewCatalogueExcel(workspace, table, new Date().toISOString());
      setAIRows(null); setShowRows(false);
      setPreviewPage(0); setPreview(next); setShowPreview(true);
      requestAnimationFrame(() => { previewRef.current?.focus(); previewRef.current?.scrollIntoView({block:"start"}); });
    } catch (error) {
      showIssue((error as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function organizeAI() {
    if ((preview || aiRows) && !await confirmAction("Replace your current import review with these source rows?")) return;
    try {
      const rows = readAIReview(paste);
      setAIRows(rows); setShowRows(true); setPreview(null); setShowPreview(false); setIssue("");
    } catch (error) { showIssue((error as Error).message); }
  }
  function inspectPaste(source=paste) {
    setIssue("");
    try {
      const next = previewCataloguePaste(workspace, source, new Date().toISOString());
      setPreviewPage(0); setPreview(next); setShowPreview(true);
      requestAnimationFrame(()=>{previewRef.current?.focus();previewRef.current?.scrollIntoView({block:"start"});});
      return true;
    } catch(error) { showIssue((error as Error).message); return false; }
  }

  async function confirm() {
    if (!showPreview || !preview?.products.length || busy) return;
    setBusy("save");
    setIssue("");
    try {
      await save(preview.workspace, `Excel import saved for ${preview.products.length} products.`);
      close();
    } catch (error) {
      showIssue((error as Error).message);
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="excel-dialog" data-dirty={!!paste.trim()||!!preview||!!aiRows||!!sheetTable} data-working={!!busy||sheetBusy}>
      <div className="import-intro"><h3>{assisted ? "Turn a source list into product drafts" : "Add products in bulk"}</h3><p>Import a spreadsheet, paste rows, or prepare them with ChatGPT. New items remain private drafts until you review them.</p></div>
      <section className="ai-import-panel">
        <button type="button" className="secondary ai-entry-action" aria-expanded={showAssistant} disabled={!!busy} onClick={()=>setShowAssistant(v=>!v)}>AI Exchange</button>
        {showAssistant && <div className="fields">
          <p>1. Copy the prompt. 2. Open ChatGPT and attach only the product source you choose to share. 3. Copy its tab-separated result into Product rows below and review before importing. No AI API is called by this app.</p>
          <div className="card-actions"><button type="button" className="primary" onClick={()=>void copyAssistantPrompt()}>Copy AI prompt</button><a className="secondary" href="https://chatgpt.com/" target="_blank" rel="noopener noreferrer">Open ChatGPT</a></div>
          {copyNotice && <small role="status">{copyNotice}</small>}
          <details className="fold"><summary>View prompt</summary><textarea aria-label="AI import prompt" readOnly rows={7} value={assistantPrompt} onFocus={e=>e.target.select()}/></details>
          <details className="fold ai-context-fold"><summary>AI Exchange context</summary><AIContextExport workspace={workspace} revision={revision} busy={!!busy}/></details>
        </div>}
        {records && <div hidden={!showAssistant}><AIProposalReview workspace={workspace} revision={revision} profileId={profileId}
          updated={refresh} parentBusy={!!busy && busy !== "proposal"} working={active => setBusy(active ? "proposal" : null)} /></div>}
      </section>
      {!assisted && <>
      <p>The private Excel download includes purchase prices, selling rates and MRP.</p>
      <div className="card-actions">
        <button type="button" className="secondary" disabled={!!busy} onClick={() => void download(false)}>Download Excel</button>
        <button type="button" className="secondary" disabled={!!busy} onClick={() => void download(true)}>Download import template</button>
      </div>
      <label>
        Upload Excel
        <input type="file" accept=".xlsx" disabled={!!busy} onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) void inspect(file);
        }} />
      </label>
      <p className="muted">Use one row per variant. Leave IDs blank for new products. To edit existing rows, keep the IDs in your download. Blank prices keep existing prices. Use categories and units from the Reference sheet. Upload up to 20,000 rows and review up to 2,000 changed variants per import. Format SKUs as Text.</p></>}
      {!assisted && <SheetImportPanel workspace={workspace} table={sheetTable} setTable={setSheetTable} save={save} close={close} busy={!!busy || sheetBusy} setBusy={setSheetBusy} />}
      <details className="fold" open={assisted || undefined}><summary>Paste multiple products from Excel or AI</summary>
        <p className="muted">{assisted ? "Paste the complete AI result, including its header and all tab-separated columns. Check every proposed value before confirming." : "Use the exported header when including Brand. For updates, retain both IDs. Blank rates, Brand, SKU and packing counts preserve existing values. Clear optional fields in Edit. Include blank cells and use tab-separated rows."}</p>
        <label>Product rows<textarea rows={7} data-field-state={paste.trim()?"filled":"optional"} placeholder="Paste product rows here" value={paste} disabled={!!busy} onChange={e=>{setPaste(e.target.value);setIssue("");}}/></label>
        <button type="button" className="secondary" disabled={!!busy||!paste.trim()} onClick={async () => {
          if ((preview || aiRows) && !await confirmAction("Replace your current import review with these pasted rows?")) return;
          if (inspectPaste()) { setAIRows(null); setShowRows(false); }
        }}>Review pasted products</button>
        {showAssistant&&<button type="button" className="secondary ai-entry-action" disabled={!!busy||!paste.trim()} onClick={() => void organizeAI()}>Organize AI rows</button>}
      </details>
      {aiRows && !showRows && !showPreview && <button type="button" className="secondary" disabled={!!busy} onClick={() => setShowRows(true)}>Resume organized rows</button>}
      {preview && !showPreview && (!aiRows || showRows) && <button type="button" className="secondary" disabled={!!busy} onClick={() => { setShowPreview(true); requestAnimationFrame(() => previewRef.current?.focus()); }}>Resume import preview</button>}
      {aiRows && <div hidden={!showRows || showPreview}><AIImportReview workspace={workspace} rows={aiRows} busy={!!busy}
        change={rows => { setAIRows(rows); setPreview(null); setShowPreview(false); setIssue(""); }}
        close={() => { setShowRows(false); setIssue(""); }}
        review={() => { try { inspectPaste(aiReviewTSV(aiRows)); } catch (error) { showIssue((error as Error).message); } }} /></div>}
      {busy && busy !== "proposal" && <p role="status">{busy === "save" ? "Saving import…" : busy === "read" ? "Reading workbook…" : "Preparing download…"}</p>}
      {issue && <p className="excel-issue" ref={issueRef} tabIndex={-1} role="alert">{issue}</p>}
      {preview && showPreview && (
        <section className="sizebox">
          <h3 ref={previewRef} tabIndex={-1}>Review Excel import</h3>
          <button data-dialog-back type="button" className="secondary" disabled={!!busy} onClick={() => { setShowPreview(false); setIssue(""); }}>{aiRows ? "Back to organized rows" : "Back to import"}</button>
          <p>{preview.rows} rows read · {preview.reviewRows.length} variant rows changed. {newProducts} new products, {preview.products.length - newProducts} updated products.</p>
          {!preview.products.length ? <p>This workbook matches the current catalogue.</p> : (
            <><p className="muted">Review the changed rows below. A dash means no value is recorded. New products are saved as Draft.</p>
            <div className="import-review-scroll" tabIndex={0} aria-label="Proposed import rows">
              <table className="import-review-table"><thead><tr>{["Source row","Product","Category","Brand","Size","Unit","SKU","Purchase","Selling","MRP","Items per Pack","Packs per Carton","Action"].map(col=><th key={col} scope="col">{col}</th>)}</tr></thead>
              <tbody>{preview.reviewRows.slice(previewPage*previewLimit,(previewPage+1)*previewLimit).map(row=><tr key={row.sourceRow}>
                <td>{row.sourceRow}</td><td>{row.product}</td><td>{row.category}</td><td>{row.brand || "—"}</td>
                <td>{row.size || "—"}</td><td>{row.unit}</td><td>{row.sku || "—"}</td><td>{row.purchase || "—"}</td>
                <td data-tone={row.rate ? "neutral" : "missing"}>{row.rate || "—"}</td><td>{row.mrp || "—"}</td>
                <td>{row.itemsPerPack ?? "—"}</td><td>{row.packsPerCarton ?? "—"}</td>
                <td data-tone="action">{row.isNew ? "New product" : row.isNewSize ? "New size" : "Update"}</td>
              </tr>)}</tbody></table>
            </div>
            <div className="top-actions import-pagination"><small>Rows {previewPage*previewLimit+1}–{Math.min((previewPage+1)*previewLimit,preview.reviewRows.length)} of {preview.reviewRows.length}</small>
            <button type="button" className="secondary" disabled={!previewPage} onClick={()=>setPreviewPage(v=>v-1)}>Previous</button>
            <button type="button" className="secondary" disabled={(previewPage+1)*previewLimit>=preview.reviewRows.length} onClick={()=>setPreviewPage(v=>v+1)}>Next</button></div></>
          )}
        </section>
      )}
      <footer>
        <button type="button" className="secondary" disabled={!!busy} onClick={cancel}>Close</button>
        <button type="button" className="primary" disabled={!!busy || !showPreview || !preview?.products.length} onClick={() => void confirm()}>Confirm import</button>
      </footer>
    </div>
  );
}
