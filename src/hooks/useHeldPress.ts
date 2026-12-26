// src/hooks/useHeldPress.ts
// A tab lights up the moment it is touched, and lighting up means it switches.
//
// A phone reports a touch twice: the finger going down and up (pointer events),
// and then, separately, the tap (`click`). The tap is the phone's own judgement,
// and an iPhone drops it when the finger slides a little, rests too long, or
// lands while the page is still settling. Tabs used to light up on the first and
// switch on the second, so sometimes one lit up and nothing happened (seen on an
// iPhone, 2026-12-26). So the lift switches, and the click, when it comes, asks
// for the same tab again. It stays because a mouse, a keyboard and a screen
// reader have only that.
//
// Until then the press is held in state (`data-held`, styled exactly like the
// selected tab), because `:active` ends 30 to 50 ms before the click arrives. It
// is let go in the same render that selects the tab, so there is no blank moment.
//
// The other half is `touch-action` on .tabbar and .segments in styles.css: a
// finger that slides on a tab must not start a scroll, which cancels the touch.
import { useCallback, useEffect, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent } from "react";
import { handOffFocus } from "../utils/focus";
import { MIN_SWIPE_PX } from "./useSwipeBack";

/** How long after the finger lifts to wait for a tap that may not come. */
const NO_CLICK_MS = 300;

interface Press<Id> {
  id: Id;
  tab: HTMLElement;
  pointerId: number;
  x: number;
  y: number;
}

/** Whether this lift chooses the tab. Sliding off it is how you change your
 *  mind, and a slide as long as a swipe is one (useSwipeBack). A mouse always
 *  sends its click, so it needs no help. */
function choosesTab(press: Press<unknown>, e: PointerEvent): boolean {
  if (e.pointerType === "mouse") return false;
  const box = press.tab.getBoundingClientRect();
  return (
    e.clientX >= box.left &&
    e.clientX < box.right &&
    e.clientY >= box.top &&
    e.clientY < box.bottom &&
    Math.hypot(e.clientX - press.x, e.clientY - press.y) < MIN_SWIPE_PX
  );
}

/** Returns the props to spread on each tab's button. `onSelect` can be called
 *  twice for one tap, so it must be safe to repeat. */
export function useHeldPress<Id>(onSelect: (id: Id) => void) {
  // A new object for every press, so a second press of the same tab restarts
  // the effect and drops the first one's timer.
  const [press, setPress] = useState<Press<Id> | null>(null);
  const onSelectRef = useRef(onSelect);
  useEffect(() => {
    onSelectRef.current = onSelect;
  });

  const select = useCallback((id: Id) => {
    setPress(null);
    onSelectRef.current(id);
  }, []);

  useEffect(() => {
    if (!press) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const letGo = () => setPress(null);
    const onUp = (e: PointerEvent) => {
      if (e.pointerId !== press.pointerId) return;
      if (choosesTab(press, e)) {
        // Switching can take away the field that has focus. The click moves
        // focus to the tab, so step in only if it never comes: focusing the tab
        // from here draws the keyboard's focus ring, which a tap should not.
        if (document.activeElement !== document.body)
          setTimeout(() => {
            if (document.activeElement === document.body) handOffFocus(press.tab);
          }, NO_CLICK_MS);
        return select(press.id);
      }
      clearTimeout(timer);
      timer = setTimeout(letGo, NO_CLICK_MS);
    };
    const onCancel = (e: PointerEvent) => {
      if (e.pointerId === press.pointerId) letGo();
    };
    // On the window: the finger can lift anywhere.
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onCancel);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onCancel);
    };
  }, [press, select]);

  return (id: Id) => ({
    "data-held": press?.id === id ? ("" as const) : undefined,
    onPointerDown: (e: ReactPointerEvent<HTMLElement>) => {
      // A right click never becomes a tap, and nor does Ctrl and a click on a
      // Mac. Their lift may never be reported, which would leave it lit.
      if (e.button !== 0 || e.ctrlKey) return;
      setPress({
        id,
        tab: e.currentTarget,
        pointerId: e.pointerId,
        x: e.clientX,
        y: e.clientY,
      });
    },
    onClick: () => select(id),
  });
}
