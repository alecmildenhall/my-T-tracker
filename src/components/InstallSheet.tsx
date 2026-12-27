// src/components/InstallSheet.tsx
//
// How to add the app to the home screen, step by step, with a tab for each
// device. Opened from the row on Home and in Settings, and from the icon steps.
import React, { useEffect, useId, useRef, useState } from "react";
import { useBarRoom } from "../hooks/useBarRoom";
import { useHeldPress } from "../hooks/useHeldPress";
import type { ShotEntry } from "../types/shot";
import type { Profile } from "../types/profile";
import { appIconFor, type AppIconId } from "../utils/appearance";
import { hasProfileData } from "../utils/backupDto";
import {
  deviceKind,
  isMobileSafari,
  isOnHomeScreen,
  type Device,
} from "../utils/device";
import { backupFilename, tryDownloadTextFile } from "../utils/download";
import { toJson } from "../utils/exportData";
import { handOffFocus } from "../utils/focus";
import { CloseButton } from "./CloseButton";
import { Modal, SHEET_EXIT_MS } from "./Modal";
import {
  AddScreen,
  ChromeBar,
  ChromeMenu,
  Glyph,
  HomeScreen,
  InstallDialog,
  SafariBar,
  SafariMenu,
  ShareButtons,
  ShareMenu,
} from "./InstallPictures";
import type { SettingsLanding } from "./Settings";

const DEVICES: { id: Device; label: string }[] = [
  { id: "iphone", label: "iPhone" },
  { id: "android", label: "Android" },
  { id: "computer", label: "Computer" },
];

type GoTo = (section: SettingsLanding) => void;

const SectionLink: React.FC<{
  to: SettingsLanding;
  onGo: GoTo;
  children: React.ReactNode;
}> = ({ to, onGo, children }) => (
  <button type="button" className="text-link" onClick={() => onGo(to)}>
    {children}
  </button>
);

/** The one thing said after the steps. Certain where the app keeps its own
 *  shots, "can" elsewhere. */
const KeepNote: React.FC<{ separate: boolean; on?: string; onGo: GoTo }> = ({
  separate,
  on = "phone",
  onGo,
}) => (
  <p className="install-note install-note--tip">
    <b>Tip:</b> Since this app is totally private, your shots are only saved on
    this {on}. Deleting the app {separate ? "deletes" : "can delete"} them too,
    so{" "}
    <SectionLink to="data" onGo={onGo}>
      export a backup
    </SectionLink>{" "}
    before you do.
  </p>
);

interface InstallSheetProps {
  shots: ShotEntry[];
  profile: Profile;
  appIcon: AppIconId;
  onClose: () => void;
  /** Takes them to the part of Settings a step names. */
  onGoToSettings: GoTo;
  returnFocusRef: React.RefObject<HTMLElement | null>;
  /** Opened from the icon steps, which handle backups themselves: only the
   *  adding steps, no warning, no backup or icon steps. */
  stepsOnly?: boolean;
}

export const InstallSheet: React.FC<InstallSheetProps> = ({
  shots,
  profile,
  appIcon,
  onClose,
  onGoToSettings,
  returnFocusRef,
  stepsOnly = false,
}) => {
  const [detected] = useState(() => deviceKind());
  const [inSafari] = useState(() => isMobileSafari());
  const [device, setDevice] = useState<Device>(detected);
  const tabProps = useHeldPress(setDevice);
  const [closing, setClosing] = useState(false);
  const [exported, setExported] = useState<"no" | "yes" | "failed">("no");
  const ids = useId();
  const sheetRef = useBarRoom<HTMLDivElement>();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const tabRefs = useRef<Partial<Record<Device, HTMLButtonElement | null>>>({});
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  const close = () => {
    if (closing) return;
    setClosing(true);
    timer.current = setTimeout(onClose, SHEET_EXIT_MS);
  };
  // At once, with no slide: the page underneath is changing as well.
  const goTo: GoTo = (section) => {
    onClose();
    onGoToSettings(section);
  };
  const onTabKey = (e: React.KeyboardEvent) => {
    const i = DEVICES.findIndex((d) => d.id === device);
    const last = DEVICES.length - 1;
    const next = {
      ArrowRight: i === last ? 0 : i + 1,
      ArrowLeft: i === 0 ? last : i - 1,
      Home: 0,
      End: last,
    }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    setDevice(DEVICES[next].id);
    handOffFocus(tabRefs.current[DEVICES[next].id]);
  };

  const icon = appIconFor(appIcon);
  // Only the browser you are in can see your shots, so the steps that bring
  // them along show only on the tab for the device you are using.
  const here = device === detected && !stepsOnly && !isOnHomeScreen();
  // A name or schedule set in the browser is left behind just like shots are.
  const moving = here && (shots.length > 0 || hasProfileData(profile));
  const what =
    shots.length === 0
      ? "what you’ve set up"
      : `your ${shots.length === 1 ? "shot" : `${shots.length} shots`}`;

  const exportButton = (
    <>
      <button
        type="button"
        className={`primary-button install-export${exported === "yes" ? " secondary-button--flash" : ""}`}
        onClick={() =>
          setExported(
            tryDownloadTextFile(
              toJson(shots, profile),
              backupFilename("t-shot-backup", "json"),
              "application/json",
            )
              ? "yes"
              : "failed",
          )
        }
      >
        {exported === "yes" ? "✓ Exported" : "Export backup (JSON)"}
      </button>
      {exported === "failed" && (
        <p className="install-error" role="alert">
          Couldn’t save the file. Your browser may be blocking downloads. Try
          again, or check its settings.
        </p>
      )}
    </>
  );

  return (
    <Modal
      labelledBy={`${ids}-title`}
      onClose={close}
      variant="sheet"
      closing={closing}
      initialFocusRef={headingRef}
      restoreFocusRef={returnFocusRef}
    >
      <div className="shot-details" ref={sheetRef}>
        <div className="shot-form__bar shot-form__bar--top">
          <CloseButton onClick={close} />
          <h2
            id={`${ids}-title`}
            className="shot-form__title"
            ref={headingRef}
            tabIndex={-1}
          >
            Add this app to{" "}
            {device === "computer" ? "your computer" : "the home screen"}
          </h2>
        </div>
        <div className="install-body">
          <div
            className="segments segments--three"
            role="tablist"
            aria-label="Your device"
          >
            {DEVICES.map((d) => (
              <button
                key={d.id}
                ref={(el) => {
                  tabRefs.current[d.id] = el;
                }}
                id={`${ids}-tab-${d.id}`}
                type="button"
                role="tab"
                aria-selected={d.id === device}
                aria-controls={`${ids}-panel`}
                tabIndex={d.id === device ? 0 : -1}
                className="segments__tab"
                {...tabProps(d.id)}
                onKeyDown={onTabKey}
              >
                {d.label}
              </button>
            ))}
          </div>
          <div
            id={`${ids}-panel`}
            role="tabpanel"
            aria-labelledby={`${ids}-tab-${device}`}
            className="install-panel"
          >
          {device === "iphone" && (
            <>
              {inSafari && here && !moving && (
                <p className="install-note install-note--move">
                  If you don’t use a website for about a week, Safari can
                  erase what you saved on it. That doesn’t happen once the app
                  is on the home screen.
                </p>
              )}
              {moving && (
                <p className="install-note install-note--move install-note--bring">
                  <b>
                    {shots.length === 0
                      ? "What you’ve set up won’t be in the app yet."
                      : `Your ${shots.length === 1 ? "shot" : `${shots.length} shots`} won’t be in the app yet.`}
                  </b>{" "}
                  To bring {shots.length > 1 ? "them" : "it"} with you, export
                  a backup in step 1 and import it in step 7.
                </p>
              )}
              <ol className="install-steps">
                {moving && (
                  <li>
                    <span>
                      Export a backup. It’s a file with a copy of {what}, and
                      it’s saved in the Files app on your phone.
                    </span>
                    {exportButton}
                  </li>
                )}
                {!stepsOnly && (
                  <li>
                    Choose how the app’s icon looks{" "}
                    <SectionLink to="appearance" onGo={goTo}>in Settings</SectionLink>. Two of the icons are more discreet. To come back
                    here, tap <b>How to download</b> at the top of Settings.
                  </li>
                )}
                <li>
                  Next to the web address in Safari, tap the three lines{" "}
                  <span className="nowrap">
                    <Glyph name="lines" />,
                  </span>{" "}
                  then <b>Share</b>{" "}
                  <span className="nowrap">
                    <Glyph name="share" />.
                  </span>{" "}
                  If you don’t see three lines, look for the Share button or
                  three dots <Glyph name="moreAcross" /> instead. In another
                  browser, look for Share near the web address or in the menu.
                  <SafariBar />
                  <SafariMenu />
                </li>
                <li>
                  Tap <b>View More</b>{" "}
                  <span className="nowrap">
                    <Glyph name="chevronDown" />,
                  </span>{" "}
                  then <b>Add to Home Screen</b>{" "}
                  <span className="nowrap">
                    <Glyph name="add" />.
                  </span>{" "}
                  If there’s no <b>View More</b>, scroll down the list.
                  <ShareButtons />
                  <ShareMenu />
                </li>
                <li>
                  If you see <b>Open as Web App</b>, keep it turned on. If it’s
                  off, the icon only opens the website, and Safari can still
                  delete your shots. Then tap <b>Add</b>. You can also change the
                  name here if you’d like it to be more private.
                  <AddScreen icon={icon} />
                </li>
                <li>
                  Go to the home screen and tap the new icon to open the app.
                  Use it from there from now on, not in Safari.
                  <HomeScreen icon={icon} />
                </li>
                {moving && (
                  <li>
                    In the app, tap <b>Settings</b> and scroll down to{" "}
                    <b>Your data</b>. Tap <b>Import backup (JSON)</b> and choose
                    the file you saved in step 1.
                  </li>
                )}
              </ol>
              {!stepsOnly && <KeepNote onGo={goTo} separate />}
            </>
          )}

          {device === "android" && (
            <>
              <ol className="install-steps">
                {!stepsOnly && (
                  <li>
                    Choose how the app’s icon looks{" "}
                    <SectionLink to="appearance" onGo={goTo}>in Settings</SectionLink>. Two of the icons are more discreet. To come back
                    here, tap <b>How to download</b> at the top of Settings.
                  </li>
                )}
                <li>
                  At the top right of Chrome, tap the three dots <Glyph name="moreDown" />.
                  In another browser, open its menu.
                  <ChromeBar />
                </li>
                <li>
                  Tap <b>Install and create shortcut</b>. If you’re in the
                  Firefox browser, tap <b>More</b>, then{" "}
                  <b>Add app to Home screen</b>.
                  <ChromeMenu />
                </li>
                <li>
                  Tap <b>Install</b>, or <b>Add</b> if you’re in Firefox. If it
                  asks again, tap it once more.
                  <InstallDialog icon={icon} />
                </li>
                <li>
                  Go to the home screen and tap the new icon to open the app.
                  Any shots you’ve already logged will be there too. If you
                  have shots in a different browser you want to bring over,
                  export a backup there and import it in the app.
                  <HomeScreen icon={icon} />
                </li>
              </ol>
              {!stepsOnly && <KeepNote onGo={goTo} separate={false} />}
            </>
          )}

          {device === "computer" && (
            <>
              <p className="install-note install-note--move">
                This app is designed for phones, so we recommend using it on
                one. It also works on a computer, with more limited support.
              </p>
              <h3 className="install-sub">Chrome or Edge</h3>
              <ol className="install-steps">
                <li>
                  At the right end of the web address, click the install
                  button <Glyph name="install" />.
                  If you don’t see it in Chrome, open the three dots menu, then{" "}
                  <b>Cast, save, and share</b>, then <b>Install page as app</b>.
                </li>
                <li>
                  Click <b>Install</b>. Any shots you’ve already logged will be
                  there too.
                </li>
              </ol>
              <h3 className="install-sub">Safari on a Mac</h3>
              <p className="install-note install-note--move">
                If you stay in Safari, export a backup every week. Safari can
                erase what you saved if you don’t use the website for about a
                week.
              </p>
              <ol className="install-steps">
                <li>
                  If you have shots in Safari you want to bring over,{" "}
                  <SectionLink to="data" onGo={goTo}>export a JSON backup</SectionLink>.
                  It’s a file with a copy of your shots.
                </li>
                <li>
                  In the menu at the top of the screen, click <b>File</b>, then{" "}
                  <b>Add to Dock</b>. Then click <b>Add</b>.
                </li>
                <li>
                  Open the app from the Dock. It starts out blank, so if you
                  saved a backup, go to <b>Settings</b>, then <b>Your data</b>,
                  and import it.
                </li>
              </ol>
              {!stepsOnly && <KeepNote onGo={goTo} separate={false} on="computer" />}
            </>
          )}
          </div>
        </div>
      </div>
    </Modal>
  );
};
