// src/utils/appearance.ts
//
// Light and dark mode, and the app icon. Both are display settings for this
// device, stored under their own key (see STORAGE_KEYS.display), never in the
// profile or a backup.
//
// "Match my device" is the default and stores nothing until someone picks:
// Chrome's guidance is a three-way System / Light / Dark control on a settings
// page, and Apple's HIG expects apps to follow the system. Nobody who leaves it
// alone ever sees the app disagree with their phone.

export type Appearance = "system" | "light" | "dark";
export type Theme = "light" | "dark";
export type AppIconId = "shot" | "notebook" | "lines";

export interface DisplaySettings {
  /** Absent means never chosen, which follows the device like "system". */
  appearance?: Appearance;
  /** Absent means never chosen, which shows the Shot icon. */
  appIcon?: AppIconId;
}

export const APPEARANCES: ReadonlyArray<{ id: Appearance; label: string }> = [
  { id: "system", label: "Match my device" },
  { id: "light", label: "Light" },
  { id: "dark", label: "Dark" },
];

/** Shot first, and the default: most people want to find a shot tracker fast.
 *  Notebook and Lines and dots don't say what the app is for. Each drawing
 *  stays inside Android's adaptive-icon crop (a centred circle, 80% wide). */
// Under the build's base path, so the icons still load if the app is served
// from a sub-folder.
const iconFile = (name: string) => `${import.meta.env.BASE_URL}icons/${name}`;

export const APP_ICONS: ReadonlyArray<{
  id: AppIconId;
  label: string;
  svg: string;
  png: string;
}> = [
  { id: "shot", label: "Shot", svg: iconFile("shot.svg"), png: iconFile("shot-180.png") },
  {
    id: "notebook",
    label: "Notebook",
    svg: iconFile("notebook.svg"),
    png: iconFile("notebook-180.png"),
  },
  {
    id: "lines",
    label: "Lines and dots",
    svg: iconFile("lines.svg"),
    png: iconFile("lines-180.png"),
  },
];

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

/** Points the tab icon and the home screen icon at the chosen drawing. A home
 *  screen web app keeps the icon it was added with, so this shows on the home
 *  screen only once the app is added again (the Settings hint says so). */
export function applyAppIcon(id: AppIconId, doc: Document = document): void {
  const icon = APP_ICONS.find((i) => i.id === id) ?? APP_ICONS[0];
  const tab = linkTag(doc, "icon");
  tab.type = "image/svg+xml";
  tab.setAttribute("href", icon.svg);
  linkTag(doc, "apple-touch-icon").setAttribute("href", icon.png);
}
