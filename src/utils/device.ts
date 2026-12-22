// src/utils/device.ts

/** Whether this is an iPhone or iPad, in any browser. Read on the device and
 *  never sent anywhere.
 *
 *  Browsers offer no direct answer, so this reads the name they give
 *  themselves. Only for choosing which instructions to show: a wrong answer
 *  must never cost anyone their data. */
export function isAppleMobile(
  nav: Pick<Navigator, "userAgent" | "maxTouchPoints"> = navigator,
): boolean {
  if (/iPhone|iPad|iPod/.test(nav.userAgent)) return true;
  // An iPad, or an iPhone asking for desktop sites, calls itself a Mac. No Mac
  // has a touch screen.
  return /Macintosh/.test(nav.userAgent) && nav.maxTouchPoints > 1;
}
