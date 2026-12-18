// src/hooks/useShots.ts
import { useCallback } from "react";
import { useLocalStorage } from "./useLocalStorage";
import type { ShotEntry, SorenessDuration } from "../types/shot";
import { STORAGE_KEYS } from "../storageKeys";
import { normalizeValue, type TextField } from "../utils/suggestions";
import { isBlank } from "../utils/strings";

/**
 * How the previous shot's site settled, answered while logging the next one.
 *
 * Both answers are REQUIRED keys that may hold `undefined`, never optional
 * ones. `withAnswers` DELETES a key the caller leaves out, so with `?:` a patch
 * meaning "I only changed the lump" silently erased the soreness answer beside
 * it — a partial update with full-replacement semantics, which is the kind of
 * mismatch nothing catches until the data is gone. Requiring both makes every
 * deletion something a caller typed on purpose, and the compiler names anyone
 * who forgets.
 */
export interface PreviousShotAnswers {
  id: string;
  afterSoreness: SorenessDuration | undefined;
  afterLump: boolean | undefined;
}

/**
 * Apply the answers, DELETING rather than writing `undefined` for one that was
 * cleared. `ShotEntry` treats an absent field as "nobody answered", and an
 * explicit `undefined` key is the same thing to JSON but not to `Object.keys`,
 * so removing it keeps the two readings identical.
 */
function withAnswers(shot: ShotEntry, a: PreviousShotAnswers): ShotEntry {
  const next: ShotEntry = { ...shot };
  if (a.afterSoreness === undefined) delete next.afterSoreness;
  else next.afterSoreness = a.afterSoreness;
  if (a.afterLump === undefined) delete next.afterLump;
  else next.afterLump = a.afterLump;
  return next;
}

export interface UseShots {
  shots: ShotEntry[];
  /** Append a shot. Returns whether it actually reached storage. */
  addShot: (shot: ShotEntry, previous?: PreviousShotAnswers) => boolean;
  /** Replace a shot. Returns whether it actually reached storage. */
  updateShot: (
    id: string,
    updatedShot: ShotEntry,
    previous?: PreviousShotAnswers,
  ) => boolean;
  deleteShot: (id: string) => boolean;
  /** Rename every occurrence of a value in a field; merges if the new name already exists. */
  renameValue: (field: TextField, from: string, to: string) => boolean;
  /** Remove a value from a field on every shot that uses it (clears it to undefined). */
  clearValue: (field: TextField, value: string) => boolean;
  /** Replace the entire shot list atomically (used when restoring a backup). */
  replaceAll: (next: ShotEntry[]) => boolean;
}

/**
 * Custom hook for managing shot data operations.
 * Encapsulates localStorage persistence and provides a clean API
 * for adding, deleting, and retrieving shots.
 */
/**
 * Coerce whatever is in storage into a usable ShotEntry[]. localStorage can hold
 * a non-array (corruption, a devtools edit, an old schema) or an array with junk
 * entries, either of which would crash rendering. Kept deliberately lenient — an
 * object with a string id is accepted, unknown fields and all — so evolving the
 * model never discards the user's own data (unlike the strict import schema,
 * which guards untrusted files). Bad top-level values fall back to empty.
 */
function sanitizeShots(raw: unknown): ShotEntry[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    // Require id and date to be present and non-blank: a shot with a missing or
    // empty date is meaningless in a date-based tracker and can't be produced by
    // the form (which marks date `required`). This enforces *presence* only, not
    // date *validity* — a hand-edited but non-blank date like "2026-13-40" still
    // passes here (kept lenient on purpose, so a schema tweak never silently drops
    // a user's own data). Downstream can therefore trust id/date to be non-blank
    // strings, not to be well-formed dates. A blank one is dropped as corruption.
    (s): s is ShotEntry =>
      typeof s === "object" &&
      s !== null &&
      !isBlank((s as { id?: unknown }).id) &&
      !isBlank((s as { date?: unknown }).date)
  );
}

export function useShots(): UseShots {
  const [shots, , persistShots] = useLocalStorage<ShotEntry[]>(
    STORAGE_KEYS.shots,
    [],
    { sanitize: sanitizeShots }
  );

  // EVERY mutation goes through `persistShots`, which writes to storage and only
  // then commits to state, returning whether it landed. Two reasons:
  //
  // 1. The caller can finally ask "did my shot save?" and get the truth, so the
  //    log sheet can hold onto what was typed instead of closing on a write that
  //    threw. Nothing half-saved sits in the list waiting to be duplicated by the
  //    retry, because a refused write commits nothing at all.
  // 2. One path, one notion of "current". Mixing `persistShots` with plain
  //    `setShots` gave the store two: `setShots` queues a functional update React
  //    applies later, so a `persistShots` call in the same tick read a snapshot
  //    that predated it and wrote the stale list back — a delete followed by an
  //    add resurrected the deleted shot.
  /**
   * One write, two entries.
   *
   * The soreness answers in the log sheet are about the PREVIOUS shot, so
   * saving a new shot can change two rows. They go through a single
   * `persistShots` call rather than two, so both land or neither does: a
   * second write that failed on its own would drop the answer while the shot
   * saved, and report success — the silent-failure class this store exists to
   * close.
   */
  const addShot = useCallback(
    (shot: ShotEntry, previous?: PreviousShotAnswers) =>
      persistShots((prev) => {
        // Whether the subject is still there is ASKED, not left to `map`
        // quietly matching nothing. It can be gone: deleted in another tab, or
        // from History while this sheet sat parked, or replaced wholesale by an
        // import. Dropping the answers is then the right outcome rather than a
        // consolation — they describe a row the user no longer has, and
        // re-adding it would resurrect something they deleted.
        //
        // The boolean this returns keeps its one meaning: "did the SHOT land?".
        // It must not go false here. The caller turns false into "Couldn't save
        // this shot", holds the sheet open and invites a second save — so
        // reporting failure would claim a loss that did not happen and risk a
        // duplicate entry, which is strictly worse than dropping an answer
        // whose subject no longer exists.
        const before =
          previous && prev.some((s) => s.id === previous.id)
            ? prev.map((s) => (s.id === previous.id ? withAnswers(s, previous) : s))
            : prev;
        return [...before, shot];
      }),
    [persistShots]
  );

  /**
   * Editing a shot asks how the shot BEFORE it settled, the same as logging,
   * so an edit can change two rows too. Same rule as `addShot`: one persist,
   * and answers whose subject has gone are dropped without failing the edit.
   */
  const updateShot = useCallback(
    (id: string, updatedShot: ShotEntry, previous?: PreviousShotAnswers) =>
      persistShots((prev) =>
        prev.map((shot) =>
          shot.id === id
            ? updatedShot
            : previous && shot.id === previous.id
              ? withAnswers(shot, previous)
              : shot
        )
      ),
    [persistShots]
  );

  const deleteShot = useCallback(
    (id: string) => persistShots((prev) => prev.filter((shot) => shot.id !== id)),
    [persistShots]
  );

  const renameValue = useCallback(
    (field: TextField, from: string, to: string) => {
      const target = to.trim();
      // A blank name would store "" — which ShotEntry forbids — so there is
      // nothing to write and nothing to report. Callers must reject a blank
      // before asking (ManageValues does), because `true` here means "storage
      // matches your request", and for a request we declined that is only true
      // vacuously. Kept as a guard rather than a promoted result: the one thing
      // it must never do is let "" reach a shot.
      if (!target) return true;
      return persistShots((prev) =>
        prev.map((shot) => {
          const current = shot[field];
          return typeof current === "string" &&
            normalizeValue(current) === normalizeValue(from)
            ? { ...shot, [field]: target }
            : shot;
        })
      );
    },
    [persistShots]
  );

  const clearValue = useCallback(
    (field: TextField, value: string) =>
      persistShots((prev) =>
        prev.map((shot) => {
          const current = shot[field];
          return typeof current === "string" &&
            normalizeValue(current) === normalizeValue(value)
            ? { ...shot, [field]: undefined }
            : shot;
        })
      ),
    [persistShots]
  );

  const replaceAll = useCallback(
    (next: ShotEntry[]) => persistShots(next),
    [persistShots]
  );

  return {
    shots,
    addShot,
    updateShot,
    deleteShot,
    renameValue,
    clearValue,
    replaceAll,
  };
}
