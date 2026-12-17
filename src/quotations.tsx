import { useEffect, useRef, useState } from "react";
import type { FormEvent, Ref } from "react";
import {
  buildQuoteSnapshot,
  quoteRecipientAllowed,
  quoteText,
  quotableProducts,
  quoteDraftCopyLimit,
  validQuoteLine,
} from "../shared/quote-pricing.mjs";
import type { QuoteDraft, QuoteDraftCopy, QuoteLine, QuoteSnapshot } from "../shared/quote-pricing.mjs";
import { money } from "./model";
import type { Workspace } from "./model";
import { confirmAction } from "./confirm";
import { isCustomerArchived } from "../shared/customer-archive.mjs";
import { ConfirmedDocument, PrintQuotation } from "./features/sharing/QuoteDocument";
import { MoreMenu } from "./ui";

function newDraft(customerId: string): QuoteDraft {
  return { id: crypto.randomUUID(), customerId, lines: [] };
}

export function QuotationForm({ workspace, businessName, customerId, save, formRef }: {
  businessName: string;
  formRef?: Ref<HTMLFormElement>;
  workspace: Workspace;
  customerId: string;
  save: (workspace: Workspace, message: string) => Promise<void | boolean>;
}) {
  const savedDraft = workspace.quoteDrafts?.find((draft) => draft.customerId === customerId);
  const [draft, setDraft] = useState(() => savedDraft ?? newDraft(customerId));
  const [variantId, setVariantId] = useState("");
  const [preview, setPreview] = useState<QuoteSnapshot | null>(null);
  const [consent, setConsent] = useState(false);
  const [openedQuoteId, setOpenedQuoteId] = useState("");
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  const [notice, setNotice] = useState("");
  const reviewHeading = useRef<HTMLHeadingElement>(null);
  const itemPicker = useRef<HTMLSelectElement>(null);
  const returningToDraft = useRef(false);
  const customer = workspace.customers.find((person) => person.id === customerId);
  const archived = isCustomerArchived(customer);
  const copies = (workspace.quoteDraftCopies ?? []).filter(copy => copy.customerId === customerId).reverse();
  const products = quotableProducts(workspace);
  const productsById = new Map(products.map((product) => [product.id, product]));
  const chosen = new Set(draft.lines.map((line) => line.variantId));
  const saved = savedDraft?.id === draft.id && savedDraft.lines.length === draft.lines.length &&
    savedDraft.lines.every((line, index) => {
      const current = draft.lines[index];
      return line.variantId === current.variantId && line.quantity === current.quantity &&
        line.rateOverride === current.rateOverride;
    });
  const dirty = !archived && !saved && (!!savedDraft || draft.lines.length > 0);
  const history = (workspace.quoteSnapshots ?? []).filter((quote) => quote.customerId === customerId).reverse();
  const openedQuote = history.find((quote) => quote.id === openedQuoteId);
  const review = preview ?? openedQuote;
  const isPreview = preview !== null;
  const canExport = !isPreview && !!openedQuote && quoteRecipientAllowed(workspace, openedQuote);

  useEffect(() => {
    if (review?.id && !busy) {
      reviewHeading.current?.focus();
    } else if (!busy && returningToDraft.current) {
      itemPicker.current?.focus();
      returningToDraft.current = false;
    }
  }, [review?.id, isPreview, busy]);

  function changeLines(lines: QuoteLine[]) {
    setDraft({ ...draft, lines });
    setIssue("");
    setNotice("");
  }

  function changeLine(id: string, patch: Partial<QuoteLine>) {
    changeLines(draft.lines.map((line) => line.variantId === id ? { ...line, ...patch } : line));
  }

  async function saveDraft(event: FormEvent) {
    event.preventDefault();
    if (busy || archived || saved || (!savedDraft && !draft.lines.length)) return;
    if (!draft.lines.every(validQuoteLine)) {
      setIssue("Use a whole quantity from 1 to 999999 and a positive override rate with up to two decimal places.");
      return;
    }
    setBusy(true);
    setIssue("");
    setNotice("");
    try {
      const drafts = (workspace.quoteDrafts ?? []).filter((entry) => entry.customerId !== customerId);
      if (await save({ ...workspace, quoteDrafts: [...drafts, draft] }, "Quotation draft saved.") === false) return;
      setNotice("Quotation draft saved.");
    } catch (error) {
      setIssue((error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function openPreview() {
    if (archived || !saved || !savedDraft) return;
    setIssue("");
    setNotice("");
    setConsent(false);
    try {
      setPreview(buildQuoteSnapshot(workspace, savedDraft, new Date().toISOString()));
    } catch (error) {
      setIssue((error as Error).message);
    }
  }

  async function confirmQuotation(event: FormEvent) {
    event.preventDefault();
    if (!preview || !consent || !quoteRecipientAllowed(workspace, preview) || busy) return;
    setBusy(true);
    setIssue("");
    try {
      const next = {
        ...workspace,
        quoteDrafts: (workspace.quoteDrafts ?? []).filter((entry) => entry.id !== preview.id),
        quoteSnapshots: [...(workspace.quoteSnapshots ?? []), preview],
      };
      if (await save(next, "Quotation confirmed.") === false) return;
      setOpenedQuoteId(preview.id);
      setDraft(newDraft(customerId));
      setPreview(null);
      setConsent(false);
      setNotice("Quotation confirmed.");
    } catch (error) {
      setIssue((error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function backToDraft() {
    returningToDraft.current = true;
    setOpenedQuoteId("");
    setPreview(null);
    setConsent(false);
    setIssue("");
    setNotice("");
  }

  async function copyQuotation() {
    if (!openedQuote || !canExport) return;
    setIssue("");
    setNotice("");
    try {
      await navigator.clipboard.writeText(quoteText(openedQuote));
      setNotice("Quotation copied.");
    } catch {
      setIssue("Clipboard access is unavailable. Download the quotation as text.");
    }
  }

  function downloadQuotation() {
    if (!openedQuote || !canExport) return;
    const url = URL.createObjectURL(new Blob([quoteText(openedQuote)], { type: "text/plain;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `quotation-${openedQuote.id}.txt`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function reuseQuotation() {
    if (!openedQuote || busy || archived) return;
    const available = openedQuote.lines.filter(line => productsById.has(line.variantId));
    if (!available.length) { setIssue("None of the products from this quotation are currently verified."); return; }
    if (draft.lines.length && !await confirmAction("Replace the current draft lines with this quotation’s available products?")) return;
    setDraft({ ...draft, lines: available.map(line => ({ variantId: line.variantId, quantity: line.quantity, rateOverride: line.rate })) });
    backToDraft();
    setNotice(available.length === openedQuote.lines.length ? "Quotation copied into the draft. Review its rates and quantities." :
      "Available products copied into the draft. Review its rates and quantities.");
  }

  async function saveDraftChange(next: Workspace, message: string, replacement?: QuoteDraft) {
    if (busy || archived) return;
    setBusy(true);
    setIssue("");
    setNotice("");
    try {
      if (await save(next, message) === false) return;
      if (replacement) {
        backToDraft();
        setDraft(replacement);
      }
      setNotice(message);
    } catch (error) {
      setIssue((error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function copyDraft(lines: QuoteLine[], message = "Draft copy saved.") {
    if (!lines.length || copies.length >= quoteDraftCopyLimit) return;
    if (!lines.every(validQuoteLine)) {
      setIssue("Correct the quantity or rate before saving a draft copy.");
      return;
    }
    const copy = { ...newDraft(customerId), lines, savedAt: new Date().toISOString() };
    await saveDraftChange({ ...workspace, quoteDraftCopies: [...(workspace.quoteDraftCopies ?? []), copy] }, message);
  }

  async function copyConfirmedQuote(quote: QuoteSnapshot) {
    const available = quote.lines.filter(line => productsById.has(line.variantId));
    if (!available.length) {
      setIssue("None of the products from this quotation are currently verified.");
      return;
    }
    const message = available.length === quote.lines.length
      ? "Draft copy saved with current master rates."
      : "Draft copy saved with verified items and current master rates.";
    await copyDraft(available.map(line => ({ variantId: line.variantId, quantity: line.quantity, rateOverride: "" })), message);
  }

  async function openDraftCopy(copy: QuoteDraftCopy) {
    if (busy || archived) return;
    if (draft.lines.length && !draft.lines.every(validQuoteLine)) {
      setIssue("Correct the quantity or rate before switching drafts.");
      return;
    }
    if (draft.lines.length && !await confirmAction("Open this copy and keep the current draft in Draft copies?")) return;
    const otherDrafts = (workspace.quoteDrafts ?? []).filter(entry => entry.customerId !== customerId);
    const otherCopies = (workspace.quoteDraftCopies ?? []).filter(entry => entry.id !== copy.id);
    const replacement = { id: copy.id, customerId, lines: copy.lines };
    if (draft.lines.length) otherCopies.push({ ...draft, savedAt: new Date().toISOString() });
    await saveDraftChange({ ...workspace, quoteDrafts: [...otherDrafts, replacement], quoteDraftCopies: otherCopies },
      "Draft copy opened.", replacement);
  }

  async function discardDraft() {
    if (busy || archived || !await confirmAction("Discard this draft and its items? Draft copies and confirmed quotations will remain.")) return;
    await saveDraftChange({ ...workspace, quoteDrafts: (workspace.quoteDrafts ?? []).filter(entry => entry.customerId !== customerId) },
      "Draft discarded.", newDraft(customerId));
  }

  async function removeDraftCopy(copy: QuoteDraftCopy) {
    if (busy || archived || !await confirmAction("Delete this draft copy and its items?")) return;
    await saveDraftChange({ ...workspace, quoteDraftCopies: (workspace.quoteDraftCopies ?? []).filter(entry => entry.id !== copy.id) },
      "Draft copy deleted.");
  }

  if (!customer) return <div className="draft"><p role="alert">This customer is unavailable.</p></div>;

  if (review) return (
    <form className="quote-review" ref={formRef} data-working={busy} data-dirty={dirty} onSubmit={confirmQuotation}>
      <h3 ref={reviewHeading} tabIndex={-1}>{preview ? "Quotation preview" : "Confirmed quotation"}</h3>
      <p>Recipient {review.customerName} · +{review.customerPhone}</p>
      {!canExport && <div className="draft quote-text"><pre>{quoteText(review)}</pre></div>}
      {preview && (
        <label className="check">
          <input
            type="checkbox"
            checked={consent}
            disabled={busy || !quoteRecipientAllowed(workspace, preview)}
            onChange={(event) => setConsent(event.target.checked)}
          />
          <span>I verified that this customer agreed to receive this quotation at the displayed number.</span>
        </label>
      )}
      {!quoteRecipientAllowed(workspace, review) && (
        <p role="status">{archived ? "This customer is archived. Restore the contact to resume sharing." : "The customer’s number or consent changed. Review their current contact details."}</p>
      )}
      {issue && <p role="alert">{issue}</p>}
      {notice && <p role="status">{notice}</p>}
      {canExport && (
        <>
          <div className="card-actions">
            <PrintQuotation onError={() => setIssue("Printing is unavailable. Download the quotation as text.")} />
            <button type="button" className="secondary" onClick={() => void copyQuotation()}>Copy quotation</button>
            <button type="button" className="secondary" onClick={downloadQuotation}>Download quotation</button>
          </div>
          <small>To create a PDF, select Save as PDF in the print window.</small>
          <ConfirmedDocument quote={review} businessName={businessName} contact={workspace.buyerContact} />
        </>
      )}
      <footer>
        <button type="button" className="secondary" disabled={busy} onClick={backToDraft}>Back to draft</button>
        {openedQuote && !archived && <>
          <button type="button" className="secondary" disabled={busy} onClick={() => void reuseQuotation()}>Reuse in draft</button>
          <button type="button" className="secondary" disabled={busy || copies.length >= quoteDraftCopyLimit}
            onClick={() => void copyConfirmedQuote(openedQuote)}>Copy as separate draft</button>
        </>}
        {preview && (
          <button className="primary" disabled={busy || !consent || !quoteRecipientAllowed(workspace, preview)}>
            {busy ? "Saving…" : "Confirm quotation"}
          </button>
        )}
      </footer>
    </form>
  );

  return (
    <form ref={formRef} data-working={busy} data-dirty={dirty} onSubmit={saveDraft} noValidate>
      <p><strong>{customer.name}</strong> · +{customer.phone}</p>
      {archived ? <p className="notice" data-tone="pending">Drafts and confirmed quotations are available for review. Restore the customer to make changes.</p> :
        !customer.consent && <p className="notice" data-tone="pending">Record the customer’s consent in their contact before previewing.</p>}
      {!archived && <>{products.length === 0 && <p className="notice" data-tone="pending" role="status">
        No verified items are available for a priced quotation. Review a product photo and mark its size Ready in Products.
        Add a selling rate or enter an override before confirming the quotation.
      </p>}<label>
        Product or size
        <select ref={itemPicker} value={variantId} onChange={(event) => setVariantId(event.target.value)} disabled={busy || !products.length}>
          <option value="">Choose a verified item</option>
          {products.filter((product) => !chosen.has(product.id)).map((product) => (
            <option key={product.id} value={product.id}>
              {[product.name, product.brand, product.variant, product.unit].filter(Boolean).join(" · ")}
            </option>
          ))}
        </select>
      </label>
      <div className="card-actions">
        <button type="button" className="secondary" disabled={!productsById.has(variantId) || busy || draft.lines.length >= 200} onClick={() => {
          if (!productsById.has(variantId) || chosen.has(variantId)) return;
          changeLines([...draft.lines, { variantId, quantity: "1", rateOverride: "" }]);
          setVariantId("");
        }}>Add item</button>
      </div></>}
      {draft.lines.map((line) => {
        const product = productsById.get(line.variantId);
        const label = product ? [product.name, product.brand, product.variant].filter(Boolean).join(" · ") : "Unavailable product";
        return (
          <section className="sizebox" key={line.variantId} aria-label={label}>
            <strong>{label}</strong>
            {product && <small>Master rate {money(product.rate)} per {product.unit.toLowerCase()}</small>}
            <div className="pair">
              <label>
                Quantity
                <input inputMode="numeric" maxLength={6} value={line.quantity} required data-field-state={!line.quantity.trim()?"missing":validQuoteLine({...line,rateOverride:""})?"filled":"invalid"} disabled={busy}
                  readOnly={archived} aria-label={`Quantity for ${label}`}
                  onChange={(event) => changeLine(line.variantId, { quantity: event.target.value })} />
              </label>
              <label>
                Override rate (INR)
                <input inputMode="decimal" maxLength={11} value={line.rateOverride} data-field-state={!line.rateOverride.trim()?"optional":validQuoteLine({...line,quantity:"1"})?"filled":"invalid"} disabled={busy}
                  readOnly={archived} aria-label={`Override rate for ${label}`} placeholder="Use master rate"
                  onChange={(event) => changeLine(line.variantId, { rateOverride: event.target.value })} />
              </label>
            </div>
            {!archived && <div className="card-actions">
              <button type="button" className="secondary" disabled={busy}
                onClick={() => {
                  changeLines(draft.lines.filter(entry => entry.variantId !== line.variantId));
                  itemPicker.current?.focus();
                }}>
                Remove item
              </button>
            </div>}
          </section>
        );
      })}
      {issue && <p role="alert">{issue}</p>}
      {notice && <p role="status">{notice}</p>}
      {!archived && <footer>
        <MoreMenu name="Quotation draft actions" actions={[
          { label: "Save a draft copy", disabled: busy || !draft.lines.length || copies.length >= quoteDraftCopyLimit,
            run: () => void copyDraft(draft.lines) },
          { label: "Discard draft", danger: true, disabled: busy || (!savedDraft && !draft.lines.length), run: () => void discardDraft() },
        ]} />
        <button className="secondary" disabled={busy || saved || (!savedDraft && !draft.lines.length)}>
          {busy ? "Saving…" : "Save draft"}
        </button>
        <button type="button" className="primary" disabled={busy || !customer.consent || !saved || !draft.lines.length}
          onClick={openPreview}>Preview quotation</button>
      </footer>}
      {copies.length > 0 && <details className="fold">
        <summary>Draft copies ({copies.length})</summary>
        {copies.map(copy => <section className="sizebox" key={copy.id}>
          <p>{new Date(copy.savedAt).toLocaleString()} · {copy.lines.length} {copy.lines.length === 1 ? "item" : "items"} · {copy.id.slice(0, 8)}</p>
          {!archived && <div className="card-actions">
            <button type="button" className="secondary" disabled={busy} onClick={() => void openDraftCopy(copy)}>Open draft copy</button>
            <MoreMenu compact name={`Actions for draft ${copy.id.slice(0, 8)}`} actions={[
              { label: "Delete copy", disabled: busy, danger: true, run: () => void removeDraftCopy(copy) },
            ]} />
          </div>}
        </section>)}
      </details>}
      {history.length > 0 && (
        <details className="fold">
          <summary>Confirmed quotations ({history.length})</summary>
          <div className="checks">
            {history.map((quote) => (
              <button type="button" className="secondary" key={quote.id} onClick={() => {
                setOpenedQuoteId(quote.id);
                setNotice("");
                setIssue("");
              }}>
                {quote.confirmedAt.slice(0, 10)} · INR {quote.total} · {quote.id.slice(0, 8)}
              </button>
            ))}
          </div>
        </details>
      )}
    </form>
  );
}
