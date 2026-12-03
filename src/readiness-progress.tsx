import { useLayoutEffect, useRef } from "react";
import { useAnimate } from "motion/react-mini";

export function ReadinessProgress({ percent }: { percent: number }) {
  const [bar, animate] = useAnimate<HTMLSpanElement>();
  const previous = useRef(percent);

  useLayoutEffect(() => {
    const previousPercent = previous.current;
    previous.current = percent;
    if (previousPercent === percent || matchMedia("(prefers-reduced-motion: reduce)").matches || !bar.current) return;
    const playback = animate(bar.current, {
      transform: [`scaleX(${previousPercent / 100})`, `scaleX(${percent / 100})`],
    }, { duration: 0.24, ease: "easeOut" });
    return () => playback.cancel();
  }, [animate, bar, percent]);

  return <div className="smart-progress" role="progressbar" aria-label="Catalogue readiness"
    aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
    <span ref={bar} style={{ transform: `scaleX(${percent / 100})` }} />
  </div>;
}
