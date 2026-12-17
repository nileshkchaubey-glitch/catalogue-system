import { useLayoutEffect, useRef } from "react";
import type { KeyboardEvent } from "react";
// Keep the selected size in view after a copy, move, or direct arrival from Rates.
// Scroll the strip only so the editor never jumps away from the photo.
export function useVariantStrip(id: string, index: number) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const frame = requestAnimationFrame(() => {
      const strip = ref.current;
      const item = strip?.querySelector<HTMLButtonElement>("button[aria-pressed=true]");
      if (!strip || !item || strip.scrollWidth <= strip.clientWidth) return;
      const box = strip.getBoundingClientRect(), target = item.getBoundingClientRect();
      if (target.left < box.left) strip.scrollLeft += target.left - box.left - 4;
      else if (target.right > box.right) strip.scrollLeft += target.right - box.right + 4;
    });
    return () => cancelAnimationFrame(frame);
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
