import { useLayoutEffect, useRef } from "react";
import type { KeyboardEvent } from "react";
import { ChevronRight, Images, Settings2 } from "lucide-react";
import "../../styles/product-workbench.css";

function jump(button: HTMLButtonElement, selector: string) {
  const target = button.form?.querySelector<HTMLElement>(selector);
  target?.focus({ preventScroll: true });
  target?.scrollIntoView({ block: "center", behavior: "instant" });
}

export function WorkbenchContext({ department, category }: { department: string; category: string }) {
  return <div className="workbench-context">
    <span>{department || "Choose department"} <ChevronRight size={14} aria-hidden="true"/> {category || "Choose category"}</span>
    <button type="button" className="link" onClick={event => jump(event.currentTarget, ".product-details select")}>
      <Settings2 size={16} aria-hidden="true"/> Details
    </button>
    <button type="button" className="link" onClick={event => jump(event.currentTarget, ".family-media")}>
      <Images size={16} aria-hidden="true"/> Shared photos
    </button>
  </div>;
}

// Keep the selected size in view after a copy, move, or direct arrival from Rates.
// Scroll the strip only so the editor never jumps away from the photo.
export function useVariantStrip(id: string, index: number) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const strip = ref.current;
    const item = strip?.querySelector<HTMLButtonElement>("button[aria-pressed=true]");
    if (!strip || !item || strip.scrollWidth <= strip.clientWidth) return;
    const box = strip.getBoundingClientRect(), target = item.getBoundingClientRect();
    if (target.left < box.left) strip.scrollLeft += target.left - box.left - 4;
    else if (target.right > box.right) strip.scrollLeft += target.right - box.right + 4;
  }, [id, index]);
  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const buttons = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>("button:enabled"));
    const current = buttons.indexOf(event.target as HTMLButtonElement);
    if (current === -1) return;
    const next = event.key === "ArrowLeft" ? current - 1 : event.key === "ArrowRight" ? current + 1 :
      event.key === "Home" ? 0 : event.key === "End" ? buttons.length - 1 : undefined;
    if (next === undefined) return;
    event.preventDefault();
    const target = buttons[next];
    if (!target || next === current) return;
    target.focus({ preventScroll: true });
    target.click();
  }
  return { ref, onKeyDown };
}
