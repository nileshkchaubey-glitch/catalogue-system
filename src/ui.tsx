import { labels } from "./labels";
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import {
  X,
  Ellipsis,
  Leaf,
  Layers3,
  Package,
  Container,
  ScrollText,
  CupSoda,
  UtensilsCrossed,
  ChevronRight,
  BookOpen,
  PanelTop,
} from "lucide-react";
import { categories } from "./model";
export const icons = [
  Leaf,
  Layers3,
  Package,
  Container,
  ScrollText,
  CupSoda,
  UtensilsCrossed,
];
export const colors = [
  "sage",
  "apricot",
  "blue",
  "slate",
  "violet",
  "rose",
  "ochre",
];
export function CategoryIcon({ category }: { category: string }) {
  const i = Math.max(
    0,
    categories.findIndex((c) => c === category),
  );
  const Icon = icons[i % icons.length];
  return (
    <span className={"tileicon " + colors[i % colors.length]}>
      <Icon size={23} strokeWidth={1.65} />
    </span>
  );
}
export function Dialog({
  title,
  children,
  close,
  restoreFocusTo,
}: {
  title: string;
  children: ReactNode;
  close: () => void;
  restoreFocusTo?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dlg = ref.current;
    const opener = document.activeElement;
    dlg?.showModal();
    dlg?.querySelector<HTMLElement>("[data-dialog-focus]")?.focus();
    // Close before unmount removes the dialog so native focus returns to its opener.
    return () => {
      dlg?.close();
      if (restoreFocusTo) requestAnimationFrame(() => {
        if (!opener?.isConnected && document.activeElement === document.body &&
          !document.querySelector("dialog[open]")) {
          document.querySelector<HTMLElement>(restoreFocusTo)?.focus({ preventScroll: true });
        }
      });
    };
  }, [restoreFocusTo]);
  return (
    <dialog
      ref={ref}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      aria-label={title}
    >
      <header>
        <h2>{title}</h2>
        <button className="iconbtn" aria-label="Close dialog" onClick={close}>
          <X />
        </button>
      </header>
      {children}
    </dialog>
  );
}
export function Hero({ open }: { open: () => void }) {
  return (
    <section className="hero">
      <div className="hero-copy">
        <span className="hero-label">
          <BookOpen size={15} /> Featured collection
        </span>
        <h2>Restaurant &amp; Takeaway</h2>
        <p>Choose the products you want restaurant buyers to see.</p>
        <button className="light" onClick={open}>
          View collection <ChevronRight size={16} />
        </button>
      </div>
      <div className="sheets" aria-hidden="true">
        <div className="sheet back" />
        <div className="sheet middle" />
        <div className="sheet cover">
          <PanelTop size={23} />
          <b>CATALOG</b>
          <i />
          <i />
        </div>
      </div>
    </section>
  );
}

type MenuAction = { label: string; run: () => void; disabled?: boolean };

export function MoreMenu({ actions }: { actions: MenuAction[] }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const initialItem = useRef(0);
  const menuId = useId();
  const items = () => Array.from(menu.current?.querySelectorAll<HTMLButtonElement>("[role=menuitem]:enabled") ?? []);

  function close(restore: boolean) {
    if (restore) trigger.current?.focus();
    setOpen(false);
  }

  useLayoutEffect(() => {
    if (open) items().at(initialItem.current)?.focus();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open]);

  return <div className="more-menu" ref={root} onBlur={event => {
    if (!event.currentTarget.contains(event.relatedTarget)) close(false);
  }}>
    <button ref={trigger} type="button" className="secondary"
      disabled={actions.every(action => action.disabled)}
      aria-haspopup="menu" aria-expanded={open} aria-controls={open ? menuId : undefined}
      onClick={() => {
        initialItem.current = 0;
        if (open) close(true);
        else setOpen(true);
      }}
      onKeyDown={event => {
        if (event.key === "ArrowDown" || event.key === "ArrowUp") {
          event.preventDefault();
          initialItem.current = event.key === "ArrowUp" ? -1 : 0;
          if (open) items().at(initialItem.current)?.focus();
          else setOpen(true);
        } else if (event.key === "Escape" && open) close(true);
      }}>
      <Ellipsis size={17} aria-hidden="true" /> {labels.more}
    </button>
    {open && <div className="more-options" ref={menu} id={menuId} role="menu" aria-label={labels.moreActions}
      onKeyDown={event => {
        const entries = items();
        const current = entries.indexOf(document.activeElement as HTMLButtonElement);
        if (event.key === "Escape") {
          event.preventDefault();
          close(true);
          return;
        }
        if (event.key === "Tab") {
          close(true);
          return;
        }
        const next = {
          ArrowDown: (current + 1) % entries.length,
          ArrowUp: (current - 1 + entries.length) % entries.length,
          Home: 0,
          End: entries.length - 1,
        }[event.key];
        if (next === undefined) return;
        event.preventDefault();
        entries[next]?.focus();
      }}>
      {actions.map(action => <button key={action.label} type="button" role="menuitem" tabIndex={-1}
        disabled={action.disabled} onClick={() => {
          close(true);
          action.run();
        }}>{action.label}</button>)}
    </div>}
  </div>;
}
