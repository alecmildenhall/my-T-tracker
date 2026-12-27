// src/hooks/useCelebration.ts
import { useEffect, useState, type RefObject } from "react";
import { currentMilestone, isWholeYear } from "../utils/milestones";
import { startDateOf } from "../utils/greeting";
import { isAnyDialogOpen } from "../utils/dialogStack";
import { todayLocalISO } from "../utils/datetime";
import type { Profile } from "../types/profile";

/** Long enough for Home to be drawn and looked at before anything moves. */
const START_AFTER_MS = 350;

/**
 * Today, and whether a milestone's celebration is playing on Home.
 *
 * It plays once per milestone, when Home comes into view: on opening it, or on
 * coming back to the app, since a phone pauses apps rather than closing them.
 * Never because the profile changed, or typing a start date on Home would set it
 * off behind the keyboard.
 *
 * Whether it can be seen is asked at the moment it starts, and only then is it
 * marked as celebrated. If not, it waits for the next time.
 */
export function useCelebration({
  profile,
  updateProfile,
  greetingRef,
  paused,
}: {
  profile: Profile;
  updateProfile: (patch: Partial<Profile>) => void;
  greetingRef: RefObject<HTMLElement | null>;
  /** The greeting's place is showing something else. */
  paused: boolean;
}): {
  today: ReturnType<typeof todayLocalISO>;
  playing: "month" | "year" | null;
  end: () => void;
} {
  // A new object for every visit, so each one is considered, same day or not.
  const [visit, setVisit] = useState(() => ({ today: todayLocalISO() }));
  const [considered, setConsidered] = useState<typeof visit | null>(null);
  const [playing, setPlaying] = useState<"month" | "year" | null>(null);

  // Interrupted is over: it must not start again when the greeting comes back.
  if (paused && playing) setPlaying(null);

  useEffect(() => {
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        setVisit({ today: todayLocalISO() });
      }
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () =>
      document.removeEventListener("visibilitychange", onVisibilityChange);
  }, []);

  useEffect(() => {
    if (considered === visit) return;
    const timer = setTimeout(() => {
      setConsidered(visit);
      const milestone = currentMilestone(startDateOf(profile), visit.today);
      if (!milestone || milestone.date === profile.celebratedMilestone) return;
      const greeting = greetingRef.current;
      const inView =
        !paused &&
        document.visibilityState === "visible" &&
        !isAnyDialogOpen() &&
        // Filling something in, with a keyboard or date picker likely over it.
        !document.activeElement?.matches("input, select, textarea") &&
        greeting !== null &&
        greeting.getBoundingClientRect().bottom >= 0;
      if (!inView) return;
      setPlaying(isWholeYear(milestone.months) ? "year" : "month");
      updateProfile({ celebratedMilestone: milestone.date });
    }, START_AFTER_MS);
    return () => clearTimeout(timer);
  }, [visit, considered, profile, updateProfile, greetingRef, paused]);

  return { today: visit.today, playing, end: () => setPlaying(null) };
}
