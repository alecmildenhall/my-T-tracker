// src/components/AppearanceSettings.tsx
//
// Settings → Appearance: Match my device, Light or Dark, then the app icon.
// From the redesign prototype Alec approved (2026-12-20).
//
// Native radios in fieldsets, so arrow keys move between choices and a screen
// reader hears "1 of 3" without anything hand-rolled. Each choice is a card
// with a small picture: a page swatch for the themes, the drawing itself for
// the icons. The pictures are decoration; the words carry the meaning.
import React, { useId } from "react";
import {
  APPEARANCES,
  APP_ICONS,
  type AppIconId,
  type Appearance,
} from "../utils/appearance";
import { isAppleMobile } from "../utils/device";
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
      <p className="settings-section__desc" id={iconHint}>
        {/* On iPhone the added app keeps its own data, separate from Safari's. */}
        {isAppleMobile() ? (
          <>
            Before you change the icon on your home screen,{" "}
            <button type="button" className="text-link" onClick={onGoToData}>
              export a JSON backup
            </button>
            . Changing it means deleting the app and adding it again, which
            clears all your shots. Choose the icon in Safari, add the app from
            there, then import your backup to get your shots back.
          </>
        ) : (
          "If the app is already on your home screen, add it again to see the new icon."
        )}
      </p>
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
