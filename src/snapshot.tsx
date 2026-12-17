import { useEffect, useMemo, useState } from "react";
import { Copy, Download, Image as Photo, Layers, MessageCircle, Share2, Tags } from "lucide-react";
import { brandKey } from "../shared/brands.mjs";
import { shareCardProducts, validBuyerContact } from "../shared/buyer-projection.mjs";
import { cardMessage, renderSnapshot } from "./features/sharing/product-card";
import type { Card, CardSize } from "./features/sharing/product-card";
import type { Workspace } from "./model";
import "./styles/product-card.css";

const templates = [
  { id: "product", label: "Product only", Icon: Photo },
  { id: "price", label: "With price", Icon: Tags },
  { id: "sizes", label: "Multiple sizes", Icon: Layers },
] as const;
type Template = typeof templates[number]["id"];
type Media = { file: File; url: string };
const sizeLimit = 6;

function supportsImageSharing(file: File) {
  try { return Boolean(typeof navigator.share === "function" && navigator.canShare?.({ files: [file] })); }
  catch { return false; }
}

function CardPreview({ card, profileId }: { card: Card; profileId: string }) {
  const [media, setMedia] = useState<Media | null>(null);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const message = cardMessage(card);
  useEffect(() => {
    const job = new AbortController();
    let url = "";
    setFailed(false);
    setMedia(null);
    renderSnapshot(card, profileId, job.signal).then(file => {
      if (job.signal.aborted) return;
      url = URL.createObjectURL(file);
      setMedia({ file, url });
    }).catch(() => { if (!job.signal.aborted) setFailed(true); });
    return () => {
      job.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [card, profileId, retry]);

  async function shareImage(file: File) {
    setBusy(true);
    setStatus("");
    try {
      await navigator.share({ files: [file] });
      setStatus("Share menu closed. Check the receiving app for delivery.");
    } catch (error) {
      setStatus(error instanceof Error && error.name === "AbortError"
        ? "Sharing cancelled." : "Could not share the image. Download it to attach it manually.");
    } finally { setBusy(false); }
  }
  async function copyText() {
    try { await navigator.clipboard.writeText(message); setStatus("Text copied."); }
    catch { setStatus("Select the draft text and copy it manually."); }
  }
  const native = media && supportsImageSharing(media.file);
  return <>
    <div className="pc-image">
      {media ? <img className="card-preview" src={media.url}
        alt={"Snapshot of " + card.sizes[0].name + (card.prices ? " with selling prices" : " without prices")} />
        : failed ? <p role="alert">Could not prepare the image. Check the saved photos and try again.{" "}
          <button type="button" className="link" onClick={() => setRetry(n => n + 1)}>Retry</button></p>
          : <p role="status">Preparing image…</p>}
    </div>
    {media && <div className="pc-send">
      <div className="pc-actions">
        {native && <button type="button" className="primary" disabled={busy} onClick={() => void shareImage(media.file)}>
          <Share2 size={16} aria-hidden="true" /> Share image</button>}
        <a className={native ? "secondary" : "primary"} href={media.url} download={media.file.name}>
          <Download size={16} aria-hidden="true" /> Download image</a>
      </div>
      <label>WhatsApp text draft
        <textarea readOnly rows={Math.min(6, message.split("\n").length)} value={message} onFocus={event => event.target.select()} />
      </label>
      <div className="pc-actions">
        <button type="button" className="secondary" onClick={() => void copyText()}>
          <Copy size={16} aria-hidden="true" /> Copy text</button>
        {message.length <= 1200 && <a className="pc-whatsapp" target="_blank" rel="noopener noreferrer"
          href={"https://wa.me/?text=" + encodeURIComponent(message)}>
          <MessageCircle size={16} aria-hidden="true" /> Open WhatsApp</a>}
      </div>
      <small>{message.length > 1200 ? "Copy this long draft into WhatsApp." : "WhatsApp opens with text only."} Attach the image separately. Choose a recipient who agreed to receive it.</small>
      {status && <p role="status">{status}</p>}
    </div>}
  </>;
}

function optionLabel(p: CardSize) {
  return [p.name, p.brand, p.variant, p.unit, p.category].filter(Boolean).join(" · ");
}

export function Snapshot({ workspace, businessName, profileId, initialProduct }: {
  workspace: Workspace; businessName: string; profileId: string; initialProduct?: string;
}) {
  const eligible = useMemo(() => shareCardProducts(workspace), [workspace]);
  const options = useMemo(() => {
    const seen = new Map<string, number>();
    return eligible.map(p => {
      const label = optionLabel(p);
      const count = (seen.get(label) ?? 0) + 1;
      seen.set(label, count);
      return <option value={p.id} key={p.id}>{label}{count > 1 ? " (" + count + ")" : ""}</option>;
    });
  }, [eligible]);
  const [id, setId] = useState(initialProduct ?? eligible[0]?.id ?? "");
  const [template, setTemplate] = useState<Template>("product");
  const [extras, setExtras] = useState<string[]>([]);
  const [includePrices, setIncludePrices] = useState(false);
  const product = eligible.find(p => p.id === id);
  const others = useMemo(() => !product ? [] : eligible.filter(p =>
    p.id !== product.id && p.familyId === product.familyId && brandKey(p.brand) === brandKey(product.brand)
  ), [eligible, product]);
  const multi = template === "sizes";
  const prices = template === "price" || (multi && includePrices);
  const date = new Intl.DateTimeFormat("en-IN", {
    day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata",
  }).format(new Date());
  const card = useMemo<Card | undefined>(() => {
    if (!product) return;
    const sizes = [product, ...(multi ? others.filter(p => extras.includes(p.id)) : [])];
    if (multi && (sizes.length < 2 || sizes.length !== extras.length + 1)) return;
    return { sizes, prices, businessName, contact: validBuyerContact(workspace.buyerContact) ? workspace.buyerContact : undefined, date };
  }, [product, multi, others, extras, prices, businessName, workspace.buyerContact, date]);

  // Reset downloaded bytes, sharing and copy feedback on every content change.
  const key = card && JSON.stringify([profileId, card]);
  return <div className="snapshot pc-editor" data-variant-id={product?.id}>
    <div className="pc-panel">
      <div className="pc-settings">
        <label>Product and size
          <select value={product?.id ?? ""} onChange={e => {
            setId(e.target.value); setTemplate("product"); setExtras([]); setIncludePrices(false);
          }}>
            <option value="">Select a Ready size</option>
            {options}
          </select>
        </label>
        {!product && <p role="status">{!eligible.length ? "A Ready size needs a buyer photo to make a card."
          : "Choose a Ready size with a buyer photo."}</p>}
        {product && <>
          <div className="pc-templates" role="group" aria-label="Card template">
            {templates.map(({ id: value, label, Icon }) => <button key={value} type="button"
              aria-pressed={template === value} disabled={value === "sizes" && !others.length}
              onClick={() => { if (template !== value) { setTemplate(value); setIncludePrices(false); } }}>
              <Icon size={20} aria-hidden="true" />{label}
            </button>)}
          </div>
          {multi && <>
            <div role="group" aria-label="Choose sizes" className="pc-sizes">
              <strong>{product.brand || product.name} · {1 + extras.length} of {sizeLimit} slots</strong>
              <div>
                <span>{product.variant || product.unit}</span>
                {others.map(p => <button type="button" key={p.id}
                  aria-pressed={extras.includes(p.id)} disabled={!extras.includes(p.id) && extras.length >= sizeLimit - 1}
                  onClick={() => setExtras(prev => prev.includes(p.id) ? prev.filter(other => other !== p.id) : [...prev, p.id])}>
                  {p.variant || p.unit}
                </button>)}
              </div>
            </div>
            <label className="pc-prices"><input type="checkbox" checked={includePrices}
              onChange={e => setIncludePrices(e.target.checked)} /> Show approved selling rates</label>
          </>}
          <small className="pc-note" data-priced={prices}>
            {prices ? "Approved selling rates only. Other sizes show “Ask for quote”." : "No prices on the image or in the text."}
            {!others.length && " Multiple sizes need another Ready size of this product and brand with a buyer photo."}
          </small>
        </>}
      </div>
      {card ? <CardPreview key={key} card={card} profileId={profileId} />
        : multi && product && <div className="pc-image"><p role="status">Choose another size to preview the card.</p></div>}
    </div>
  </div>;
}
