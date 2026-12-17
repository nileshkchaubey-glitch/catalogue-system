import { useRef, useState } from "react";
import type { FormEvent, Ref } from "react";
import { english, digits, money, featuredCollection, fullCatalog } from "./model";
import type { Product, Customer, Collection } from "./model";
import { normalizeRate, validPrice } from "./pricing";
import { confirmAction } from "./confirm";
import { aboveMrp } from "../shared/mrp.mjs";
import { BUSINESS_TYPES, CUSTOMER_STATUSES, validCustomerBusiness, validCustomerLocation } from "../shared/customer-business.mjs";
type Submit<T> = (value: T) => Promise<void>;
function Footer({
  busy,
  close,
  label,
}: {
  busy: boolean;
  close: () => void;
  label: string;
}) {
  return (
    <footer>
      <button
        type="button"
        className="secondary"
        disabled={busy}
        onClick={close}
      >
        Cancel
      </button>
      <button className="primary" disabled={busy}>
        {busy ? "Saving…" : label}
      </button>
    </footer>
  );
}
export function CustomerForm({
  initial,
  collections,
  formRef,
  onSave,
  close,
  cancel = close,
}: {
  formRef?: Ref<HTMLFormElement>;
  cancel?: () => void;
  initial?: Customer;
  collections: string[];
  onSave: Submit<Customer>;
  close: () => void;
}) {
  const [original] = useState<Customer>(() => initial ?? {
      id: crypto.randomUUID(),
      name: "",
      phone: "",
      customerStatus: "New Customer",
      collection: collections.includes(featuredCollection) ? featuredCollection : fullCatalog,
      consent: false,
    });
  const [c, set] = useState(original);
  const [attempted, setAttempted] = useState(false);
  const [busy, B] = useState(false),
    [error, E] = useState("");
  async function submit(e: FormEvent) {
    e.preventDefault();
    setAttempted(true);
    const phone = digits(c.phone);
    if (!/^\d{8,15}$/.test(phone))
      return E(
        "Enter a ten-digit Indian mobile number or include the international country code.",
      );
    if (!c.name.trim() || !english(c.name))
      return E("Enter the customer or business name in English.");
    const next = { ...c, name: c.name.trim(), phone, city: (c.city ?? "").trim(), area: (c.area ?? "").trim(), businessType: c.businessType ?? "", customerStatus: c.customerStatus ?? "" };
    if (!validCustomerBusiness(next)) return E("Enter a valid city, area, business type and customer status in English.");
    B(true);
    try {
      await onSave(next);
      close();
    } catch (e) {
      E((e as Error).message);
    } finally {
      B(false);
    }
  }
  return (
    <form className="contact-editor" ref={formRef} data-working={busy} data-dirty={c !== original} noValidate onSubmit={submit}>
      <h3>Contact details</h3>
      <label>
        Customer or business name
        <input
          required
          maxLength={100}
          data-field-state={!c.name.trim()?(attempted?"missing":"required"):english(c.name)?"filled":"invalid"} placeholder="Enter business name"
          value={c.name}
          onChange={(e) => set({ ...c, name: e.target.value })}
        />
      </label>
      <label>
        WhatsApp number
        <input
          type="tel"
          required
          data-field-state={!c.phone.trim()?(attempted?"missing":"required"):/^\d{8,15}$/.test(digits(c.phone))?"filled":"invalid"}
          value={c.phone}
          placeholder="+91"
          onChange={(e) => set({ ...c, phone: e.target.value,
            consent: digits(e.target.value) === digits(c.phone) ? c.consent : false })}
        />
      </label>
      <h3>Business details</h3>
      <label>
        Business type <small>Optional</small>
        <select name="businessType" value={c.businessType ?? ""} data-field-state={c.businessType?"filled":"optional"} onChange={e=>set({...c,businessType:e.target.value})}>
          <option value="">Select business type</option>
          {BUSINESS_TYPES.map(type=><option key={type}>{type}</option>)}
        </select>
      </label>
      <div className="customer-location-fields">
        <label>City <small>Optional</small><input name="city" maxLength={80} autoComplete="address-level2" placeholder="e.g. Surat" value={c.city ?? ""} data-field-state={c.city?.trim()?(validCustomerLocation(c.city.trim())?"filled":"invalid"):"optional"} onChange={e=>set({...c,city:e.target.value})}/></label>
        <label>Area <small>Optional</small><input name="area" maxLength={80} placeholder="e.g. Vesu" value={c.area ?? ""} data-field-state={c.area?.trim()?(validCustomerLocation(c.area.trim())?"filled":"invalid"):"optional"} onChange={e=>set({...c,area:e.target.value})}/></label>
      </div>
      <label>Customer status
        <select name="customerStatus" value={c.customerStatus ?? ""} data-field-state={c.customerStatus?"filled":"optional"} onChange={e=>set({...c,customerStatus:e.target.value})}>
          <option value="">Not classified</option>
          {CUSTOMER_STATUSES.map(status=><option key={status}>{status}</option>)}
        </select>
      </label>
      <h3>Catalogue sharing</h3>
      <label>
        Preferred collection
        <select
          value={c.collection}
          onChange={(e) =>
            set({ ...c, collection: e.target.value as Collection })
          }
        >
          {collections.map((g) => (
            <option key={g}>{g}</option>
          ))}
        </select>
      </label>
      <label className="check">
        <input
          type="checkbox"
          checked={c.consent}
          disabled={!!initial && digits(c.phone) !== digits(original.phone)}
          onChange={(e) => set({ ...c, consent: e.target.checked })}
        />
        <span>
          This customer requested the catalog and agreed to receive it on
          WhatsApp.
        </span>
      </label>
      {error && <p role="alert">{error}</p>}
      {initial && digits(c.phone) !== digits(original.phone) && <p className="muted">Save the changed number first, then reopen the customer to record fresh WhatsApp consent.</p>}
      <Footer busy={busy} close={cancel} label="Save customer" />
    </form>
  );
}
export function RateForm({
  p,
  onSave,
  close,
  cancel,
}: {
  p: Product;
  onSave: Submit<{rate:string;mrp:string}>;
  close: () => void;
  cancel:()=>void;
}) {
  const [value, V] = useState(p.rate),
    [mrp, M] = useState(p.mrp ?? ""),
    [busy, B] = useState(false),
    [error, E] = useState("");
  const [clearRate, setClearRate] = useState(false);
  const saving = useRef(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (saving.current) return;
    const nextRate = clearRate ? "" : value.trim();
    if (!clearRate && ((!nextRate && p.rate) || (nextRate && !validPrice(nextRate))))
      return E("Enter a positive selling rate or select Clear selling rate.");
    if (mrp.trim() && !validPrice(mrp.trim())) return E("Enter a positive MRP with up to two decimal places.");
    saving.current = true;
    E("");
    try {
      if (clearRate && !await confirmAction("Clear the current selling rate for " + p.name + "? It will be pending for new quotations. Existing history is kept.")) return;
      B(true);
      await onSave({ rate: normalizeRate(nextRate, p.rate), mrp: mrp.trim() });
      close();
    } catch (e) {
      E((e as Error).message);
    } finally {
      B(false);
      saving.current = false;
    }
  }
  return (
    <form className="single-rate-editor" data-dirty={clearRate||value!==p.rate||mrp!==(p.mrp??"")} data-working={busy} noValidate onSubmit={submit}>
      <strong>{p.name}</strong>
      <p>
        {[p.brand,p.variant||p.category].filter(Boolean).join(" · ")} · {p.rate ? "Current rate "+money(p.rate)+" per "+p.unit.toLowerCase() : p.askForQuote ? "Ask for quote" : "Rate pending"}
      </p>
      <label>
        New rate per {p.unit.toLowerCase()} (INR) {!p.rate && <small>Optional while the rate is pending</small>}
        <input
          required={!!p.rate && !clearRate}
          disabled={busy || clearRate}
          inputMode="decimal"
          data-field-state={clearRate || !value.trim() && !p.rate ? "optional" : !value.trim() ? "missing" : validPrice(value.trim()) ? "filled" : "invalid"} placeholder="Enter selling rate"
          value={value}
          onChange={(e) => V(e.target.value)}
        />
      </label>
      {!!p.rate && <label className="check"><input type="checkbox" checked={clearRate} disabled={busy}
        onChange={event => { setClearRate(event.target.checked); E(""); }} /> Clear selling rate</label>}
      <label>MRP per {p.unit.toLowerCase()} (INR) <small>Optional; blank clears MRP</small><input inputMode="decimal" disabled={busy} data-field-state={mrp.trim()?(validPrice(mrp.trim())?"filled":"invalid"):"optional"} value={mrp} onChange={event=>M(event.target.value)}/></label>
      {!clearRate && aboveMrp(value,mrp)&&<p className="mrp-warning">Selling rate exceeds MRP. Review both prices.</p>}
      {!!p.mrpHistory?.length&&<details><summary>MRP history</summary>{p.mrpHistory.slice().reverse().map((event,index)=><p key={index}>{new Date(event.at).toLocaleString("en-IN")} · {event.mrp?money(event.mrp):"Cleared"}</p>)}</details>}
      {p.history.length > 0 && (
        <details>
          <summary>Rate history</summary>
          {p.history
            .slice()
            .reverse()
            .map((h, i) => (
              <p key={i}>
                {new Date(h.at).toLocaleString("en-IN")} · {money(h.rate)}
              </p>
            ))}
        </details>
      )}
      {error && <p role="alert">{error}</p>}
      <Footer busy={busy} label="Save rate" close={cancel} />
    </form>
  );
}
