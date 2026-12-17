import { useBackLayer } from "./workspace-history";
import { labels } from "./labels";
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { Fragment, type ReactNode } from "react";
import {
  X,
  ArrowLeft,
  Ellipsis,
  Leaf,
  Layers3,
  Package,
  Container,
  ScrollText,
  CupSoda,
  UtensilsCrossed,
} from "lucide-react";
import { categories } from "./model";
import { DialogLayoutControls } from "./dialog-layout";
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
export function CategoryLabel({category, departments}:{category:string;departments:Record<string,string[]>}) {
  const department=Object.keys(departments).find(key=>departments[key].includes(category));
  const index=Array.from(department||category).reduce((sum,char)=>sum+char.charCodeAt(0),0)%4;
  return <span className="category-label" data-category-tone={index} title={department||category}>{category}</span>;
}
export function StatusLegend() {
  return <div className="status-legend" aria-label="Colour guide">
    <span data-tone="missing">! Missing / error</span>
    <span data-tone="pending">Draft / review</span>
    <span data-tone="success">Ready / saved</span>
    <span data-tone="action">Edit / enter</span>
  </div>;
}
export function CategoryIcon({ category }: { category: string }) {
  const i = Math.max(
    0,
    categories.findIndex((c) => c === category),
  );
  const Icon = icons[i % icons.length];
  return (
    <span className={"tileicon " + colors[i % colors.length]} aria-hidden="true">
      <Icon size={23} strokeWidth={1.65} />
    </span>
  );
}
export function Dialog({
  title,
  children,
  close,
  back,
  backLabel,
  dialogRef,
  restoreFocusTo,
  className,
  layoutKey,
}: {
  title: string;
  children: ReactNode;
  close: () => void;
  back?: () => void;
  backLabel?: string;
  dialogRef?: React.RefObject<HTMLDialogElement | null>;
  restoreFocusTo?: string;
  className?: string;
  layoutKey?: string;
}) {
  const localRef = useRef<HTMLDialogElement>(null);
  const ref = dialogRef ?? localRef;
  useBackLayer(true, back ?? close);
  const cancelRef = useRef(back ?? close);
  useLayoutEffect(() => { cancelRef.current = back ?? close; });
  useLayoutEffect(() => {
    const dlg = ref.current;
    const cancel = (event: Event) => { event.preventDefault(); event.stopPropagation(); cancelRef.current(); };
    dlg?.addEventListener("cancel", cancel);
    dlg?.showModal();
    const initialFocus = dlg?.querySelector<HTMLElement>("[data-dialog-focus]");
    if (initialFocus) initialFocus.focus();
    else if (document.activeElement?.closest(".dialog-layout-controls")) {
      dlg?.querySelector<HTMLButtonElement>(":scope > header > .iconbtn")?.focus({ preventScroll: true });
    }
    // Close before unmount removes the dialog so native focus returns to its opener.
    return () => {
      dlg?.removeEventListener("cancel", cancel);
      dlg?.close();
      if (restoreFocusTo) requestAnimationFrame(() => {
        if (document.activeElement === document.body && !document.querySelector("dialog[open]")) {
          document.querySelector<HTMLElement>(restoreFocusTo)?.focus({ preventScroll: true });
        }
      });
    };
  }, [ref, restoreFocusTo]);
  return (
    <dialog
      ref={ref}
      className={className}
      data-edit-workspace={layoutKey || undefined}
      onKeyDown={event => {
        if (event.key !== "Escape" || event.defaultPrevented || event.nativeEvent.isComposing ||
          (event.target as HTMLElement).closest("dialog") !== event.currentTarget ||
          document.querySelector("dialog[data-confirm][open]")) return;
        // Handle physical Escape before the browser's close watcher. Repeated native
        // close requests may be non-cancelable after the first canceled request.
        event.preventDefault();
        event.stopPropagation();
        if (!event.repeat) cancelRef.current();
      }}
      aria-label={title}
    >
      <header>
        {backLabel && <button type="button" className="dialog-return link" onClick={close}>
          <ArrowLeft size={17} aria-hidden="true" />{backLabel}
        </button>}
        <h2>{title}</h2>
        {layoutKey && <DialogLayoutControls key={layoutKey} layoutKey={layoutKey} />}
        <button type="button" className="iconbtn" aria-label="Close dialog" onClick={close}>
          <X />
        </button>
      </header>
      {children}
    </dialog>
  );
}
type MenuAction = { group?: string; label: string; run: () => void; disabled?: boolean; danger?: boolean };

export function placeMenu(button: HTMLElement, panel: HTMLElement) {
  // Always measure from the trigger again when the viewport changes.
  panel.style.translate = "";
  panel.style.maxHeight = "";
  const bounds = button.getBoundingClientRect();
  const dialog = button.closest("dialog")?.getBoundingClientRect();
  const navigation = document.querySelector<HTMLElement>(".rail nav");
  const railTop = !dialog && navigation && getComputedStyle(navigation).position === "fixed"
    ? navigation.getBoundingClientRect().top : Infinity;
  const viewportTop = window.visualViewport?.offsetTop ?? 0;
  const viewportBottom = viewportTop + (window.visualViewport?.height ?? innerHeight);
  const below = Math.min(viewportBottom, dialog?.bottom ?? Infinity, railTop) - bounds.bottom - 8;
  const above = bounds.top - Math.max(viewportTop, dialog?.top ?? 0) - 8;
  const upwards = below < panel.offsetHeight && above > below;
  const viewportLeft = window.visualViewport?.offsetLeft ?? 0;
  const left = Math.max(viewportLeft, dialog?.left ?? 0) + 8;
  const right = Math.min(viewportLeft + (window.visualViewport?.width ?? innerWidth), dialog?.right ?? Infinity) - 8;
  panel.style.maxWidth = `${Math.max(44, right - left)}px`;
  const menuBounds = panel.getBoundingClientRect();
  const offset = menuBounds.left < left ? left - menuBounds.left : Math.min(0, right - menuBounds.right);
  panel.style.translate = `${offset}px`;
  panel.dataset.placement = upwards ? "above" : "below";
  panel.style.maxHeight = `${Math.max(44, upwards ? above : below)}px`;
}

export function MoreMenu({ actions, name, compact }: { actions: MenuAction[]; name?: string; compact?: boolean }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  useBackLayer(open, () => close(true));
  const initialItem = useRef(0);
  const menuId = useId();
  const items = () => Array.from(menu.current?.querySelectorAll<HTMLButtonElement>("[role=menuitem]:enabled") ?? []);

  function close(restore: boolean) {
    if (restore) trigger.current?.focus();
    setOpen(false);
  }

  useLayoutEffect(() => {
    const panel = menu.current;
    const button = trigger.current;
    if (!open || !panel || !button) return;
    const place = () => placeMenu(button, panel);
    place();
    window.addEventListener("resize", place);
    window.visualViewport?.addEventListener("resize", place);
    const first = items().at(initialItem.current);
    first?.focus({ preventScroll: true });
    if (first && initialItem.current === -1) panel.scrollTop = panel.scrollHeight;
    return () => {
      window.removeEventListener("resize", place);
      window.visualViewport?.removeEventListener("resize", place);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open]);

  return <div className="more-menu" data-open={open} ref={root} onBlur={event => {
    if (!event.currentTarget.contains(event.relatedTarget)) close(false);
  }}>
    <button ref={trigger} type="button" className="secondary"
      disabled={actions.every(action => action.disabled)}
      aria-label={name}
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
        } else if (event.key === "Escape" && open) { event.preventDefault(); event.stopPropagation(); close(true); }
      }}>
      <Ellipsis size={17} aria-hidden="true" /> {!compact && (name ?? labels.more)}
    </button>
    {open && <div className="more-options" ref={menu} id={menuId} role="menu" aria-label={name ?? labels.moreActions}
      onKeyDown={event => {
        const entries = items();
        const current = entries.indexOf(document.activeElement as HTMLButtonElement);
        if (event.key === "Escape") {
          event.preventDefault();
          event.stopPropagation();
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
      {actions.map(action => <Fragment key={action.label}>
        {action.group && <span className="menu-group" role="presentation">{action.group}</span>}
        <button type="button" role="menuitem" tabIndex={-1}
        disabled={action.disabled} data-tone={action.danger ? "danger" : undefined} onClick={() => {
          close(true);
          action.run();
        }}>{action.label}</button></Fragment>)}
    </div>}
  </div>;
}
