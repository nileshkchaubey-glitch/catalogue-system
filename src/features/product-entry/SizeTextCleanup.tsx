import { useMemo, useRef, useState, type RefObject } from "react";
import { packingLine, splitSizePacking } from "../../../shared/packing.mjs";
import type { Workspace } from "../../model";

type Save = (workspace: Workspace, message: string) => Promise<void>;
type Row = { familyId: string; variantId: string; product: string; before: string; after: string; packing: string; notes: string[]; next: { variant: string; itemsPerPack?: number; packsPerCarton?: number } };

// Owner-confirmed cleanup: move "| 100 pcs/pack | 2,000 pcs/carton" from the size text into the packing fields.
// Nothing changes until the owner ticks rows and presses Apply.
export function sizeCleanupRows(workspace: Workspace): Row[] {
  return workspace.families.flatMap(f => f.variants.flatMap(v => {
    const proposal = splitSizePacking(v);
    if (!proposal) return [];
    const merged = { ...v, ...proposal.next };
    return [{ familyId: f.id, variantId: v.id, product: f.name, before: v.variant, after: proposal.next.variant,
      packing: packingLine(merged), notes: proposal.notes, next: proposal.next }];
  }));
}

export function SizeTextCleanup({ workspace, save, formRef }: { workspace: Workspace; save: Save; formRef?: RefObject<HTMLFormElement | null> }) {
  const rows = useMemo(() => sizeCleanupRows(workspace), [workspace]);
  const [picked, setPicked] = useState<Set<string>>(() => new Set(rows.filter(r => !r.notes.length).map(r => r.variantId)));
  const [state, setState] = useState("");
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);
  const chosen = rows.filter(r => picked.has(r.variantId));
  async function apply() {
    if (busy || saving.current || !chosen.length) return;
    saving.current = true; setBusy(true); setState("");
    const byId = new Map(chosen.map(r => [r.variantId, r.next]));
    const next = { ...workspace, families: workspace.families.map(f => f.variants.some(v => byId.has(v.id))
      ? { ...f, variants: f.variants.map(v => byId.has(v.id) ? { ...v, ...byId.get(v.id) } : v) } : f) };
    try { await save(next, chosen.length + " size texts cleaned."); setPicked(new Set()); }
    catch (error) { setState(error instanceof Error ? error.message : String(error)); }
    finally { saving.current = false; setBusy(false); }
  }
  if (!rows.length) return <p className="hint">No size text holds packing. Nothing to clean.</p>;
  return <form ref={formRef} className="fields size-cleanup" data-dirty={false} data-working={busy} onSubmit={e => { e.preventDefault(); void apply(); }}>
    <p className="hint">These sizes have packing written inside the size text. Tick the rows to move the packing into the packing fields. Rows with a note are not ticked; check them first.</p>
    <div className="scroll"><table className="stack">
      <thead><tr><th>Use</th><th>Product</th><th>Size now</th><th>New size</th><th>Packing fields</th><th>Note</th></tr></thead>
      <tbody>{rows.map(r => <tr key={r.variantId}>
        <td><input type="checkbox" aria-label={"Clean " + r.product + " " + r.before} checked={picked.has(r.variantId)} disabled={busy}
          onChange={e => setPicked(prev => { const s = new Set(prev); if (e.target.checked) s.add(r.variantId); else s.delete(r.variantId); return s; })} /></td>
        <td>{r.product}</td><td>{r.before}</td><td><strong>{r.after}</strong></td><td>{r.packing || "—"}</td><td>{r.notes.join("; ") || "—"}</td>
      </tr>)}</tbody>
    </table></div>
    {state && <p role="alert">{state}</p>}
    <button type="submit" className="primary" disabled={busy || !chosen.length}>{busy ? "Saving…" : "Apply to " + chosen.length + " sizes"}</button>
  </form>;
}
