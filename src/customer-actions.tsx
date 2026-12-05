import { useState } from "react";
import type { FormEvent } from "react";
import { changeCustomerArchive } from "../shared/customer-archive.mjs";
import type { Customer, Workspace } from "./model";

export function CustomerArchiveForm({ customer, action, workspace, save, close }: {
  customer: Customer;
  action: "archive" | "restore";
  workspace: Workspace;
  save: (workspace: Workspace, message: string) => Promise<void | boolean>;
  close: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const archive = action === "archive";

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const next = changeCustomerArchive(workspace, customer.id, action, new Date().toISOString());
      if (await save(next, archive ? "Customer archived." : "Customer restored.") !== false) close();
    } catch (issue) {
      setError(issue instanceof Error ? issue.message : "Could not update this customer.");
    } finally {
      setBusy(false);
    }
  }

  return <form className="fields" data-working={busy} onSubmit={submit}>
    <p><strong>{customer.name}</strong></p>
    {archive ? <>
      <p>Move this customer to the archive and revoke their existing quotation links. Their contact, draft and confirmed quotations will remain in Catalogue Studio.</p>
      <p>Record fresh WhatsApp consent after restoring the customer.</p>
    </> : <p>Move this customer back to the active directory with their saved drafts and quotation history. Record fresh WhatsApp consent before sharing.</p>}
    {error && <p role="alert">{error}</p>}
    <footer>
      <button type="button" className="secondary" data-dialog-focus disabled={busy} onClick={close}>Cancel</button>
      <button className="primary" data-tone={archive ? "danger" : undefined} disabled={busy}>
        {busy ? "Saving…" : archive ? "Archive customer" : "Restore customer"}
      </button>
    </footer>
  </form>;
}
