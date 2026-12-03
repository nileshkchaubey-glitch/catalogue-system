import { labels } from "./labels";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { fullCatalog, money } from "./model";
import type { Workspace } from "./model";
import { quoteRecipientAllowed } from "../shared/quote-pricing.mjs";
import { confirmAction } from "./confirm";
import { prepareBuyerPhotos } from "./buyer-share-photos";
import { buyerPhotoPrefix, maxBuyerPhotoChars, maxBuyerPhotos, sanitizeBuyerJpeg } from "../shared/buyer-photos.mjs";

type ShareEvent = { id: string; title: string; preparedAt: string; expiresAt: string;
  sentAt: string | null; openedAt: string | null; revokedAt: string | null };
type SharePayload = { businessName: string; title: string; date?: string; total?: string;
  photos?: string[];
  items: { name: string; category?: string; brand?: string; variant: string; unit: string;
    quantity?: string; rate?: string; subtotal?: string; photoIndex?: number }[] };

type ShareListing = { state: "pending" | "loaded" | "unavailable"; shares: ShareEvent[] };
type ActivityFilter = "all" | "active" | "expired" | "revoked";
const activityFilters: { value: ActivityFilter; label: string }[] = [
  { value: "all", label: "All links" }, { value: "active", label: "Active" },
  { value: "expired", label: "Expired" }, { value: "revoked", label: "Revoked" },
];

type PreparedLink = { id: string; url: string; content: string; days: number; expiresAt: string; photos: boolean };

function wasPrepared(share: ShareEvent) {
  return !!share.id && Date.parse(share.preparedAt) <= Date.now();
}

function hasActiveShare(share: ShareEvent) {
  return wasPrepared(share) && !share.revokedAt && Date.parse(share.expiresAt) > Date.now();
}

// App is keyed by owner profile, so evidence and one-time URLs live only in that owner's session.
export function useBuyerShareActivity(profileId: string, enabled: boolean, visible: boolean) {
  const [listing, setListing] = useState<ShareListing>({ state: "pending", shares: [] });
  const [hasPrepared, rememberPreparation] = useState(false);
  const [prepared, setPrepared] = useState<PreparedLink | null>(null);
  const request = useRef<{
    controller: AbortController;
    result: Promise<ShareEvent[] | null>;
  } | null>(null);

  const refresh = useCallback((fresh = false): Promise<ShareEvent[] | null> => {
    if (!enabled) return Promise.resolve(null);
    if (request.current && !fresh) return request.current.result;
    request.current?.controller.abort();
    const controller = new AbortController();
    const result = (async () => {
      try {
        const response = await fetch("/api/shares", {
          headers: { "X-Owner-Profile": profileId }, signal: controller.signal, cache: "no-store",
        });
        if (!response.ok) throw Error();
        const shares: ShareEvent[] = await response.json();
        if (!Array.isArray(shares)) throw Error();
        if (controller.signal.aborted) return null;
        setListing({ state: "loaded", shares });
        if (shares.some(wasPrepared)) rememberPreparation(true);
        return shares;
      } catch {
        if (!controller.signal.aborted) setListing(previous => ({ ...previous, state: "unavailable" }));
        return null;
      } finally {
        if (request.current?.controller === controller) request.current = null;
      }
    })();
    request.current = { controller, result };
    return result;
  }, [enabled, profileId]);

  useEffect(() => {
    if (enabled) void refresh();
    return () => {
      request.current?.controller.abort();
      request.current = null;
    };
  }, [enabled, refresh]);

  useEffect(() => {
    if (!enabled) return;
    const check = () => { void refresh(); };
    const checkVisible = () => { if (!document.hidden) check(); };
    // A focus event is a new freshness boundary: an earlier in-flight read
    // may have started before the owner changed the link on another device.
    const checkFresh = () => { void refresh(true); };
    const freshVisible = () => { if (!document.hidden) checkFresh(); };
    if (visible) check();
    window.addEventListener("focus", checkFresh);
    document.addEventListener("visibilitychange", freshVisible);
    const timer = visible ? window.setInterval(checkVisible, 20_000) : undefined;
    return () => {
      window.removeEventListener("focus", checkFresh);
      document.removeEventListener("visibilitychange", freshVisible);
      window.clearInterval(timer);
    };
  }, [enabled, visible, refresh]);

  useEffect(() => {
    const expiry = Math.min(...listing.shares.filter(hasActiveShare).map(share => Date.parse(share.expiresAt)));
    if (!Number.isFinite(expiry)) return;
    const timer = window.setTimeout(() => setListing(previous => ({ ...previous })),
      Math.min(Math.max(expiry - Date.now(), 0) + 1, 2_147_483_647));
    return () => window.clearTimeout(timer);
  }, [listing]);

  return {
    ...listing, state: enabled ? listing.state : "unsupported" as const, refresh,
    hasPrepared, rememberPreparation, prepared, setPrepared,
  };
}

export function BuyerShares({ workspace, profileId, activity, inline = false, initialCollection }: {
  workspace: Workspace;
  profileId: string;
  activity: ReturnType<typeof useBuyerShareActivity>;
  inline?: boolean;
  initialCollection?: string;
}) {
  const { shares, refresh, prepared, setPrepared, rememberPreparation } = activity;
  const [selection, select] = useState(() => initialCollection ? "collection:"+initialCollection : prepared?.content ?? "collection:" + fullCatalog);
  const [days, setDays] = useState(() => prepared?.days ?? 7);
  const [includePhotos, setIncludePhotos] = useState(false);
  const [preparingPhotos, setPreparingPhotos] = useState(false);
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  const [notice, setNotice] = useState("");
  const [activityFilter, setActivityFilter] = useState<ActivityFilter>("all");
  const [activitySearch, setActivitySearch] = useState("");
  const linkField = useRef<HTMLInputElement>(null);
  const copyButton = useRef<HTMLButtonElement>(null);
  const prepareButton = useRef<HTMLButtonElement>(null);
  const nextFocus = useRef<"copy" | "prepare" | "activity" | null>(null);
  const activityHeading = useRef<HTMLHeadingElement>(null);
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
  const withPhotos = includePhotos && !isQuote;
  const filteredShares = shares.filter(share => {
    if (!share.title.toLowerCase().includes(activitySearch.trim().toLowerCase())) return false;
    switch (activityFilter) {
      case "active": return hasActiveShare(share);
      case "expired": return !share.revokedAt && Date.parse(share.expiresAt) <= Date.now();
      case "revoked": return !!share.revokedAt;
      default: return true;
    }
  });

  const canCopy = (link: PreparedLink, history: ShareEvent[]) =>
    Date.parse(link.expiresAt) > Date.now() && history.some(share => share.id === link.id && hasActiveShare(share));
  const matchingLink = prepared && prepared.content === content.value && prepared.days === days &&
    prepared.photos === withPhotos ? prepared : null;
  const currentLink = matchingLink && !content.issue && activity.state === "loaded" &&
    canCopy(matchingLink, shares) ? matchingLink : null;

  useLayoutEffect(() => {
    if (busy || !nextFocus.current) return;
    const target = nextFocus.current;
    nextFocus.current = null;
    const button = target === "copy" && currentLink ? copyButton : prepareButton;
    (target === "activity" ? activityHeading : button).current?.focus();
  }, [busy, currentLink]);

  function changePhotoMode(enabled: boolean) {
    setIncludePhotos(enabled);
    setPrepared(previous => previous?.content === content.value ? null : previous);
    setNotice(""); setIssue("");
  }

  async function action(args: object, photoCollection?: string) {
    if (busy) return;
    const fromActivity = !!document.activeElement?.closest(".link-activity");
    setBusy(true); setIssue(""); setNotice("");
    try {
      let body = args;
      if (photoCollection !== undefined) {
        setPreparingPhotos(true);
        const photos = await prepareBuyerPhotos(workspace, photoCollection, profileId);
        body = { ...args, photos };
      }
      const headers = { "X-Owner-Profile": profileId, "Content-Type": "application/json" };
      const response = await fetch("/api/shares", { method: "POST", headers, body: JSON.stringify(body) });
      const value = await response.json();
      if (!response.ok) throw Error(value.error || labels.shares.updateFailed);
      if (value.token) {
        setPrepared({ id: value.id, content: content.value, days, expiresAt: value.expiresAt,
          url: `${location.origin}/share#${value.token}`, photos: photoCollection !== undefined });
        rememberPreparation(true);
        setNotice(labels.shares.prepared);
        nextFocus.current = "copy";
      } else {
        if (value.revokedAt) {
          setPrepared(previous => previous?.id === value.id ? null : previous);
          setNotice(labels.shares.revoked);
        } else setNotice(labels.shares.markedSent);
        if (fromActivity) nextFocus.current = "activity";
      }
      await refresh(true);
    } catch (error) { setIssue((error as Error).message); }
    finally { setPreparingPhotos(false); setBusy(false); }
  }

  async function copyLink(link: PreparedLink) {
    if (busy) return;
    setBusy(true);
    setIssue("");
    setNotice("");
    try {
      const history = await refresh(true);
      if (!history || !canCopy(link, history)) {
        setIssue(history ? labels.shares.linkInactive : labels.shares.copyUnavailable);
        nextFocus.current = "prepare";
        return;
      }
      try {
        await navigator.clipboard.writeText(link.url);
        setNotice(labels.shares.copied);
        nextFocus.current = "copy";
      } catch {
        linkField.current?.focus();
        linkField.current?.select();
        setNotice(labels.shares.manualCopy);
      }
    } finally { setBusy(false); }
  }

  return <section className="fields buyer-shares">
    <div className="share-workflow">
      <form className="fields" aria-label={labels.shares.prepare} onSubmit={event => {
        event.preventDefault();
        if (content.issue) return;
        const separator = content.value.indexOf(":");
        const value = content.value.slice(separator + 1);
        void action({ action: "prepare", days, ...(isQuote ? { quoteId: value } : { collection: value }) },
          withPhotos ? value : undefined);
      }}>
        <div className="pair">
          <label>{labels.shares.content}<select disabled={busy} value={content.value} onChange={event => {
            if (withPhotos) changePhotoMode(false);
            select(event.target.value); setNotice(""); setIssue("");
          }}>
            <optgroup label={labels.shares.collections}>{groups.map(group =>
              <option key={group} value={`collection:${group}`}>{group}</option>)}</optgroup>
            {quotes.length > 0 && <optgroup label={labels.shares.quotations}>{quotes.map(quote => <option key={quote.id} value={`quote:${quote.id}`}>
              {quote.customerName} · {new Date(quote.confirmedAt).toLocaleDateString()} · {money(quote.total)}
            </option>)}</optgroup>}
          </select></label>
          <label>{labels.shares.expires}<select disabled={busy} value={days} onChange={event => {
            setDays(Number(event.target.value)); setNotice(""); setIssue("");
          }}>
            {[1, 3, 7, 30].map(day => <option key={day} value={day}>{day} {day === 1 ? labels.shares.day : labels.shares.days}</option>)}
          </select></label>
        </div>
        <p className="muted">{isQuote
          ? labels.shares.quoteAccess
          : labels.shares.collectionAccess}</p>
        {!isQuote && <>
          <label className="check share-photo-option">
            <input type="checkbox" checked={withPhotos} disabled={busy} onChange={event => changePhotoMode(event.target.checked)} />
            Include product photos
          </label>
          {withPhotos && <p className="muted">Every verified size needs a saved product photo. Up to {maxBuyerPhotos} unique
            thumbnails and {maxBuyerPhotoChars.toLocaleString("en-IN")} encoded characters fit in a link.
            Copies buyers receive or save cannot be recalled.</p>}
        </>}
        {content.issue && <p role="status" className="status-message" data-tone="missing">{content.issue}</p>}
        <button ref={prepareButton} type="submit" className={currentLink ? "secondary" : "primary"} disabled={busy || !!content.issue}>
          {currentLink ? labels.shares.prepareAnother : labels.shares.prepare}
        </button>
      </form>
      {currentLink && <div className="fields prepared-link">
        <label>{labels.shares.buyerLink}<input ref={linkField} value={currentLink.url} readOnly onFocus={event => event.target.select()} /></label>
        <div className="prepared-link-actions">
          <button ref={copyButton} type="button" className="primary" disabled={busy} onClick={() => void copyLink(currentLink)}>{labels.shares.copy}</button>
          {!busy && <a className="secondary" href={currentLink.url} target="_blank" rel="noopener noreferrer">Preview buyer link</a>}
          {!isQuote && !busy && <a className="secondary share-whatsapp" href={"https://wa.me/?text="+encodeURIComponent("View the catalogue: "+currentLink.url)} target="_blank" rel="noopener noreferrer">Share on WhatsApp</a>}
        </div>
        {!isQuote && <p className="muted">Choose the recipient in WhatsApp and send the link yourself.</p>}
      </div>}
      {matchingLink && !currentLink && !content.issue && !busy && !issue &&
        <p className="muted">{activity.state === "loaded" ? labels.shares.linkInactive : labels.shares.copyUnavailable}</p>}
      {issue && <p role="alert">{issue}</p>}
      {preparingPhotos && <p role="status">Preparing product photos…</p>}
      {notice && (currentLink || notice === labels.shares.revoked || notice === labels.shares.markedSent) &&
        <p role="status">{notice}</p>}
    </div>
    <section aria-label={labels.shares.activity} className="fields link-activity">
      <header className="activity-header">
        <h2 ref={activityHeading} id={inline ? "send-link-activity" : undefined} tabIndex={-1}>{labels.shares.activity}</h2>
        <p className="muted">{labels.shares.historyLimit}</p>
      </header>
      {activity.state === "loaded" && !shares.length && <p className="muted">{labels.shares.empty}</p>}
      {!!shares.length && <>
        <label>Search link titles<input type="search" value={activitySearch} onChange={event => setActivitySearch(event.target.value)} /></label>
        <div role="group" className="top-actions" aria-label="Filter link activity">
          {activityFilters.map(({ value, label }) => <button key={value} type="button" className="secondary"
            aria-pressed={value === activityFilter} onClick={() => setActivityFilter(value)}>{label}</button>)}
        </div>
        <small role="status">{filteredShares.length ? `${filteredShares.length} of ${shares.length} links` : "No matching links."}</small>
      </>}
      {activity.state === "pending" && <p role="status">{labels.shares.checking}</p>}
      {activity.state === "unavailable" && <p role="status">{labels.shares.unavailable}.{" "}
        <button type="button" className="link" onClick={() => void refresh()}>{labels.shares.retry}</button>
      </p>}
      {filteredShares.map(share => {
        const active = activity.state === "loaded" && hasActiveShare(share);
        const status = share.revokedAt ? labels.shares.revokedAt :
          Date.parse(share.expiresAt) <= Date.now() ? labels.shares.expired :
          active ? labels.shares.active : labels.shares.unverified;
        return <article className="panel" key={share.id}>
          <div className="activity-title">
            <h3>{share.title}</h3>
            <span className="readiness" data-ready={active} data-tone={active?"success":share.revokedAt||Date.parse(share.expiresAt)<=Date.now()?"missing":"pending"}>{status}</span>
          </div>
          <p>{labels.shares.preparedAt} {when(share.preparedAt)} · {labels.shares.expiresAt} {when(share.expiresAt)}</p>
          <p>{share.sentAt ? `${labels.shares.sentAt} ${when(share.sentAt)}` : labels.shares.awaitingSend} · {share.openedAt ? `${labels.shares.openedAt} ${when(share.openedAt)}` : labels.shares.awaitingOpen}</p>
          {share.revokedAt ? <p>{labels.shares.revokedAt} {when(share.revokedAt)}</p> : hasActiveShare(share) && <div className="top-actions">
            {!share.sentAt &&
              <button className="secondary" disabled={busy || activity.state !== "loaded"} onClick={() => void action({ action: "sent", id: share.id })}>{labels.shares.markSent}</button>}
            <button className="secondary" data-tone="danger" disabled={busy || activity.state !== "loaded"} onClick={async () => {
              if (await confirmAction(labels.shares.confirmRevoke)) await action({ action: "revoke", id: share.id });
            }}>{labels.shares.revoke}</button>
          </div>}
        </article>;
      })}
    </section>
  </section>;
}

const when = (time: string) => new Date(time).toLocaleString();

function validSharedPhotos(photos: unknown) {
  if (photos === undefined) return true;
  if (!Array.isArray(photos) || photos.length > maxBuyerPhotos) return false;
  let total = 0;
  return photos.every(uri => {
    if (typeof uri !== "string" || !uri.startsWith(buyerPhotoPrefix)) return false;
    total += uri.length;
    if (total > maxBuyerPhotoChars) return false;
    const jpeg = uri.slice(buyerPhotoPrefix.length);
    return sanitizeBuyerJpeg(jpeg) === jpeg;
  });
}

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
      const value: SharePayload = await response.json();
      if (!validSharedPhotos(value.photos)) throw Error("This link contains invalid product photos.");
      setSnapshot(value); setState("");
    } catch (error) { setState((error as Error).message || "This link is unavailable."); }
  }
  return <main className="shared-catalogue">
    {snapshot ? <>
      <header className="shared-hero">
        <div className="shared-identity">
          <p className="shared-business">{snapshot.businessName}</p>
          <h1>{snapshot.title}</h1>
          {snapshot.date ? <p>{new Date(snapshot.date).toLocaleDateString()}</p> :
            <p className="shared-count">{snapshot.items.length} verified product {snapshot.items.length===1?"size":"sizes"}</p>}
        </div>
        <button className="secondary shared-print" onClick={() => window.print()}>Print or save PDF</button>
      </header>
      <ul className="shared-items" data-photos={!!snapshot.photos?.length}>{snapshot.items.map((item, index) => {
        const photo = typeof item.photoIndex === "number" && Number.isInteger(item.photoIndex) &&
          item.photoIndex >= 0 ? snapshot.photos?.[item.photoIndex] : undefined;
        return <li key={index}>
          {photo && <img src={photo} alt="" />}
          <strong>{item.name}</strong>
          <p>{[item.category, item.brand, item.variant, item.unit].filter(Boolean).join(" · ")}</p>
          {item.rate && <p>{item.quantity} × {money(item.rate)} · {money(item.subtotal ?? "")}</p>}
        </li>;
      })}</ul>
      {snapshot.total && <p><strong>Total {money(snapshot.total)}</strong></p>}
    </> : <><h1>Buyer catalogue</h1>
      {/^[a-f0-9]{64}$/.test(token) ? <button className="primary" disabled={state === "Opening…"} onClick={() => void open()}>Open catalogue or quotation</button>
        : <p>This link is unavailable.</p>}
      {state && <p role="status">{state}</p>}
    </>}
  </main>;
}
