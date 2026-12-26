// src/hooks/useHeldPress.ts
// A tab lights up the moment it is touched, and lighting up means it switches.
//
// A phone reports a touch twice: the finger going down and up (pointer events),
// and then, separately, the tap (`click`). The tap is the phone's own judgement,
// and an iPhone drops it when the finger slides a little, rests too long, or
// lands while the page is still settling. Tabs used to light up on the first and
// switch on the second, so sometimes one lit up and nothing happened (seen on an
// iPhone, 2026-12-26). So when no click follows the lift, the lift switches.
//
// It waits for the click rather than going first, because the click is aimed at
// whatever is under the finger by then: switching moves the page, and the same
// tap would press something on the new screen, such as Delete.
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

/** How long after the finger lifts on a tab to wait for its click. An iPhone
 *  takes 30 to 50 ms. */
export const NO_CLICK_MS = 150;

/** How much later than that a click can still belong to the same touch. */
const LATE_CLICK_MS = 500;

/** How long a tab stays lit after a lift that chose nothing. */
const LET_GO_MS = 300;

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

/** Drops this touch's click if it comes after all. The page has moved by now, so
 *  it would press whatever is under the finger. Ends at the next touch. */
function dropLateClick() {
  const done = () => {
    clearTimeout(timer);
    window.removeEventListener("click", drop, true);
    window.removeEventListener("pointerdown", done, true);
  };
  const drop = (e: MouseEvent) => {
    // A keyboard's or a screen reader's click, which no finger made.
    if (e.detail === 0) return;
    e.preventDefault();
    e.stopPropagation();
    done();
  };
  const timer = setTimeout(done, LATE_CLICK_MS);
  window.addEventListener("click", drop, true);
  window.addEventListener("pointerdown", done, true);
}

/** Returns the props to spread on each tab's button. */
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
    // Only this press: a new one may already have taken its place.
    const letGo = () => setPress((now) => (now === press ? null : now));
    const onUp = (e: PointerEvent) => {
      if (e.pointerId !== press.pointerId) return;
      clearTimeout(timer);
      timer = choosesTab(press, e)
        ? setTimeout(() => {
            // Switching can take away the field that has focus, and with no
            // click, nothing else moves it to the tab first.
            if (document.activeElement !== document.body)
              handOffFocus(press.tab);
            select(press.id);
            dropLateClick();
          }, NO_CLICK_MS)
        : setTimeout(letGo, LET_GO_MS);
    };
    const onCancel = (e: PointerEvent) => {
      if (e.pointerId === press.pointerId) letGo();
    };
    // A new touch while waiting: they have moved on, so it gets its own way.
    const onNextTouch = () => {
      if (timer !== undefined) letGo();
    };
    // On the window: the finger can lift anywhere.
    window.addEventListener("pointerdown", onNextTouch);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onCancel);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("pointerdown", onNextTouch);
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
