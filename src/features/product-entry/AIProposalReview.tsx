import { useMemo, useRef, useState } from "react";
import { maxProposalBytes, parseProposal, planProposal } from "../../../shared/ai-exchange.mjs";
import type { Proposal, ReviewRow } from "../../../shared/ai-exchange.mjs";
import type { Workspace } from "../../model";
import { confirmAction } from "../../confirm";

const pageSize = 20;
const readable = (text: string) => text.replaceAll("-", " ");
type Receipt = { id: string; revision: string; appliedAt: string; reversedAt: string | null; count: number };

function Values({ title, values }: { title: string; values?: ReviewRow["before"] }) {
  return <div><strong>{title}</strong>{values ? <dl>{Object.entries(values).map(([key, value]) =>
    <div key={key}><dt>{key}</dt><dd>{(Array.isArray(value) ? value.join(", ") : value) || "Unknown"}</dd></div>)}</dl> : <p>None</p>}</div>;
}

function Operation({ row, toggle, disabled }: { row: ReviewRow; toggle?: () => void; disabled?: boolean }) {
  const title = readable(row.type) + (row.product ? " · " + row.product : "");
  return <details className="fold">
    <summary>{title}{row.issue ? " · needs review" : row.warning ? " · no change" : ""}</summary>
    {toggle && <label className="check"><input type="checkbox" checked={row.selected} disabled={disabled} onChange={toggle} />
      Include {readable(row.type)} ({row.id})</label>}
    {row.issue ? <p data-tone="missing">{row.issue}</p> : <div className="pair">
      <Values title="Before" values={row.before} /><Values title="After" values={row.after} />
    </div>}
    <ul>{Object.entries(row.fields ?? {}).map(([field, proposal]) => <li key={field}>
      <b>{field}</b> · {proposal.value ?? "Unknown"}
      {proposal.evidence.map((source, index) => <small key={index}>
        {" · "}{[source.url, source.page && "Page " + source.page, source.date].filter(Boolean).join(" · ")}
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

  function preview() {
    try {
      const next = parseProposal(source);
      setProposal(next); setSelected([]); setPage(0); setIssue(""); setNotice(""); setReviewing(true);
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

  async function request(body?: object, batch?: string) {
    const response = await fetch("/api/ai/exchange" + (batch ? "?batch=" + encodeURIComponent(batch) : ""), {
      cache: "no-store", method: body ? "POST" : "GET",
      headers: { "X-Owner-Profile": profileId, "Content-Type": "application/json" },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const value = await response.json();
    if (!response.ok) throw Error(value.error || "AI Exchange is unavailable.");
    return value;
  }

  function submit() {
    if (!proposal || invalid || !selected.length) return;
    void action(async () => {
      if (!await confirmAction(stale ? "Check whether this proposal was already recorded by the previous request?" :
        "Apply " + selected.length + " reviewed operations to your private workspace?")) return;
      const result = await request({ action: "apply", proposal, selectedIds: selected });
      setNotice(result.replayed ? "This proposal was already recorded." : "Reviewed operations saved privately.");
      setProposal(undefined); setReviewing(false); setSelected([]); setSource("");
      await updated();
      if (history) setHistory(await request());
    });
  }

  function reverse(row: Receipt) {
    void action(async () => {
      if (!await confirmAction("Reverse this batch? New drafts from this batch will move to the recoverable archive.")) return;
      await request({ action: "reverse", proposalId: row.id, revision });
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
      <div className="top-actions">
        <button type="button" className="secondary" disabled={disabled || stale} onClick={() => setSelected(baseline.filter(row => !row.issue).map(row => row.id))}>Select valid operations</button>
        <button type="button" className="secondary" disabled={disabled || !selected.length} onClick={() => setSelected([])}>Clear selection</button>
        <small>{selected.length} selected · {chosen.filter(row => row.issue).length} selected conflicts</small>
      </div>
      {categories.map(category => <section key={category ?? ""} className="fields sizebox">
        <h5>{category || "Taxonomy and uncategorized proposals"}</h5>
        {visible.filter(row => row.category === category).map(row => <Operation key={row.id} row={row} disabled={disabled || stale}
          toggle={() => setSelected(ids => ids.includes(row.id) ? ids.filter(id => id !== row.id) : [...ids, row.id])} />)}
      </section>)}
      <div className="top-actions">
        <small>Page {page + 1} of {Math.ceil(rows.length / pageSize)}</small>
        <button type="button" className="secondary" disabled={!page || disabled} onClick={() => setPage(value => value - 1)}>Previous operations</button>
        <button type="button" className="secondary" disabled={(page + 1) * pageSize >= rows.length || disabled} onClick={() => setPage(value => value + 1)}>Next operations</button>
        <button type="button" className="primary" disabled={disabled || invalid || !selected.length} onClick={submit}>{stale ? "Check previous application" : "Confirm selected operations"}</button>
      </div>
    </> : <>
      <p>Paste or upload version 1 JSON prepared using the workspace context. Review the proposed fields and sources before applying.</p>
      <details className="fold"><summary>JSON requirements</summary>
        <p>Use kind <code>catalogue-ai-proposal</code>, schemaVersion 1, a fresh proposalId UUID, the workspaceRevision from your export, and an operations array. Every proposed field has a value and evidence. A source has url, page and date. Use null for unknown values.</p>
        <p>The operation and field list is in <code>docs/ai-exchange.md</code>.</p>
      </details>
      <label>Proposal JSON<textarea rows={6} value={source} maxLength={maxProposalBytes} disabled={disabled} onChange={event => {
        setSource(event.target.value); setProposal(undefined);
      }} /></label>
      <label>Upload proposal JSON<input type="file" accept=".json,application/json" disabled={disabled} onChange={event => {
        const file = event.currentTarget.files?.[0];
        event.currentTarget.value = "";
        if (file) void action(async () => {
          if (!file.size || file.size > maxProposalBytes) throw Error("Choose a non-empty JSON file under 480 KB.");
          if (source.trim() && !await confirmAction("Replace the current proposal JSON?")) return;
          setSource(await file.text()); setProposal(undefined);
        });
      }} /></label>
      <div className="top-actions">
        <button type="button" className="secondary" disabled={disabled || !source.trim()} onClick={() => proposal ? setReviewing(true) : preview()}>Review proposal</button>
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
