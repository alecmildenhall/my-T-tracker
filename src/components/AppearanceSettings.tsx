// src/components/AppearanceSettings.tsx
//
// Settings → Appearance: Match my device, Light or Dark, then the app icon.
// From the redesign prototype Alec approved (2026-12-20).
//
// Native radios in fieldsets, so arrow keys move between choices and a screen
// reader hears "1 of 3" without anything hand-rolled. Each choice is a card
// with a small picture: a page swatch for the themes, the drawing itself for
// the icons. The pictures are decoration; the words carry the meaning.
import React, { useId, useState } from "react";
import {
  APPEARANCES,
  APP_ICONS,
  type AppIconId,
  type Appearance,
} from "../utils/appearance";
import { appKeepsItsOwnShots, isOnHomeScreen } from "../utils/device";
import type { UseDisplaySettings } from "../hooks/useDisplaySettings";

const Swatch: React.FC<{ id: Appearance }> = ({ id }) => (
  <span className={`look-swatch look-swatch--${id}`} aria-hidden="true">
    {id === "system" ? (
      <>
        <span className="look-swatch__half look-swatch__half--light" />
        <span className="look-swatch__half look-swatch__half--dark" />
      </>
    ) : (
      <span className={`look-swatch__half look-swatch__half--${id}`} />
    )}
  </span>
);

/** How to get a new icon onto the home screen without losing any shots. All
 *  three notes open the same way, then differ in what to do once it's added.
 *  On iPhone (and in Safari on a Mac) the app and the browser keep separate
 *  shots, and each copy is the only one that can export its own, so the browser
 *  shows the steps without a link to its own export buttons. */
const IconHint: React.FC<{ id: string; onGoToData: () => void }> = ({
  id,
  onGoToData,
}) => {
  const [showSteps, setShowSteps] = useState(false);
  const stepsLink = useId();
  const backupLink = (
    <button type="button" className="text-link" onClick={onGoToData}>
      export a JSON backup
    </button>
  );
  const separate = appKeepsItsOwnShots();
  const inBrowserTab = separate && !isOnHomeScreen();
  return (
    <>
      <p className="settings-section__desc" id={id}>
        Pick your icon before you add the app to your home screen. Already added
        it?{" "}
        {!separate ? (
          <>
            The icon can take a day or two to change. If it doesn’t,{" "}
            {backupLink}, then delete the app and add it again.
          </>
        ) : inBrowserTab ? (
          <>
            <button
              type="button"
              className="text-link"
              id={stepsLink}
              aria-expanded={showSteps}
              onClick={() => setShowSteps((shown) => !shown)}
            >
              See how to change it
            </button>
            .
          </>
        ) : (
          <>
            To change it, {backupLink} first, because deleting the app clears
            your shots. Then delete the app, pick your icon in Safari, add the
            app again and import your backup.
          </>
        )}
      </p>
      {inBrowserTab && showSteps && (
        <ol
          className="settings-section__desc icon-steps"
          aria-labelledby={stepsLink}
        >
          <li>
            Open the app from your home screen. In Settings, export a JSON
            backup.
          </li>
          <li>Delete the app from your home screen. This clears its shots.</li>
          <li>
            Come back to this page, pick your icon here and add the app again.
          </li>
          <li>Open the new app. In Settings, import your backup.</li>
        </ol>
      )}
    </>
  );
};

interface AppearanceSettingsProps {
  display: UseDisplaySettings;
  /** Moves to Your data, further down the page, where the export buttons are. */
  onGoToData: () => void;
}

export const AppearanceSettings: React.FC<AppearanceSettingsProps> = ({
  display,
  onGoToData,
}) => {
  const name = useId();
  const iconName = useId();
  const hint = useId();
  const iconHint = useId();
  return (
    <>
      <p className="settings-section__desc" id={hint}>
        Match my device follows your phone’s light or dark setting.
      </p>
      <div
        role="radiogroup"
        aria-label="Appearance"
        aria-describedby={hint}
        className="look-choices"
      >
        {APPEARANCES.map((a) => (
          <label key={a.id} className="look-choice">
            <input
              type="radio"
              className="look-choice__input"
              name={name}
              value={a.id}
              checked={display.appearance === a.id}
              onChange={() => display.setAppearance(a.id)}
            />
            <Swatch id={a.id} />
            <span className="look-choice__label">{a.label}</span>
          </label>
        ))}
      </div>

      <h3 className="settings-subtitle">App icon</h3>
      <IconHint id={iconHint} onGoToData={onGoToData} />
      <div
        role="radiogroup"
        aria-label="App icon"
        aria-describedby={iconHint}
        className="look-choices"
      >
        {APP_ICONS.map((icon) => (
          <label key={icon.id} className="look-choice">
            <input
              type="radio"
              className="look-choice__input"
              name={iconName}
              value={icon.id}
              checked={display.appIcon === icon.id}
              onChange={() => display.setAppIcon(icon.id as AppIconId)}
            />
            <img
              className="look-choice__icon"
              src={icon.svg}
              alt=""
              width={44}
              height={44}
            />
            <span className="look-choice__label">{icon.label}</span>
          </label>
        ))}
      </div>
    </>
  );
};
