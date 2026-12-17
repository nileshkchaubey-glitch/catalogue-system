import { useLayoutEffect, useRef, useState } from "react";
import { ChevronDown, History, Pencil, X } from "lucide-react";
import type { Family } from "../../model";
import { CategoryIcon, placeMenu } from "../../ui";
import { useBackLayer } from "../../workspace-history";
import { productPhoto } from "./view.mjs";
import "./recent-products.css";

type Props = {
  families: Family[];
  lastAddedId: string;
  edit: (family: Family) => void;
};

export function RecentProducts({ families, lastAddedId, edit }: Props) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDetailsElement>(null);
  const trigger = useRef<HTMLElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const initialItem = useRef(0);
  const items = () => Array.from(panel.current?.querySelectorAll<HTMLButtonElement>(".recent-product") ?? []);

  function close() {
    trigger.current?.focus({ preventScroll: true });
    setOpen(false);
  }

  useBackLayer(open, close);

  useLayoutEffect(() => {
    const menu = panel.current;
    const button = trigger.current;
    if (!open || !menu || !button) return;
    const place = () => placeMenu(button, menu);
    const outside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    place();
    const first = items().at(initialItem.current);
    first?.focus({ preventScroll: true });
    if (initialItem.current === -1) first?.scrollIntoView({ block: "nearest" });
    window.addEventListener("resize", place);
    window.visualViewport?.addEventListener("resize", place);
    document.addEventListener("pointerdown", outside);
    return () => {
      window.removeEventListener("resize", place);
      window.visualViewport?.removeEventListener("resize", place);
      document.removeEventListener("pointerdown", outside);
    };
  }, [open]);

  return <details ref={root} className="latest-additions" aria-label="Latest product additions"
    open={open} onBlur={event => {
      if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setOpen(false);
    }}
    onKeyDown={event => {
      if (event.key === "Escape" && open) {
        event.preventDefault();
        event.stopPropagation();
        close();
        return;
      }
      if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
      if (!open && (event.key === "Home" || event.key === "End")) return;
      event.preventDefault();
      if (!open) {
        initialItem.current = event.key === "ArrowUp" ? -1 : 0;
        setOpen(true);
        return;
      }
      const rows = items();
      const current = rows.indexOf(event.target as HTMLButtonElement);
      const next = event.key === "Home" ? 0 : event.key === "End" ? -1 :
        event.key === "ArrowUp" ? Math.max(-1, current - 1) : (current + 1) % rows.length;
      rows.at(next)?.focus();
    }}>
    <summary ref={trigger} aria-label="Recent products" onClick={event => {
      event.preventDefault();
      initialItem.current = 0;
      setOpen(!open);
    }}>
      <History size={16} aria-hidden="true" />
      <span>Recent<span className="recent-long-label"> products</span></span>
      <ChevronDown size={14} aria-hidden="true" />
    </summary>
    {open && <div ref={panel} className="recent-products-panel">
      <strong>Recently added</strong>
      <div className="recent-product-list">
        {families.slice(-10).reverse().map(family => {
          const photo = productPhoto(family);
          const count = family.variants.length;
          const brands = [...new Set(family.variants.map(v => v.brand).filter(Boolean))];
          const brand = brands.length > 1 ? brands.length + " brands" : brands[0];
          const sizes = count === 1 ? family.variants[0].variant || "1 size" : count + " sizes";
          return <button key={family.id} type="button" className="recent-product" onClick={() => {
            close();
            edit(family);
          }}>
            {photo ? <img src={photo} alt="" loading="lazy" /> : <CategoryIcon category={family.category} />}
            <span>
              <b>{family.name}</b>
              <small>{[family.category, brand, sizes].filter(Boolean).join(" · ")}</small>
              {family.id === lastAddedId && <small className="recent-saved">Just saved</small>}
            </span>
            <span className="recent-edit"><Pencil size={14} aria-hidden="true" />Edit</span>
          </button>;
        })}
      </div>
      <button type="button" className="recent-close" aria-label="Close recent products" onClick={close}>
        <X size={17} aria-hidden="true" />
      </button>
    </div>}
  </details>;
}
