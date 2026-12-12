// "Show test tools" switch: off by default, remembered on this device only.
import { useEffect, useState } from "react";
const key = "catalogue-studio.show-test-tools";
const event = "catalogue-studio:test-tools";
export function readTestTools() { try { return localStorage.getItem(key) === "on"; } catch { return false; } }
export function setTestTools(on: boolean) {
  try { if (on) localStorage.setItem(key, "on"); else localStorage.removeItem(key); } catch { /* storage unavailable */ }
  window.dispatchEvent(new Event(event));
}
export function useTestTools() {
  const [on, setOn] = useState(readTestTools);
  useEffect(() => { const sync = () => setOn(readTestTools()); window.addEventListener(event, sync); return () => window.removeEventListener(event, sync); }, []);
  return on;
}
export const isTestName = (name: string) => /^test\b/i.test(name.trim());
