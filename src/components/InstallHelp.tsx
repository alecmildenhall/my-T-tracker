// src/components/InstallHelp.tsx
//
// The offer to add the app to the home screen, and the card a first visit on a
// phone starts with.
//
// One slim row, the same on Home and in Settings, first visit included (Alec,
// 2026-12-23). It has no way to dismiss it: on an iPhone the shots are at risk
// until the app is on the home screen, and once it is, the row is gone.
import React, { useId, useRef, useState } from "react";
import type { ShotEntry } from "../types/shot";
import type { Profile } from "../types/profile";
import { appIconFor, type AppIconId } from "../utils/appearance";
import { deviceKind, isMobileSafari, isOnHomeScreen } from "../utils/device";
import { InstallSheet } from "./InstallSheet";
import type { SettingsLanding } from "./Settings";
import { SITE_MEASURES } from "../utils/trendsSites";

interface InstallRowProps {
  shots: ShotEntry[];
  profile: Profile;
  appIcon: AppIconId;
  onGoToSettings: (section: SettingsLanding) => void;
}

export const InstallRow: React.FC<InstallRowProps> = ({
  shots,
  profile,
  appIcon,
  onGoToSettings,
}) => {
  const [open, setOpen] = useState(false);
  const howRef = useRef<HTMLButtonElement>(null);
  const title = useId();
  if (isOnHomeScreen()) return null;
  return (
    <section className="install-row" aria-labelledby={title}>
      <img
        src={appIconFor(appIcon).svg}
        alt=""
        className="install-row__icon"
        width={40}
        height={40}
      />
      <h2 id={title} className="install-row__title">
        Add this app to{" "}
        {deviceKind() === "computer" ? "your computer" : "the home screen"}
      </h2>
      <button
        ref={howRef}
        type="button"
        className="secondary-button install-row__how"
        onClick={() => setOpen(true)}
      >
        How to download
      </button>
      {isMobileSafari() && (
        <p className="install-row__why">
          <b>This is needed to remember your shots.</b> Safari deletes them if you
          don’t use this website for 7 days.
        </p>
      )}
      {open && (
        <InstallSheet
          shots={shots}
          profile={profile}
          appIcon={appIcon}
          onClose={() => setOpen(false)}
          onGoToSettings={onGoToSettings}
          returnFocusRef={howRef}
        />
      )}
    </section>
  );
};

/** The example shows three of the four measures: enough to say what the charts
 *  are for, and few enough to read at a glance on a first visit. */
const EXAMPLE_MEASURES = SITE_MEASURES.filter((m) => m.id !== "bled");

/** Made-up bars, drawn like the real shot site chart so a first visit shows
 *  what logging leads to. In the order of EXAMPLE_MEASURES. */
const EXAMPLE = [
  {
    place: "Stomach",
    sides: [
      { side: "Left", bars: [0.35, 0.5, 0.9] },
      { side: "Right", bars: [0.2, 0.3, 0.45] },
    ],
  },
  {
    place: "Thigh",
    sides: [
      { side: "Left", bars: [0.3, 0.1, 0.25] },
      { side: "Right", bars: [0.5, 0.2, 0.35] },
    ],
  },
];

const ExampleChart: React.FC = () => (
  <figure className="welcome-example">
    <figcaption>
      <span className="welcome-example__tag">Example</span>
      Left stomach shots were the sorest.
    </figcaption>
    {/* Decoration: the caption says what the picture shows. */}
    <div aria-hidden="true">
      <ul className="trends__key welcome-example__key">
        {EXAMPLE_MEASURES.map((m) => (
          <li key={m.id}>
            <span className="trends__swatch" style={{ background: m.colour }} />
            {m.label}
          </li>
        ))}
      </ul>
      <div className="welcome-example__places">
        {EXAMPLE.map((p) => (
          <div key={p.place} className="welcome-example__place">
            <b>{p.place}</b>
            <div className="welcome-example__sides">
              {p.sides.map((s) => (
                <div key={s.side}>
                  <span className="welcome-example__bars">
                    {s.bars.map((of, i) => (
                      <span
                        key={EXAMPLE_MEASURES[i].id}
                        style={{
                          height: `${of * 100}%`,
                          background: EXAMPLE_MEASURES[i].colour,
                        }}
                      />
                    ))}
                  </span>
                  {s.side}
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  </figure>
);

/** What the app is, for a first visit in a phone's browser. */
export const WelcomeCard: React.FC = () => {
  const title = useId();
  return (
    <section
      className="first-shot-card welcome-card"
      aria-labelledby={title}
    >
      <h2 id={title} className="welcome-card__title">
        Keep track of your T shots
      </h2>
      <p>Log each shot and how it felt, then see patterns over time.</p>
      <ExampleChart />
      <p>
        <b>
          Totally private.{" "}
          <span className="nowrap">No account, no shared data.</span>
        </b>
      </p>
    </section>
  );
};
