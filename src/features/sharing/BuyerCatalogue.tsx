import { useMemo, useState } from "react";
import { packingLine } from "../../../shared/packing.mjs";
import type { SharePayload } from "../../../shared/buyer-projection.mjs";
import { money } from "../../model";

type Item = SharePayload["items"][number];
type Group = { key: string; name: string; category: string; photo?: string; sizes: { id: string; item: Item }[] };

const sizeLabel = (item: Item) => [item.brand, item.variant || "Single size"].filter(Boolean).join(" · ");
const detailLine = (item: Item) => [packingLine(item),
  item.minOrder !== undefined ? "MOQ " + item.minOrder + " " + (item.minOrderUnit ?? item.unit).toLowerCase() : "",
  item.stockStatus ?? ""].filter(Boolean).join(" · ");
const priceText = (item: Item) => item.price ? money(item.price) + " / " + item.unit.toLowerCase() : item.askForRate ? "Ask for rate" : "";

// Buyer view of a collection link: one card per product with size chips, quantities and an enquiry.
export function BuyerCatalogue({ snapshot, sample = false, print = false }: { snapshot: SharePayload; sample?: boolean; print?: boolean }) {
  const groups = useMemo(() => {
    const map = new Map<string, Group>();
    snapshot.items.forEach((item, index) => {
      const key = item.category + "|" + item.name;
      const photo = typeof item.photoIndex === "number" && item.photoIndex >= 0 ? snapshot.photos?.[item.photoIndex] : undefined;
      const group = map.get(key) ?? { key, name: item.name, category: item.category ?? "", photo, sizes: [] };
      group.photo ??= photo;
      group.sizes.push({ id: String(index), item });
      map.set(key, group);
    });
    return [...map.values()];
  }, [snapshot]);
  const categories = [...new Set(groups.map(g => g.category).filter(Boolean))];
  const [category, setCategory] = useState("");
  const [chosen, setChosen] = useState<Record<string, string>>({});
  const [qty, setQty] = useState<Record<string, number>>({});
  const [copied, setCopied] = useState("");
  const shown = groups.filter(g => !category || g.category === category);
  const byId = new Map(groups.flatMap(g => g.sizes.map(s => [s.id, { group: g, item: s.item }] as const)));
  const selected = Object.entries(qty).filter(([, n]) => n > 0).map(([id, n]) => ({ ...byId.get(id)!, n })).filter(s => s.group);
  const contact = snapshot.contact;
  const enquiry = "Hello " + snapshot.businessName + ", please share rates and availability for:\n" +
    selected.map(s => "- " + s.group.name + " · " + sizeLabel(s.item) + " · " + s.n + " " + s.item.unit.toLowerCase()).join("\n");
  async function copy() {
    try { await navigator.clipboard.writeText(enquiry); setCopied("Enquiry copied."); } catch { setCopied("Could not copy. Select the text and copy it."); }
  }
  return <div className="buyer-catalogue">
    {categories.length > 1 && <div className="buyer-tabs" role="group" aria-label="Filter by category">
      <button type="button" aria-pressed={!category} onClick={() => setCategory("")}>All</button>
      {categories.map(c => <button key={c} type="button" aria-pressed={category === c} onClick={() => setCategory(c)}>{c}</button>)}
    </div>}
    <ul className="buyer-cards">{shown.map(g => {
      const activeId = chosen[g.key] ?? g.sizes[0].id;
      const active = g.sizes.find(s => s.id === activeId) ?? g.sizes[0];
      return <li key={g.key} className="buyer-card">
        {g.photo ? <img src={g.photo} alt="" /> : <div className="buyer-card-nophoto" aria-hidden="true" />}
        <div className="buyer-card-body">
          <small>{g.category}</small>
          <strong>{g.name}</strong>
          {g.sizes.length > 1 && <div className="size-chips" role="group" aria-label={"Sizes of " + g.name}>
            {g.sizes.map(s => <button key={s.id} type="button" aria-pressed={s.id === active.id} onClick={() => setChosen(c => ({ ...c, [g.key]: s.id }))}>
              {sizeLabel(s.item)}{qty[s.id] ? " ×" + qty[s.id] : ""}</button>)}
          </div>}
          {g.sizes.length === 1 && <p>{sizeLabel(active.item)} · per {active.item.unit.toLowerCase()}</p>}
          {detailLine(active.item) && <p className="buyer-detail">{detailLine(active.item)}</p>}
          {priceText(active.item) && <p className="shared-price">{priceText(active.item)}</p>}
          {!print && !sample && <label className="buyer-qty">Quantity ({active.item.unit.toLowerCase()})
            <input type="number" inputMode="numeric" min={0} max={99999} step={1} placeholder="0" value={qty[active.id] || ""}
              onChange={e => setQty(q => ({ ...q, [active.id]: Math.min(99999, Math.max(0, Math.floor(Number(e.target.value) || 0))) }))} /></label>}
          <ul className="buyer-print-sizes">{g.sizes.map(s => <li key={s.id}>{sizeLabel(s.item)}{detailLine(s.item) ? " · " + detailLine(s.item) : ""}{priceText(s.item) ? " · " + priceText(s.item) : ""}</li>)}</ul>
        </div>
      </li>;
    })}</ul>
    {selected.length > 0 && <div className="buyer-enquiry" role="region" aria-label="Enquiry">
      <b>{selected.length} selected</b>
      <button type="button" className="secondary" onClick={() => void copy()}>Copy enquiry</button>
      {contact?.whatsapp && <a className="primary" href={"https://wa.me/" + contact.whatsapp + "?text=" + encodeURIComponent(enquiry)} target="_blank" rel="noopener noreferrer">Send enquiry on WhatsApp</a>}
      {copied && <span role="status">{copied}</span>}
    </div>}
    <footer className="buyer-footer">
      <strong>{snapshot.businessName}</strong>
      {contact?.city && <span>{contact.city}</span>}
      {contact?.whatsapp && <span>WhatsApp +{contact.whatsapp}</span>}
    </footer>
  </div>;
}
