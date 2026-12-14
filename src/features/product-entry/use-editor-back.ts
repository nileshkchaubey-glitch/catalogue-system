import { useEffect, useLayoutEffect, useRef } from "react";

// One same-document entry while dirty. Back restores the guard before asking
// so Keep Editing and retrying a failed save never expose the previous page.
export function useEditorBack(dirty: boolean, cancel: () => void) {
  const latest = useRef(cancel);
  useLayoutEffect(() => { latest.current = cancel; });
  useEffect(() => {
    if (!dirty) return;
    const id = crypto.randomUUID();
    const guard = () => history.pushState({...history.state, productEdit:id}, "");
    const back = () => {
      if (history.state?.productEdit === id) return;
      guard();
      latest.current();
    };
    guard();
    window.addEventListener("popstate", back);
    return () => {
      window.removeEventListener("popstate", back);
      if (history.state?.productEdit === id) history.back();
    };
  }, [dirty]);
}
