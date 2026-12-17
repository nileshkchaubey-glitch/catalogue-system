import { useState } from "react";
import { Copy, MessageCircle, Minus, Plus, Trash2 } from "lucide-react";
import type { SharePayload } from "../../../shared/buyer-projection.mjs";
import { Dialog } from "../../ui";

type Item = SharePayload["items"][number];
export type Selection = Record<number, number>;
const description = (item: Item) => [item.name, item.brand, item.variant || "Single size"].filter(Boolean).join(" · ");

export function Quantity({ item, value, update }: { item: Item; value?: number; update: (n: number) => void }) {
  const name = description(item);
  if (!value) return <button type="button" className="buyer-add" aria-label={"Add " + name + " to enquiry"} onClick={() => update(1)}>
    <Plus size={17} aria-hidden="true" /> Add to list
  </button>;
  return <div className="buyer-qty">
    <button type="button" onClick={() => update(value - 1)} aria-label={(value === 1 ? "Remove " : "Decrease quantity of ") + name}>
      {value === 1 ? <Trash2 size={16} /> : <Minus size={16} />}
    </button>
    <input type="text" inputMode="numeric" maxLength={5} value={value} aria-label={"Quantity in " + item.unit + " for " + name}
      onFocus={e => e.target.select()} onChange={e => {
        if (/^\d{1,5}$/.test(e.target.value) && Number(e.target.value) > 0) update(Number(e.target.value));
      }} />
    <button type="button" disabled={value >= 99999} aria-label={"Increase quantity of " + name} onClick={() => update(value + 1)}>
      <Plus size={16} />
    </button>
  </div>;
}

export function EnquiryReview({ snapshot, initial, save, close }: {
  snapshot: SharePayload; initial: Selection; save?: (selection: Selection) => void; close: () => void;
}) {
  const [draft, setDraft] = useState(initial);
  const [custom, setCustom] = useState<string>();
  const [copied, setCopied] = useState("");
  const selected = Object.entries(draft).map(([i, n]) => ({ i: Number(i), item: snapshot.items[Number(i)], n }));
  const standard = "Hello " + snapshot.businessName + ", please share rates and availability for\n" +
    selected.map(({ item, n }) => "- " + description(item) + " · " + n + " " + item.unit.toLowerCase()).join("\n");
  const message = custom ?? standard;
  const whatsapp = snapshot.contact?.whatsapp;
  const url = whatsapp && /^[1-9][0-9]{9,14}$/.test(whatsapp) && message.trim()
    ? "https://wa.me/" + whatsapp + "?" + new URLSearchParams({ text: message }).toString() : "";
  async function copy() {
    try { await navigator.clipboard.writeText(message); setCopied("Enquiry copied."); }
    catch { setCopied("Select the message and copy it manually."); }
  }
  function update(i: number, n: number) {
    const next = { ...draft };
    if (n) next[i] = n;
    else delete next[i];
    setDraft(next);
    setCopied("");
  }
  return <Dialog title="Review enquiry" className="buyer-review" close={close}>
    <div className="buyer-review-body">
      <p>For <b>{snapshot.businessName}</b>{url && " · +" + whatsapp}</p>
      {custom === undefined && <ul>{selected.map(({ i, item, n }) => <li key={i}>
        <div><b>{item.name}</b><p>{[item.brand, item.variant, item.unit].filter(Boolean).join(" · ")}</p></div>
        <Quantity item={item} value={n} update={next => update(i, next)} />
        {save && n > 1 && <button type="button" className="buyer-remove" onClick={() => update(i, 0)} aria-label={"Remove " + description(item)}>
          <Trash2 size={17} />
        </button>}
      </li>)}</ul>}
      {selected.length === 0 ? <p role="status">No items selected. Return to the catalogue to choose products.</p> : <>
        <label>Message
          <textarea rows={5} value={message} onChange={e => { setCustom(e.target.value); setCopied(""); }} />
        </label>
        {custom !== undefined && <button type="button" className="secondary" onClick={() => { setCustom(undefined); setCopied(""); }}>
          Reset message to edit quantities
        </button>}
        <div className="buyer-review-options">
          <button type="button" className="secondary" disabled={!message.trim()} onClick={() => void copy()}>
            <Copy size={16} aria-hidden="true" /> Copy enquiry
          </button>
          {url && <a className="primary" href={url} target="_blank" rel="noopener noreferrer">
            <MessageCircle size={17} aria-hidden="true" /> Open WhatsApp
          </a>}
        </div>
        {url && <small>Review and send the draft in WhatsApp.</small>}
        {copied && <span role="status">{copied}</span>}
      </>}
      <div className="buyer-review-options">
        <button type="button" className="secondary" onClick={close}>Cancel</button>
        {save && <button type="button" className="secondary" onClick={() => { save(draft); close(); }}>Update list</button>}
      </div>
    </div>
  </Dialog>;
}
