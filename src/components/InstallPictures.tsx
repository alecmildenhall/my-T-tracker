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
  add: "M4 4h16v16H4zM12 8v8M8 12h8",
  install: "M3 5h18v11H3zM8 20h8M12 8v5M9.5 10.5 12 13l2.5-2.5",
  back: "M15 5l-7 7 7 7",
  tabs: "M4 8h12v12H4zM8 4h12v12",
  copy: "M8 8h11v11H8zM5 16V5h11",
  book: "M4 7c4-2 8 0 8 0s4-2 8 0v11c-4-2-8 0-8 0s-4-2-8 0z",
  find: "M10 4a6 6 0 1 0 0 12 6 6 0 0 0 0-12zM15 15l5 5",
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
      <span className="pic-address" />
      <Hit>
        <Glyph name="share" />
      </Hit>
      <Glyph name="moreAcross" />
    </div>
  </Pic>
);
export const ShareMenu: React.FC = () => (
  <Pic>
    <div className="pic-menu">
      <span>
        Copy <Glyph name="copy" />
      </span>
      <span>
        Add to Reading List{" "}
        <Glyph name="book" />
      </span>
      <Hit className="pic-row">
        Add to Home Screen <Glyph name="add" />
      </Hit>
      <span>
        Find on Page{" "}
        <Glyph name="find" />
      </span>
    </div>
  </Pic>
);
export const AddScreen: React.FC<IconProps> = ({ icon }) => (
  <Pic>
    <div className="pic-top">
      <span className="pic-link">Cancel</span>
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
      <span>
        Open as Web App <span className="pic-switch" />
      </span>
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
        Install app <Glyph name="install" />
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
