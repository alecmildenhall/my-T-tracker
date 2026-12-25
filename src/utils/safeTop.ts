// src/utils/safeTop.ts
// Keeps the page below the clock after an iPhone is turned sideways and back.

/** In the installed app an iPhone reports how much of the top its clock takes
 *  (`env(safe-area-inset-top)`). After a turn it can go on reporting the
 *  sideways answer, zero, which put the Settings title under the clock until
 *  much later (seen in a recording, 2026-12-24). The space is the same every
 *  time the phone is upright, so this remembers the most it has reported at
 *  that width. styles.css uses whichever of the two is larger.
 *
 *  Returns a function that stops it. */
export function holdSafeTop(): () => void {
  const root = document.documentElement;
  const seen = new Map<number, number>();
  const look = () => {
    const { innerWidth: width, innerHeight: height } = window;
    let top = 0;
    // Only upright: sideways, a late report would still be the upright one.
    if (height > width) {
      const now = parseFloat(
        getComputedStyle(root).getPropertyValue("--safe-top-now"),
      );
      top = Math.max(now || 0, seen.get(width) ?? 0);
      seen.set(width, top);
    }
    root.style.setProperty("--safe-top-seen", `${top}px`);
  };
  look();
  window.addEventListener("resize", look);
  return () => window.removeEventListener("resize", look);
}
