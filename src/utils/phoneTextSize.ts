// src/utils/phoneTextSize.ts
// Makes the app's text follow the text size chosen in an iPhone's own settings.

/** iOS body text at the usual setting, in px (Apple's Human Interface
 *  Guidelines, Typography). */
const USUAL = 17;
/** Small print here is small already, so the smaller settings stop early. */
const SMALLEST = 0.9;
/** Twice is what Apple asks for, and the most the app is checked at
 *  (scripts/smoke-pwa.mjs). */
const LARGEST = 2;

/** Safari ignores that setting unless a page uses Apple's own text style, and
 *  that style is 17px where this app is built on 16. So a hidden line of text
 *  uses the style, and the page grows or shrinks by however far that line is
 *  from usual: someone who never changed the setting sees no difference.
 *
 *  Only on iPhone and iPad. A Mac has the style too, at 13px and with no such
 *  setting. Chrome on Android offers no way to ask yet.
 *
 *  Returns a function that stops it. */
export function followPhoneTextSize(): () => void {
  const iOS =
    typeof CSS !== "undefined" &&
    CSS.supports("-webkit-touch-callout", "none") &&
    CSS.supports("font", "-apple-system-body");
  if (!iOS) return () => {};

  const root = document.documentElement;
  // For the few sizes that grow less on an iPhone (styles.css).
  root.dataset.phoneText = "";
  const line = document.createElement("span");
  line.dataset.textSize = "";
  line.setAttribute("aria-hidden", "true");
  line.textContent = "A";
  line.style.cssText =
    "font: -apple-system-body; position: absolute; top: 0; visibility: hidden; pointer-events: none;";
  document.body.append(line);

  const look = () => {
    const size = parseFloat(getComputedStyle(line).fontSize);
    if (!(size > 0)) return;
    const scale = Math.min(LARGEST, Math.max(SMALLEST, size / USUAL));
    root.style.fontSize = scale === 1 ? "" : `${scale * 100}%`;
  };
  look();
  // The line changes size with the setting, even while the app is open. And a
  // look on the way back from Settings, in case that was missed.
  const watcher =
    typeof ResizeObserver === "undefined" ? null : new ResizeObserver(look);
  watcher?.observe(line);
  document.addEventListener("visibilitychange", look);
  return () => {
    watcher?.disconnect();
    document.removeEventListener("visibilitychange", look);
    line.remove();
    delete root.dataset.phoneText;
    root.style.fontSize = "";
  };
}
