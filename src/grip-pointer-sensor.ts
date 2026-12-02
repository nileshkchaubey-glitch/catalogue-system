import type { Activators, SensorProps } from "@dnd-kit/core";

type GripPointerOptions = { distance?: number };

// Keep the release on the grip so subsequent clicks can reach their own controls.
export class GripPointerSensor {
  static activators: Activators<GripPointerOptions> = [{
    eventName: "onPointerDown",
    handler: ({ nativeEvent }: { nativeEvent: PointerEvent }, _options, { active }) =>
      nativeEvent.isPrimary && nativeEvent.button === 0 && !!active.activatorNode.current,
  }];

  autoScrollEnabled = true;

  constructor({ event, active, activeNode, options: { distance = 6 }, onStart, onMove, onEnd, onCancel, onAbort }: SensorProps<GripPointerOptions>) {
    const handle = activeNode.activatorNode.current!;
    const { pointerId, clientX, clientY } = event as PointerEvent;
    const initial = { x: clientX, y: clientY };
    const listeners = new AbortController();
    const { signal } = listeners;
    let dragging = false;

    function finish(cancelled: boolean) {
      listeners.abort();
      if (cancelled && handle.hasPointerCapture(pointerId)) handle.releasePointerCapture(pointerId);
      if (!dragging) onAbort(active);
      if (cancelled) onCancel();
      else onEnd();
    }

    handle.setPointerCapture(pointerId);
    handle.addEventListener("pointermove", move => {
      if (move.pointerId !== pointerId) return;
      const point = { x: move.clientX, y: move.clientY };
      if (!dragging) {
        if (Math.hypot(point.x - initial.x, point.y - initial.y) <= distance) return;
        dragging = true;
        onStart(initial);
      }
      onMove(point);
    }, { signal });
    handle.addEventListener("pointerup", up => {
      if (up.pointerId === pointerId) finish(false);
    }, { signal });
    const cancelPointer = (cancel: PointerEvent) => {
      if (cancel.pointerId === pointerId) finish(true);
    };
    handle.addEventListener("pointercancel", cancelPointer, { signal });
    handle.addEventListener("lostpointercapture", cancelPointer, { signal });
    handle.addEventListener("keydown", key => {
      if (key.key === "Escape") finish(true);
    }, { signal });
  }
}
