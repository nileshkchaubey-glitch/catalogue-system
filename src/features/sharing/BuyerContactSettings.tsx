import { useBackLayer } from "../../workspace-history";
import { useEffect, useRef, useState } from "react";
import { Building2, ImagePlus, Save } from "lucide-react";
import { validBuyerContact, type BuyerContact } from "../../../shared/buyer-projection.mjs";
import { buyerPhotoPrefix, sanitizeBuyerJpeg } from "../../../shared/buyer-photos.mjs";
import { confirmAction } from "../../confirm";

// Branding is opt-in. Never use a product photo or arbitrary remote URL as a logo.
async function makeLogo(file: File) {
  if (!["image/png", "image/jpeg", "image/webp"].includes(file.type) || !file.size || file.size > 5 * 1024 * 1024)
    throw Error("Choose a JPG, PNG or WebP up to 5 MB.");
  const bitmap = await createImageBitmap(file);
  try {
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    if (!ctx) throw Error("Logo preview is unavailable.");
    for (const size of [300, 224, 152]) {
      const scale = Math.min(1, size / Math.max(bitmap.width, bitmap.height));
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      ctx.fillStyle = "white";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const jpeg = sanitizeBuyerJpeg(canvas.toDataURL("image/jpeg", .85).slice(buyerPhotoPrefix.length));
      if (jpeg) return buyerPhotoPrefix + jpeg;
    }
    throw Error("Choose a simpler logo.");
  } finally { bitmap.close(); }
}

export function BuyerContactSettings({ contact, save }: {
  contact?: BuyerContact; save: (contact: BuyerContact) => Promise<void>;
}) {
  const [draft, setDraft] = useState<BuyerContact>(contact ?? {});
  const [state, setState] = useState("");
  const [busy, setBusy] = useState(false);
  const source = useRef(JSON.stringify(contact ?? {}));
  const stale = source.current !== JSON.stringify(contact ?? {});
  const dirty = source.current !== JSON.stringify(draft);
  useEffect(() => {
    if (stale && !dirty) {
      source.current = JSON.stringify(contact ?? {});
      setDraft(contact ?? {});
    }
  }, [stale, dirty, contact]);
  const panel = useRef<HTMLDetailsElement>(null);
  useBackLayer(dirty || busy, async () => {
    if (busy || !await confirmAction("Discard unsaved buyer contact changes?")) return;
    source.current = JSON.stringify(contact ?? {});
    setDraft(contact ?? {});
    setState("");
    if (panel.current) {
      panel.current.open = false;
      panel.current.querySelector("summary")?.focus();
    }
  });
  useEffect(() => {
    if (!busy && !dirty) return;
    const protect = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", protect);
    return () => window.removeEventListener("beforeunload", protect);
  }, [busy, dirty]);
  function update(key: keyof BuyerContact, value: string) {
    setDraft(previous => ({ ...previous, [key]: value }));
    setState("");
  }
  const next: BuyerContact = {};
  for (const key of Object.keys(draft) as (keyof BuyerContact)[]) {
    const value = draft[key]?.trim();
    if (value) next[key] = key === "whatsapp" || key === "phone" ? value.replace(/[ +()-]/g, "") : value;
  }
  const valid = validBuyerContact(next);
  async function saveProfile() {
    if (!valid || busy || stale || !dirty) return;
    setBusy(true); setState("");
    try {
      if (!await confirmAction("Approve these details and logo for new buyer catalogues and exports? Existing links stay unchanged.")) return;
      await save(next);
      source.current = JSON.stringify(next);
      setDraft(next);
      setState("Saved. Prepare a new link to use these details.");
    } catch (error) { setState((error as Error).message); }
    finally { setBusy(false); }
  }
  return <details ref={panel} className="fold buyer-contact-settings" data-dirty={dirty} data-working={busy}>
    <summary><Building2 size={18} aria-hidden="true"/> Buyer page contact <small>{dirty ? "Not saved" : contact?.whatsapp ? "+" + contact.whatsapp : "Set up"}</small></summary>
    <p className="muted">Only include details buyers may keep. Leave any field blank to hide it.</p>
    <fieldset disabled={busy} className="business-fields">
      <div className="brand-pick">
        {draft.logo && <img src={draft.logo} alt="Business logo preview"/>}
        <label className="secondary"><ImagePlus size={16} aria-hidden="true"/>{draft.logo ? "Change logo" : "Choose logo"}
          <input type="file" accept="image/png,image/jpeg,image/webp" onChange={async e => {
            const file = e.currentTarget.files?.[0]; e.currentTarget.value = "";
            if (!file) return;
            setBusy(true);
            try { update("logo", await makeLogo(file)); }
            catch { setState("Choose a valid JPG, PNG or WebP logo up to 5 MB."); }
            finally { setBusy(false); }
          }}/>
        </label>
        {draft.logo && <button type="button" className="link" onClick={()=>update("logo","")}>Remove logo</button>}
      </div>
      <div className="pair">
        <label>Business WhatsApp number<input inputMode="tel" maxLength={22} placeholder="With country code" value={draft.whatsapp ?? ""} onChange={e=>update("whatsapp",e.target.value)}/></label>
        <label>Business phone<input inputMode="tel" maxLength={22} placeholder="With country code" value={draft.phone ?? ""} onChange={e=>update("phone",e.target.value)}/></label>
      </div>
      {!valid && <p role="alert">Use 10 to 15 digits including the country code.</p>}
      <label>City<input maxLength={40} value={draft.city ?? ""} onChange={e=>update("city",e.target.value)}/></label>
      <label>Business address<input maxLength={180} value={draft.address ?? ""} onChange={e=>update("address",e.target.value)}/></label>
      <label>About the business<textarea rows={2} maxLength={240} value={draft.description ?? ""} onChange={e=>update("description",e.target.value)}/></label>
      {dirty && stale && <div role="alert">Details changed elsewhere. <button type="button" className="link" onClick={()=>{
        source.current = JSON.stringify(contact ?? {}); setDraft(contact ?? {}); setState("");
      }}>Use latest details</button></div>}
      <button type="button" className="secondary" disabled={!dirty || !valid || stale} onClick={()=>void saveProfile()}><Save size={16} aria-hidden="true"/> Save contact</button>
    </fieldset>
    {state && <p role="status">{state}</p>}
  </details>;
}
