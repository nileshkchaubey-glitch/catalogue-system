import { useState } from "react";
import { english } from "../../model";

// Preserve validation rules; reveal missing values only after leaving a field or
// attempting the relevant action. Nonempty invalid values remain visible.
export function useEntryFieldFeedback() {
  const [attempted, setAttempted] = useState(false);
  const [touched, setTouched] = useState<Set<string>>(() => new Set());
  return {
    revealAll: () => setAttempted(true),
    reset: () => { setAttempted(false); setTouched(new Set()); },
    field(key: string, value: string, required: boolean) {
      const state = !value.trim()
        ? required ? (attempted || touched.has(key) ? "missing" : "required") : "optional"
        : english(value) ? "filled" : "invalid";
      return {
        "data-field-state": state,
        "aria-invalid": state === "missing" || state === "invalid" ? true : undefined,
        onBlur: () => setTouched(old => old.has(key) ? old : new Set([...old, key])),
      };
    },
  };
}
