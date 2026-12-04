import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Workspace } from "./model";
import { isCustomerArchived } from "../shared/customer-archive.mjs";
import { maskTestHandoffDestination, testCatalogueLink, testHandoffDestination, testHandoffMessage, testHandoffWhatsAppUrl } from "../shared/buyer-projection.mjs";

type TestLink = { id: string; expiresAt: string };
type PreparedTest = TestLink & { token: string; destination: string };
const endpoint = "/api/shares/test";
const activeLink = (link: TestLink | null) => !!link && Date.parse(link.expiresAt) > Date.now();

async function readStatus(profileId: string, signal: AbortSignal): Promise<TestLink | null> {
  const response = await fetch(endpoint, { headers: { "X-Owner-Profile": profileId }, signal, cache: "no-store" });
  if (!response.ok) throw Error("Could not check TEST links. Close and reopen this section to retry.");
  return response.json();
}

export function DesignatedTestHandoff({ customers, revision, profileId }: {
  customers: Workspace["customers"]; revision: string; profileId: string;
}) {
  const [expanded, setExpanded] = useState(false);
  return <details className="fold" onToggle={event => setExpanded(event.currentTarget.open)}>
    <summary>TEST link for a designated contact</summary>
    {expanded && <TestLinkForm key={profileId} customers={customers} revision={revision} profileId={profileId} />}
  </details>;
}

function TestLinkForm({ customers, revision, profileId }: {
  customers: Workspace["customers"]; revision: string; profileId: string;
}) {
  const [contactId, select] = useState("");
  const [format, setFormat] = useState("");
  const [callingCode, setCallingCode] = useState("");
  const [confirmedReview, confirmNumber] = useState("");
  const [link, setLink] = useState<TestLink | null>(null);
  const [prepared, setPrepared] = useState<(PreparedTest & { reviewKey: string }) | null>(null);
  const [statusKnown, setStatusKnown] = useState(false);
  const [busy, setBusy] = useState(true);
  const [issue, setIssue] = useState("");
  const [status, setStatus] = useState("");
  const lifetime = useRef<AbortController | null>(null);
  const section = useRef<HTMLElement>(null);
  const currentReview = useRef<typeof prepared>(null);
  const reservedTab = useRef<Window | null>(null);
  const contacts = customers.filter(customer => customer.consent === true && !isCustomerArchived(customer) && /^\d{8,15}$/.test(customer.phone));
  const selected = contacts.find(customer => customer.id === contactId);
  const dialing = format === "india-local" ? format : callingCode;
  const destination = testHandoffDestination(selected?.phone, dialing);
  const maskedDestination = destination ? maskTestHandoffDestination(destination, dialing) : "";
  const reviewKey = selected && destination && revision
    ? JSON.stringify([selected.id, selected.name, selected.phone, revision, dialing, destination]) : "";
  const confirmed = !!reviewKey && confirmedReview === reviewKey;
  const reviewed = statusKnown && confirmed && activeLink(link) && prepared && link?.id === prepared.id &&
    link.expiresAt === prepared.expiresAt && prepared.reviewKey === reviewKey ? prepared : null;
  const url = reviewed ? testCatalogueLink(location.origin, reviewed.token) : "";

  useLayoutEffect(() => {
    const controller = new AbortController();
    lifetime.current = controller;
    return () => controller.abort();
  }, [profileId]);

  useEffect(() => {
    const signal = lifetime.current!.signal;
    readStatus(profileId, signal)
      .then(next => { if (!signal.aborted) { setLink(next); setStatusKnown(true); } })
      .catch(() => { if (!signal.aborted) setIssue("Could not check TEST links. Close and reopen this section to retry."); })
      .finally(() => { if (!signal.aborted) setBusy(false); });
  }, [profileId]);

  useLayoutEffect(() => {
    currentReview.current = reviewed;
    return () => {
      currentReview.current = null;
      reservedTab.current?.close();
      reservedTab.current = null;
    };
  }, [reviewed]);

  useLayoutEffect(() => {
    if (!link) return;
    const timer = window.setTimeout(() => {
      setLink(null); setPrepared(null); confirmNumber(""); setStatus("TEST link expired.");
    }, Math.max(0, Date.parse(link.expiresAt) - Date.now()) + 1);
    return () => window.clearTimeout(timer);
  }, [link]);

  async function run<T>(body: { action: string } & Record<string, unknown>, accept: (data: T) => void) {
    const signal = lifetime.current!.signal;
    setBusy(true); setIssue(""); setStatus("");
    try {
      const response = await fetch(endpoint, { method: "POST", signal, cache: "no-store",
        headers: { "X-Owner-Profile": profileId, "Content-Type": "application/json" }, body: JSON.stringify(body) });
      if (signal.aborted) return;
      if (response.status === 404 && (body.action === "handoff" || body.action === "revoke")) {
        setPrepared(null); setLink(null); confirmNumber(""); setStatusKnown(false);
        const next = await readStatus(profileId, signal);
        if (signal.aborted) return;
        setLink(next); setStatusKnown(true);
        throw Error("That TEST link is unavailable or has expired.");
      }
      const data = await response.json();
      if (!response.ok) throw Error(data.error || "TEST link unavailable.");
      if (!signal.aborted) accept(data);
    } catch (error) {
      if (!signal.aborted) setIssue((error as Error).message || "TEST link unavailable.");
    } finally {
      if (!signal.aborted) setBusy(false);
    }
  }

  async function openWhatsApp() {
    const test = reviewed;
    if (!test || !destination || reservedTab.current) return;
    // Reserve a tab in the owner gesture. Navigate it only after the server's
    // fresh recipient check, so the request also works with popup protection.
    const tab = window.open("", "_blank");
    if (!tab) { setIssue("Allow a new tab to open WhatsApp, then try again."); return; }
    tab.opener = null;
    reservedTab.current = tab;
    let requested = false;
    try {
      await run<{ url: string }>({ action: "handoff", id: test.id, token: test.token, revision, dialing, destination }, data => {
        if (currentReview.current !== test || reservedTab.current !== tab || tab.closed || !activeLink(test) ||
            !section.current?.closest("details")?.open || data.url !== testHandoffWhatsAppUrl(location.origin, test.token, destination)) {
          throw Error("Review the current TEST link and destination before opening WhatsApp.");
        }
        tab.location.replace(data.url);
        requested = true;
        setStatus("WhatsApp launch requested. Send the message yourself in WhatsApp. Delivery is unverified.");
      });
    } finally {
      if (reservedTab.current === tab) reservedTab.current = null;
      if (!requested) tab.close();
    }
  }

  const editingDisabled = busy || !statusKnown || activeLink(link);

  return <section ref={section} className="fields" aria-label="Designated TEST handoff">
    <p>Prepare a 15-minute guest link with two synthetic product sizes. Use your own number or a designated test number.</p>
    <form className="fields" onSubmit={event => {
      event.preventDefault();
      if (!selected || !confirmed || editingDisabled) return;
      void run<PreparedTest>({ action: "prepare", contactId, revision, confirmed: true, dialing, destination }, data => {
        setLink({ id: data.id, expiresAt: data.expiresAt });
        if (data.destination !== maskedDestination) throw Error("The destination changed. Revoke this TEST link and review the contact.");
        setPrepared({ ...data, reviewKey });
      });
    }}>
      <label>Designated TEST contact<select value={selected?.id ?? ""} disabled={editingDisabled} onChange={event => {
        select(event.target.value); setFormat(""); setCallingCode(""); confirmNumber(""); setPrepared(null); setStatus(""); setIssue("");
      }}>
        <option value="">Choose a consented customer</option>
        {contacts.map(customer => <option key={customer.id} value={customer.id}>{customer.name} · ends in {customer.phone.slice(-4)}</option>)}
      </select></label>
      {!contacts.length && <p role="status">No active customers have current consent and a valid number.</p>}
      {selected && !activeLink(link) && <>
        <label>Saved number format<select value={format} disabled={editingDisabled} onChange={event => {
          setFormat(event.target.value); setCallingCode(""); confirmNumber("");
        }}>
          <option value="">Choose the number format</option>
          <option value="india-local">India (+91), local 10-digit mobile</option>
          <option value="international">Already includes its country calling code</option>
        </select></label>
        {format === "international" && <label>Country calling code<input type="text" inputMode="numeric" maxLength={3}
          value={callingCode} disabled={editingDisabled} onChange={event => { setCallingCode(event.target.value); confirmNumber(""); }} /></label>}
        {format && !destination && <p>Choose the saved number’s format and matching country calling code.</p>}
        {destination && <label className="check share-photo-option">
          <input type="checkbox" checked={confirmed} disabled={editingDisabled} onChange={event => confirmNumber(event.target.checked ? reviewKey : "")} />
          <span>I confirm the country calling code and <strong>{maskedDestination}</strong> as my own or designated TEST number.</span>
        </label>}
      </>}
      <button type="submit" className="secondary" disabled={editingDisabled || !confirmed}>Prepare TEST link</button>
    </form>
    {reviewed && <>
      <p>Destination <strong>{reviewed.destination}</strong></p>
      <label>Exact TEST message<textarea rows={5} value={testHandoffMessage(url)} readOnly /></label>
      <div className="top-actions">
        <a href={url} className="secondary" target="_blank" rel="noopener noreferrer">Preview TEST guest link</a>
        <button type="button" className="primary" disabled={busy} onClick={() => void openWhatsApp()}>Open WhatsApp for TEST</button>
      </div>
    </>}
    {link && <div className="top-actions">
      <p>TEST link prepared. Expires at {new Date(link.expiresAt).toLocaleTimeString()}.</p>
      <button type="button" className="secondary" data-tone="danger" disabled={busy}
        onClick={() => void run({ action: "revoke", id: link.id }, () => {
          setLink(null); setPrepared(null); confirmNumber(""); setStatus("TEST link revoked.");
        })}>Revoke TEST link</button>
    </div>}
    {link && !reviewed && <p>Revoke this link to prepare a new message.</p>}
    {busy && <p role="status">Checking TEST link…</p>}
    {status && <p role="status">{status}</p>}
    {issue && <p role="alert">{issue}</p>}
  </section>;
}
