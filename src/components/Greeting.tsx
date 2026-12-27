// src/components/Greeting.tsx
import React, { useImperativeHandle, useRef } from "react";
import { useProfileContext } from "../context/ProfileContext";
import { useShotsContext } from "../context/ShotsContext";
import { resolveGreeting } from "../utils/greeting";
import { useCelebration } from "../hooks/useCelebration";
import { PaperScraps, PencilStars } from "./Celebration";
import { TitleWave } from "./TitleWave";

/** The one line, deliberately identical whether or not a name is set. */
export const ACKNOWLEDGEMENT = "Logged for you.";

/**
 * The warm greeting at the top of the log view. Adapts to the user's milestone /
 * first-time / returning state (see resolveGreeting). The date is read when it
 * mounts and each time you come back to the app, so an app left open overnight
 * greets the right day — no clock-watching.
 *
 * Rendered as a paragraph, not a heading (the app title is the h1, visually
 * hidden on Home).
 */
export const Greeting = React.forwardRef<
  HTMLParagraphElement,
  { acknowledged?: boolean }
>(function Greeting({ acknowledged = false }, ref) {
  const { profile, updateProfile } = useProfileContext();
  const { shots } = useShotsContext();
  const greetingRef = useRef<HTMLParagraphElement>(null);
  useImperativeHandle(ref, () => greetingRef.current!, []);
  const { today, playing, end } = useCelebration({
    profile,
    updateProfile,
    greetingRef,
    paused: acknowledged,
  });
  const text = resolveGreeting(profile, shots.length > 0, today);

  // The acknowledgement outranks everything this slot would otherwise show,
  // including a milestone — but only while it is still a response to something
  // you just did. App retires it on the next deliberate action, so a milestone
  // is deferred rather than eclipsed and is waiting when you look again.
  //
  // Deliberately NOT a live region. The swap happens while the sheet still has
  // `#root` inert, so this element is out of the accessibility tree at the moment
  // it changes and nothing would be announced; and once the acknowledgement
  // clears, the mutation back to an ordinary greeting WOULD announce, which is
  // noise. App portals a persistent live region outside #root for the announcing.
  //
  // Home's visible title in the redesign, with the wavy line under it, and so
  // where focus goes when Home needs a place to put it (tabIndex -1: a target,
  // never a tab stop).
  return (
    <>
      {playing === "year" && <PaperScraps />}
      <TitleWave drawing={playing !== null}>
        <p
          ref={greetingRef}
          tabIndex={-1}
          className={`greeting${acknowledged ? " greeting--acknowledged" : ""}`}
        >
          {acknowledged ? ACKNOWLEDGEMENT : text}
        </p>
        {playing && (
          // The stars fade last, all together, so the first to go ends it all.
          <span
            onAnimationEnd={(e) => {
              if (e.animationName === "cheer-out") end();
            }}
          >
            <PencilStars />
          </span>
        )}
      </TitleWave>
    </>
  );
});
