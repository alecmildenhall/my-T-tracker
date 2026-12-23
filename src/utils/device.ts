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

export type Device = "iphone" | "android" | "computer";

/** Which device's steps to show first. An iPad counts as an iPhone: the steps
 *  are the same. Every device's steps are one tap away, so a wrong guess costs
 *  a tap and nothing else. */
export function deviceKind(
  nav: Pick<Navigator, "userAgent" | "maxTouchPoints"> = navigator,
): Device {
  if (isAppleMobile(nav)) return "iphone";
  return /Android/.test(nav.userAgent) ? "android" : "computer";
}

/** Safari itself on an iPhone or iPad, which erases a website's data after 7
 *  days of use without that site (https://webkit.org/tracking-prevention/).
 *  Other browsers there also say "Safari/", so they are ruled out by the name
 *  each adds. */
export function isMobileSafari(
  nav: Pick<Navigator, "userAgent" | "maxTouchPoints"> = navigator,
): boolean {
  return (
    isAppleMobile(nav) &&
    /Version\/.*Safari\//.test(nav.userAgent) &&
    !/CriOS|FxiOS|EdgiOS|OPT\/|OPiOS|DuckDuckGo|Brave/.test(nav.userAgent)
  );
}

/** Whether an installed copy of the app would keep separate shots from this
 *  browser: always on iPhone and iPad, and for apps Safari adds to a Mac's
 *  Dock. A backup made in the browser would then miss the app's shots, so when
 *  in doubt the instructions send people to the app itself. */
export function appKeepsItsOwnShots(
  nav: Pick<Navigator, "userAgent" | "maxTouchPoints"> = navigator,
): boolean {
  return (
    isAppleMobile(nav) ||
    // Chrome and others also say "Safari/", but not "Version/".
    /Macintosh.*Version\/.*Safari\//.test(nav.userAgent)
  );
}

/** Whether the app was opened from the home screen (or as an installed app on
 *  a computer) rather than in a browser tab. On iPhone the two keep separate
 *  data, so instructions differ. */
export function isOnHomeScreen(): boolean {
  return (
    // iPhone's own flag, older than the standard question below it.
    (navigator as { standalone?: boolean }).standalone === true ||
    (typeof window.matchMedia === "function" &&
      window.matchMedia("(display-mode: standalone)").matches)
  );
}

/** Where this app is on the web, for someone reading its steps in the installed
 *  app, which shows no address. Read from the page, so it follows a move to
 *  another domain. */
export function appPage(): { href: string; address: string } {
  const { origin, host } = window.location;
  const base = import.meta.env.BASE_URL;
  return { href: origin + base, address: (host + base).replace(/\/$/, "") };
}

/** A phone's or tablet's browser, where the app isn't on the home screen. */
export function isPhoneBrowser(): boolean {
  return !isOnHomeScreen() && deviceKind() !== "computer";
}
