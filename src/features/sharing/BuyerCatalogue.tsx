import { useEffect, useMemo, useState } from "react";
import { flushSync } from "react-dom";
import { Check, MessageCircle, Search, ShoppingBag, ZoomIn } from "lucide-react";
import { packingLine } from "../../../shared/packing.mjs";
import type { SharePayload } from "../../../shared/buyer-projection.mjs";
import { money } from "../../model";
import { Dialog } from "../../ui";
import { EnquiryReview, Quantity, type Selection } from "./EnquiryReview";
import "./buyer-catalogue.css";

type Item = SharePayload["items"][number];
type Size = { index: number; item: Item; search: string };
type Group = { key: string; category: string; sizes: Size[] };

const detailLine = (item: Item) => [packingLine(item),
  item.minOrder !== undefined ? "Minimum " + item.minOrder + " " + (item.minOrderUnit ?? item.unit).toLowerCase() : "",
  item.stockStatus ?? ""].filter(Boolean).join(" · ");
const priceText = (item: Item) => item.askForRate ? "Ask for quote" : item.price ? money(item.price) + " / " + item.unit.toLowerCase() : "";
const sizeName = (item: Item) => item.variant || "Single size";
const label = (item: Item) => [item.name, item.brand, sizeName(item)].filter(Boolean).join(" · ");
const photoOf = (snapshot: SharePayload, item: Item) =>
  typeof item.photoIndex === "number" && Number.isSafeInteger(item.photoIndex) && item.photoIndex >= 0
    ? snapshot.photos?.[item.photoIndex] : undefined;

function groupedItems(items: Item[]) {
  const map = new Map<string, Group>();
  items.forEach((item, index) => {
    // Earlier snapshots have no family identity. Their names alone cannot safely identify a group.
    const key = typeof item.group === "number" && Number.isSafeInteger(item.group) && item.group >= 0
      ? JSON.stringify([item.group, item.brand, item.category, item.name]) : "line-" + index;
    const group = map.get(key) ?? { key, category: item.category ?? "", sizes: [] as Size[] };
    const search = [label(item), item.category, item.unit].join(" ").toLowerCase().replace(/\s/g, "");
    group.sizes.push({ index, item, search });
    map.set(key, group);
  });
  return [...map.values()];
}

const pageSize = 24;
export function BuyerCatalogue({ snapshot, sample = false, print = false }: { snapshot: SharePayload; sample?: boolean; print?: boolean }) {
  const groups = useMemo(() => groupedItems(snapshot.items), [snapshot.items]);
  const categories = useMemo(() => [...new Set(groups.map(g => g.category).filter(Boolean))], [groups]);
  const [category, setCategory] = useState("");
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(pageSize);
  const [chosen, setChosen] = useState<Record<string, number>>({});
  const [qty, setQty] = useState<Selection>({});
  const [review, setReview] = useState<"list" | number>();
  const [zoom, setZoom] = useState<{ photo: string; title: string }>();
  const [printing, setPrinting] = useState(false);
  const contact = snapshot.contact;
  const canEnquire = !sample && !print;
  const shown = useMemo(() => {
    const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return groups.filter(g => !category || g.category === category).map(g => !terms.length ? g : {
      ...g, sizes: g.sizes.filter(s => terms.every(term => s.search.includes(term))),
    }).filter(g => g.sizes.length);
  }, [groups, category, query]);
  const count = Object.keys(qty).length;
  const choose = (index: number, n: number) => setQty(current => {
    const next = { ...current };
    if (n) next[index] = n;
    else delete next[index];
    return next;
  });

  useEffect(() => {
    // Print the complete snapshot, including off-screen sizes, without keeping a second list in the page.
    const show = () => flushSync(() => setPrinting(true));
    const hide = () => setPrinting(false);
    window.addEventListener("beforeprint", show);
    window.addEventListener("afterprint", hide);
    return () => {
      window.removeEventListener("beforeprint", show);
      window.removeEventListener("afterprint", hide);
    };
  }, []);

  return <div className="buyer-catalogue">
    <section className="buyer-filters" aria-label="Find products">
      <div className="buyer-search">
        <Search size={18} aria-hidden="true" />
        <input type="search" aria-label="Search products" placeholder="Product, brand, size or category" value={query}
          onChange={e => { setQuery(e.target.value); setLimit(pageSize); }} />
      </div>
      <span role="status">{shown.length} {shown.length === 1 ? "product" : "products"}</span>
      {categories.length > 1 && <div className="buyer-tabs" role="group" aria-label="Filter by category">
        {["", ...categories].map(c => <button key={c} type="button" aria-pressed={category === c}
          onClick={() => { setCategory(c); setLimit(pageSize); }}>{c || "All"}</button>)}
      </div>}
      {(query || category) && canEnquire && <small>Print includes the full catalogue.</small>}
    </section>
    {!shown.length && <div className="buyer-empty"><p>No products match these filters.</p>
      <button type="button" className="secondary" onClick={() => { setQuery(""); setCategory(""); setLimit(pageSize); }}>Clear filters</button></div>}
    <ul className="buyer-cards shared-items">{shown.slice(0, limit).map(g => {
      const { item, index } = g.sizes.find(s => s.index === chosen[g.key]) ?? g.sizes[0];
      const photo = photoOf(snapshot, item);
      const details = detailLine(item);
      return <li key={g.key} className="buyer-card" data-selected={!!qty[index]}>
        <div className="buyer-card-body">
          <div className="buyer-overview">
            {photo && <button type="button" className="buyer-thumb" aria-label={"Enlarge photo of " + label(item)}
              onClick={() => setZoom({ photo, title: label(item) })}>
              <img src={photo} alt={label(item)} />
              <ZoomIn size={23} aria-hidden="true" />
            </button>}
            <div className="buyer-facts">
              {g.category && <small className="buyer-category">{g.category}</small>}
              <strong>{item.name}</strong>
              {item.brand && <span className="buyer-brand">{item.brand}</span>}
              {g.sizes.length === 1 && <span>{sizeName(item)} · {item.unit}</span>}
            </div>
          </div>
          {g.sizes.length > 1 && <div className="size-chips" role="group" aria-label={"Sizes of " + item.name}>
            {g.sizes.map(s => <button key={s.index} type="button" aria-pressed={s.index === index}
              onClick={() => setChosen(c => ({ ...c, [g.key]: s.index }))}>
              {s.index === index && <Check size={15} aria-hidden="true" />}{sizeName(s.item)}{qty[s.index] ? " ×" + qty[s.index] : ""}
            </button>)}
          </div>}
          {details && <p className="buyer-detail">{details}</p>}
          {priceText(item) && <p className="shared-price" data-ask={!!item.askForRate}>{priceText(item)}</p>}
          {!priceText(item) && g.sizes.length > 1 && <small>Sold by {item.unit.toLowerCase()}</small>}
        </div>
        {canEnquire && <div className="buyer-actions">
          <Quantity item={item} value={qty[index]} update={n => choose(index, n)} />
          <button type="button" className="buyer-ask" onClick={() => setReview(index)}
            aria-label={"Enquire about " + label(item)}><MessageCircle size={17} aria-hidden="true" />Enquire</button>
        </div>}
      </li>;
    })}</ul>
    {shown.length > limit && <button type="button" className="secondary buyer-more" onClick={() => setLimit(limit + pageSize)}>
      Show more products ({shown.length - limit} left)
    </button>}
    {(print || printing) && <ul className="buyer-paper">{snapshot.items.map((item, index) => {
      const photo = photoOf(snapshot, item);
      return <li key={index}>
        {photo && <img src={photo} alt={label(item)} />}
        <div><strong>{item.name}</strong>
          <p>{[item.category, item.brand, sizeName(item), item.unit, detailLine(item)].filter(Boolean).join(" · ")}</p></div>
        <b>{priceText(item)}</b>
      </li>;
    })}</ul>}
    <footer className="buyer-footer">
      <strong>{snapshot.businessName}</strong>
      {(contact?.address || contact?.city) && <span>{[contact.address, contact.city].filter(Boolean).join(", ")}</span>}
      {contact?.phone && contact.phone !== contact.whatsapp && <span>Phone +{contact.phone}</span>}
      {contact?.whatsapp && <span>WhatsApp +{contact.whatsapp}</span>}
    </footer>
    {!!count && canEnquire && <div className="buyer-enquiry" role="region" aria-label="Enquiry">
      <b aria-live="polite"><ShoppingBag size={18} aria-hidden="true" />{count} selected</b>
      <button type="button" className="primary" onClick={() => setReview("list")}>Review enquiry</button>
    </div>}
    {zoom && <Dialog title={zoom.title} className="buyer-zoom" close={() => setZoom(undefined)}>
      <img src={zoom.photo} alt={zoom.title} />
    </Dialog>}
    {review !== undefined && canEnquire && <EnquiryReview snapshot={snapshot}
      initial={review === "list" ? qty : { [review]: qty[review] || 1 }}
      save={review === "list" ? setQty : undefined} close={() => setReview(undefined)} />}
  </div>;
}
