import { labels } from "./labels";
import { Eye, Link2, Info } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { fullCatalog, money } from "./model";
import type { Family, Workspace } from "./model";
import { customerCatalogueProjection, buyerProjection, collectionEligibility, testHandoffDestination, testCatalogueContact, testCatalogueMessage, testCataloguePayload } from "../shared/buyer-projection.mjs";
import type { SharePayload } from "../shared/buyer-projection.mjs";
import { isCustomerArchived } from "../shared/customer-archive.mjs";
import { quoteRecipientAllowed } from "../shared/quote-pricing.mjs";
import { confirmAction } from "./confirm";
import { prepareBuyerPhotos } from "./buyer-share-photos";
import { buyerPhotoPrefix, maxBuyerPhotoChars, maxBuyerPhotos, sanitizeBuyerJpeg } from "../shared/buyer-photos.mjs";
import { DesignatedTestHandoff } from "./test-catalogue-handoff";
import { isTestName, useTestTools } from "./test-tools";
import { BuyerCatalogue } from "./features/sharing/BuyerCatalogue";
import { LinkQr } from "./features/sharing/LinkQr";

type ShareEvent = { id: string; title: string; preparedAt: string; expiresAt: string; customerId?: string | null; sourceKind?: "collection" | "customer" | "quotation" | null; itemCount?: number | null;
  sentAt: string | null; openedAt: string | null; revokedAt: string | null };
type ShareListing = { state: "pending" | "loaded" | "unavailable"; shares: ShareEvent[] };
type ActivityFilter = "all" | "active" | "expired" | "revoked";
const activityFilters: { value: ActivityFilter; label: string }[] = [
  { value: "all", label: "All links" }, { value: "active", label: "Active" },
  { value: "expired", label: "Expired" }, { value: "revoked", label: "Revoked" },
];

type PreparedLink = { id: string; url: string; revision: string; content: string; days: number; expiresAt: string; photos: boolean; rates?: boolean };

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
  const [whatsappHandoffs, setWhatsAppHandoffs] = useState<Record<string, string>>({});
  function recordWhatsAppHandoff(id: string) {
    setWhatsAppHandoffs(previous => ({ ...previous, [id]: new Date().toISOString() }));
  }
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
    hasPrepared, rememberPreparation, prepared, setPrepared, whatsappHandoffs, recordWhatsAppHandoff,
  };
}

export function BuyerShares({ workspace, revision, businessName, profileId, activity, inline = false, initialCollection, initialCustomer, edit, openList, saveContact }: {
  revision: string;
  businessName: string;
  edit?: (family: Family, variantId: string) => void;
  openList?: (issue: "draft" | "missing-photo" | "review", collection: string) => void;
  saveContact?: (contact: { whatsapp?: string; city?: string }) => Promise<void>;
  workspace: Workspace;
  profileId: string;
  activity: ReturnType<typeof useBuyerShareActivity>;
  inline?: boolean;
  initialCollection?: string;
  initialCustomer?: string;
}) {
  const { shares, refresh, prepared, setPrepared, rememberPreparation, whatsappHandoffs, recordWhatsAppHandoff } = activity;
  const [selection, select] = useState(() => initialCustomer ? "customer:"+initialCustomer : initialCollection ? "collection:"+initialCollection : prepared?.content ?? "collection:" + fullCatalog);
  const [days, setDays] = useState(() => prepared?.days ?? 7);
  const [includePhotos, setIncludePhotos] = useState(true);
  const [includeRates, setIncludeRates] = useState(false);
  const showTestTools = useTestTools();
  const [preparingPhotos, setPreparingPhotos] = useState(false);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<{ revision: string; selection: string; withPhotos: boolean; withRates: boolean;
    payload: SharePayload; photos?: Record<string, string> }>();
  const [reviewPage, setReviewPage] = useState(0);
  const [issue, setIssue] = useState("");
  const [notice, setNotice] = useState("");
  const [activityFilter, setActivityFilter] = useState<ActivityFilter>("all");
  const [activitySearch, setActivitySearch] = useState("");
  const [historyCustomer, setHistoryCustomer] = useState(initialCustomer ?? "");
  const [customerListing, setCustomerListing] = useState<(ShareListing & { customerId: string }) | null>(null);
  const [historyRetry, setHistoryRetry] = useState(0);
  useEffect(() => {
    if (!historyCustomer) return;
    const controller = new AbortController();
    const customerId = historyCustomer;
    setCustomerListing({ customerId, state: "pending", shares: [] });
    void (async () => {
      try {
        const response = await fetch("/api/shares?customerId=" + encodeURIComponent(customerId), {
          headers: { "X-Owner-Profile": profileId }, signal: controller.signal, cache: "no-store",
        });
        if (!response.ok) throw Error();
        const items: ShareEvent[] = await response.json();
        if (!Array.isArray(items) || items.some(item => item.customerId !== customerId)) throw Error();
        if (!controller.signal.aborted) setCustomerListing({ customerId, state: "loaded", shares: items });
      } catch {
        if (!controller.signal.aborted) setCustomerListing({ customerId, state: "unavailable", shares: [] });
      }
    })();
    return () => controller.abort();
  }, [historyCustomer, profileId, shares, historyRetry]);
  const history: ShareListing = historyCustomer
    ? customerListing?.customerId === historyCustomer ? customerListing : { state: "pending", shares: [] }
    : { state: activity.state === "unsupported" ? "unavailable" : activity.state, shares };
  const historyCustomers = new Map(workspace.customers.map(c => [c.id, c.name]));
  const linkField = useRef<HTMLInputElement>(null);
  const copyButton = useRef<HTMLButtonElement>(null);
  const prepareButton = useRef<HTMLButtonElement>(null);
  const nextFocus = useRef<"copy" | "prepare" | "activity" | null>(null);
  const activityHeading = useRef<HTMLHeadingElement>(null);
  const groups = [fullCatalog, ...workspace.collections.filter(group => showTestTools || !isTestName(group))];
  const readyFamilies = workspace.families.filter(family => family.variants.some(variant => variant.ready));
  const readyVariants = new Set(readyFamilies.flatMap(family =>
    family.variants.filter(variant => variant.ready).map(variant => variant.id)));
  const quotes = (workspace.quoteSnapshots ?? []).filter(quote => quoteRecipientAllowed(workspace, quote) && (showTestTools || !isTestName(quote.customerName)));
  const buyingCustomers = workspace.customers.filter(c => !isCustomerArchived(c) && !!c.buyingVariantIds?.length);
  const options = [
    ...buyingCustomers.map(c => ({
      value: "customer:" + c.id,
      issue: !c.consent ? "Record current WhatsApp consent before preparing." :
        c.buyingVariantIds?.some(id => readyVariants.has(id)) ? "" : "Verify at least one saved variant before preparing.",
    })),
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
  const content = options.find(option => option.value === selection) ??
    (selection.startsWith("customer:") ? { value: selection, issue: "This customer buying list is unavailable." } :
      options.find(option => option.value === "collection:" + fullCatalog)!);
  const isQuote = content.value.startsWith("quote:");
  const isCustomerList = content.value.startsWith("customer:");
  const withPhotos = includePhotos && !isQuote && !isCustomerList;
  const withRates = includeRates && !isQuote && !isCustomerList;
  const selectionId = content.value.slice(content.value.indexOf(":") + 1);
  const recipient = isCustomerList ? buyingCustomers.find(c => c.id === selectionId) : undefined;
  const targetRecipient = isQuote ? workspace.customers.find(c => c.id === quotes.find(q => q.id === selectionId)?.customerId) : recipient;
  const savedCount = recipient?.buyingVariantIds?.length ?? 0;
  const eligibleCount = recipient?.buyingVariantIds?.filter(id => readyVariants.has(id)).length ?? 0;
  const eligibility = useMemo(() => isQuote || isCustomerList ? null : collectionEligibility(workspace, selectionId), [workspace, isQuote, isCustomerList, selectionId]);
  const viewed = preview?.revision === revision && preview.selection === content.value && preview.withPhotos === withPhotos && preview.withRates === withRates ? preview : undefined;
  const reviewPageSize = 15;
  const reviewPageIndex = Math.min(reviewPage, Math.max(0, Math.ceil((eligibility?.review.length ?? 0) / reviewPageSize) - 1));
  const filteredShares = history.shares.filter(share => {
    if (!(share.title + " " + (historyCustomers.get(share.customerId ?? "") ?? "")).toLowerCase().includes(activitySearch.trim().toLowerCase())) return false;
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
    prepared.photos === withPhotos && !!prepared.rates === withRates && prepared.revision === revision ? prepared : null;
  const currentLink = matchingLink && !content.issue && activity.state === "loaded" &&
    canCopy(matchingLink, shares) ? matchingLink : null;
  const eligibleLink = useRef<PreparedLink | null>(null);
  const [dialingFormat, setDialingFormat] = useState("");
  const [callingCode, setCallingCode] = useState("");
  const [confirmedNumber, setConfirmedNumber] = useState("");
  const dialing = dialingFormat === "india-local" ? dialingFormat : callingCode;
  const destination = targetRecipient?.consent === true && !isCustomerArchived(targetRecipient)
    ? testHandoffDestination(targetRecipient.phone, dialing) : null;
  const recipientReview = currentLink && targetRecipient && destination
    ? JSON.stringify([currentLink.id, revision, targetRecipient.id, targetRecipient.phone, destination, dialing]) : "";
  const handoffReview = useRef("");
  const handoffTab = useRef<Window | null>(null);
  useLayoutEffect(() => {
    handoffReview.current = recipientReview;
    return () => {
      handoffReview.current = "";
      handoffTab.current?.close();
      handoffTab.current = null;
    };
  }, [recipientReview]);
  async function openCustomerWhatsApp() {
    const link = currentLink;
    const customer = targetRecipient;
    if (busy || !link || !customer || !destination || !recipientReview ||
        confirmedNumber !== recipientReview || handoffTab.current) return;
    const tab = window.open("", "_blank");
    if (!tab) { setIssue("Allow a new tab to open WhatsApp."); return; }
    tab.opener = null;
    handoffTab.current = tab;
    setBusy(true); setIssue(""); setNotice("");
    let launched = false;
    try {
      const response = await fetch("/api/shares", { method: "POST", cache: "no-store",
        headers: { "X-Owner-Profile": profileId, "Content-Type": "application/json" },
        body: JSON.stringify({ action: "handoff", id: link.id, token: new URL(link.url).hash.slice(1),
          expectedRevision: revision, customerId: customer.id, dialing, destination,
          sourceKind: isQuote ? "quotation" : "customer" }) });
      const value = await response.json();
      if (!response.ok) throw Error(value.error || "This link is unavailable.");
      const expected = "https://wa.me/" + destination + "?text=" +
        encodeURIComponent((isQuote ? "View your quotation: " : "View your selected catalogue: ") + link.url);
      if (handoffReview.current !== recipientReview || handoffTab.current !== tab || tab.closed ||
          Date.parse(link.expiresAt) <= Date.now() || value.url !== expected)
        throw Error("Review the current customer and link again.");
      tab.location.replace(expected);
      launched = true;
      recordWhatsAppHandoff(link.id);
    } catch (error) {
      setIssue((error as Error).message);
      void refresh(true);
    } finally {
      if (handoffTab.current === tab) handoffTab.current = null;
      if (!launched) tab.close();
      setBusy(false);
    }
  }
  useLayoutEffect(() => {
    eligibleLink.current = !content.issue ? matchingLink : null;
    return () => { eligibleLink.current = null; };
  }, [matchingLink, content.issue]);

  useLayoutEffect(() => {
    if (busy || !nextFocus.current) return;
    const target = nextFocus.current;
    nextFocus.current = null;
    const button = target === "copy" && currentLink ? copyButton : prepareButton;
    (target === "activity" ? activityHeading : button).current?.focus();
  }, [busy, currentLink]);

  function changePhotoMode(enabled: boolean) {
    setIncludePhotos(enabled);
    setPreview(undefined);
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
        const photos = viewed?.photos ?? await prepareBuyerPhotos(workspace, photoCollection, profileId);
        body = { ...args, photos };
      }
      const headers = { "X-Owner-Profile": profileId, "Content-Type": "application/json" };
      const response = await fetch("/api/shares", { method: "POST", headers, body: JSON.stringify(body) });
      const value = await response.json();
      if (!response.ok) throw Error(value.error || labels.shares.updateFailed);
      if (value.token) {
        const scope = value.preparation;
        if (!scope || typeof scope.revision !== "string" || !scope.revision ||
            typeof scope.content !== "string" || ![1, 3, 7, 30].includes(scope.days) || typeof scope.photos !== "boolean")
          throw Error("The prepared snapshot could not be verified. Check link activity and prepare a new link for the current view.");
        setPrepared({ id: value.id, content: scope.content, revision: scope.revision, days: scope.days,
          expiresAt: value.expiresAt, url: `${location.origin}/share#${value.token}`, photos: scope.photos, rates: scope.rates === true });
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

  async function previewBuyer() {
    if (busy || content.issue) return;
    setBusy(true); setIssue(""); setPreview(undefined);
    try {
      if (withPhotos) setPreparingPhotos(true);
      const photos = withPhotos ? await prepareBuyerPhotos(workspace, selectionId, profileId) : undefined;
      const { payload } = isCustomerList ? customerCatalogueProjection(workspace, businessName, selectionId) :
        buyerProjection(workspace, businessName, isQuote ? { quoteId: selectionId } : { collection: selectionId, photos, ...(withRates ? { rates: true } : {}) });
      if (new TextEncoder().encode(JSON.stringify(payload)).byteLength > 270_000)
        throw Error("Choose a smaller collection to preview this link.");
      setPreview({ revision, selection: content.value, withPhotos, withRates, payload, photos });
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
      if (eligibleLink.current !== link) {
        setIssue("The buyer view changed. Prepare a link for the current view.");
        nextFocus.current = "prepare";
        return;
      }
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

  return <section className="fields buyer-shares" data-working={busy}>
    <div className="share-workflow">
      <form className="fields" aria-label={labels.shares.prepare} onSubmit={event => {
        event.preventDefault();
        if (content.issue || (isCustomerList && !viewed)) return;
        if (isCustomerList) {
          if (!recipient) return;
          void (async () => {
            if (await confirmAction("Prepare a rate-free catalogue for " + recipient.name + " (number ending " +
                recipient.phone.slice(-4) + ") with " + eligibleCount + " Ready variants and " +
                (savedCount - eligibleCount) + " excluded?")) {
              await action({ action: "prepare", days, expectedRevision: revision, customerId: recipient.id });
            }
          })();
        } else void action({ action: "prepare", days, expectedRevision: revision,
          ...(isQuote ? { quoteId: selectionId } : { collection: selectionId, ...(withRates ? { rates: true } : {}) }) }, withPhotos ? selectionId : undefined);
      }}>
        <div className="pair">
          <label>{labels.shares.content}<select disabled={busy} value={content.value} onChange={event => {
            if (withPhotos) changePhotoMode(false);
            select(event.target.value); setPreview(undefined); setReviewPage(0); setNotice(""); setIssue("");
          }}>
            {isCustomerList && !recipient && <option value={content.value}>Unavailable customer buying list</option>}
            {buyingCustomers.length > 0 && <optgroup label="Customer buying lists">{buyingCustomers.map(c =>
              <option key={c.id} value={"customer:" + c.id}>{c.name} ({c.buyingVariantIds?.length} saved)</option>)}</optgroup>}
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
        <p className="muted share-access-note"><Info size={16} aria-hidden="true"/><span>{isCustomerList
          ? "No rates. Anyone with the active link can open it. The link does not verify identity."
          : isQuote ? labels.shares.quoteAccess : withRates ? "Selling rates included. Anyone with the link can see them until it expires or you revoke it." : labels.shares.collectionAccess}</span></p>
        {recipient && <div className="fields sizebox"><strong>{recipient.name} · number ending {recipient.phone.slice(-4)}</strong>
          <p>{eligibleCount} Ready variants · {savedCount - eligibleCount} excluded (Draft or unavailable)</p>
          <small>Preview the exact saved selection before preparing. Photos and rates are not included in this mode.</small></div>}
        {!isQuote && !isCustomerList && <>
          <div className="share-inclusions">
          <label className="check share-photo-option">
            <input type="checkbox" checked={withPhotos} disabled={busy} onChange={event => changePhotoMode(event.target.checked)} />
            Include photos
          </label>
          <label className="check share-rate-option">
            <input type="checkbox" checked={withRates} disabled={busy} onChange={event => { setIncludeRates(event.target.checked); setPreview(undefined); }} />
            Show approved selling rates
          </label>
          </div>
          {withRates && <p className="muted share-photo-note">Only Ready sizes with a selling rate show a price. Other sizes show "Ask for rate". Purchase cost and MRP stay private.</p>}
          {withPhotos && <p className="muted share-photo-note">Each Ready size needs a saved photo. Max {maxBuyerPhotos} photos. Buyers can keep copies after revocation.</p>}
        </>}
        {eligibility && <div className="fields share-selection-summary" aria-label="Selected collection eligibility">
          <strong className="share-collection-name">{selectionId}</strong>
          <p role="status" className="share-counts"><strong data-tone={eligibility.ready?"success":"missing"}>{eligibility.ready} Ready {eligibility.ready===1?"size":"sizes"}</strong><span>{eligibility.members} {eligibility.members===1?"product":"products"}</span></p>
          {!eligibility.members ? <p>{selectionId === fullCatalog ? "The catalogue is empty." : "No products in this collection. Add products in the builder."}</p> :
            eligibility.draft > 0 && <p className="share-draft-summary">
              <CountLink count={eligibility.draft} text={(eligibility.draft===1?" draft size":" draft sizes")+" not shared"} open={openList && (() => openList("draft", selectionId))}/>
              {eligibility.missingPhoto>0&&<> · <CountLink count={eligibility.missingPhoto} text={eligibility.missingPhoto===1?" size without photo":" sizes without photo"} open={openList && (() => openList("missing-photo", selectionId))}/></>}
              {eligibility.photoReview>0&&<> · <CountLink count={eligibility.photoReview} text={eligibility.photoReview===1?" size needs review":" sizes need review"} open={openList && (() => openList("review", selectionId))}/></>}
            </p>}
          {eligibility.draft > 0 && <details className="fold">
            <summary>Review drafts</summary>
            <ul>{eligibility.review.slice(reviewPageIndex * reviewPageSize, (reviewPageIndex + 1) * reviewPageSize)
              .map(({ family, variant, reason }) => <li key={variant.id}>
                {[family.name, variant.brand, variant.variant || variant.unit].filter(Boolean).join(" · ")} · {reason}
                {edit && <button type="button" className="secondary" onClick={() => edit(family, variant.id)}>Review size</button>}
              </li>)}</ul>
            {eligibility.review.length > reviewPageSize && <div className="top-actions">
              <button type="button" className="secondary" disabled={reviewPageIndex === 0} onClick={() => setReviewPage(reviewPageIndex - 1)}>Previous sizes</button>
              <button type="button" className="secondary" disabled={(reviewPageIndex + 1) * reviewPageSize >= eligibility.review.length}
                onClick={() => setReviewPage(reviewPageIndex + 1)}>Next sizes</button>
            </div>}
          </details>}
        </div>}
        {content.issue && <p role="status" className="status-message" data-tone="missing">{content.issue}</p>}
        <div className="top-actions share-actions">
          <button type="button" className="secondary" aria-label="Preview buyer view" disabled={busy || !!content.issue} onClick={() => void previewBuyer()}><Eye size={16} aria-hidden="true"/>Preview</button>
          <button ref={prepareButton} type="submit" className={currentLink ? "secondary" : "primary"} disabled={busy || !!content.issue || (isCustomerList && !viewed)}>
            <Link2 size={16} aria-hidden="true"/>{currentLink ? labels.shares.prepareAnother : labels.shares.prepare}
          </button>
        </div>
      </form>
      {viewed && <section className="fields" aria-label="Buyer preview">
        <p>{isQuote ? "Priced quotation preview" : withRates ? "Catalogue preview with approved selling rates" : withPhotos ? "Rate-free catalogue preview with thumbnails" : "Rate-free catalogue preview"}</p>
        <ShareView snapshot={viewed.payload} />
      </section>}
      {currentLink && <div className="fields prepared-link">
        <label>{labels.shares.buyerLink}<input ref={linkField} value={currentLink.url} readOnly onFocus={event => event.target.select()} /></label>
        <div className="prepared-link-actions">
          <button ref={copyButton} type="button" className="primary" disabled={busy} onClick={() => void copyLink(currentLink)}>{labels.shares.copy}</button>
          {!busy && <a className="secondary" href={currentLink.url} target="_blank" rel="noopener noreferrer">Preview buyer link</a>}
          {!isQuote && !isCustomerList && !busy && <a className="secondary share-whatsapp" href={"https://wa.me/?text="+encodeURIComponent("View the catalogue: "+currentLink.url)} target="_blank" rel="noopener noreferrer" onClick={event => {
            if (eligibleLink.current !== currentLink || !canCopy(currentLink, shares)) {
              event.preventDefault(); setIssue(labels.shares.linkInactive); return;
            }
            recordWhatsAppHandoff(currentLink.id);
          }}>Share on WhatsApp</a>}
        </div>
        {!isQuote && !isCustomerList && <p className="muted">Choose the recipient in WhatsApp and send the link yourself.</p>}
        {!isQuote && !isCustomerList && !busy && <LinkQr url={currentLink.url} title={selectionId} />}
        {targetRecipient && <section className="fields sizebox" aria-label="Customer WhatsApp handoff">
          <strong>Share with {targetRecipient.name}</strong>
          <label>Saved number format<select value={dialingFormat} disabled={busy} onChange={event => {
            setDialingFormat(event.target.value); setCallingCode(""); setConfirmedNumber("");
          }}>
            <option value="">Choose number format</option>
            <option value="india-local">India (+91), local mobile</option>
            <option value="international">Already includes country calling code</option>
          </select></label>
          {dialingFormat === "international" && <label>Country calling code<input inputMode="numeric" maxLength={3}
            disabled={busy} value={callingCode} onChange={event => { setCallingCode(event.target.value); setConfirmedNumber(""); }} /></label>}
          {dialingFormat && !destination && <p>Check the number format, calling code and consent.</p>}
          {destination && <label className="check"><input type="checkbox" disabled={busy}
            checked={confirmedNumber === recipientReview} onChange={event => setConfirmedNumber(event.target.checked ? recipientReview : "")} />
            I confirm +{destination} belongs to {targetRecipient.name} and this recipient agreed to receive this message.</label>}
          <button type="button" className="primary" disabled={busy || !destination || !recipientReview || confirmedNumber !== recipientReview}
            onClick={() => void openCustomerWhatsApp()}>Open customer WhatsApp</button>
          <small>WhatsApp opens a message draft. Check the recipient and press Send yourself. Link holders may forward it.</small>
        </section>}
        {whatsappHandoffs[currentLink.id] && <p role="status">WhatsApp launch requested. Sending and delivery are unverified.</p>}
      </div>}
      {prepared && !matchingLink && <p className="muted">The earlier prepared snapshot is in Link activity. Prepare a link for this view.</p>}
      {matchingLink && !currentLink && !content.issue && !busy && !issue &&
        <p className="muted">{activity.state === "loaded" ? labels.shares.linkInactive : labels.shares.copyUnavailable}</p>}
      {issue && <p role="alert">{issue}</p>}
      {preparingPhotos && <p role="status">Preparing product photos…</p>}
      {notice && (currentLink || notice === labels.shares.revoked || notice === labels.shares.markedSent) &&
        <p role="status">{notice}</p>}
    </div>
    {saveContact && <BuyerContactSettings contact={workspace.buyerContact} save={saveContact} />}
    {showTestTools && <TestCatalogueHandoff />}
    {showTestTools && <DesignatedTestHandoff customers={workspace.customers} revision={revision} profileId={profileId} />}
    <section aria-label={labels.shares.activity} className="fields link-activity">
      <header className="activity-header">
        <h2 ref={activityHeading} id={inline ? "send-link-activity" : undefined} tabIndex={-1}>{labels.shares.activity}</h2>
        <p className="muted">{historyCustomer ? "Latest 100 prepared links for this customer" : labels.shares.historyLimit}</p>
      </header>
      <label>Customer history<select value={historyCustomer} onChange={event => { setHistoryCustomer(event.target.value); setCustomerListing(null); setActivitySearch(""); }}>
        <option value="">All customers and collections</option>
        {historyCustomer && !historyCustomers.has(historyCustomer) && <option value={historyCustomer}>Unavailable customer</option>}
        {workspace.customers.map(c => <option key={c.id} value={c.id}>{c.name}{isCustomerArchived(c) ? " (Archived)" : ""}</option>)}
      </select></label>
      {history.state === "loaded" && !history.shares.length && <p className="muted">{labels.shares.empty}</p>}
      {!!history.shares.length && <>
        <label>Search link titles or customers<input type="search" value={activitySearch} onChange={event => setActivitySearch(event.target.value)} /></label>
        <div role="group" className="top-actions" aria-label="Filter link activity">
          {activityFilters.map(({ value, label }) => <button key={value} type="button" className="secondary"
            aria-pressed={value === activityFilter} onClick={() => setActivityFilter(value)}>{label}</button>)}
        </div>
        <small role="status">{filteredShares.length ? `${filteredShares.length} of ${history.shares.length} links` : "No matching links."}</small>
      </>}
      {history.state === "pending" && <p role="status">{labels.shares.checking}</p>}
      {history.state === "unavailable" && <p role="status">{labels.shares.unavailable}.{" "}
        <button type="button" className="link" onClick={() => historyCustomer ? setHistoryRetry(n => n + 1) : void refresh()}>{labels.shares.retry}</button>
      </p>}
      {filteredShares.map(share => {
        const active = history.state === "loaded" && activity.state === "loaded" && hasActiveShare(share);
        const status = share.revokedAt ? labels.shares.revokedAt :
          Date.parse(share.expiresAt) <= Date.now() ? labels.shares.expired :
          active ? labels.shares.active : labels.shares.unverified;
        return <article className="panel" key={share.id}>
          <div className="activity-title">
            <h3>{share.title}</h3>
            <span className="readiness" data-ready={active} data-tone={active?"success":share.revokedAt||Date.parse(share.expiresAt)<=Date.now()?"missing":"pending"}>{status}</span>
          </div>
          <p>{share.customerId ? historyCustomers.get(share.customerId) ?? "Unavailable customer" : "No customer assigned"} - {share.sourceKind === "customer" ? "Selected catalogue" : share.sourceKind === "quotation" ? "Quotation" : share.sourceKind === "collection" ? "Collection" : "Legacy snapshot"}{typeof share.itemCount === "number" ? " - " + share.itemCount + " items" : ""}</p>
          <p>{share.id === matchingLink?.id ? "Snapshot prepared for this view" : "Earlier prepared snapshot"}</p>
          <p>{labels.shares.preparedAt} {when(share.preparedAt)} · {labels.shares.expiresAt} {when(share.expiresAt)}</p>
          <p>{share.sentAt ? `${labels.shares.sentAt} ${when(share.sentAt)}` : labels.shares.awaitingSend} · {share.openedAt ? `${labels.shares.openedAt} ${when(share.openedAt)}` : labels.shares.awaitingOpen}</p>
          {whatsappHandoffs[share.id] && <p>WhatsApp launch requested {when(whatsappHandoffs[share.id])} · Delivery unverified</p>}
          {share.revokedAt ? <p>{labels.shares.revokedAt} {when(share.revokedAt)}</p> : hasActiveShare(share) && <div className="top-actions">
            {!share.sentAt &&
              <button className="secondary" disabled={busy || activity.state !== "loaded" || history.state !== "loaded"} onClick={() => void action({ action: "sent", id: share.id })}>{labels.shares.markSent}</button>}
            <button className="secondary" data-tone="danger" disabled={busy || activity.state !== "loaded" || history.state !== "loaded"} onClick={async () => {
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

function TestCatalogueHandoff() {
  const [contact, setContact] = useState("");
  const [prepared, setPrepared] = useState(false);
  const [simulated, setSimulated] = useState(false);
  return <details className="fold">
    <summary>TEST sample catalogue and handoff</summary>
    <section className="fields" aria-label="TEST sample handoff">
      <p>Authenticated preview with synthetic products. Handoff is simulated on this screen.</p>
      <label>TEST contact<select value={contact} onChange={event => { setContact(event.target.value); setPrepared(false); setSimulated(false); }}>
        <option value="">Choose the synthetic contact</option>
        <option value="sample">{testCatalogueContact.name} · {testCatalogueContact.destination}</option>
      </select></label>
      <button type="button" className="secondary" disabled={!contact || prepared} onClick={() => setPrepared(true)}>Prepare TEST preview</button>
      {prepared && <>
        <label>Exact TEST message<textarea rows={3} value={testCatalogueMessage} readOnly /></label>
        <ShareView snapshot={testCataloguePayload()} sample />
        <button type="button" className="secondary" disabled={simulated} onClick={() => setSimulated(true)}>Simulate WhatsApp handoff</button>
        <p role="status">TEST preview prepared. {simulated && "WhatsApp handoff simulated. "}Sending and delivery are unverified.</p>
      </>}
    </section>
  </details>;
}

export function SharedCatalogue({ test = false }: { test?: boolean }) {
  const [hash, setHash] = useState(() => location.hash);
  useEffect(() => {
    if (!test) return;
    const change = () => setHash(location.hash);
    window.addEventListener("hashchange", change);
    return () => window.removeEventListener("hashchange", change);
  }, [test]);
  return <SharedCatalogueView key={test ? hash : "buyer"} test={test} token={(test ? hash : location.hash).slice(1)} />;
}

function SharedCatalogueView({ test, token }: { test: boolean; token: string }) {
  const [snapshot, setSnapshot] = useState<SharePayload | null>(null);
  const [state, setState] = useState("");
  async function open() {
    setState("Opening…");
    try {
      const response = await fetch(test ? "/api/shared/test" : "/api/shared", { method: "POST", credentials: "omit",
        headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token }) });
      if (!response.ok) throw Error((await response.json()).error);
      const value: SharePayload = await response.json();
      if (!validSharedPhotos(value.photos)) throw Error("This link contains invalid product photos.");
      setSnapshot(value); setState("");
    } catch (error) { setState((error as Error).message || "This link is unavailable."); }
  }
  return <main className={snapshot ? "shared-catalogue" : "shared-catalogue shared-catalogue-opening"}>
    {snapshot ? <ShareView snapshot={snapshot} print sample={test} /> : <section className="panel shared-opening" aria-labelledby="shared-opening-title">
      <h1 id="shared-opening-title">{test ? "TEST sample catalogue" : "Buyer catalogue"}</h1>
      {/^[a-f0-9]{64}$/.test(token) ? <button className="primary" disabled={state === "Opening…"} onClick={() => void open()}>{test ? "Open TEST sample catalogue" : "Open catalogue or quotation"}</button>
        : <p>This link is unavailable.</p>}
      {state && <p role={state === "Opening…" ? "status" : "alert"}>{state}</p>}
    </section>}
  </main>;
}

function ShareView({ snapshot, print = false, sample = false }: { snapshot: SharePayload; print?: boolean; sample?: boolean }) {
  return <>
      <header className="shared-hero">
        <div className="shared-identity">
          <p className="shared-business">{snapshot.businessName}</p>
          {print ? <h1>{snapshot.title}</h1> : <h3>{snapshot.title}</h3>}
          {snapshot.date ? <p>{new Date(snapshot.date).toLocaleDateString()}</p> :
            <p className="shared-count">{snapshot.items.length} {sample ? "synthetic" : "verified"} product {snapshot.items.length === 1 ? "size" : "sizes"}</p>}
        </div>
        {print && <button className="secondary shared-print" onClick={() => window.print()}>Print or save PDF</button>}
      </header>
      {!snapshot.date ? <BuyerCatalogue snapshot={snapshot} sample={sample} print={false} /> :
      <ul className="shared-items" data-photos={!!snapshot.photos?.length}>{snapshot.items.map((item, index) => {
        const photo = typeof item.photoIndex === "number" && Number.isInteger(item.photoIndex) &&
          item.photoIndex >= 0 ? snapshot.photos?.[item.photoIndex] : undefined;
        return <li key={index}>
          {photo && <img src={photo} alt="" />}
          <strong>{item.name}</strong>
          <p>{[item.category, item.brand, item.variant, item.unit].filter(Boolean).join(" · ")}</p>
          {item.rate && <p>{item.quantity} × {money(item.rate)} · {money(item.subtotal ?? "")}</p>}
          {item.price && <p className="shared-price">{money(item.price)} / {item.unit.toLowerCase()}</p>}
          {item.askForRate && <p className="shared-price" data-tone="muted">Ask for rate</p>}
        </li>;
      })}</ul>}
      {snapshot.total && <p><strong>Total {money(snapshot.total)}</strong></p>}
  </>;
}

function CountLink({ count, text, open }: { count: number; text: string; open?: (() => void) | false }) {
  return open ? <button type="button" className="link count-link" onClick={open}><strong>{count}</strong>{text}</button> : <span><strong>{count}</strong>{text}</span>;
}

function BuyerContactSettings({ contact, save }: { contact?: { whatsapp?: string; city?: string }; save: (c: { whatsapp?: string; city?: string }) => Promise<void> }) {
  const [whatsapp, setWhatsapp] = useState(contact?.whatsapp ?? "");
  const [city, setCity] = useState(contact?.city ?? "Surat");
  const [state, setState] = useState("");
  const [busy, setBusy] = useState(false);
  const digits = whatsapp.replace(/[^0-9]/g, "");
  const validNumber = !digits || /^[1-9][0-9]{9,14}$/.test(digits);
  return <details className="fold buyer-contact-settings">
    <summary>Buyer page contact {contact?.whatsapp ? "· WhatsApp +" + contact.whatsapp : "· not set"}</summary>
    <p className="muted">Shown on new buyer links: an enquiry button that opens WhatsApp to this number, and a footer with your city. Leave blank to hide the button.</p>
    <div className="pair">
      <label>Business WhatsApp number (with country code)<input inputMode="tel" placeholder="91XXXXXXXXXX" value={whatsapp} aria-invalid={!validNumber || undefined} onChange={e => { setWhatsapp(e.target.value); setState(""); }} /></label>
      <label>City<input maxLength={40} value={city} onChange={e => { setCity(e.target.value); setState(""); }} /></label>
    </div>
    {!validNumber && <p className="mrp-warning">Enter 10–15 digits including the country code, for example 91 and your number.</p>}
    <button type="button" className="secondary" disabled={busy || !validNumber} onClick={async () => {
      setBusy(true); setState("");
      try { await save({ ...(digits ? { whatsapp: digits } : {}), ...(city.trim() ? { city: city.trim() } : {}) }); setState("Saved. Prepare a new link to use it."); }
      catch (error) { setState((error as Error).message); }
      finally { setBusy(false); }
    }}>Save contact</button>
    {state && <p role="status">{state}</p>}
  </details>;
}
