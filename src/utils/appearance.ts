// src/utils/appearance.ts
//
// Light and dark mode, and the app icon. Both are display settings for this
// device, stored under their own key (see STORAGE_KEYS.display), never in the
// profile or a backup.
//
// "Automatic" is the default and stores nothing until someone picks:
// Chrome's guidance is a three-way System / Light / Dark control on a settings
// page, and Apple's HIG expects apps to follow the system. Nobody who leaves it
// alone ever sees the app disagree with their phone.

import { appKeepsItsOwnShots, isOnHomeScreen } from "./device";

export type Appearance = "system" | "light" | "dark";
export type Theme = "light" | "dark";
export type AppIconId = "shot" | "notebook" | "lines";

export interface DisplaySettings {
  /** Absent means never chosen, which follows the device like "system". */
  appearance?: Appearance;
  /** Absent means never chosen, which shows the Shot icon. */
  appIcon?: AppIconId;
}

/** Keep these names, and the icons' below, to one short word: three share a row
 *  on a phone, and one that wraps leaves a gap under the other two. */
export const APPEARANCES: ReadonlyArray<{ id: Appearance; label: string }> = [
  { id: "system", label: "Automatic" },
  { id: "light", label: "Light" },
  { id: "dark", label: "Dark" },
];

export interface AppIcon {
  id: AppIconId;
  label: string;
  svg: string;
  png: string;
  /** What a phone reads when the app is added to the home screen: its name,
   *  icon and colors. One per icon, because Android takes the icon from here. */
  manifest: string;
  /** The name under the icon. A discreet icon with "T Tracker" under it would
   *  give away what it is. */
  homeName: string;
  /** The page title: the browser tab, history, and an installed app's window
   *  bar. A discreet icon's follows its name for the same reason. */
  pageTitle: string;
}

/** Shot first, and the default: most people want to find a shot tracker fast.
 *  Notebook and Chart don't say what the app is for. Each drawing
 *  stays inside Android's adaptive-icon crop (a centred circle, 80% wide). */
// Under the build's base path, so the icons still load if the app is served
// from a sub-folder.
// A new picture needs a new folder: Chrome never looks again at an icon address
// it already has, so installed apps would keep the old one.
const iconFile = (name: string) => `${import.meta.env.BASE_URL}icons/2/${name}`;
const manifestFile = (id: AppIconId) =>
  `${import.meta.env.BASE_URL}manifest-${id}.webmanifest`;

export const APP_ICONS: ReadonlyArray<AppIcon> = [
  {
    id: "shot",
    label: "Shot",
    svg: iconFile("shot.svg"),
    png: iconFile("shot-180.png"),
    manifest: manifestFile("shot"),
    homeName: "T Tracker",
    pageTitle: "T-Shot Tracker",
  },
  {
    id: "notebook",
    label: "Notebook",
    svg: iconFile("notebook.svg"),
    png: iconFile("notebook-180.png"),
    manifest: manifestFile("notebook"),
    homeName: "Notebook",
    pageTitle: "Notebook",
  },
  {
    id: "lines",
    label: "Chart",
    svg: iconFile("lines.svg"),
    png: iconFile("lines-180.png"),
    manifest: manifestFile("lines"),
    homeName: "Tracker",
    pageTitle: "Tracker",
  },
];

export const appIconFor = (id: AppIconId): AppIcon =>
  APP_ICONS.find((i) => i.id === id) ?? APP_ICONS[0];

/** Each theme's page color: the browser bar (theme-color) and the canvas an
 *  overscroll bounce shows. Must equal `--bg` in styles.css (tested). */
export const THEME_PAGE_COLOR: Record<Theme, string> = {
  light: "#f5f0e8",
  dark: "#171513",
};

export const DARK_QUERY = "(prefers-color-scheme: dark)";

export function resolveTheme(appearance: Appearance, prefersDark: boolean): Theme {
  if (appearance === "light" || appearance === "dark") return appearance;
  return prefersDark ? "dark" : "light";
}

const isAppearance = (v: unknown): v is Appearance =>
  v === "system" || v === "light" || v === "dark";
const isAppIcon = (v: unknown): v is AppIconId =>
  APP_ICONS.some((i) => i.id === v);

/** The icon an installed app was added with, from the `#` in the address it
 *  opens at (its manifest's, or in Safari the page's own). A new copy can start with empty storage (always on iPhone), and would
 *  otherwise go by "T-Shot Tracker" behind a discreet icon. Only a starting
 *  point: an icon chosen in Settings wins. */
export function iconFromAddress(hash: string): AppIconId | undefined {
  const id = hash.slice(1);
  return isAppIcon(id) ? id : undefined;
}

/** Keeps only values it recognises: a value from a newer build or a hand-edit
 *  falls back to the default rather than being guessed at. */
export function sanitizeDisplaySettings(raw: unknown): DisplaySettings {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return {};
  const r = raw as Record<string, unknown>;
  const out: DisplaySettings = {};
  if (isAppearance(r.appearance)) out.appearance = r.appearance;
  if (isAppIcon(r.appIcon)) out.appIcon = r.appIcon;
  return out;
}

function metaTag(doc: Document, name: string): HTMLMetaElement {
  let m = doc.head.querySelector<HTMLMetaElement>(`meta[name="${name}"]`);
  if (!m) {
    m = doc.createElement("meta");
    m.name = name;
    doc.head.appendChild(m);
  }
  return m;
}

/** Puts the page in a theme: the attribute the stylesheet keys on, the
 *  browser-chrome tint, and the color-scheme hint for native controls. */
export function applyTheme(theme: Theme, doc: Document = document): void {
  doc.documentElement.dataset.theme = theme;
  metaTag(doc, "theme-color").content = THEME_PAGE_COLOR[theme];
  metaTag(doc, "color-scheme").content = theme;
}

function linkTag(doc: Document, rel: string): HTMLLinkElement {
  let l = doc.head.querySelector<HTMLLinkElement>(`link[rel="${rel}"]`);
  if (!l) {
    l = doc.createElement("link");
    l.rel = rel;
    doc.head.appendChild(l);
  }
  return l;
}

/** Points the tab icon, and the home screen icon and name, at the choice. A home
 *  screen web app keeps the icon it was added with, so this shows on the home
 *  screen only once the app is added again. On iPhone that copy starts empty
 *  and takes its icon from Safari's own Settings, not the installed app's, so
 *  the Settings hint there says to back up first and choose it in Safari. */
export function applyAppIcon(id: AppIconId, doc: Document = document): void {
  const icon = appIconFor(id);
  const tab = linkTag(doc, "icon");
  tab.type = "image/svg+xml";
  tab.setAttribute("href", icon.svg);
  // iPhone takes the icon and name from these two, others from the manifest.
  linkTag(doc, "apple-touch-icon").setAttribute("href", icon.png);
  metaTag(doc, "apple-mobile-web-app-title").content = icon.homeName;
  doc.title = icon.pageTitle;
  if (!appKeepsItsOwnShots()) {
    linkTag(doc, "manifest").setAttribute("href", icon.manifest);
    return;
  }
  // Safari reads the first manifest a page links and ignores later ones, so a
  // copy added after choosing Notebook was called "T Tracker" and thought it
  // was Shot. With no manifest it uses the page as it is when it's added,
  // address included, so the address says which icon the new copy has.
  if (isOnHomeScreen()) return;
  const { pathname, search } = window.location;
  window.history.replaceState(
    window.history.state,
    "",
    pathname + search + (icon.id === "shot" ? "" : `#${icon.id}`),
  );
}
