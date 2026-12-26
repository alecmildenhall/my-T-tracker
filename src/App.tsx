// src/App.tsx
import React, {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { ShotForm, type ShotDraft } from "./components/ShotForm";
import { Settings, type SettingsLanding } from "./components/Settings";
import { Greeting, ACKNOWLEDGEMENT } from "./components/Greeting";
import { TitleWave } from "./components/TitleWave";
import { useDisplaySettings } from "./hooks/useDisplaySettings";
import { TabBar } from "./components/TabBar";
import { RecentShots } from "./components/RecentShots";
import { FirstShotCard } from "./components/FirstShotCard";
import { EarlierShots } from "./components/EarlierShots";
import { useEarlierShots } from "./hooks/useEarlierShots";
import { InstallRow, WelcomeCard } from "./components/InstallHelp";
import { HistoryView } from "./components/HistoryView";
import { TrendsView, type ShotField } from "./components/TrendsView";
import { HistorySegments, type HistorySegment } from "./components/HistorySegments";
import { isOnHomeScreen, isPhoneBrowser } from "./utils/device";
import type { TrendsRange } from "./utils/trends";
import { emptyHistoryQuery, type HistoryQuery } from "./utils/historyQuery";
import { Modal, SHEET_EXIT_MS } from "./components/Modal";
import { UpdateBar, type Unsaved } from "./components/UpdateBar";
import { StorageBanner } from "./components/StorageBanner";
import { useAppUpdates } from "./hooks/useAppUpdates";
import { keepScreen, takeScreen } from "./utils/keepScreen";
import { useStorageHealth } from "./context/StorageHealthContext";
import { isAnyDialogOpen } from "./utils/dialogStack";
import { useBackupExport } from "./hooks/useBackupExport";
import { handOffFocus } from "./utils/focus";
import { useSwipeBack } from "./hooks/useSwipeBack";
import { useShotsContext } from "./context/ShotsContext";
import { useProfileContext } from "./context/ProfileContext";
import type { ShotEntry } from "./types/shot";
import type { PreviousShotAnswers } from "./hooks/useShots";
import type { SaveOutcome } from "./components/ShotForm";
import type { View } from "./types/view";
import { appIconFor } from "./utils/appearance";

const SHEET_HEADING_ID = "shot-sheet-title";

/** Re-exported so the many `import App, { CONFIRM_MS }` call sites keep working;
 *  it moved to utils/timing.ts because the first-run card needs it and App
 *  imports that card. */
export { CONFIRM_MS } from "./utils/timing";
import { CONFIRM_MS } from "./utils/timing";
import { lastShotSentence } from "./utils/trendsSites";
import { todayLocalISO } from "./utils/datetime";

const VIEW_TITLES: Record<View, string> = {
  home: "T-Shot Tracker",
  history: "Trends",
  settings: "Settings",
};

const App: React.FC = () => {
  const { shots, addShot, updateShot, deleteShot } =
    useShotsContext();
  const { profile, setScheduleAnchor, updateProfile } = useProfileContext();
  // Light or dark, and the app icon. Owned here, once, and handed to Settings,
  // so the page and the Settings controls read the same stored value.
  const display = useDisplaySettings();
  const exportBackup = useBackupExport();
  // Home's one line about the last shot: when, and where, so you can pick the
  // next site. Replaced the Trends rotation grid (decided 2026-12-18); the
  // date joined it on 2026-12-20.
  const lastShot = lastShotSentence(shots, todayLocalISO());
  const [editingShot, setEditingShot] = useState<ShotEntry | null>(null);
  // The log form is a sheet rather than an always-open panel on Home, so the
  // greeting, the primary action, and the recent teaser all fit above the fold.
  const [loggingNew, setLoggingNew] = useState(false);
  // Always starts on Home — never "last tab used". Logging is the primary
  // action, and reopening the app never lands on a data view in public. The one
  // exception is Update now, which reloads the app under someone using it.
  const [cameFrom] = useState(takeScreen);
  const [view, setView] = useState<View>(cameFrom?.view ?? "home");
  // The page's name, which screen readers and browser tabs go by: "Trends -
  // Notebook". After useDisplaySettings' own effect, which names the app alone.
  const { pageTitle } = appIconFor(display.appIcon);
  useLayoutEffect(() => {
    document.title =
      view === "home" ? pageTitle : `${VIEW_TITLES[view]} - ${pageTitle}`;
  }, [view, pageTitle]);
  // Every route to a new destination goes through here, so none of them can
  // forget the scroll reset — "See all" used to, and opened History at whatever
  // offset Home was scrolled to.
  const navigate = (next: View) => {
    // Every route to a view passes through here, so this is the one place the
    // flag can be retired — and the swipe sets it immediately after calling in,
    // which is why the reset happens first.
    setArrivedBySwipe(false);
    // Leaving Home is a deliberate action, so the acknowledgement has done its
    // job: the greeting or milestone comes back. This also retires the wash,
    // which matters because Home UNMOUNTS when you leave it — a wash still armed
    // would replay from the start on every return.
    setAcknowledgedId(null);
    setWashId(null);
    setSpoken(null);
    setView(next);
    // Each tab is a separate destination, so it starts at its own top. Without
    // this you land mid-page in the new view — scrolled deep into History,
    // tapping Settings drops you into the middle of a panel with no heading in
    // sight.
    window.scrollTo({ top: 0 });
  };
  // Lifted so a trip to Home and back keeps the filter you were using. Session
  // only: deliberately not persisted, so a fresh launch is never pre-filtered.
  const [historyQuery, setHistoryQuery] =
    useState<HistoryQuery>(emptyHistoryQuery);
  // Which half of the History tab is showing, and the charts' lookback. Both
  // session-only for the same reason as the filter: a trip to Home and back
  // keeps them, a fresh launch starts on Trends at its default range.
  const [historySegment, setHistorySegment] =
    useState<HistorySegment>(cameFrom?.segment ?? "trends");
  const [trendsRange, setTrendsRange] = useState<TrendsRange>(
    cameFrom?.range ?? "6m",
  );
  /** The field "Add" on a chart's shot sheet asked to land on, if any. */
  const [focusField, setFocusField] = useState<ShotField | undefined>(
    undefined,
  );
  const focusFieldRef = useRef<HTMLElement | null>(null);
  /**
   * Where the log sheet returns focus, when its opener says so.
   *
   * Opening the editor from a chart's shot sheet REPLACES that sheet: it
   * unmounts and the editor mounts in the same commit. The editor registers as
   * a dialog first (a layout effect), so by the time the outgoing sheet hands
   * focus back to "See this shot", `#root` is already inert, the hand-off
   * fails, and the editor then records <body> as its opener — closing it
   * landed on the page title. Measured in a browser; jsdom implements no
   * `inert`, so the unit tests could not see it. Naming the target removes the
   * dependence on what happened to be focused at the moment of opening.
   */
  const sheetReturnRef = useRef<HTMLElement | null>(null);

  // The post-log acknowledgement, in two pieces because they have two lifetimes.
  //
  // `acknowledgedId` drives the line in the greeting slot and waits for the next
  // deliberate action. `washId` drives the row's colour wash and retires when the
  // animation itself ends — the 2.2s lives in CSS only, so there is no duration
  // to keep in sync. Both are in-memory: reopening the app is one of the things
  // that should bring the greeting back.
  //
  // Ids rather than booleans: the wash has to know WHICH row, and the same value
  // then tells the line that a save has just happened.
  const [acknowledgedId, setAcknowledgedId] = useState<string | null>(null);
  // What the last change is said as to a screen reader. Saving an edit and
  // deleting a shot show themselves in the list, so only the ear needs words.
  // `n` makes the same words new again: a live region speaks only when it changes.
  const [spoken, setSpoken] = useState<{ n: number; text: string } | null>(null);
  const say = (text: string) =>
    setSpoken((last) => ({ n: (last?.n ?? 0) + 1, text }));
  const [washId, setWashId] = useState<string | null>(null);
  // Whether the app has been hidden since the save that is currently waiting to
  // acknowledge. Recorded when it happens rather than asked for later, because
  // by the time the pending callback runs the answer has changed back. Declared
  // here, with the state it governs and above the effect that writes it.
  const hiddenWhilePending = useRef(false);

  // The third thing that retires the acknowledgement, alongside opening the form
  // and changing tab: coming back to the app.
  //
  // A reload would clear it for free, since both pieces are in memory — but
  // "reopening the app" mostly is not a reload. Switching apps and returning, or
  // leaving the tab open overnight, keeps this component mounted, and the line
  // has no timer. Log a shot the evening before a milestone and the next morning
  // Home still reads "Logged for you." with "Congrats on 1 year on T" waiting
  // behind it — the one message the acknowledgement is supposed to defer to, not
  // eclipse.
  //
  // `visibilitychange` only fires on a change, so becoming visible means it had
  // been hidden. The wash goes too, for the reason navigate() retires it: it may
  // have been paused mid-animation while the tab was in the background, and a
  // half-played wash finishing on return is a flash with nothing behind it.
  // A wash only exists as an animation on a row, so it is retired the moment no
  // row on screen carries it. `animationend` is the ONLY other thing that
  // retires it, and there are ways a row never sends one: it never mounts (a
  // backdated entry logged behind three newer ones is not in the teaser at
  // all), it unmounts mid-animation (another tab deleting a shot, or a backup
  // import, arrives through the storage listener at any moment), or a History
  // filter hides it. Left armed, the id waits for the list to change underneath
  // it and then plays a full 2.2s wash for something nobody just did.
  //
  // That question is NOT asked here, deliberately, and this note is what is
  // left of the two attempts that were. Both asked the model — "is this shot in
  // `shots`", "is it in the newest three" — which is a proxy for "is a row on
  // screen", and the two differ in a dimension each attempt had not thought
  // about. The first killed an edit's wash in History within a frame. The
  // second missed a filtered-out row, because the shot is still in `shots`
  // while nothing is rendering it. Whoever renders the list is the only one who
  // knows, so RecentShots and HistoryView each retire a wash they cannot show —
  // exactly one of them is mounted at a time, and navigate() covers Settings,
  // where neither is.

  useEffect(() => {
    const onVisibilityChange = () => {
      if (document.visibilityState !== "visible") {
        // Going away cancels an acknowledgement that has not landed yet, as well
        // as retiring one that has. Both are the same rule — the line waits for
        // your next deliberate action, and leaving is one.
        hiddenWhilePending.current = true;
        return;
      }
      setAcknowledgedId(null);
      setWashId(null);
      setSpoken(null);
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () =>
      document.removeEventListener("visibilitychange", onVisibilityChange);
  }, []);
  const titleRef = useRef<HTMLHeadingElement>(null);
  /** The greeting, while Home is showing. Home's title is visually hidden
   *  (the greeting is the title you see), so this is Home's visible top. */
  const greetingRef = useRef<HTMLParagraphElement>(null);
  /** The selected Trends / History segment, while that tab is showing. */
  const segmentTabRef = useRef<HTMLButtonElement | null>(null);
  /**
   * Where focus goes when it has nowhere better: the top of whatever screen is
   * showing. That is the page title on Settings, but a ring on an invisible
   * heading is a keyboard user losing their place, so where the title is
   * visually hidden it is the first thing you see instead: the greeting on
   * Home (the redesign's title there), the selected segment on Trends. Read
   * live, not captured: the Modal and the storage banner consult it long after
   * the view may have changed.
   */
  const screenTopRef = useMemo<React.RefObject<HTMLElement | null>>(
    () => ({
      get current() {
        return segmentTabRef.current ?? greetingRef.current ?? titleRef.current;
      },
    }),
    [],
  );
  /** The sheet's heading — where focus lands when it opens. Not the date field:
   *  focusing that by script throws up the date wheel on iOS and Android. */
  const sheetHeadingRef = useRef<HTMLHeadingElement>(null);
  const [draft, setDraft] = useState<ShotDraft | null>(null);
  // In-progress edits, keyed by shot id. Closing an edit remembers the changes
  // and reopening that shot restores them, so dismissal never loses work in
  // either mode — the ✕ looks identical for a new shot and an edit, so it had
  // better behave the same. Session-only, like `draft`: a fresh launch starts
  // clean rather than resurrecting week-old half-edits.
  // Each entry remembers the exact shot object it was parked against, not just
  // the id. An id alone is not enough: importing a backup exported from this same
  // device brings the same ids back with different contents, and a draft keyed
  // only by id would then re-seed the sheet with pre-import values and overwrite
  // the entry that was just restored. Object identity catches every way the
  // record can change — update, delete, wholesale replace, cross-tab sync — because
  // useShots only ever replaces the objects it actually touches.
  const [editDrafts, setEditDrafts] = useState<
    Record<string, { draft: ShotDraft; parkedAgainst: ShotEntry }>
  >({});

  /** The parked draft for a shot, or null if the shot has changed underneath it. */
  const draftForShot = (shot: ShotEntry): ShotDraft | null => {
    const parked = editDrafts[shot.id];
    return parked && parked.parkedAgainst === shot ? parked.draft : null;
  };

  // Shots given planned days, or having them moved, are new objects with nothing
  // else on them changed, so an edit parked against one still holds. It takes the
  // new planned day too, unless that field was being edited.
  const earlier = useEarlierShots((before, after) =>
    setEditDrafts((parked) =>
      Object.fromEntries(
        Object.entries(parked).map(([id, entry]) => {
          const now = after[before.indexOf(entry.parkedAgainst)];
          if (!now) return [id, entry];
          const { draft } = entry;
          const planned = now.plannedFor ?? "";
          const edited = draft.plannedFor !== draft.plannedBaseline;
          return [
            id,
            {
              parkedAgainst: now,
              draft: {
                ...draft,
                plannedFor: edited ? draft.plannedFor : planned,
                plannedBaseline: planned,
              },
            },
          ];
        }),
      ),
    ),
  );

  // Only edit a shot that still exists. If the one being edited disappears —
  // deleted from the list, or wiped by a backup import — editing ends on its own
  // instead of a later Save silently no-op'ing against a missing id.
  //
  // The dropped edit is *released*, not merely masked: leaving it in state would
  // mean that if the id ever came back (importing a backup containing it again)
  // the sheet would spring open unprompted over whatever tab is showing,
  // pre-filled with pre-import values, and saving would overwrite the restored
  // entry. Adjusted during render — React's documented pattern for state that
  // needs to follow changing data — so the stale value is never committed and
  // there's no flash of a sheet that is about to close.
  const editedShotExists =
    editingShot !== null && shots.some((s) => s.id === editingShot.id);
  if (editingShot !== null && !editedShotExists) {
    setEditingShot(null);
  }
  const activeEditingShot = editedShotExists ? editingShot : null;

  const sheetOpen = loggingNew || activeEditingShot !== null;

  const { failingKeys } = useStorageHealth();
  // Whether Update now is asking about unsaved work, and the work someone has
  // agreed to lose.
  const [askingToUpdate, setAskingToUpdate] = useState(false);
  const agreedToLose = useRef<{
    draft: unknown;
    editDrafts: unknown;
    failing: boolean;
  } | null>(null);
  const appUpdate = useAppUpdates({
    // Asked again, because the app stays usable while the new version takes
    // over: something may have been opened, typed or refused since the press.
    mayReload: () => {
      if (isAnyDialogOpen()) return false;
      if (document.activeElement?.matches("input, textarea, select"))
        return false;
      const agreed = agreedToLose.current;
      if (
        !unsaved ||
        (agreed?.draft === draft &&
          agreed.editDrafts === editDrafts &&
          agreed.failing === (failingKeys.size > 0))
      )
        return true;
      setAskingToUpdate(true);
      return false;
    },
    beforeReload: () =>
      keepScreen({ view, segment: historySegment, range: trendsRange }),
  });

  // Dismissing plays the sheet's exit animation before unmounting: React would
  // otherwise remove the element instantly, leaving nothing on screen to animate
  // out. The sheet stays mounted (and marked `closing`) for exactly the
  // transition's length, then goes.
  const [closing, setClosing] = useState(false);
  // Bumped by every openSheet, and part of the new-shot form's key, so opening
  // always gets a form seeded from scratch — see openSheet.
  const [openCount, setOpenCount] = useState(0);
  // True for the ✓ beat between a successful save and the sheet leaving.
  const [confirming, setConfirming] = useState(false);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // The same fact as `closing`, held in a ref because the guards below need it
  // SYNCHRONOUSLY. State updates are async, so a rapid double-tap fires both
  // handlers before React re-renders and every one of them reads `closing` as
  // false — which is exactly how a double-tap on Save wrote the shot twice.
  // (`pointer-events: none` on the closing sheet has the same problem: the class
  // only lands on the next render.)
  const closingRef = useRef(false);
  // Set while the ✓ is showing and the exit has not started: calling it skips the
  // rest of the beat and starts the slide now. Null at every other moment, which
  // is also the answer to "are we in the confirm phase" — one carrier, so the
  // phase and the way to leave it cannot disagree.
  const skipConfirm = useRef<(() => void) | null>(null);

  /**
   * Close the sheet, optionally confirming first.
   *
   * `confirm` holds the sheet in place for {@link CONFIRM_MS} showing a ✓ before
   * the exit begins — the moment of "yes, that landed" that a sheet vanishing
   * instantly does not give you. Only the save path passes it; ✕, Escape and
   * Back have nothing to confirm.
   *
   * Both phases reuse ONE timer ref, so at most one is ever pending and the
   * existing cleanup covers both. A second timer alongside this one is exactly
   * the shape that once left a stale exit timer to tear down the next sheet.
   */
  const closeSheet = (options?: {
    confirm?: boolean;
    /** Arm the full acknowledgement for this shot: the wash AND the line. */
    acknowledge?: string;
    /** Arm the wash ALONE, for a shot that was changed rather than logged. */
    wash?: string;
  }) => {
    if (closingRef.current) return; // already on the way out
    // Set synchronously, before any wait: a second Save during the ✓ window is
    // dropped by the guard that already exists rather than by a new one.
    closingRef.current = true;
    // The window this close is about starts now, so what happened before it is
    // not this save's business.
    hiddenWhilePending.current = false;

    const beginExit = () => {
      // Whether we got here by the beat finishing or by the user cutting it
      // short, the confirm phase is over.
      if (closeTimer.current) clearTimeout(closeTimer.current);
      skipConfirm.current = null;
      setClosing(true);
      closeTimer.current = setTimeout(() => {
        closeTimer.current = null;
        closingRef.current = false;
        setLoggingNew(false);
        setEditingShot(null);
        setClosing(false);
        // Retired here rather than when the exit STARTS. Clearing it at the top
        // of beginExit put "Save shot" back on a button that had been reading
        // "✓ Saved" a moment earlier, while the sheet was still visibly on
        // screen — measured mid-slide in a browser — so the confirmation
        // appeared to be taken back before the sheet had finished leaving. The
        // ✓ now holds for the whole exit and goes with the sheet.
        setConfirming(false);
        // Both halves of the acknowledgement are armed HERE, once the sheet is
        // out of the way, and for two different reasons that happen to share a
        // moment:
        //
        // The wash, because it starts when the row becomes VISIBLE, not when
        // the shot was saved. Measured in a browser: the sheet covers the screen
        // for the ✓ plus the slide, which is ~440ms — almost exactly the 20% the
        // wash spends holding at full tint. Armed at save time, the entire hold
        // happened behind the sheet and what you actually saw was a tint already
        // fading, which is the thing the hold exists to prevent.
        //
        // The line, because the live region it feeds must change while the
        // screen reader is listening. Portaling it out of `#root` dodges the
        // `inert` the sheet applies, but the dialog also carries
        // `aria-modal="true"`, which tells assistive tech to ignore everything
        // outside it — so setting this at save time mutated the region while
        // some readers were still treating it as hidden. Waiting for the dialog
        // to be gone removes the question.
        // Not armed at all if the app went away between the save and here.
        //
        // The question is "was it hidden while this was pending", NOT "is it
        // hidden now" — an earlier version asked the second and was worthless.
        // Timers are suspended rather than throttled on iOS Safari and anything
        // restored from bfcache, so this callback runs on RESUME, by which time
        // the page is visible again and the visibilitychange sweep has already
        // been and gone. Both cheap questions say "visible, go ahead", and what
        // the user sees on unlocking their phone is "Logged for you." over the
        // milestone it is meant to defer to. The shot is saved either way; there
        // is just nobody to say it to.
        // The wash and the line are separable, and this is where they part.
        // The wash is a LOCATOR — the Yellow Fade Technique's original job, which
        // was "show me the record that just changed", not "celebrate a new one" —
        // so an edited shot flashes too: you are returned to a list and the row
        // you touched is the one worth finding. The line stays log-only, because
        // "Logged for you." is about logging a shot and not about correcting one.
        const washFor = options?.acknowledge ?? options?.wash;
        if (washFor && !hiddenWhilePending.current) {
          setWashId(washFor);
          setAcknowledgedId(options?.acknowledge ?? null);
          say(options?.acknowledge ? ACKNOWLEDGEMENT : "Changes saved.");
        } else {
          // Closing WITHOUT a shot to acknowledge — dismissed, or an edit saved
          // — is what retires the previous one. It used to happen at `openSheet`
          // instead, and you could watch it: open the form just after logging
          // and "Logged for you." flipped back to the greeting *behind* the
          // sheet as it slid up. The greeting slot now only ever changes while
          // the sheet is gone, so whatever it settles on is what you find when
          // you look at it.
          setAcknowledgedId(null);
          setWashId(null);
          setSpoken(null);
        }
      }, SHEET_EXIT_MS);
    };

    if (!options?.confirm) {
      beginExit();
      return;
    }
    setConfirming(true);
    skipConfirm.current = beginExit;
    closeTimer.current = setTimeout(() => {
      closeTimer.current = null;
      beginExit();
    }, CONFIRM_MS);
  };

  useEffect(
    () => () => {
      if (closeTimer.current) clearTimeout(closeTimer.current);
    },
    [],
  );

  // Every route to an open sheet goes through here, so none of them can inherit a
  // half-finished exit.
  //
  // The sheet can vanish WITHOUT its timer: if the shot being edited disappears
  // mid-exit-animation (a cross-tab delete or a backup import — the storage
  // listener fires for either), the render-phase release above unmounts it at
  // once and leaves the timer pending with `closing` still true. The next sheet
  // would then mount already marked closing — off-screen, transparent and
  // pointer-events: none — so tapping "Log a shot" appears to do nothing, and the
  // stale timer tears the ghost down a moment later. Retiring the exit state at
  // the point of opening keeps it in an event handler, where clearing a timer and
  // setting state both belong.
  const openSheet = (
    shot?: ShotEntry,
    field?: ShotField,
    returnTo?: HTMLElement | null,
  ) => {
    setFocusField(field);
    sheetReturnRef.current = returnTo ?? null;
    if (closeTimer.current) {
      clearTimeout(closeTimer.current);
      closeTimer.current = null;
    }
    closingRef.current = false;
    skipConfirm.current = null;
    setClosing(false);
    // `confirming` is part of the same half-finished exit this function exists to
    // retire. Left set, the next sheet would mount with its submit permanently
    // reading "✓ Saved" and refusing to save anything.
    setConfirming(false);
    // The acknowledgement is deliberately NOT retired here, though it used to be.
    // Clearing it as the sheet opens is visible: the greeting slot flips from
    // "Logged for you." back to the greeting behind a sheet that is still sliding
    // up, which reads as the app undoing itself while you watch. It is retired
    // when the sheet has finished LEAVING instead — see closeSheet — so the slot
    // only ever changes while nothing is covering it.
    //
    // The wash goes with it for the same reason it is armed on exit rather than
    // on save: its row is behind the sheet the whole time either way.
    // Force a fresh ShotForm. An edit already remounts (the key is the shot's
    // id), but a new shot's key is the constant "new", so opening the sheet
    // while a save was still exiting reused the mounted form — showing the
    // entry that had just been saved, with `confirming` cleared and Save live,
    // one press away from writing a duplicate, with no undo. The
    // only thing making that unreachable is `#root` being `inert`, which is a
    // list of reasons it can't happen rather than a reason it can't.
    setOpenCount((n) => n + 1);
    // Retire the PREVIOUS subject before naming the new one. The exit timer
    // cleared above is the one that would have done this, so skipping it left an
    // interrupted edit still current: opening "Log a shot" during an edit's exit
    // reopened the sheet titled "Edit shot" — and because the key is that shot's
    // id, `openCount` did not force a remount either — so Save routed through
    // handleUpdateShot and OVERWROTE that entry instead of adding a new one.
    // Only `#root` being inert makes it hard to reach, which is the same list of
    // reasons `openCount` exists not to rely on.
    setEditingShot(null);
    setLoggingNew(false);
    if (shot) setEditingShot(shot);
    else setLoggingNew(true);
  };

  // A left-to-right swipe goes back to Home, from wherever you are.
  //
  // "Home", not "one tab left". The first version stepped through the tab order,
  // which made Settings swipe to History — a PAGER, treating three destinations
  // as a sequence. But you never arrived at Settings *from* History, so that is
  // not going back, it is going sideways and calling it back. Home is the app's
  // root and its primary action, so one destination is the whole rule and there
  // is no order to memorise.
  //
  // Off on Home, where there is nowhere back to. Dialogs are NOT named here:
  // passing `!sheetOpen` covered only this component's log sheet, and the delete
  // confirm, the rename confirm and the import confirm all live inside views the
  // swipe would unmount — taking the decision away undecided. The hook asks the
  // DOM whether any dialog is open instead, so no future one can be forgotten.
  // Marks the arrival as "came back", so the incoming view can slide. Cleared on
  // any other navigation, so a tab tap never animates — the gesture is what the
  // motion is answering.
  const [arrivedBySwipe, setArrivedBySwipe] = useState(false);

  /**
   * Which section Settings should land on, when it was opened to reach one
   * rather than browsed to. One-shot: Settings clears it the moment it has
   * landed, so a later trip to Settings starts at the top like any other.
   *
   * Set AFTER navigate(), not before — navigate scrolls the window to the top
   * of the new view, and doing it in the other order would be a scroll fighting
   * the landing that follows it.
   */
  const [settingsLanding, setSettingsLanding] =
    useState<SettingsLanding | null>(null);

  /** Where the first-run card hands focus when Done removes it. */
  const logCtaRef = useRef<HTMLButtonElement>(null);
  useSwipeBack(view !== "home", () => {
    // The gesture unmounts the entire outgoing view, including whatever held
    // focus — a search field, a filter, a row. A tab TAP is safe because focus
    // goes to the tab button (useHeldPress sees to it when the phone sends no
    // tap), which lives outside the screen being replaced; a
    // swipe has no such anchor, so without this focus lands on <body> and the
    // next Tab restarts from the top of the document.
    handOffFocus(titleRef);
    navigate("home");
    setArrivedBySwipe(true); // after navigate, which clears it
  });
  // The swipe parks focus on the title, which stays mounted across views. On
  // Home that title is visually hidden now (the greeting is the title you
  // see), so once Home has rendered, hand focus on to the greeting: a ring on
  // an invisible heading is a keyboard user losing their place.
  useLayoutEffect(() => {
    if (
      titleRef.current !== null &&
      document.activeElement === titleRef.current &&
      screenTopRef.current !== titleRef.current
    ) {
      handOffFocus(screenTopRef, titleRef);
    }
  }, [view, screenTopRef]);

  // Dismissing the sheet (Escape, the Android Back gesture, ✕) keeps whatever was
  // typed and restores it next time — chosen over a "discard?" confirm so an
  // accidental edge-swipe costs nothing and there is no extra decision to
  // dismiss. Saving is the deliberate act that clears it.
  //
  // Each path states its own intent by setting `draft` directly, reading the live
  // values from the form when it wants to keep them. The alternative — having the
  // form report on unmount and a boolean ref tell this component why it closed —
  // put the intent in one-shot mutable state that a missed or repeated report
  // would leave pointing the wrong way.
  const liveDraft = useRef<ShotDraft | null>(null);

  const dismissSheet = () => {
    // Already on the way out: the sheet stays mounted through its exit animation
    // with the Escape and Back listeners still live, so a stray press in that
    // window must not re-decide the draft. Without this, pressing Back just after
    // saving a backdated shot restored the entry that was already saved (the
    // post-save reset keeps the date, so the form still reads as dirty),
    // inviting a duplicate.
    //
    // "Must not re-decide the draft" is not the same as "must do nothing",
    // though, and treating them as one thing left the sheet's whole dismissal
    // window dead — 440ms once the ✓ was added, and motionless for the first 200
    // of them. Press Save then immediately Back and the sheet just sat there.
    // During the ✓ a dismissal is an ordinary, answerable request — the shot is
    // saved, the beat is a courtesy — so skip the rest of it and start the
    // slide. Once the slide is running there is nothing left to ask for.
    //
    // WHAT THIS DOES NOT FIX, stated plainly because an earlier version of this
    // comment implied otherwise. On Android the first Back consumes the
    // overlay's history entry; a second one inside the *slide* finds nothing
    // left to skip, so it is swallowed here while the browser pops a real entry
    // and navigates away with the sheet still painted over it. That window is
    // 240ms of visibly moving sheet — exactly what it was before the ✓ existed,
    // so this restores the old bound rather than closing the hole. Closing it
    // means `useBackToClose` owning a history entry for the sheet's whole
    // lifetime including the exit, which is its own change with its own risk of
    // leaving entries behind.
    if (closingRef.current) {
      skipConfirm.current?.();
      return;
    }
    const live = liveDraft.current;
    // Each mode keeps its own work. Writing an edit into `draft` would wipe an
    // unfinished NEW shot parked earlier, so edits go to their own per-shot slot.
    if (activeEditingShot) {
      const shot = activeEditingShot;
      setEditDrafts((prev) => {
        const next = { ...prev };
        if (live) next[shot.id] = { draft: live, parkedAgainst: shot };
        else delete next[shot.id];
        return next;
      });
    } else {
      setDraft(live);
    }
    closeSheet();
  };

  // Saving clears the parked draft. It deliberately does NOT try to clear
  // `liveDraft` as well, which it used to.
  //
  // That assignment could not hold and had stopped meaning anything: the form
  // republishes its live values on every render, `setConfirming(true)` causes one
  // immediately, and the fields still hold the entry that was just saved (they
  // stay visible under the ✓ now, which is the point). So `liveDraft` was null
  // for a single render and then full again for the whole 440ms exit — a
  // guarantee stated in code that the next render undid.
  //
  // What actually stops a stray Escape or Back in that window re-parking the
  // saved entry as a draft, and offering it back to be logged twice, is
  // `dismissSheet` bailing while the sheet is closing. One real guard is worth
  // more than a real one plus a decorative one, which is what this was.
  const clearDraft = () => {
    setDraft(null);
  };

  // Both save paths bail once the sheet is closing, for the same reason
  // dismissSheet does: the sheet stays mounted through its exit animation
  // and only `#root` is inert, so its own Save button is still live. Without this
  // a double-tap inside that window wrote the shot twice — the second a blank
  // duplicate, since the post-save reset had already cleared the fields — and a
  // Save landing just after ✕/Escape saved a shot the user had just dismissed.
  // The exit window is precisely a double-tap, and there is no undo.
  // A failed save must not ALSO lose what was typed. The sheet closes on save
  // and the draft is cleared, so without this a write that throws left the user
  // with nothing on screen and nothing in storage — the worst of both.
  //
  // `addShot` reports what the write actually did rather than what a probe
  // predicted it would do, and it commits nothing when the write is refused. So
  // the sheet holding open is not just a courtesy: the form is now the only copy
  // of that entry, and pressing Save again retries it instead of appending a
  // second one.
  const handleAddShot = (
    shot: ShotEntry,
    previous?: PreviousShotAnswers,
  ): SaveOutcome => {
    // "ignored", not "refused": the sheet is on its way out and this submit is
    // being dropped, which is not the same event as storage rejecting a write.
    // Collapsing the two into `false` made a double-tapped Save announce
    // "Couldn't save this shot" over a shot that had just saved perfectly.
    if (closingRef.current) return "ignored";
    // One call, two entries: the soreness answers describe the PREVIOUS shot,
    // and the store writes both inside a single persist so neither can land
    // without the other.
    if (!addShot(shot, previous)) return "refused"; // sheet stays put, fields kept, and it says why
    clearDraft();
    // Only a shot that actually reached storage is acknowledged. A refused save
    // has nothing to affirm, and a retry that succeeds is an ordinary success —
    // it gets the full acknowledgement, not a quieter one, which falls out of
    // hanging this off the "saved" outcome rather than off "no error happened".
    closeSheet({ confirm: true, acknowledge: shot.id });
    return "saved";
  };

  const handleUpdateShot = (
    shot: ShotEntry,
    previous?: PreviousShotAnswers,
  ): SaveOutcome => {
    if (closingRef.current) return "ignored"; // see handleAddShot
    // One call, two entries, like logging: editing asks how the shot BEFORE
    // this one settled, and those answers are stored on that shot.
    if (!updateShot(shot.id, shot, previous)) return "refused"; // sheet holds; see handleAddShot
    // No `liveDraft.current = null` here, for the reason clearDraft no longer
    // does it either: the form republishes its live values on every render and
    // `setConfirming(true)` causes one immediately, so the assignment held for a
    // single render and was undone for the whole 440ms exit. What actually stops
    // a stray dismissal re-parking this shot is `dismissSheet` bailing while the
    // sheet is closing. One real guard beats a real one plus a decorative one.
    setEditDrafts((prev) => {
      const next = { ...prev };
      delete next[shot.id];
      return next;
    });
    // The same ✓ beat a new shot gets, and for the reason CONFIRM_MS exists at
    // all: a sheet that vanishes the instant you press it leaves you unsure the
    // press registered. That is a fact about the write landing, which an edit
    // needs exactly as much.
    //
    // `wash`, not `acknowledge`: the row flashes so you can find what you just
    // changed in the list you are dropped back into, and "Logged for you." stays
    // withheld, because that line is about logging a shot rather than correcting
    // one.
    closeSheet({ confirm: true, wash: shot.id });
    // Symmetric with handleAddShot: the premise of this whole path is that a
    // caller can ask what the save did, so the success case has to answer too.
    return "saved";
  };

  // Both lists delete through here, so neither can forget to say so.
  const handleDeleteShot = (id: string): boolean => {
    const deleted = deleteShot(id);
    if (deleted) say("Shot deleted.");
    return deleted;
  };

  const goToSettings = (section: SettingsLanding) => {
    navigate("settings");
    setSettingsLanding(section);
  };

  // What Update now would throw away: it reloads, and a reload keeps only what
  // is in storage. Anything new that lives in memory alone and would be missed
  // has to be added here.
  const unsaved = ((): Unsaved | null => {
    const failing = failingKeys.size > 0;
    const edits = shots.filter((s) => draftForShot(s) !== null);
    const count = edits.length + (draft ? 1 : 0);
    if (count === 0)
      return failing
        ? {
            title: "Some changes aren’t saved",
            text: "This device isn’t saving changes right now. Updating will lose the ones it didn’t save.",
            keep: "Export a backup first",
            onKeep: () => goToSettings("data"),
          }
        : null;
    // Leads back to the shot, not to the backup, which never has one that is
    // still in the form.
    const alsoFailing = failing
      ? " This device isn’t saving changes right now, and a backup won’t include it."
      : "";
    const onKeep = (opener: HTMLElement | null) =>
      openSheet(draft ? undefined : edits[0], undefined, opener);
    if (count > 1)
      return {
        title: `You have ${count} unsaved shots`,
        text: "You started logging or editing them and didn’t save. Updating now will clear what you entered." + alsoFailing,
        keep: "Finish the first one",
        onKeep,
      };
    return draft
      ? {
          title: "You have an unsaved shot",
          text: "You started logging a shot and didn’t save it. Updating now will clear it." + alsoFailing,
          keep: "Finish the shot",
          onKeep,
        }
      : {
          title: "You have an unsaved edit",
          text: "You started editing a shot and didn’t save. Updating now will clear your changes." + alsoFailing,
          keep: "Finish the edit",
          onKeep,
        };
  })();

  // Saved in the meantime (the device recovered, another tab): nothing left to
  // ask, now or the next time something is unsaved.
  if (askingToUpdate && !unsaved) setAskingToUpdate(false);

  // A first visit in a phone's browser is for seeing what the app is, so the
  // setup card waits for the first shot or for the app on the home screen,
  // whichever comes first. On an iPhone that app starts blank, and answers
  // given in the browser would only be asked for again (Alec, 2026-12-23).
  const firstPhoneVisit = shots.length === 0 && isPhoneBrowser();
  // Above Log a shot where setting up is the next thing to do. In a browser
  // with shots logged it goes under the row that offers the app, which matters
  // more there.
  const setupFirst = isOnHomeScreen() || shots.length === 0;
  const setupCard = !profile.firstRunDone && !firstPhoneVisit && (
    <FirstShotCard
      // A new card once there are shots, so it looks again at what is missing:
      // someone who set a schedule and skipped the rest is done with it.
      key={shots.length > 0 ? "has-shots" : "no-shots"}
      hasShots={shots.length > 0}
      underSchedule={<EarlierShots idPrefix="first-shot" earlier={earlier} />}
      onScheduleChange={earlier.changeSchedule}
      onGoToSettings={() => goToSettings("data")}
      onDone={(heldFocus) => {
        updateProfile({ firstRunDone: true });
        /*
         * Hand focus on only when the card was the thing holding it,
         * which is the rule as CLAUDE.md states it: a control that
         * removes the element that had focus must hand it on. Not
         * "the card went, therefore move focus".
         *
         * That became reachable when the dismissal started committing
         * from the card's unmount, so a tab tap inside the 440ms beat
         * could not lose the press — the same callback now runs on a
         * path where the user has already gone somewhere else.
         * Measured before the fix: press Done, tap History, and focus
         * was pulled off the tab just activated onto the <h1>, which
         * carries a hand-off ring, so an outline appeared round the
         * page title for no visible reason.
         *
         * The card answers this from a layout cleanup while its DOM
         * still exists, rather than App inferring it from <body> —
         * see FirstShotCard, where <body> turned out to mean two
         * different things on iOS.
         */
        if (heldFocus) handOffFocus(logCtaRef, titleRef);
      }}
    />
  );

  return (
    <div className="app-root">
      {/* The tab bar is visually at the bottom, so it is last in DOM order too
          (as it should be) — but that leaves a keyboard user tabbing through a
          whole page of History rows to reach Settings. A skip link jumps
          straight there without disturbing the visual order. */}
      {/* The href stays, so this still works if the handler never runs, but the
          click moves focus itself rather than letting the browser resolve the
          fragment. Following it for real leaves "#main-nav" in the URL, and every
          dialog then restores focus to the WRONG place for the rest of the
          session: a Modal pushes a throwaway history entry, and closing it pops
          back to a URL that still carries the fragment, so the browser re-applies
          it and focus lands on the nav instead of the control that opened the
          dialog. That penalty falls precisely on keyboard and screen-reader
          users — the people who use skip links, and the people focus restoration
          exists for. Moving focus directly is also the better behaviour on its
          own terms: no stray fragment in the address bar, and no history entry
          for what is an in-page focus move. */}
      <a
        className="skip-link"
        href="#main-nav"
        onClick={(e) => {
          const nav = document.getElementById("main-nav");
          if (!nav) return; // let the browser do its default thing
          e.preventDefault();
          handOffFocus(nav, screenTopRef);
        }}
      >
        Skip to navigation
      </a>

      {/* The screen that slides on a swipe back: title and content together, so
          it reads as one surface arriving rather than the contents shifting
          inside a page whose heading stayed put.
          The tab bar is deliberately OUTSIDE it — and not only for looks. A
          transform on an ancestor becomes the containing block for
          `position: fixed` descendants, so animating a wrapper that held the tab
          bar would drag the bar along with the screen for the duration. */}
      <UpdateBar
        ready={appUpdate.ready}
        updating={appUpdate.updating}
        unsaved={unsaved}
        asking={askingToUpdate}
        onAsk={setAskingToUpdate}
        onUpdate={() => {
          agreedToLose.current = unsaved && {
            draft,
            editDrafts,
            failing: failingKeys.size > 0,
          };
          appUpdate.update();
        }}
      />

      <div id="screen" className={`app-screen${arrivedBySwipe ? " app-screen--back" : ""}`}>
        {/* On Trends the title is for screen readers only: the Trends / History
          segments directly below already name the screen, and a visible heading
          above them was a third label for one place. It stays focusable because
          the swipe back parks focus on it for the instant before Home renders,
          where it is visible again. */}
        {/* The title is visible only on Settings. On Trends the segments name
          the screen; on Home the greeting is the title you see (the redesign,
          Alec 2026-12-20), which also keeps the app's name off the first
          screen someone nearby might glance at. It stays for screen readers. */}
        <header
          className={`app-header${view !== "settings" ? " app-header--no-title" : ""}`}
        >
          {/* Focusable only as a programmatic target: where focus lands if the
            sheet closes because its shot vanished, so the opener no longer
            exists to restore to (WAI-ARIA APG — never drop focus to <body>). */}
          {/* Always the same wrapper, so the h1 never remounts between views:
            the swipe back parks focus on it across the change. */}
          <TitleWave show={view === "settings"}>
            <h1
              className={`app-title${view !== "settings" ? " visually-hidden" : ""}`}
              ref={titleRef}
              tabIndex={-1}
            >
              {VIEW_TITLES[view]}
            </h1>
          </TitleWave>
        </header>

        {/* Above every view, not inside the log sheet: writes fail from logging,
          editing, deleting and Settings alike, and an in-sheet message would
          leave three of those silent. */}
        {/* What just happened (logged, edited, deleted), for assistive tech.
          Portaled to <body> so it sits OUTSIDE #root, which an open sheet marks
          `inert` — and `inert` removes a subtree from the accessibility tree
          entirely. The line in the greeting slot is set while the sheet is still
          up, so its mutation happens inside that hidden subtree; by the time
          inert lifts the text has already changed and there is no second
          mutation left to announce. Spoken to nobody, in other words, for the
          one feature whose whole point is the words.
          Persistent rather than mounted on demand: a live region does not
          announce its INITIAL content, only changes to it.

          And keyed on a count, which is the same rule read one step further: a
          live region announces a CHANGE, and two shots in a row produce the
          identical string. Since the acknowledgement no longer clears when the
          sheet reopens, React saw the same text, touched nothing, and the second
          save was announced to nobody — log three backdated entries and only the
          first is spoken. The key replaces the node instead, so each change is its
          own insertion into the region.

          Not verified with a real screen reader; the mechanism is sound and the
          DOM change is asserted below, but this belongs on the device pass with
          the other two announcement claims. */}
        {createPortal(
          <p className="visually-hidden" role="status">
            {spoken ? <span key={spoken.n}>{spoken.text}</span> : ""}
          </p>,
          document.body,
        )}

        <StorageBanner returnFocusRef={screenTopRef} />

        {view === "home" && (
          <main className="app-main">
            <Greeting
              ref={greetingRef}
              acknowledged={acknowledgedId !== null}
            />
            {firstPhoneVisit && <WelcomeCard />}
            {setupFirst && setupCard}
            {/* Under the greeting and above Log a shot, so it is read
                before logging (Alec, 2026-12-20). */}
            {lastShot && <p className="home-site">{lastShot}</p>}
            <button
              ref={logCtaRef}
              type="button"
              className="primary-button log-cta"
              onClick={() => openSheet()}
            >
              + Log a shot
            </button>
            <InstallRow
              shots={shots}
              profile={profile}
              appIcon={display.appIcon}
              onGoToSettings={goToSettings}
            />
            {!setupFirst && setupCard}
            {/* `openSheet` directly, the same handler History passes at its
                own call site below. An `openShotFromTeaser` wrapper used to
                sit here; once its `navigate("history")` and history-query
                reset were removed it was an exact alias, and two names for one
                behaviour is how two call sites drift apart.

                The decision it recorded still holds, so it lives here now,
                beside the prop someone would change. Editing from the teaser
                opens OVER HOME and closing leaves you on Home. It used to
                route through History first, on the reasoning that closing
                should land somewhere showing what you just did — but Home
                already does, since the teaser lists the very row you tapped.
                The trip bought nothing and cost the thing people actually
                notice: you close an editor and find yourself on a screen you
                never asked for. The roadmap's "tapping through to edit happens
                in the History tab" is about where the full list lives, not
                about moving someone mid-edit.

                The history-query reset went with it, and only made sense with
                it: that existed because a filter set earlier could hide the
                shot the sheet was opening over, which cannot happen on Home. */}
            {/* No shot count on Home (decided 2026-12-18). It is seen on every
                open whether wanted or not, and counting reframes the shot as
                output. Trends opens with it, where you go to look at data. */}
            <RecentShots
              shots={shots}
              onSeeAll={() => {
                navigate("history");
                setHistorySegment("list");
              }}
              onEditShot={openSheet}
              onDeleteShot={handleDeleteShot}
              justLoggedId={washId}
              onWashEnd={() => setWashId(null)}
              profile={profile}
            />
          </main>
        )}

        {view === "history" && (
          <main className="app-main">
            <HistorySegments
              segment={historySegment}
              onChange={setHistorySegment}
              selectedTabRef={segmentTabRef}
            >
              {historySegment === "trends" ? (
                <TrendsView
                  shots={shots}
                  profile={profile}
                  range={trendsRange}
                  onRangeChange={setTrendsRange}
                  onEditShot={openSheet}
                  onSetSchedule={() => goToSettings("journey")}
                  onAddEarlierShots={() => earlier.setOn(true)}
                />
              ) : (
                <HistoryView
                  shots={shots}
                  query={historyQuery}
                  onQueryChange={setHistoryQuery}
                  onEditShot={openSheet}
                  onDeleteShot={handleDeleteShot}
                  justChangedId={washId}
                  onWashEnd={() => setWashId(null)}
                  profile={profile}
                />
              )}
            </HistorySegments>
          </main>
        )}

        {/* Same <main> wrapper as the other destinations, so every tab exposes a
          main landmark for landmark navigation. */}
        {view === "settings" && (
          <main className="app-main">
            <Settings
              display={display}
              earlier={earlier}
              landOn={settingsLanding}
              onLanded={() => setSettingsLanding(null)}
            />
          </main>
        )}

        {sheetOpen && (
          <Modal
            labelledBy={SHEET_HEADING_ID}
            onClose={dismissSheet}
            variant="sheet"
            closing={closing}
            initialFocusRef={focusField ? focusFieldRef : sheetHeadingRef}
            restoreFocusRef={sheetReturnRef}
            fallbackFocusRef={screenTopRef}
          >
            <ShotForm
              // Remount on a change of subject, so the form re-seeds from the new
              // shot (or from a fresh/draft state) rather than needing an effect
              // to sync it — see the note in ShotForm.
              key={activeEditingShot?.id ?? `new-${openCount}`}
              headingId={SHEET_HEADING_ID}
              onAddShot={handleAddShot}
              onUpdateShot={handleUpdateShot}
              onExportBackup={exportBackup}
              confirming={confirming}
              editingShot={activeEditingShot}
              onDismiss={dismissSheet}
              shots={shots}
              profile={profile}
              onAnchorEstablished={setScheduleAnchor}
              draft={
                activeEditingShot ? draftForShot(activeEditingShot) : draft
              }
              liveDraftRef={liveDraft}
              headingRef={sheetHeadingRef}
              focusField={focusField}
              focusFieldRef={focusFieldRef}
            />
          </Modal>
        )}

        {/* Inside the sliding wrapper, unlike the tab bar above it. This is page
          content, not chrome — on Home with few shots it is on screen, and it
          sat motionless while the header and list slid past it, which is the
          "contents shifting inside a page that stayed put" look the wrapper
          exists to avoid. It is static, not fixed, so it carries none of the
          containing-block problem that keeps the tab bar out. */}
        <footer className="app-footer">
          <small>
            Stored only in this browser. No accounts, no analytics, no servers.
            Built with trans safety and privacy in mind.
          </small>
        </footer>
      </div>

      <TabBar view={view} onNavigate={navigate} />

      {/* Changing tabs leaves focus on the tab, at the very end of the page. One
          more Tab reaches this, and it goes to the top of the new screen. */}
      <a
        className="skip-link skip-link--content"
        href="#screen"
        onClick={(e) => {
          // Moves focus itself, for the reason the link at the top gives.
          e.preventDefault();
          handOffFocus(screenTopRef, titleRef);
        }}
      >
        Skip to content
      </a>
    </div>
  );
};

export default App;
