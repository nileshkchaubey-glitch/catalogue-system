import { useEffect, useRef, useState } from "react";
import type { Workspace } from "./model";
import { isCustomerArchived } from "../shared/customer-archive.mjs";
import { testCatalogueLink, testHandoffMessage } from "../shared/buyer-projection.mjs";

type TestLink = { id: string; expiresAt: string };
type PreparedTest = TestLink & { token: string; destination: string; contactId: string; revision: string };
const endpoint = "/api/shares/test";
const mask = (phone: string) => "+••• ••• " + phone.slice(-4);
const activeLink = (link: TestLink | null) => !!link && Date.parse(link.expiresAt) > Date.now();

export function DesignatedTestHandoff({ customers, revision, profileId }: {
  customers: Workspace["customers"]; revision: string; profileId: string;
}) {
  const [expanded, setExpanded] = useState(false);
  return <details className="fold" onToggle={event => setExpanded(event.currentTarget.open)}>
    <summary>TEST link for a designated contact</summary>
    {expanded && <TestLinkForm customers={customers} revision={revision} profileId={profileId} />}
  </details>;
}

function TestLinkForm({ customers, revision, profileId }: {
  customers: Workspace["customers"]; revision: string; profileId: string;
}) {
  const [contactId, select] = useState("");
  const [confirmedRevision, confirmNumber] = useState("");
  const [link, setLink] = useState<TestLink | null>(null);
  const [prepared, setPrepared] = useState<PreparedTest | null>(null);
  const [busy, setBusy] = useState(true);
  const [issue, setIssue] = useState("");
  const [status, setStatus] = useState("");
  const lifetime = useRef<AbortController | null>(null);
  const contacts = customers.filter(customer => customer.consent === true && !isCustomerArchived(customer) && /^\d{8,15}$/.test(customer.phone));
  const selected = contacts.find(customer => customer.id === contactId);
  const confirmed = !!revision && confirmedRevision === revision;
  const reviewed = activeLink(link) && prepared && link?.id === prepared.id &&
    prepared.revision === revision && selected?.id === prepared.contactId && mask(selected.phone) === prepared.destination ? prepared : null;
  const url = reviewed ? testCatalogueLink(location.origin, reviewed.token) : "";

  useEffect(() => {
    const controller = new AbortController();
    lifetime.current = controller;
    fetch(endpoint, { headers: { "X-Owner-Profile": profileId }, signal: controller.signal, cache: "no-store" })
      .then(response => {
        if (!response.ok) throw Error();
        return response.json();
      })
      .then(setLink)
      .catch(() => { if (!controller.signal.aborted) setIssue("Could not check TEST links. Close and reopen this section to retry."); })
      .finally(() => { if (!controller.signal.aborted) setBusy(false); });
    return () => controller.abort();
  }, [profileId]);

  useEffect(() => {
    if (!link) return;
    const timer = window.setTimeout(() => {
      setLink(null); setPrepared(null); setStatus("TEST link expired.");
    }, Math.max(0, Date.parse(link.expiresAt) - Date.now()) + 1);
    return () => window.clearTimeout(timer);
  }, [link]);

  async function run<T>(body: object, accept: (data: T) => void) {
    const signal = lifetime.current?.signal;
    setBusy(true); setIssue(""); setStatus("");
    try {
      const response = await fetch(endpoint, { method: "POST", signal, cache: "no-store",
        headers: { "X-Owner-Profile": profileId, "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const data = await response.json();
      if (!response.ok) {
        if (response.status === 404) setPrepared(null);
        throw Error(data.error || "TEST link unavailable.");
      }
      if (!signal?.aborted) accept(data);
    } catch (error) {
      if (!signal?.aborted) setIssue((error as Error).message || "TEST link unavailable.");
    } finally {
      if (!signal?.aborted) setBusy(false);
    }
  }

  async function openWhatsApp(test: PreparedTest) {
    // Reserve a tab in the owner gesture. Navigate it only after the server's
    // fresh recipient check, so the request also works with popup protection.
    const tab = window.open("", "_blank");
    if (!tab) { setIssue("Allow a new tab to open WhatsApp, then try again."); return; }
    tab.opener = null;
    let requested = false;
    try {
      await run<{ url: string }>({ action: "handoff", id: test.id, token: test.token }, data => {
        if (tab.closed || Date.parse(test.expiresAt) <= Date.now()) throw Error("Open WhatsApp again with an active TEST link.");
        tab.location.replace(data.url);
        requested = true;
        setStatus("WhatsApp launch requested. Send the message yourself in WhatsApp. Delivery is unverified.");
      });
    } finally {
      if (!requested) tab.close();
    }
  }

  return <section className="fields" aria-label="Designated TEST handoff">
    <p>Prepare a 15-minute guest link with two synthetic product sizes. Use your own number or a designated test number.</p>
    <form className="fields" onSubmit={event => {
      event.preventDefault();
      if (!selected || !confirmed || busy || activeLink(link)) return;
      void run<Omit<PreparedTest, "contactId" | "revision">>({ action: "prepare", contactId, revision, confirmed: true }, data => {
        setLink({ id: data.id, expiresAt: data.expiresAt });
        confirmNumber("");
        if (data.destination !== mask(selected.phone)) throw Error("The destination changed. Revoke this TEST link and review the contact.");
        setPrepared({ ...data, contactId, revision });
      });
    }}>
      <label>Designated TEST contact<select value={selected?.id ?? ""} disabled={busy || activeLink(link)} onChange={event => {
        select(event.target.value); confirmNumber(""); setPrepared(null); setStatus(""); setIssue("");
      }}>
        <option value="">Choose a consented customer</option>
        {contacts.map(customer => <option key={customer.id} value={customer.id}>{customer.name} · {mask(customer.phone)}</option>)}
      </select></label>
      {!contacts.length && <p role="status">No active customers have current consent and a valid number.</p>}
      {selected && !activeLink(link) && <label className="check share-photo-option">
        <input type="checkbox" checked={confirmed} disabled={busy} onChange={event => confirmNumber(event.target.checked ? revision : "")} />
        I confirm this is my own number or a designated test number.
      </label>}
      <button type="submit" className="secondary" disabled={busy || !selected || !confirmed || activeLink(link)}>Prepare TEST link</button>
    </form>
    {reviewed && <>
      <p>Destination <strong>{reviewed.destination}</strong></p>
      <label>Exact TEST message<textarea rows={5} value={testHandoffMessage(url)} readOnly /></label>
      <div className="top-actions">
        <a href={url} className="secondary" target="_blank" rel="noopener noreferrer">Preview TEST guest link</a>
        <button type="button" className="primary" disabled={busy} onClick={() => void openWhatsApp(reviewed)}>Open WhatsApp for TEST</button>
      </div>
    </>}
    {link && <div className="top-actions">
      <p>TEST link prepared. Expires at {new Date(link.expiresAt).toLocaleTimeString()}.</p>
      <button type="button" className="secondary" data-tone="danger" disabled={busy}
        onClick={() => void run({ action: "revoke", id: link.id }, () => {
          setLink(null); setPrepared(null); setStatus("TEST link revoked.");
        })}>Revoke TEST link</button>
    </div>}
    {link && !reviewed && <p>Revoke this link to prepare a new message.</p>}
    {busy && <p role="status">Checking TEST link…</p>}
    {status && <p role="status">{status}</p>}
    {issue && <p role="alert">{issue}</p>}
  </section>;
}
