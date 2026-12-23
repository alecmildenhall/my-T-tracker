// src/components/Settings.tsx
import React, { useEffect, useId, useRef, useState } from "react";
import { handOffFocus } from "../utils/focus";
import { useShotsContext } from "../context/ShotsContext";
import { useProfileContext } from "../context/ProfileContext";
import { ManageValues } from "./ManageValues";
import { DataManagement } from "./DataManagement";
import { JourneySettings } from "./JourneySettings";
import { EarlierShots } from "./EarlierShots";
import { useEarlierShots } from "../hooks/useEarlierShots";
import { InstallRow } from "./InstallHelp";
import { OptionalFieldsSettings } from "./OptionalFieldsSettings";
import { AppearanceSettings, type BackupCopy } from "./AppearanceSettings";
import { appKeepsItsOwnShots, isOnHomeScreen } from "../utils/device";
import type { UseDisplaySettings } from "../hooks/useDisplaySettings";

// No `onBack` prop, and no back button. It was kept "for any caller that opens
// Settings as a sub-screen", and in the year since the tab bar landed no such
// caller appeared — leaving a branch nobody rendered and a stylesheet block
// nothing used. There are two ways out of Settings already: tap another
// destination in the tab bar, or swipe right. A third, in chrome that only
// exists here, would be the odd one out on every screen.
/** A section Settings can be asked to land on, rather than at its own top. */
export type SettingsLanding = "journey" | "appearance" | "data";

interface SettingsProps {
  /** Light or dark, and the app icon: owned by App, which applies them. */
  display: UseDisplaySettings;
  /** Set when the caller navigated here to reach a particular section, like
   *  the setup card's "Restore it in Settings", which otherwise
   *  arrived at the top of the page with the import control two panels below
   *  the fold and no sign of where to go next. */
  landOn?: SettingsLanding | null;
  /** Fired once the landing has happened, so the caller can retire the request.
   *  It is a ONE-SHOT: left set, every later return to Settings would yank the
   *  page down to that section for someone who came here to change their name. */
  onLanded?: () => void;
}

export const Settings: React.FC<SettingsProps> = ({
  display,
  landOn,
  onLanded,
}) => {
  // Sourced from context rather than drilled through App, which passed these
  // four props purely to reach the panels below.
  const { shots, renameValue, clearValue, replaceAll } = useShotsContext();
  const { profile, replaceProfile } = useProfileContext();
  const earlier = useEarlierShots();
  /** Where JourneySettings sends focus when its "Remove start date" control
   *  removes itself. A heading, not the date field — see JourneySettings. */
  const journeyHeadingRef = useRef<HTMLHeadingElement>(null);
  const appearanceHeadingRef = useRef<HTMLHeadingElement>(null);
  const dataHeadingRef = useRef<HTMLHeadingElement>(null);
  // Set by the icon steps' links in a browser tab. They describe buttons in the
  // installed app, which keeps separate shots, so the ones here need a warning.
  // Which copy of the app the last backup link was about (see AppearanceSettings).
  const [copy, setCopy] = useState<BackupCopy>("this");
  const wrongCopyId = useId();
  const exportButtonRef = useRef<HTMLButtonElement>(null);
  const importButtonRef = useRef<HTMLButtonElement>(null);
  const [pointedAt, setPointedAt] = useState<"export" | "import" | null>(null);

  // Focus the section's HEADING rather than scrolling to it. Scrolling alone
  // moves the page for a sighted user and tells a screen-reader user nothing —
  // they would still be at the top of the document with the next Tab starting
  // from the beginning. Focusing the heading does both: it names the region
  // that was asked for, and the browser brings it into view. This is the same
  // move JourneySettings makes when "Remove start date" removes itself, and the
  // WAI-ARIA APG pattern for sending someone to a section.
  //
  // `handOffFocus`, never a bare `.focus()` — it verifies the element actually
  // took focus instead of assuming, which is how focus reached <body> from
  // three different controls in slice B.
  //
  // Then position it. Focus alone scrolls the MINIMUM distance needed, which
  // parks a heading at the very bottom edge of the viewport with its own
  // section still below the fold — arriving at the name of the thing you
  // wanted rather than at the thing. `block: "start"` puts it at the top with
  // the export and import controls beneath it.
  const goToSection = (section: SettingsLanding) =>
    handOffFocus(
      {
        journey: journeyHeadingRef,
        appearance: appearanceHeadingRef,
        data: dataHeadingRef,
      }[section],
    )?.scrollIntoView({ block: "start" });
  // A section asked for from a sheet that is closing. An effect, so it runs
  // after the sheet has handed focus back to the button that opened it.
  const [asked, setAsked] = useState<{ section: SettingsLanding } | null>(null);
  useEffect(() => {
    if (asked) goToSection(asked.section);
  }, [asked]);
  const askFor = (section: SettingsLanding) => setAsked({ section });

  // Shows which button to look for in the app. Never presses it: here it would
  // act on the browser's shots.
  const pointAt = (which: "export" | "import") => {
    handOffFocus(
      which === "export" ? exportButtonRef : importButtonRef,
      dataHeadingRef,
    );
    // After the focus moves: leaving the other button clears the ring.
    setPointedAt(which);
  };

  useEffect(() => {
    if (!landOn) return;
    goToSection(landOn);
    onLanded?.();
    // `onLanded` is deliberately not a dependency: it is a fresh closure every
    // render, and including it would re-run this on every parent render — which
    // is exactly the "yanks you back to Your data" behaviour the one-shot
    // exists to prevent.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [landOn]);

  return (
    <section className="settings">
      {/* No "Settings" heading of its own: the app header already titles the
          view, and repeating it would put two identical headings on the page. */}
      <InstallRow
        shots={shots}
        profile={profile}
        appIcon={display.appIcon}
        onGoToSettings={askFor}
      />
      <div className="settings-section">
        <h2
          className="settings-section__title"
          ref={journeyHeadingRef}
          tabIndex={-1}
        >
          Your journey
        </h2>
        {/* Says "optional" ONCE, for the panel — it used to say it twice here
            and again under two of the four fields below. */}
        <p className="settings-section__desc">
          Your name, when you started T, and how often you take it. All
          optional, and all stored only on this device.
        </p>
        <JourneySettings
          headingRef={journeyHeadingRef}
          underSchedule={<EarlierShots idPrefix="journey" earlier={earlier} />}
          onScheduleChange={earlier.changeSchedule}
        />
      </div>

      {/* Right after "Your journey": it is about what you log, which is closer
          to the log sheet than saved values or backups are. Just the heading
          and the two switches with their fixed lines: anything more was more
          than the section needed (Alec, 2026-12-19).

          Settings is the ONLY place these are mentioned until one is switched
          on. A pointer on Home was built and removed (Alec, 2026-12-17): Home
          stays free of anything about them. */}
      <div className="settings-section">
        <h2 className="settings-section__title">
          Optional bleeding and cramping tracking
        </h2>
        <OptionalFieldsSettings />
      </div>

      {/* After the bleeding and cramping section, before Saved values: how the
          app looks is closer to everyday use than renaming values or backups. */}
      <div className="settings-section">
        <h2
          className="settings-section__title"
          ref={appearanceHeadingRef}
          tabIndex={-1}
        >
          Appearance
        </h2>
        <AppearanceSettings
          display={display}
          onGoToSettings={askFor}
          onGoToData={(which) => {
            setCopy(which);
            goToSection("data");
          }}
        />
      </div>

      <div className="settings-section">
        <h2 className="settings-section__title">Saved values</h2>
        <p className="settings-section__desc">
          Rename or remove the values suggested while logging. Changes update
          your past entries too.
        </p>
        <ManageValues
          shots={shots}
          onRenameValue={renameValue}
          onClearValue={clearValue}
        />
      </div>

      <div className="settings-section">
        {/* tabIndex={-1} so it can take focus programmatically without joining
            the tab order — a heading is not a control. */}
        <h2
          className="settings-section__title"
          ref={dataHeadingRef}
          tabIndex={-1}
          aria-describedby={copy === "this" ? undefined : wrongCopyId}
        >
          Your data
        </h2>
        {copy === "installed" && (
          <p className="settings-section__desc wrong-copy" id={wrongCopyId}>
            You’re in the browser. If you’ve added the app to the home screen,
            it keeps its own shots separate. To{" "}
            <button
              type="button"
              className="text-link"
              onClick={() => pointAt("export")}
            >
              export
            </button>{" "}
            or{" "}
            <button
              type="button"
              className="text-link"
              onClick={() => pointAt("import")}
            >
              import
            </button>{" "}
            those, open the app and go to Settings there.
          </p>
        )}
        {copy === "new" && (
          <p className="settings-section__desc wrong-copy" id={wrongCopyId}>
            If you’re moving to a new copy of the app, it keeps its own shots
            separate. To{" "}
            <button
              type="button"
              className="text-link"
              onClick={() => pointAt("import")}
            >
              import
            </button>{" "}
            your backup there, open the new app and go to Settings.
          </p>
        )}
        <p className="settings-section__desc">
          Totally private: your shots are only saved on this device. Deleting
          the app can delete them too, so export a backup first.
          {isOnHomeScreen() && appKeepsItsOwnShots() && (
            <>
              {" "}
              Shots you logged in Safari aren’t here, and Safari deletes them
              if you don’t use the website for 7 days. Export a backup from the
              website, then import it here. It replaces any shots already here.
            </>
          )}
        </p>
        <DataManagement
          shots={shots}
          onReplaceAll={(next) => {
            const saved = replaceAll(next);
            if (saved) earlier.forget();
            return saved;
          }}
          profile={profile}
          onReplaceProfile={replaceProfile}
          exportButtonRef={exportButtonRef}
          importButtonRef={importButtonRef}
          pointedAt={pointedAt}
          onPointedAway={() => setPointedAt(null)}
        />
      </div>
    </section>
  );
};
