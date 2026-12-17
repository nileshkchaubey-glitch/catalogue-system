import { useMemo } from "react";
import { ChevronDown, ImageOff, Pencil, Share2 } from "lucide-react";
import { shareCardProducts } from "../../../shared/buyer-projection.mjs";
import { packingLine } from "../../../shared/packing.mjs";
import { effectiveMedia } from "../../../shared/brands.mjs";
import { money, type Family, type Variant, type Workspace } from "../../model";
import "./product-access.css";

type Snapshot = (variantId: string) => void;
export type ShareCards = ReadonlyMap<string, ReturnType<typeof shareCardProducts>[number]>;

export function useShareCards(workspace: Workspace): ShareCards {
  return useMemo(() => new Map(shareCardProducts(workspace).map(p => [p.id, p])), [workspace]);
}

export function ShareProduct({ variant, name, snapshot, disabled }: {
  variant?: Variant; name: string; snapshot: Snapshot; disabled?: boolean;
}) {
  const label = variant
    ? [name, variant.brand, variant.variant, variant.sku].filter(Boolean).join(" · ")
    : name;
  const hint = variant ? "Preview a card for " + label : "Choose a Ready size with an approved photo.";
  return <button type="button" className="secondary share-product"
    disabled={disabled || !variant} title={hint} aria-label={"Share " + label}
    onClick={() => variant && snapshot(variant.id)}>
    <Share2 size={15} aria-hidden="true" /> Share
  </button>;
}

export function ProductName({ name, expanded, toggle }: {
  name: string; expanded: boolean; toggle: () => void;
}) {
  return <button type="button" className="size-disclosure" aria-expanded={expanded}
    title={expanded ? "Hide size details" : "Show size details"} onClick={toggle}>
    <span>{name}</span><ChevronDown size={16} aria-hidden="true" />
  </button>;
}

export function SizeDetails({ family, variants, cards, snapshot, edit }: {
  family: Family; variants: Variant[]; cards: ShareCards; snapshot: Snapshot;
  edit: (family: Family, id: string) => void;
}) {
  return <div className="size-breakdown" role="group" aria-label={"Details for " + family.name}>
    <div className="size-breakdown-title">
      <b>Size details</b>
      <span>Share Ready sizes with approved photos.</span>
    </div>
    {variants.map(v => {
      const card = cards.get(v.id);
      const photo = card?.photo ?? effectiveMedia(family, v).photo;
      const identity = [v.brand, v.variant, v.sku].filter(Boolean).join(" · ");
      const details = [packingLine(v), v.stockStatus, v.minOrder && "Min. " + v.minOrder + " " + (v.minOrderUnit ?? v.unit)].filter(Boolean);
      return <div key={v.id} className="size-breakdown-row" data-size-id={v.id}>
        <button type="button" className="size-open" onClick={() => edit(family, v.id)}
          aria-label={"Edit size " + identity}>
          {photo ? <img src={photo} alt="" loading="lazy"/> : <ImageOff size={18} aria-hidden="true" />}
          <span>
            <b>{identity}</b>
            {details.length > 0 && <span>{details.join(" · ")}</span>}
            <span className="size-offer" data-eligible={!!card}>
              {card ? (card.price ? money(card.price) + " / " + v.unit : "Ask for quote")
                : v.ready ? "Check photo" : "Draft"}
            </span>
          </span>
          <Pencil size={15} aria-hidden="true"/>
        </button>
        {card && <ShareProduct name={family.name} variant={v} snapshot={snapshot} />}
      </div>;
    })}
  </div>;
}
