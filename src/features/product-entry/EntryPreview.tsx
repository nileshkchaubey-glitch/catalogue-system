import { useEffect, useState } from "react";
import { Image as ImageIcon } from "lucide-react";
import { brandKey, effectiveMedia } from "../../../shared/brands.mjs";
import { validPrice } from "../../../shared/quote-pricing.mjs";
import type { Family, Variant } from "../../model";
type PreviewVariant = Pick<Variant,"brand"|"variant"|"rate"|"overridePhoto">;
export function EntryPreview({product,variants,readyCount}:{
  product:Pick<Family,"name"|"photo"|"gallery"|"brandImages">;
  variants:PreviewVariant[];readyCount?:number;
}) {
  const brands=new Set(variants.map(v=>brandKey(v.brand)).filter(Boolean));
  const rates=variants.filter(v=>validPrice(v.rate)).length;
  const mediaCount=variants.filter(v=>effectiveMedia(product,v).photo).length;
  return <aside className="entry-preview" aria-label="Entry overview">
    <div className="entry-preview-cover">{product.photo?<img src={product.photo} alt="Main product cover"/>:<ImageIcon size={30} aria-hidden="true"/>}</div>
    <div className="entry-preview-title"><small>Product overview</small><h3>{product.name.trim()||"Untitled product"}</h3><small>Private workspace · {readyCount===undefined?"New draft":readyCount+" ready"}</small></div>
    <dl className="entry-metrics">
      <div><dt>Variants</dt><dd>{variants.length}</dd></div>
      <div><dt>Brands</dt><dd>{brands.size}</dd></div>
      <div data-tone={rates===variants.length?"success":"missing"}><dt>Rates set</dt><dd>{rates}/{variants.length}</dd></div>
      <div data-tone={mediaCount===variants.length?"success":"missing"}><dt>With photo</dt><dd>{mediaCount}/{variants.length}</dd></div>
    </dl>
  </aside>;
}
export function useEntryThumbnail(blob?: Blob) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    const next = blob ? URL.createObjectURL(blob) : "";
    setUrl(next);
    return () => { if (next) URL.revokeObjectURL(next); };
  }, [blob]);
  return url;
}

export function VariantImage({product,variant,pending}:{product:Pick<Family,"photo"|"gallery"|"brandImages">;variant:PreviewVariant;pending?:Blob|string}) {
  const localThumbnail = useEntryThumbnail(typeof pending === "string" ? undefined : pending);
  const thumbnail = typeof pending === "string" ? pending : localThumbnail;
  const media=effectiveMedia(product,thumbnail ? { ...variant, overridePhoto: thumbnail } : variant);
  const label=media.source==="brand"?"Brand photo":media.source==="variant"?"Size photo":media.source==="main"?"Shared photo":"No photo";
  return <span className="entry-variant-photo" title={label} data-tone={media.photo?"neutral":"missing"}>
    {media.photo?<img src={media.photo} alt=""/>:<ImageIcon size={18} aria-hidden="true"/>}<small>{label}</small>
  </span>;
}
