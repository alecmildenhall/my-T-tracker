// src/components/InstallPictures.tsx
//
// The pictures in the "add this app to the home screen" steps. Drawn here
// rather than screenshots, so they follow light and dark mode, stay sharp, and
// show the icon and name this person picked.
import React from "react";
import type { AppIcon } from "../utils/appearance";

interface IconProps {
  icon: AppIcon;
}

const GLYPHS = {
  share: "M12 3v12M8 7l4-4 4 4M7 11H5v10h14V11h-2",
  moreAcross: "M5 12h.01M12 12h.01M19 12h.01",
  moreDown: "M12 5v.01M12 12v.01M12 19v.01",
  lines: "M4 7h16M4 12h16M4 17h10",
  chevronDown: "M5 9l7 7 7-7",
  bookmark: "M7 4h10v16l-5-4-5 4z",
  star: "M12 4l2.5 5.2 5.5.8-4 4 1 5.7-5-2.7-5 2.7 1-5.7-4-4 5.5-.8z",
  close: "M6 6l12 12M18 6L6 18",
  add: "M4 4h16v16H4zM12 8v8M8 12h8",
  install: "M3 5h18v11H3zM8 20h8M12 8v5M9.5 10.5 12 13l2.5-2.5",
  back: "M15 5l-7 7 7 7",
  tabs: "M4 8h12v12H4zM8 4h12v12",
  copy: "M9 3h6l4 4v9H9zM15 3v4h4M9 8H5v13h10v-5",
  glasses: "M6.5 9a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7zM17.5 9a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7zM10 12c1-1 3-1 4 0M3 12H1.5M21 12h1.5",
  reader: "M6 3h12v18H6zM9 8h6M9 12h6M9 16h3",
  reload: "M19 12a7 7 0 1 1-3-5.7M16 2v4.5h-4.5",
  note: "M4 4h16v16H4zM4 8h16M8 16l2-4 1 4 2-4 1 4h2",
  book: "M4 7c4-2 8 0 8 0s4-2 8 0v11c-4-2-8 0-8 0s-4-2-8 0z",
  findOnPage: "M18 10V3H5v18h6M8 7h7M8 11h3M15 12a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7zM17.5 18l3 3",
} as const;

/** One small line drawing, decoration beside words that say the same thing. */
export const Glyph: React.FC<{ name: keyof typeof GLYPHS }> = ({ name }) => (
  <svg
    className="install-glyph"
    viewBox="0 0 24 24"
    aria-hidden="true"
    focusable="false"
  >
    <path d={GLYPHS[name]} />
  </svg>
);

/* Step pictures: simple drawings of the phone's own screens, with the thing
   to tap ringed. Hidden from screen readers: the step's words say it all. */
const Pic: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className="install-pic" aria-hidden="true">
    {children}
  </div>
);
const Hit: React.FC<{ children: React.ReactNode; className?: string }> = ({
  children,
  className = "",
}) => <span className={`install-hit ${className}`}>{children}</span>;

export const SafariBar: React.FC = () => (
  <Pic>
    <div className="pic-bar">
      <Glyph name="back" />
      <span className="pic-address pic-address--safari">
        <Hit>
          <Glyph name="lines" />
        </Hit>
        <span>my-t-tracker.com</span>
        <Glyph name="reload" />
      </span>
      <Glyph name="tabs" />
    </div>
  </Pic>
);
/** What the three lines open. */
export const SafariMenu: React.FC = () => (
  <Pic>
    <div className="pic-menu pic-menu--iphone">
      <span>
        <Glyph name="reader" /> Show Reader
      </span>
      <Hit className="pic-row">
        <Glyph name="share" /> Share
      </Hit>
      <span>
        <Glyph name="bookmark" /> Add to Bookmarks
      </span>
    </div>
  </Pic>
);
/** The round buttons an iPhone shows first. The list below them stays hidden
 *  until View More is tapped. */
export const ShareButtons: React.FC = () => (
  <Pic>
    <div className="pic-actions-row">
      <span>
        <Glyph name="copy" />
        Copy
      </span>
      <span>
        <Glyph name="bookmark" />
        Add to Bookmarks
      </span>
      <span>
        <Glyph name="glasses" />
        Add to Reading List
      </span>
      <Hit>
        <Glyph name="chevronDown" />
        View More
      </Hit>
    </div>
  </Pic>
);
export const ShareMenu: React.FC = () => (
  <Pic>
    <div className="pic-menu pic-menu--iphone">
      <span>
        <Glyph name="book" /> Add Bookmark to…
      </span>
      <span>
        <Glyph name="star" /> Add to Favorites
      </span>
      <span>
        <Glyph name="note" /> Add to Quick Note
      </span>
      <span>
        <Glyph name="findOnPage" /> Find on Page
      </span>
      <Hit className="pic-row">
        <Glyph name="add" /> Add to Home Screen
      </Hit>
    </div>
  </Pic>
);
export const AddScreen: React.FC<IconProps> = ({ icon }) => (
  <Pic>
    <div className="pic-top">
      <Glyph name="close" />
      <b>Add to Home Screen</b>
      <Hit>
        <span className="pic-link">Add</span>
      </Hit>
    </div>
    <div className="pic-menu">
      <span className="pic-app">
        <img src={icon.svg} alt="" />
        {icon.homeName}
      </span>
      <Hit className="pic-row">
        Open as Web App <span className="pic-switch" />
      </Hit>
    </div>
  </Pic>
);
export const HomeScreen: React.FC<IconProps> = ({ icon }) => (
  <Pic>
    <div className="pic-grid">
      <span />
      <span />
      <span />
      <Hit className="pic-icon">
        <img src={icon.svg} alt="" />
      </Hit>
    </div>
  </Pic>
);
export const ChromeBar: React.FC = () => (
  <Pic>
    <div className="pic-bar">
      <span className="pic-address" />
      <Glyph name="tabs" />
      <Hit>
        <Glyph name="moreDown" />
      </Hit>
    </div>
  </Pic>
);
export const ChromeMenu: React.FC = () => (
  <Pic>
    <div className="pic-menu">
      <span>New tab</span>
      <span>History</span>
      <Hit className="pic-row">
        Install and create shortcut <Glyph name="install" />
      </Hit>
      <span>Settings</span>
    </div>
  </Pic>
);
export const InstallDialog: React.FC<IconProps> = ({ icon }) => (
  <Pic>
    <div className="pic-dialog">
      <b>Install app</b>
      <span className="pic-app">
        <img src={icon.svg} alt="" />
        {icon.homeName}
      </span>
      <div className="pic-actions">
        <span className="pic-link">Cancel</span>
        <Hit>
          <span className="pic-link">Install</span>
        </Hit>
      </div>
    </div>
  </Pic>
);
