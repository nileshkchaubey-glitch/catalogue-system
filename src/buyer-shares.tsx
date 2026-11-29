import { labels } from "./labels";
import { useCallback, useEffect, useRef, useState } from "react";
import { fullCatalog, money } from "./model";
import type { Workspace } from "./model";
import { quoteRecipientAllowed } from "../shared/quote-pricing.mjs";
import { confirmAction } from "./confirm";

type ShareEvent = { id: string; title: string; preparedAt: string; expiresAt: string;
  sentAt: string | null; openedAt: string | null; revokedAt: string | null };
type SharePayload = { businessName: string; title: string; date?: string; total?: string;
  items: { name: string; category?: string; variant: string; unit: string;
    quantity?: string; rate?: string; subtotal?: string }[] };

type ShareListing = { state: "pending" | "loaded" | "unavailable"; shares: ShareEvent[] };

export function hasActiveShare(share: ShareEvent) {
  const now = Date.now();
  return !!share.id && !share.revokedAt &&
    Date.parse(share.preparedAt) <= now && Date.parse(share.expiresAt) > now;
}

export function useBuyerShareActivity(profileId: string, enabled: boolean) {
  const [listing, setListing] = useState<ShareListing>({ state: "pending", shares: [] });
  const request = useRef<AbortController | null>(null);

  const refresh = useCallback(async () => {
    if (!enabled) return;
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    try {
      const response = await fetch("/api/shares", {
        headers: { "X-Owner-Profile": profileId }, signal: controller.signal, cache: "no-store",
      });
      if (!response.ok) throw Error();
      const shares: ShareEvent[] = await response.json();
      if (!Array.isArray(shares)) throw Error();
      if (!controller.signal.aborted) setListing({ state: "loaded", shares });
    } catch {
      if (!controller.signal.aborted) setListing(previous => ({ ...previous, state: "unavailable" }));
    }
  }, [enabled, profileId]);

  useEffect(() => {
    if (!enabled) setListing({ state: "pending", shares: [] });
    else void refresh();
    return () => request.current?.abort();
  }, [enabled, refresh]);

  useEffect(() => {
    const expiry = Math.min(...listing.shares.filter(hasActiveShare).map(share => Date.parse(share.expiresAt)));
    if (!Number.isFinite(expiry)) return;
    const timer = window.setTimeout(() => setListing(previous => ({ ...previous })),
      Math.min(Math.max(expiry - Date.now(), 0) + 1, 2_147_483_647));
    return () => window.clearTimeout(timer);
  }, [listing]);

  return { ...listing, state: enabled ? listing.state : "unsupported" as const, refresh };
}

export function BuyerShares({ workspace, profileId, activity, inline = false }: {
  workspace: Workspace;
  profileId: string;
  activity: ReturnType<typeof useBuyerShareActivity>;
  inline?: boolean;
}) {
  const [selection, select] = useState("collection:" + fullCatalog);
  const [days, setDays] = useState(7);
  const [prepared, setPrepared] = useState<{ id: string; url: string; content: string; days: number; expiresAt: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  const [notice, setNotice] = useState("");
  const linkField = useRef<HTMLInputElement>(null);
  const { shares, refresh } = activity;
  const groups = [fullCatalog, ...workspace.collections];
  const readyFamilies = workspace.families.filter(family => family.variants.some(variant => variant.ready));
  const readyVariants = new Set(readyFamilies.flatMap(family =>
    family.variants.filter(variant => variant.ready).map(variant => variant.id)));
  const quotes = (workspace.quoteSnapshots ?? []).filter(quote => quoteRecipientAllowed(workspace, quote));
  const options = [
    ...groups.map(group => ({
      value: "collection:" + group,
      issue: readyFamilies.some(family => group === fullCatalog || family.collections.includes(group))
        ? "" : labels.shares.collectionNeedsReadySize,
    })),
    ...quotes.map(quote => ({
      value: "quote:" + quote.id,
      issue: quote.lines.every(line => readyVariants.has(line.variantId))
        ? "" : labels.shares.quoteNeedsReadySizes,
    })),
  ];
  const content = options.find(option => option.value === selection) ?? options[0];
  const isQuote = content.value.startsWith("quote:");

  const currentLink = prepared && prepared.content === content.value && prepared.days === days &&
    Date.parse(prepared.expiresAt) > Date.now() ? prepared : null;

  async function action(args: object) {
    if (busy) return;
    setBusy(true); setIssue(""); setNotice("");
    try {
      const headers = { "X-Owner-Profile": profileId, "Content-Type": "application/json" };
      const response = await fetch("/api/shares", { method: "POST", headers, body: JSON.stringify(args) });
      const value = await response.json();
      if (!response.ok) throw Error(value.error || labels.shares.updateFailed);
      if (value.token) {
        setPrepared({ id: value.id, content: content.value, days, expiresAt: value.expiresAt, url: `${location.origin}/share#${value.token}` });
        setNotice(labels.shares.prepared);
      } else if (value.revokedAt) {
        if (value.id === prepared?.id) setPrepared(null);
        setNotice(labels.shares.revoked);
      } else setNotice(labels.shares.markedSent);
      await refresh();
    } catch (error) { setIssue((error as Error).message); }
    finally { setBusy(false); }
  }

  return <section className="fields buyer-shares">
    <form className="fields" onSubmit={event => {
      event.preventDefault();
      if (content.issue) return;
      const separator = content.value.indexOf(":");
      const value = content.value.slice(separator + 1);
      void action({ action: "prepare", days, ...(isQuote ? { quoteId: value } : { collection: value }) });
    }}>
      <div className="pair">
        <label>{labels.shares.content}<select value={content.value} onChange={event => { select(event.target.value); setNotice(""); }}>
          <optgroup label={labels.shares.collections}>{groups.map(group =>
            <option key={group} value={`collection:${group}`}>{group}</option>)}</optgroup>
          {quotes.length > 0 && <optgroup label={labels.shares.quotations}>{quotes.map(quote => <option key={quote.id} value={`quote:${quote.id}`}>
            {quote.customerName} · {new Date(quote.confirmedAt).toLocaleDateString()} · {money(quote.total)}
          </option>)}</optgroup>}
        </select></label>
        <label>{labels.shares.expires}<select value={days} onChange={event => { setDays(Number(event.target.value)); setNotice(""); }}>
          {[1, 3, 7, 30].map(day => <option key={day} value={day}>{day} {day === 1 ? labels.shares.day : labels.shares.days}</option>)}
        </select></label>
      </div>
      <p className="muted">{isQuote
        ? labels.shares.quoteAccess
        : labels.shares.collectionAccess}</p>
      {content.issue && <p role="status">{content.issue}</p>}
      <button type="submit" className={currentLink ? "secondary" : "primary"} disabled={busy || !!content.issue}>{labels.shares.prepare}</button>
    </form>
    {currentLink && <div className="fields prepared-link">
      <label>{labels.shares.buyerLink}<input ref={linkField} value={currentLink.url} readOnly onFocus={event => event.target.select()} /></label>
      <button type="button" className="primary" disabled={busy} onClick={async () => {
        setIssue("");
        setNotice("");
        try {
          await navigator.clipboard.writeText(currentLink.url);
          setNotice(labels.shares.copied);
        } catch {
          linkField.current?.focus();
          linkField.current?.select();
          setNotice(labels.shares.manualCopy);
        }
      }}>{labels.shares.copy}</button>
    </div>}
    {issue && <p role="alert">{issue}</p>}
    {notice && <p role="status">{notice}</p>}
    <section aria-label={labels.shares.activity} className="fields link-activity">
      <h2 id={inline ? "send-link-activity" : undefined} tabIndex={inline ? -1 : undefined}>{labels.shares.activity}</h2>
      {activity.state === "loaded" && !shares.length && <p className="muted">{labels.shares.empty}</p>}
      {activity.state === "pending" && <p role="status">{labels.shares.checking}</p>}
      {activity.state === "unavailable" && <p role="status">{labels.shares.unavailable}.{" "}
        <button type="button" className="link" onClick={() => void refresh()}>{labels.shares.retry}</button>
      </p>}
      {shares.map(share => <article className="panel" key={share.id}>
        <h3>{share.title}</h3>
        <p>{labels.shares.preparedAt} {when(share.preparedAt)} · {labels.shares.expiresAt} {when(share.expiresAt)}</p>
        <p>{share.sentAt ? `${labels.shares.sentAt} ${when(share.sentAt)}` : labels.shares.awaitingSend} · {share.openedAt ? `${labels.shares.openedAt} ${when(share.openedAt)}` : labels.shares.awaitingOpen}</p>
        {share.revokedAt ? <p>{labels.shares.revokedAt} {when(share.revokedAt)}</p> : <div className="top-actions">
          {!share.sentAt && new Date(share.expiresAt).getTime() > Date.now() &&
            <button className="secondary" disabled={busy} onClick={() => void action({ action: "sent", id: share.id })}>{labels.shares.markSent}</button>}
          <button className="secondary" disabled={busy} onClick={async () => {
            if (await confirmAction(labels.shares.confirmRevoke)) await action({ action: "revoke", id: share.id });
          }}>{labels.shares.revoke}</button>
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
