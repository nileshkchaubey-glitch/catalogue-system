import { useLayoutEffect, useRef } from "react";

// Menus, sheets, dialogs and decisions share one temporary history entry.
// Keep private form data, names, search terms and filters out of browser history.
const layers = new Set<() => void>();
const session = crypto.randomUUID();
let unwinding = false;
const guarded = () => history.state?.catalogueLayer === session;

function syncLayer() {
  if (unwinding) return;
  if (layers.size && !guarded()) {
    history.pushState({ ...history.state, catalogueLayer: session }, "");
  } else if (!layers.size && guarded()) {
    unwinding = true;
    history.back();
  }
}

window.addEventListener("popstate", event => {
  if (unwinding) {
    unwinding = false;
    syncLayer();
    return;
  }
  const close = [...layers].at(-1);
  if (close && !guarded()) {
    // A nested Back, rejected close, or unsaved decision can leave a layer open.
    close();
    queueMicrotask(syncLayer);
  } else if (guarded() && !close) {
    // Forward must never reopen an abandoned form.
    history.replaceState({ ...event.state, catalogueLayer: null }, "");
  }
});

export function registerBackLayer(close: () => void) {
  layers.add(close);
  syncLayer();
  return () => {
    layers.delete(close);
    // Selecting an item may replace a menu with an editor in the same commit.
    queueMicrotask(syncLayer);
  };
}

export function useBackLayer(open: boolean, close: () => void) {
  const latest = useRef(close);
  useLayoutEffect(() => { latest.current = close; });
  useLayoutEffect(() => {
    if (open) return registerBackLayer(() => latest.current());
  }, [open]);
}

// Use a separate in-memory map per signed-in workspace. A new login or reload
// cannot restore the previous owner's selections from a history entry.
export function useWorkspaceHistory<T>(key: string, view: T, restore: (view: T) => void) {
  const pages = useRef(new Map<string, { key: string; view: T; top: number }>());
  const current = useRef("");
  const apply = useRef(restore);
  useLayoutEffect(() => {
    apply.current = restore;
    const previous = pages.current.get(current.current);
    if (previous?.key === key) {
      previous.view = view;
      return;
    }
    const id = crypto.randomUUID();
    current.current = id;
    pages.current.set(id, { key, view, top: 0 });
    const state = { ...history.state, cataloguePage: id, catalogueLayer: null };
    if (!previous || guarded()) history.replaceState(state, "");
    else history.pushState(state, "");
    if (previous) {
      window.scrollTo(0, 0);
      queueMicrotask(syncLayer);
    }
  });
  useLayoutEffect(() => {
    const old = history.scrollRestoration;
    history.scrollRestoration = "manual";
    const remember = () => {
      const page = pages.current.get(current.current);
      if (page && !layers.size) page.top = window.scrollY;
    };
    const visit = (event: PopStateEvent) => {
      const id = event.state?.cataloguePage;
      const page = pages.current.get(id);
      if (!page || id === current.current || layers.size) return;
      current.current = id;
      apply.current(page.view);
      requestAnimationFrame(() => {
        if (current.current !== id) return;
        document.querySelector<HTMLElement>("#workspace-content h1")?.focus({ preventScroll: true });
        window.scrollTo(0, page.top);
      });
    };
    window.addEventListener("scroll", remember, { passive: true });
    window.addEventListener("popstate", visit);
    return () => {
      window.removeEventListener("scroll", remember);
      window.removeEventListener("popstate", visit);
      history.scrollRestoration = old;
    };
  }, []);
}
