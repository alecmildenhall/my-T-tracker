// src/components/AppearanceSettings.tsx
//
// Settings → Appearance: Match my device, Light or Dark, then the app icon.
// From the redesign prototype Alec approved (2026-12-20).
//
// Native radios in fieldsets, so arrow keys move between choices and a screen
// reader hears "1 of 3" without anything hand-rolled. Each choice is a card
// with a small picture: a page swatch for the themes, the drawing itself for
// the icons. The pictures are decoration; the words carry the meaning.
import React, { useId, useRef, useState } from "react";
import {
  APPEARANCES,
  APP_ICONS,
  type AppIconId,
  type Appearance,
} from "../utils/appearance";
import { appKeepsItsOwnShots, appPage, isOnHomeScreen } from "../utils/device";
import { InstallSheet } from "./InstallSheet";
import type { SettingsLanding } from "./Settings";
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

/** Which copy of the app some words about a backup are for: this one, the one
 *  on the home screen (read in the browser), or a new one being added. */
export type BackupCopy = "this" | "installed" | "new";

/** Moves to Your data, further down the page, where the backup buttons are.
 *  When the words were about another copy, Your data says so, because the
 *  buttons there only reach this one's shots. */
type GoToData = (copy: BackupCopy) => void;

/** How to get a new icon onto the home screen without losing any shots. The
 *  same words everywhere, then steps that fit the device.
 *  On iPhone (and in Safari on a Mac) the app and the browser keep separate
 *  shots, and each copy is the only one that can export its own, so the
 *  browser's steps are ones to follow in the app. Their links show where the
 *  buttons are, and Your data then says that the ones here use the browser's
 *  shots. */
const IconHint: React.FC<{
  id: string;
  onGoToData: GoToData;
  appIcon: AppIconId;
  onGoToSettings: (section: SettingsLanding) => void;
}> = ({ id, onGoToData, appIcon, onGoToSettings }) => {
  const [showSteps, setShowSteps] = useState(false);
  const stepsLink = useId();
  const separate = appKeepsItsOwnShots();
  const installed = isOnHomeScreen();
  const dataLink = (words: string, copy: BackupCopy) => (
    <button
      type="button"
      className="text-link"
      onClick={() => onGoToData(copy)}
    >
      {words}
    </button>
  );
  const otherCopy = installed ? "new" : "installed";
  const importLink = dataLink(
    "import your backup",
    separate ? otherCopy : "this",
  );

  // The same steps the row on Home shows, so adding the app is explained once.
  const [adding, setAdding] = useState(false);
  const addRef = useRef<HTMLButtonElement>(null);
  const addAppLink = (
    <button
      ref={addRef}
      type="button"
      className="text-link"
      onClick={() => setAdding(true)}
    >
      add the app to the home screen
    </button>
  );

  const page = appPage();
  const address = <span className="icon-steps__address">{page.address}</span>;
  // Last, because it also deletes these steps when they're read in the app. An
  // iPhone allows two copies at once, each with its own shots.
  const importThenDelete = (
    <>
      <li>Open the new app. In Settings, {importLink}.</li>
      <li>
        Once you see your shots in the new app, delete the old one from the home
        screen. This also deletes every shot saved in it, which is why you moved
        them first.
      </li>
    </>
  );

  let steps: React.ReactNode;
  if (separate && !installed)
    steps = (
      <>
        <li>
          Open the app from the home screen. In Settings,{" "}
          {dataLink("export a JSON backup", "installed")}.
        </li>
        <li>
          Come back to this page, pick your icon here and{" "}
          {addAppLink} again.
        </li>
        {importThenDelete}
      </>
    );
  else if (separate)
    steps = (
      <>
        <li>{dataLink("Export a JSON backup", "this")}.</li>
        <li>
          {/* An ordinary link to the app's own page stays in the app. This is
              Safari's own prefix, which works from iOS 17. Apple doesn't
              document it, so the address is given as well. */}
          <a className="text-link" href={`x-safari-${page.href}`}>
            Open this app’s page in Safari
          </a>
          , pick your icon in Settings there and{" "}
          {addAppLink} again. The
          address is {address}.
        </li>
        {importThenDelete}
      </>
    );
  else
    // Chrome won't add the same app twice, so here the old one goes first.
    steps = (
      <>
        <li>
          Pick your icon here, then give it a day or two to change on the home
          screen.
        </li>
        <li>
          If it doesn’t change, {dataLink("export a JSON backup", "this")}.
        </li>
        {/* No link: Android may open the app's own page inside the app, and it
            would go with the app in the next step. */}
        {installed && (
          <li>Open your browser, go to {address} and keep that page open.</li>
        )}
        <li>
          Delete the app from the home screen. This can also delete your shots,
          which is why you made a backup in step 2.
        </li>
        <li>
          {installed
            ? "On the page in your browser, pick your icon in Settings and "
            : "Come back to this page, pick your icon here and "}
          {addAppLink} again.
        </li>
        <li>If your shots are missing, {importLink}.</li>
      </>
    );

  return (
    <>
      <p className="settings-section__desc" id={id}>
        Pick your icon before you add the app to the home screen. Already added
        it?{" "}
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
      </p>
      {showSteps && (
        <ol
          className="settings-section__desc icon-steps"
          aria-labelledby={stepsLink}
        >
          {steps}
        </ol>
      )}
      {adding && (
        <InstallSheet
          shots={[]}
          profile={{}}
          appIcon={appIcon}
          stepsOnly
          onClose={() => setAdding(false)}
          onGoToSettings={onGoToSettings}
          returnFocusRef={addRef}
        />
      )}
    </>
  );
};

interface AppearanceSettingsProps {
  display: UseDisplaySettings;
  onGoToData: GoToData;
  onGoToSettings: (section: SettingsLanding) => void;
}

export const AppearanceSettings: React.FC<AppearanceSettingsProps> = ({
  display,
  onGoToData,
  onGoToSettings,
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
      <IconHint
        id={iconHint}
        onGoToData={onGoToData}
        appIcon={display.appIcon}
        onGoToSettings={onGoToSettings}
      />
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
