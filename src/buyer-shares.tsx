import { useEffect, useState } from "react";
import { fullCatalog, money } from "./model";
import type { Workspace } from "./model";
import { quoteRecipientAllowed } from "../shared/quote-pricing.mjs";
import { confirmAction } from "./confirm";

type ShareEvent = { id: string; title: string; preparedAt: string; expiresAt: string;
  sentAt: string | null; openedAt: string | null; revokedAt: string | null };
type SharePayload = { businessName: string; title: string; date?: string; total?: string;
  items: { name: string; category?: string; variant: string; unit: string;
    quantity?: string; rate?: string; subtotal?: string }[] };

export function BuyerShares({ workspace, profileId }: { workspace: Workspace; profileId: string }) {
  const [selection, select] = useState("collection:" + fullCatalog);
  const [days, setDays] = useState(7);
  const [shares, setShares] = useState<ShareEvent[]>([]);
  const [prepared, setPrepared] = useState<{ id: string; url: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  const [notice, setNotice] = useState("");
  const quotes = (workspace.quoteSnapshots ?? []).filter(quote => quoteRecipientAllowed(workspace, quote));

  useEffect(() => {
    const controller = new AbortController();
    void fetch("/api/shares", { headers: { "X-Owner-Profile": profileId }, signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw Error("Could not list prepared links.");
        setShares(await response.json());
      }).catch(error => { if (!controller.signal.aborted) setIssue(error.message); });
    return () => controller.abort();
  }, [profileId]);

  async function action(args: object) {
    if (busy) return;
    setBusy(true); setIssue(""); setNotice("");
    try {
      const headers = { "X-Owner-Profile": profileId, "Content-Type": "application/json" };
      const response = await fetch("/api/shares", { method: "POST", headers, body: JSON.stringify(args) });
      const value = await response.json();
      if (!response.ok) throw Error(value.error || "Could not update link.");
      if (value.token) {
        setPrepared({ id: value.id, url: `${location.origin}/share#${value.token}` });
        setNotice("Link prepared. Share it with the intended buyer.");
      } else if (value.revokedAt) {
        if (value.id === prepared?.id) setPrepared(null);
        setNotice("Link revoked.");
      } else setNotice("Link marked as sent.");
      const listing = await fetch("/api/shares", { headers });
      if (listing.ok) setShares(await listing.json());
    } catch (error) { setIssue((error as Error).message); }
    finally { setBusy(false); }
  }

  return <section className="fields">
    <p>Choose the verified catalogue or a confirmed quotation to share. The link opens a read-only copy and can be revoked here.</p>
    <form onSubmit={event => {
      event.preventDefault();
      const separator = selection.indexOf(":");
      const kind = selection.slice(0, separator), value = selection.slice(separator + 1);
      void action({ action: "prepare", days, ...(kind === "quote" ? { quoteId: value } : { collection: value }) });
    }}>
      <div className="pair">
        <label>Content<select value={selection} onChange={event => select(event.target.value)}>
          <optgroup label="Catalogue">{[fullCatalog, ...workspace.collections].map(group =>
            <option key={group} value={`collection:${group}`}>{group}</option>)}</optgroup>
          <optgroup label="Confirmed quotations">{quotes.map(quote => <option key={quote.id} value={`quote:${quote.id}`}>
            {quote.customerName} · {new Date(quote.confirmedAt).toLocaleDateString()} · {money(quote.total)}
          </option>)}</optgroup>
        </select></label>
        <label>Expires after<select value={days} onChange={event => setDays(Number(event.target.value))}>
          {[1, 3, 7, 30].map(day => <option key={day} value={day}>{day} {day === 1 ? "day" : "days"}</option>)}
        </select></label>
      </div>
      <button className="primary" disabled={busy}>Prepare link</button>
    </form>
    {prepared && <div className="fields">
      <label>Buyer link<input value={prepared.url} readOnly onFocus={event => event.target.select()} /></label>
      <button className="secondary" onClick={async () => {
        try { await navigator.clipboard.writeText(prepared.url); setNotice("Link copied."); }
        catch { setIssue("Select and copy the link from the field above."); }
      }}>Copy link</button>
    </div>}
    {issue && <p role="alert">{issue}</p>}
    {notice && <p role="status">{notice}</p>}
    <section aria-label="Link activity" className="fields">
      {shares.map(share => <article className="panel" key={share.id}>
        <h3>{share.title}</h3>
        <p>Prepared {when(share.preparedAt)} · Expires {when(share.expiresAt)}</p>
        <p>{share.sentAt ? `Sent ${when(share.sentAt)}` : "Awaiting send"} · {share.openedAt ? `Opened ${when(share.openedAt)}` : "Awaiting first open"}</p>
        {share.revokedAt ? <p>Revoked {when(share.revokedAt)}</p> : <div className="top-actions">
          {!share.sentAt && new Date(share.expiresAt).getTime() > Date.now() &&
            <button className="secondary" disabled={busy} onClick={() => void action({ action: "sent", id: share.id })}>Mark sent</button>}
          <button className="secondary" disabled={busy} onClick={async () => {
            if (await confirmAction("Revoke access to this buyer link?")) await action({ action: "revoke", id: share.id });
          }}>Revoke link</button>
        </div>}
      </article>)}
    </section>
  </section>;
}

const when = (time: string) => new Date(time).toLocaleString();

export function SharedCatalogue() {
  const [snapshot, setSnapshot] = useState<SharePayload | null>(null);
  const [state, setState] = useState("");
  const token = location.hash.slice(1);
  async function open() {
    setState("Opening…");
    try {
      const response = await fetch("/api/shared", { method: "POST", credentials: "omit",
        headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token }) });
      if (!response.ok) throw Error((await response.json()).error);
      setSnapshot(await response.json()); setState("");
    } catch (error) { setState((error as Error).message || "This link is unavailable."); }
  }
  return <main className="shared-catalogue">
    {snapshot ? <>
      <header><p>{snapshot.businessName}</p><h1>{snapshot.title}</h1>
        {snapshot.date && <p>{new Date(snapshot.date).toLocaleDateString()}</p>}
        <button className="secondary shared-print" onClick={() => window.print()}>Print or save PDF</button>
      </header>
      <ul className="shared-items">{snapshot.items.map((item, index) => <li key={index}>
        <strong>{item.name}</strong>
        <p>{[item.category, item.variant, item.unit].filter(Boolean).join(" · ")}</p>
        {item.rate && <p>{item.quantity} × {money(item.rate)} · {money(item.subtotal ?? "")}</p>}
      </li>)}</ul>
      {snapshot.total && <p><strong>Total {money(snapshot.total)}</strong></p>}
    </> : <><h1>Buyer catalogue</h1>
      {/^[a-f0-9]{64}$/.test(token) ? <button className="primary" disabled={state === "Opening…"} onClick={() => void open()}>Open catalogue or quotation</button>
        : <p>This link is unavailable.</p>}
      {state && <p role="status">{state}</p>}
    </>}
  </main>;
}
