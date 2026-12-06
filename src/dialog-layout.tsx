import { useLayoutEffect, useRef, useState } from "react";
import type { PointerEvent, KeyboardEvent } from "react";
import { Maximize, Minimize } from "lucide-react";

type Preset = "default" | "compact" | "wide";
type Size = { preset: Preset } | { preset: "custom"; width: number; height: number };
type Preference = { size: Size; full: boolean };
type Handle = "width" | "height" | "corner";
type Drag = { pointer: number; x: number; y: number; width: number; height: number; rightAligned: boolean; initial: Preference };

const defaults: Preference = { size: { preset: "default" }, full: false };
const preferencePrefix = "catalogue-studio:dialog-layout:v1:";
const desktopLayout = "(min-width: 621px) and (not (pointer: coarse))";
const clamp = (value: number, min: number, max: number) => Math.round(Math.min(max, Math.max(Math.min(min, max), value)));

function readPreference(key: string): Preference {
  try {
    const preference = JSON.parse(localStorage.getItem(preferencePrefix + key) ?? "null");
    const preset = preference?.size?.preset;
    const full = preference?.full === true;
    if (preset === "default" || preset === "compact" || preset === "wide") return { size: { preset }, full };
    if (preset === "custom") {
      const { width, height } = preference.size;
      if (Number.isInteger(width) && Number.isInteger(height) && width >= 160 && height >= 160 && width <= 8192 && height <= 8192) {
        return { size: { preset, width, height }, full };
      }
    }
  } catch { /* A blocked or invalid local preference falls back to the default layout. */ }
  return defaults;
}

function customSize(width: number, height: number): Preference {
  return {
    size: { preset: "custom", width: clamp(width, 380, innerWidth - 32), height: clamp(height, 280, innerHeight - 32) },
    full: false,
  };
}

export function DialogLayoutControls({ layoutKey }: { layoutKey: string }) {
  const controls = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  const [preference, setPreference] = useState(() => readPreference(layoutKey));
  const current = useRef(preference);
  const dialog = () => controls.current?.closest("dialog");
  const shownPreset = preference.full ? "full" : preference.size.preset;

  function apply(next: Preference, persist: boolean) {
    current.current = next;
    setPreference(next);
    if (persist) {
      try { localStorage.setItem(preferencePrefix + layoutKey, JSON.stringify(next)); }
      catch { /* Resizing remains available when storage is disabled. */ }
    }
  }

  useLayoutEffect(() => {
    const element = controls.current?.closest("dialog");
    const viewport = window.visualViewport;
    if (!element || !viewport) return;
    const measure = () => {
      element.style.setProperty("--dialog-viewport-height", `${viewport.height}px`);
      element.style.setProperty("--dialog-viewport-top", `${viewport.offsetTop}px`);
    };
    measure();
    viewport.addEventListener("resize", measure);
    viewport.addEventListener("scroll", measure);
    return () => {
      viewport.removeEventListener("resize", measure);
      viewport.removeEventListener("scroll", measure);
      element.style.removeProperty("--dialog-viewport-height");
      element.style.removeProperty("--dialog-viewport-top");
    };
  }, []);

  useLayoutEffect(() => {
    const element = controls.current?.closest("dialog");
    if (!element) return;
    element.dataset.layout = shownPreset;
    if (preference.size.preset === "custom") {
      element.style.setProperty("--dialog-custom-width", `${preference.size.width}px`);
      element.style.setProperty("--dialog-custom-height", `${preference.size.height}px`);
    }
    return () => {
      delete element.dataset.layout;
      element.style.removeProperty("--dialog-custom-width");
      element.style.removeProperty("--dialog-custom-height");
    };
  }, [preference, shownPreset]);

  function startResize(event: PointerEvent<HTMLElement>) {
    const element = dialog();
    if (!element || !event.isPrimary || event.button !== 0 || !matchMedia(desktopLayout).matches) return;
    const { width, height } = element.getBoundingClientRect();
    drag.current = {
      pointer: event.pointerId, x: event.clientX, y: event.clientY, width, height,
      rightAligned: element.classList.contains("smart-edit-drawer"), initial: current.current,
    };
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function moveResize(event: PointerEvent<HTMLElement>, handle: Handle) {
    const active = drag.current;
    if (!active || active.pointer !== event.pointerId) return;
    const dx = event.clientX - active.x;
    const dy = event.clientY - active.y;
    // Centered dialogs grow symmetrically. The quick-edit drawer keeps its right edge fixed.
    const width = handle === "height" ? active.width : active.width + dx * (active.rightAligned ? -1 : 2);
    const height = handle === "width" ? active.height : active.height - dy * 2;
    apply(customSize(width, height), false);
  }

  function endResize(event: PointerEvent<HTMLElement>, cancelled: boolean) {
    const active = drag.current;
    if (!active || active.pointer !== event.pointerId) return;
    drag.current = null;
    if (current.current !== active.initial) apply(cancelled ? active.initial : current.current, !cancelled);
  }

  function keyResize(event: KeyboardEvent<HTMLButtonElement>) {
    const element = dialog();
    const widthStep = event.key === "ArrowRight" ? 32 : event.key === "ArrowLeft" ? -32 : 0;
    const heightStep = event.key === "ArrowUp" ? 32 : event.key === "ArrowDown" ? -32 : 0;
    if (!element || (!widthStep && !heightStep)) return;
    event.preventDefault();
    const { width, height } = element.getBoundingClientRect();
    apply(customSize(width + widthStep, height + heightStep), true);
  }

  function handlers(handle: Handle) {
    return {
      onPointerDown: startResize,
      onPointerMove: (event: PointerEvent<HTMLElement>) => moveResize(event, handle),
      onPointerUp: (event: PointerEvent<HTMLElement>) => endResize(event, false),
      onPointerCancel: (event: PointerEvent<HTMLElement>) => endResize(event, true),
      onLostPointerCapture: (event: PointerEvent<HTMLElement>) => endResize(event, true),
    };
  }

  return <div className="dialog-layout-controls" ref={controls}>
    <label className="dialog-size-label">Size
      <select className="dialog-size-select" aria-label="Dialog size" value={shownPreset} onChange={event => {
        const value = event.currentTarget.value;
        if (value === "full") apply({ ...current.current, full: true }, true);
        else if (value === "default" || value === "compact" || value === "wide") apply({ size: { preset: value }, full: false }, true);
      }}>
        <option value="default">Default</option>
        <option value="compact">Compact</option>
        <option value="wide">Wide</option>
        <option value="full">Full screen</option>
        {preference.size.preset === "custom" && <option value="custom" disabled>Custom</option>}
      </select>
    </label>
    <button className="secondary dialog-expand" type="button" onClick={() => apply({ ...current.current, full: !current.current.full }, true)}>
      {preference.full ? <Minimize size={16} aria-hidden="true" /> : <Maximize size={16} aria-hidden="true" />}
      {preference.full ? "Restore" : "Expand"}
    </button>
    {!preference.full && <>
      <span className="dialog-resize-height" aria-hidden="true" {...handlers("height")} />
      <span className="dialog-resize-width" aria-hidden="true" {...handlers("width")} />
      <button className="dialog-resize-corner" type="button" aria-label="Resize dialog with arrow keys"
        title="Drag to resize, or use the arrow keys" onKeyDown={keyResize} {...handlers("corner")} />
    </>}
  </div>;
}
