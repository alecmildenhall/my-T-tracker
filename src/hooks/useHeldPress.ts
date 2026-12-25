// src/hooks/useHeldPress.ts
// Keeps a pressed tab looking selected until it IS the selected one.
//
// `:active` ends when the finger lifts, but the tap itself arrives a moment
// later: on an iPhone the tab went blank for 30 to 50 ms in between. So the
// press is held in state (`data-held`, styled exactly like the selected tab)
// and the click handler lets go of it in the same render that selects the tab.
import { useCallback, useEffect, useState } from "react";
import type { PointerEvent as ReactPointerEvent } from "react";

/** How long after the finger lifts to wait for a tap that may not come. */
const NO_CLICK_MS = 300;

interface HeldPress<Id> {
  /** Spread on each tab's button. */
  heldProps: (id: Id) => {
    "data-held": "" | undefined;
    onPointerDown: (e: ReactPointerEvent) => void;
  };
  /** Call in the click handler, beside the change of tab. */
  release: () => void;
}

export function useHeldPress<Id>(): HeldPress<Id> {
  // A new object for every press, so a second press of the same tab restarts
  // the effect and drops the first one's timer.
  const [press, setPress] = useState<{ id: Id; pointerId: number } | null>(
    null,
  );
  const release = useCallback(() => setPress(null), []);

  useEffect(() => {
    if (!press) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const onUp = (e: PointerEvent) => {
      if (e.pointerId !== press.pointerId) return;
      clearTimeout(timer);
      timer = setTimeout(release, NO_CLICK_MS);
    };
    const onCancel = (e: PointerEvent) => {
      if (e.pointerId === press.pointerId) release();
    };
    // On the window: the finger can lift anywhere.
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onCancel);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onCancel);
    };
  }, [press, release]);

  return {
    heldProps: (id) => ({
      "data-held": press?.id === id ? "" : undefined,
      onPointerDown: (e) => {
        // A right click never becomes a tap, and nor does Ctrl and a click on a
        // Mac. Their lift may never be reported, which would leave it lit.
        if (e.button !== 0 || e.ctrlKey) return;
        setPress({ id, pointerId: e.pointerId });
      },
    }),
    release,
  };
}
