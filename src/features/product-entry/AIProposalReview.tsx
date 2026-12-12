import { useMemo, useRef, useState } from "react";
import { durableEvidenceUrl, evidenceUrlGuidance, maxProposalBytes, parseProposal, planProposal } from "../../../shared/ai-exchange.mjs";
import type { Proposal, ReviewRow } from "../../../shared/ai-exchange.mjs";
import type { Workspace } from "../../model";
import { confirmAction } from "../../confirm";

const pageSize = 20;
const readable = (text: string) => text.replaceAll("-", " ");
type Receipt = { id: string; revision: string; appliedAt: string; reversedAt: string | null; count: number };
type Submission = { proposal: Proposal; selectedIds: string[] };
const receiptRevision = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function checkReceipt(value: { id?: unknown; revision?: unknown; replayed?: unknown; reversed?: unknown } | null, id: string,
  action: "apply" | "replay" | "reverse") {
  if (value?.id !== id || typeof value.revision !== "string" || !receiptRevision.test(value.revision) ||
      typeof value.reversed !== "boolean" || (action === "reverse" ? value.reversed !== true :
        action === "replay" ? value.replayed !== true : typeof value.replayed !== "boolean"))
    throw Error("AI Exchange could not confirm the receipt.");
  return value;
}

function Values({ title, values }: { title: string; values?: ReviewRow["before"] }) {
  return <div><strong>{title}</strong>{values ? <dl>{Object.entries(values).map(([key, value]) =>
    <div key={key}><dt>{key}</dt><dd>{(Array.isArray(value) ? value.join(", ") : value) || "Unknown"}</dd></div>)}</dl> : <p>None</p>}</div>;
}

function Operation({ row, toggle, disabled }: { row: ReviewRow; toggle?: () => void; disabled?: boolean }) {
  const title = [readable(row.type), row.product, row.category].filter(Boolean).join(" · ");
  return <details className="fold">
    <summary>{title}{row.issue ? " · needs review" : row.warning ? " · no change" : ""}</summary>
    {toggle && <label className="check"><input type="checkbox" checked={row.selected} disabled={disabled} onChange={toggle} />
      Include {readable(row.type)} ({row.id})</label>}
    {(row.familyId || row.variantId) && <dl style={{ overflowWrap: "anywhere" }}>
      {row.familyId && <div><dt>Product ID</dt><dd>{row.familyId}</dd></div>}
      {row.variantId && <div><dt>Variant ID</dt><dd>{row.variantId}</dd></div>}
    </dl>}
    {row.issue ? <p data-tone="missing">{row.issue}</p> : <div className="pair">
      <Values title="Before" values={row.before} /><Values title="After" values={row.after} />
    </div>}
    <ul>{Object.entries(row.fields ?? {}).map(([field, proposal]) => <li key={field}>
      <b>{field}</b> · {proposal.value ?? "Unknown"}
      {proposal.evidence.map((source, index) => <small key={index} style={{ overflowWrap: "anywhere" }}>
        {" · "}{[durableEvidenceUrl(source.url) ? source.url : source.url ? "Source URL withheld" : null,
          source.page && "Page " + source.page, source.date].filter(Boolean).join(" · ")}
      </small>)}
    </li>)}</ul>
  </details>;
}

export function AIProposalReview({ workspace, revision, profileId, updated, parentBusy, working }: {
  workspace: Workspace; revision: string; profileId: string; updated: () => Promise<void>; parentBusy: boolean; working: (busy: boolean) => void;
}) {
  const [source, setSource] = useState("");
  const [proposal, setProposal] = useState<Proposal>();
  const [reviewing, setReviewing] = useState(false);
  const [recovering, setRecovering] = useState(false);
  const [attempt, setAttempt] = useState<Submission>();
  const [selected, setSelected] = useState<string[]>([]);
  const [page, setPage] = useState(0);
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  const [notice, setNotice] = useState("");
  const [history, setHistory] = useState<Receipt[]>();
  const [inspection, setInspection] = useState<{ id: string; rows: ReviewRow[] }>();
  const [auditPage, setAuditPage] = useState(0);
  const lock = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const allIds = useMemo(() => proposal?.operations.map(op => op.id) ?? [], [proposal]);
  const baseline = useMemo(() => proposal ? planProposal(workspace, proposal, allIds).review : [], [workspace, proposal, allIds]);
  const chosen = useMemo(() => proposal ? planProposal(workspace, proposal, selected).review : [], [workspace, proposal, selected]);
  const byId = new Map(chosen.map(row => [row.id, row]));
  const rows = baseline.map(row => byId.get(row.id)?.selected ? byId.get(row.id)! : { ...row, selected: false })
    .sort((a, b) => (a.category ?? "").localeCompare(b.category ?? "") || a.type.localeCompare(b.type));
  const visible = rows.slice(page * pageSize, (page + 1) * pageSize);
  const categories = [...new Set(visible.map(row => row.category))];
  const stale = !!proposal && proposal.workspaceRevision !== revision;
  const invalid = chosen.some(row => row.selected && row.issue);
  const receiptOnly = recovering || !!attempt;

  function preview(recovery = false) {
    try {
      if (!proposal) {
        setProposal(parseProposal(source)); setSelected([]); setPage(0);
      }
      setRecovering(recovery); setIssue(""); setNotice(""); setReviewing(true);
      requestAnimationFrame(() => heading.current?.focus());
    } catch (error) { setIssue((error as Error).message); }
  }

  async function action(run: () => Promise<void>) {
    if (lock.current || parentBusy) return;
    lock.current = true; working(true); setBusy(true); setIssue(""); setNotice("");
    try { await run(); }
    catch (error) { setIssue((error as Error).message); }
    finally { setBusy(false); working(false); lock.current = false; }
  }

  async function request(body?: object, batch?: string, allowAbsent = false) {
    const response = await fetch("/api/ai/exchange" + (batch ? "?batch=" + encodeURIComponent(batch) : ""), {
      cache: "no-store", method: body ? "POST" : "GET",
      headers: { "X-Owner-Profile": profileId, "Content-Type": "application/json" },
      ...(body ? { body: JSON.stringify(body) } : {}),
    }).catch(() => { throw Error("Could not reach AI Exchange. Check the connection and look up any submitted application before retrying."); });
    if (allowAbsent && response.status === 404) return undefined;
    const value = await response.json().catch(() => { throw Error("AI Exchange returned an unreadable response."); });
    if (!response.ok) throw Error(value.error || "AI Exchange is unavailable.");
    return value;
  }

  function submit() {
    if (!proposal || stale || invalid || !selected.length || receiptOnly) return;
    void action(async () => {
      if (!await confirmAction("Apply " + selected.length + " reviewed operations to your private workspace?")) return;
      const submission = { proposal, selectedIds: [...selected] };
      setAttempt(submission);
      const result = checkReceipt(await request({ action: "apply", ...submission }), proposal.proposalId, "apply");
      await finish(result.reversed ? "This proposal was applied and later reversed." :
        result.replayed ? "This proposal was already recorded." : "Reviewed operations saved privately.");
    });
  }

  function recoverReceipt() {
    if (!proposal || !selected.length || !receiptOnly) return;
    void action(async () => {
      const result = await request({ action: "replay", ...(attempt ?? { proposal, selectedIds: selected }) }, undefined, true);
      if (result === undefined) {
        setNotice("No matching application receipt was found. Verify the original proposal and selection, or check again if the request is still finishing.");
        return;
      }
      const receipt = checkReceipt(result, proposal.proposalId, "replay");
      await finish(receipt.reversed ? "Receipt found. This proposal was applied and later reversed." : "Receipt found. This proposal was applied.");
    });
  }

  async function finish(message: string) {
    setNotice(message);
    setAttempt(undefined); setRecovering(false); setProposal(undefined); setReviewing(false); setSelected([]); setSource("");
    await updated();
    if (history) setHistory(await request());
  }

  function reverse(row: Receipt) {
    void action(async () => {
      if (!await confirmAction("Reverse this batch? New drafts from this batch will move to the recoverable archive.")) return;
      checkReceipt(await request({ action: "reverse", proposalId: row.id, revision: row.revision }), row.id, "reverse");
      setNotice("Batch reversed. Its private audit record is retained.");
      await updated();
      setHistory(await request());
    });
  }

  const disabled = busy || parentBusy;
  return <section className="fields" aria-label="Structured AI proposals" data-dirty={!!source.trim()} data-working={busy}>
    <h4>Structured proposals</h4>
    {reviewing ? <>
      <button type="button" className="secondary" data-dialog-back disabled={disabled} onClick={() => setReviewing(false)}>Back to proposal JSON</button>
      <h5 ref={heading} tabIndex={-1}>Review private changes</h5>
      {stale && <p role="alert">This proposal uses an older workspace revision. Export fresh context for new changes.</p>}
      {attempt ? <p>The submitted proposal and selection are retained here. Check their receipt before starting another application.</p> :
        recovering && <p>Select the exact operations submitted with the original proposal. Checking a receipt leaves the catalogue unchanged.</p>}
      <div className="top-actions">
        {!receiptOnly && <button type="button" className="secondary" disabled={disabled || stale} onClick={() => setSelected(baseline.filter(row => !row.issue).map(row => row.id))}>Select valid operations</button>}
        <button type="button" className="secondary" disabled={disabled || !!attempt || !selected.length} onClick={() => setSelected([])}>Clear selection</button>
        <small>{selected.length} selected · {chosen.filter(row => row.issue).length} selected conflicts</small>
      </div>
      {categories.map(category => <section key={category ?? ""} className="fields sizebox">
        <h5>{category || "Taxonomy and uncategorized proposals"}</h5>
        {visible.filter(row => row.category === category).map(row => <Operation key={row.id} row={row} disabled={disabled || !!attempt || (stale && !recovering)}
          toggle={() => setSelected(ids => ids.includes(row.id) ? ids.filter(id => id !== row.id) : [...ids, row.id])} />)}
      </section>)}
      <div className="top-actions">
        <small>Page {page + 1} of {Math.ceil(rows.length / pageSize)}</small>
        <button type="button" className="secondary" disabled={!page || disabled} onClick={() => setPage(value => value - 1)}>Previous operations</button>
        <button type="button" className="secondary" disabled={(page + 1) * pageSize >= rows.length || disabled} onClick={() => setPage(value => value + 1)}>Next operations</button>
        {receiptOnly ? <button type="button" className="primary" disabled={disabled || !selected.length} onClick={recoverReceipt}>Check previous application</button> :
          <button type="button" className="primary" disabled={disabled || stale || invalid || !selected.length} onClick={submit}>Confirm selected operations</button>}
      </div>
    </> : <>
      <p>Paste or upload version 1 JSON prepared using the workspace context. Review the proposed fields and sources before applying.</p>
      <details className="fold"><summary>JSON requirements</summary>
        <p>Use kind <code>catalogue-ai-proposal</code>, schemaVersion 1, a fresh proposalId UUID, the workspaceRevision from your export, and an operations array. Every proposed field has a value and evidence. A source has url, page and date. Use null for unknown values.</p>
        <p>{evidenceUrlGuidance}</p>
        <p>The operation and field list is in <code>docs/AI-EXCHANGE.md</code>.</p>
      </details>
      <label>Proposal JSON<textarea rows={6} value={source} maxLength={maxProposalBytes} disabled={disabled} readOnly={!!attempt} onChange={event => {
        setSource(event.target.value); setProposal(undefined);
      }} /></label>
      <label>Upload proposal JSON<input type="file" accept=".json,application/json" disabled={disabled || !!attempt} onChange={event => {
        const file = event.currentTarget.files?.[0];
        event.currentTarget.value = "";
        if (file) void action(async () => {
          if (!file.size || file.size > maxProposalBytes) throw Error("Choose a non-empty JSON file under 480 KB.");
          if (source.trim() && !await confirmAction("Replace the current proposal JSON?")) return;
          setSource(await file.text()); setProposal(undefined);
        });
      }} /></label>
      <div className="top-actions">
        {!attempt && <button type="button" className="secondary" disabled={disabled || !source.trim()} onClick={() => preview()}>Review proposal</button>}
        <button type="button" className="secondary" disabled={disabled || !source.trim()} onClick={() => preview(true)}>Find previous receipt</button>
        {attempt && <button type="button" className="secondary" disabled={disabled} onClick={() => void action(async () => {
          if (!await confirmAction("Clear the retained proposal and selection? Keep the original JSON and selected operation IDs if you need to look up its receipt later.")) return;
          setAttempt(undefined); setRecovering(false); setProposal(undefined); setSelected([]); setSource("");
        })}>Clear retained submission</button>}
        <button type="button" className="secondary" disabled={disabled} onClick={() => void action(async () => setHistory(await request()))}>Load private proposal history</button>
      </div>
      {history && <section className="fields">
        <h5>Private proposal history</h5>
        {!history.length && <p>No proposal batches recorded.</p>}
        {history.map(row => <div className="top-actions" key={row.id}>
          <span>{new Date(row.appliedAt).toLocaleString()} · {row.count} operations{row.reversedAt ? " · Reversed" : ""}</span>
          <button type="button" className="secondary" disabled={disabled} onClick={() => void action(async () => {
            setInspection({ id: row.id, rows: await request(undefined, row.id) }); setAuditPage(0);
          })}>Review saved evidence</button>
          <button type="button" className="secondary" disabled={disabled || !!row.reversedAt || row.revision !== revision}
            onClick={() => reverse(row)}>Reverse batch</button>
        </div>)}
        {inspection && <section className="fields">
          <button type="button" className="secondary" data-dialog-back onClick={() => setInspection(undefined)}>Back to proposal history</button>
          {inspection.rows.slice(auditPage * pageSize, (auditPage + 1) * pageSize).map(row => <Operation key={row.id} row={row} />)}
          <div className="top-actions">
            <button type="button" className="secondary" disabled={!auditPage} onClick={() => setAuditPage(p => p - 1)}>Previous evidence</button>
            <button type="button" className="secondary" disabled={(auditPage + 1) * pageSize >= inspection.rows.length}
              onClick={() => setAuditPage(p => p + 1)}>Next evidence</button>
          </div>
        </section>}
      </section>}
    </>}
    {busy && <p role="status">Working on proposal…</p>}
    {issue && <p role="alert">{issue}</p>}
    {notice && <p role="status">{notice}</p>}
  </section>;
}
