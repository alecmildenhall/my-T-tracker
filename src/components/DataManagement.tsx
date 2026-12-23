// src/components/DataManagement.tsx
// The Settings → "Your data" panel: export a backup (JSON) or clinical CSV, and
// import a JSON backup. Import is destructive (it replaces the current data), so
// it always downloads a safety backup of the current data first and asks for
// confirmation before replacing.
import React, { useEffect, useId, useRef, useState } from "react";
import type { ShotEntry } from "../types/shot";
import type { Profile } from "../types/profile";
import { toCsv, toJson } from "../utils/exportData";
import { parseBackup } from "../utils/importData";
import { backupFilename, tryDownloadTextFile } from "../utils/download";
import { pluralizeEntries } from "../utils/format";
import type { SkippedEntry } from "../utils/importData";
import { hasProfileData, profileDataFields } from "../utils/backupDto";
import { Modal } from "./Modal";
import { formatDateForDisplay } from "../utils/datetime";

interface DataManagementProps {
  shots: ShotEntry[];
  /** Returns whether the restore reached storage. */
  onReplaceAll: (next: ShotEntry[]) => boolean;
  // Profile export/import is all-or-nothing: both props are required so a caller
  // can't wire the shot restore without the matching profile restore (which would
  // leave a stale name attached to freshly imported shots).
  /** Current profile, included in exports so a backup is a complete snapshot. */
  profile: Profile;
  /** Replace the profile on import (part of the same destructive restore). */
  onReplaceProfile: (next: Profile) => boolean;
  /** So Settings can point someone at the JSON buttons. */
  exportButtonRef?: React.RefObject<HTMLButtonElement | null>;
  importButtonRef?: React.RefObject<HTMLButtonElement | null>;
  /** The button being pointed at, ringed until focus leaves it. */
  pointedAt?: "export" | "import" | null;
  onPointedAway?: () => void;
}

type Status =
  | { kind: "idle" }
  | { kind: "error"; message: string }
  // `skipped` lists what a restore could not use; `note` closes off underneath
  // it. They are separate because the note is NOT one of the skipped entries —
  // rendered into the same list it read as a fourth bullet claiming to be one.
  | { kind: "success"; message: string; skipped?: string[]; note?: string };

/** Pending import awaiting the user's confirmation to replace existing data. */
interface PendingImport {
  incoming: ShotEntry[];
  incomingProfile: Profile;
  currentCount: number;
  /** Entries the file held that the restore cannot use — see parseBackup. */
  skipped: SkippedEntry[];
  /** Entries the file held in total, from the parser rather than re-derived. */
  total: number;
  /** The file's profile was unreadable, so this device's own is kept. */
  profileUnreadable: boolean;
}

/**
 * How many skipped entries to name before summarising the rest. Enough to be
 * useful for the realistic case (a typo or two), few enough that a badly corrupt
 * file cannot bury the count that matters under a wall of bullets.
 */
const MAX_LISTED_SKIPS = 5;

/**
 * One skipped entry, in a sentence. Named by the date the user typed where that
 * is readable, because that is what they recognise; by position only when the
 * date is the unreadable part.
 */
const describeSkipped = (entry: SkippedEntry): string =>
  entry.date
    ? `An entry dated ${formatDateForDisplay(entry.date)} — ${entry.reason}.`
    : `The ${ordinal(entry.position)} entry in the file — ${entry.reason}.`;

/** 1st, 2nd, 3rd… for naming an entry with no readable date. */
function ordinal(n: number): string {
  const rest = n % 100;
  if (rest >= 11 && rest <= 13) return `${n}th`;
  return `${n}${["th", "st", "nd", "rd"][n % 10] ?? "th"}`;
}

const EXPORT_ERROR =
  "Couldn’t save the file. Your browser may be blocking downloads — try again, or check its settings.";

const IMPORT_WRITE_ERROR =
  "Couldn’t restore the backup — this device isn’t accepting writes. Nothing has " +
  "been changed. Try again when there’s more space; the safety copy just " +
  "downloaded is unaffected.";

/**
 * Shots landed, the profile didn't. Deliberately its own message: the one above
 * says "nothing has been changed", and here the history HAS been replaced. This
 * is also the likelier of the two — the large shots write is what exhausts the
 * remaining quota, leaving the small profile write to fail right behind it.
 */
const IMPORT_PARTIAL_ERROR =
  "Your shots were restored, but the name and journey settings from the backup " +
  "weren’t — this device stopped accepting writes part-way. Re-enter them in " +
  "Settings, or import again when there’s more space.";

const IMPORT_BACKUP_ERROR =
  "Couldn’t back up your current data, so nothing was changed. Try again, or check your browser’s download settings.";

const ICONS = {
  save: "M12 4v11M7.5 10.5 12 15l4.5-4.5M4 16v4h16v-4",
  bringIn: "M12 15V4M7.5 8.5 12 4l4.5 4.5M4 16v4h16v-4",
  table: "M4 5h16v14H4zM4 10h16M4 14.5h16M10 5v14",
} as const;

interface DataActionProps {
  icon: keyof typeof ICONS;
  name: string;
  /** What it is for, under the name. */
  hint: string;
  /** Just exported: the name says so for a moment. */
  done?: boolean;
  /** Ringed, because a link elsewhere led here. */
  pointed?: boolean;
  buttonRef?: React.RefObject<HTMLButtonElement | null>;
  onBlur?: () => void;
  onClick: () => void;
}

/** One thing to do with your data. All three look the same: a teal fill means
 *  "selected" in this app, so filling in the backup one made it look already
 *  picked (decided with Alec, 2026-12-23). */
const DataAction: React.FC<DataActionProps> = ({
  icon,
  name,
  hint,
  done = false,
  pointed = false,
  buttonRef,
  onBlur,
  onClick,
}) => {
  const id = useId();
  return (
    <button
      ref={buttonRef}
      type="button"
      className={`secondary-button data-action${done ? " secondary-button--flash" : ""}${pointed ? " secondary-button--pointed" : ""}`}
      // The hint is a description, so the button's name stays short.
      aria-labelledby={`${id}-name`}
      aria-describedby={`${id}-hint`}
      onBlur={onBlur}
      onClick={onClick}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <path d={ICONS[icon]} />
      </svg>
      <span className="data-action__name" id={`${id}-name`}>
        {done ? "✓ Exported" : name}
      </span>
      <span className="data-action__hint" id={`${id}-hint`}>
        {hint}
      </span>
    </button>
  );
};

/**
 * Download, returning false instead of throwing if the browser rejects it (e.g.
 * blocked object URLs in a sandboxed context). Callers decide how to report it —
 * exports show a notice; the destructive import aborts rather than proceed.
 */
export const DataManagement: React.FC<DataManagementProps> = ({
  shots,
  onReplaceAll,
  profile,
  onReplaceProfile,
  exportButtonRef,
  importButtonRef: givenImportRef,
  pointedAt,
  onPointedAway,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const ownImportRef = useRef<HTMLButtonElement>(null);
  const importButtonRef = givenImportRef ?? ownImportRef;
  const cancelRef = useRef<HTMLButtonElement>(null);
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  const [pending, setPending] = useState<PendingImport | null>(null);
  // Which export button just fired, so it can briefly show a confirmed state —
  // the same accent treatment the reuse chips use when selected.
  const [flashed, setFlashed] = useState<"json" | "csv" | null>(null);
  const flashTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Clear any pending flash timer on unmount.
  useEffect(
    () => () => {
      if (flashTimer.current) clearTimeout(flashTimer.current);
    },
    [],
  );

  const flash = (which: "json" | "csv") => {
    setFlashed(which);
    if (flashTimer.current) clearTimeout(flashTimer.current);
    flashTimer.current = setTimeout(() => setFlashed(null), 1400);
  };

  const handleExportJson = () => {
    if (
      !tryDownloadTextFile(
        toJson(shots, profile),
        backupFilename("t-shot-backup", "json"),
        "application/json",
      )
    ) {
      setStatus({ kind: "error", message: EXPORT_ERROR });
      return;
    }
    setStatus({ kind: "success", message: "Backup downloaded." });
    flash("json");
  };

  const handleExportCsv = () => {
    if (
      !tryDownloadTextFile(
        toCsv(shots, profile),
        backupFilename("t-shot-export", "csv"),
        "text/csv",
      )
    ) {
      setStatus({ kind: "error", message: EXPORT_ERROR });
      return;
    }
    setStatus({ kind: "success", message: "CSV downloaded." });
    flash("csv");
  };

  const handleFileChosen = async (
    event: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = event.target.files?.[0];
    // Reset the input so choosing the same file again still fires onChange.
    event.target.value = "";
    if (!file) return;

    let text: string;
    try {
      text = await file.text();
    } catch {
      setStatus({
        kind: "error",
        message: "That file couldn’t be read. Please try again.",
      });
      return;
    }

    const result = parseBackup(text);
    if (!result.ok) {
      setStatus({ kind: "error", message: result.error });
      return;
    }

    setStatus({ kind: "idle" });
    setPending({
      incoming: result.shots,
      incomingProfile: result.profile,
      currentCount: shots.length,
      skipped: result.skipped,
      total: result.total,
      profileUnreadable: result.profileUnreadable,
    });
  };

  const confirmReplace = () => {
    if (!pending) return;
    // Fail-safe: download a recovery copy of the CURRENT data first. If that
    // fails, abort — never overwrite the user's data without the backup the
    // dialog promised. The recovery copy includes the profile, since the import
    // replaces that too.
    const hasCurrentData = shots.length > 0 || hasProfileData(profile);
    if (
      hasCurrentData &&
      !tryDownloadTextFile(
        toJson(shots, profile),
        backupFilename("t-shot-backup-before-import", "json"),
        "application/json",
      )
    ) {
      setStatus({ kind: "error", message: IMPORT_BACKUP_ERROR });
      setPending(null);
      return;
    }
    // Shots first, and the profile only if they landed. A device that refuses
    // writes would otherwise leave the restore half-applied — the imported name
    // in memory, the imported shots nowhere — under a green "Restored 12 entries
    // from backup." The count was the one thing it could not honestly claim.
    if (!onReplaceAll(pending.incoming)) {
      setStatus({ kind: "error", message: IMPORT_WRITE_ERROR });
      setPending(null);
      return;
    }
    // Only when the file actually carried a readable one. A profile is a single
    // object, so there is nothing partial to salvage — replacing it with `{}`
    // would clear the name and shot day this device already holds, in exchange
    // for nothing. Keeping them is the lesser wrong, and it is said out loud.
    if (
      !pending.profileUnreadable &&
      !onReplaceProfile(pending.incomingProfile)
    ) {
      setStatus({ kind: "error", message: IMPORT_PARTIAL_ERROR });
      setPending(null);
      return;
    }

    // Tell the user what actually changed. The profile is part of this restore,
    // so a name that was overwritten or cleared shouldn't happen silently — but
    // don't claim a change when the imported profile matches the current one
    // (e.g. re-importing your own backup). Compare on known fields only.
    // `profileDataFields`, not `pickProfileFields`: `firstRunDone` is not the
    // user's profile, and it must leave BOTH sides of this compare or the
    // sentence disagrees with `incomingHasData` below, which already excludes
    // it.
    const knownCurrent = profileDataFields(profile);
    // incomingProfile is already DTO-picked (from parseBackup), so its own keys
    // are exactly the known non-blank fields — no need to re-pick it.
    // `hasProfileData`, not a raw key count: a backup carrying only
    // `firstRunDone` is a dismissal, not a profile. Counting keys reported
    // "Your profile was updated" while `replaceProfile` was in fact wiping the
    // destination's name, start date, shot day and interval — the destructive
    // outcome unchanged, the sentence describing it the wrong one.
    const incomingHasData = hasProfileData(pending.incomingProfile);
    // Compare the whole picked profile, not field-by-field: the picker
    // writes keys in a fixed order, so a serialized compare is stable AND can't
    // silently miss a newly added field (e.g. shotDay) the way an explicit
    // per-field check does. Any change — including a shot-day-only one — surfaces
    // under the single generic "profile was updated" message; there is no
    // per-field messaging.
    const profileChanged =
      !pending.profileUnreadable &&
      JSON.stringify(knownCurrent) !==
        JSON.stringify(profileDataFields(pending.incomingProfile));

    const restored = pending.incoming.length;
    // "43 of 44" only when the two differ. Saying "restored 44 of 44" on every
    // clean import would invite the reader to look for a problem that isn't
    // there.
    let message =
      pending.skipped.length === 0
        ? `Restored ${pluralizeEntries(restored)} from backup.`
        : `Restored ${restored} of ${pending.total} entries from backup.`;
    if (profileChanged) {
      message += incomingHasData
        ? " Your profile was updated."
        : " Your saved profile was cleared.";
    }
    if (pending.profileUnreadable) {
      message +=
        " The saved profile in the file couldn’t be read, so the one on this device was kept.";
    }

    // The count alone is what makes leniency safe rather than data quietly
    // vanishing, so what was skipped is named — and the file is untouched, which
    // is the fact that decides whether any of this matters.
    const extra = pending.skipped.length - MAX_LISTED_SKIPS;
    const skippedLines =
      pending.skipped.length === 0
        ? undefined
        : [
            ...pending.skipped.slice(0, MAX_LISTED_SKIPS).map(describeSkipped),
            ...(extra > 0
              ? [`…and ${extra} more ${extra === 1 ? "entry" : "entries"}.`]
              : []),
          ];
    const note =
      pending.skipped.length === 0
        ? undefined
        : `Your backup file is unchanged, so nothing is lost — you can add ${
            pending.skipped.length === 1 ? "that shot" : "those shots"
          } again whenever you like.`;
    setStatus({ kind: "success", message, skipped: skippedLines, note });
    setPending(null);
  };

  return (
    <div className="data-management">
      <div className="data-actions">
        <DataAction
          icon="save"
          name="Export backup (JSON)"
          hint="Keeps all your data. Works on any device."
          done={flashed === "json"}
          pointed={pointedAt === "export"}
          buttonRef={exportButtonRef}
          onBlur={onPointedAway}
          onClick={handleExportJson}
        />
        <DataAction
          icon="bringIn"
          name="Import backup (JSON)"
          hint="Brings your data back into the app."
          pointed={pointedAt === "import"}
          buttonRef={importButtonRef}
          onBlur={onPointedAway}
          onClick={() => fileInputRef.current?.click()}
        />
        <DataAction
          icon="table"
          name="Export spreadsheet (CSV)"
          hint="Easy to read and share with a healthcare provider. Can’t be imported."
          done={flashed === "csv"}
          onClick={handleExportCsv}
        />
        <input
          ref={fileInputRef}
          type="file"
          accept="application/json,.json"
          aria-label="Import backup file"
          tabIndex={-1}
          className="visually-hidden"
          onChange={handleFileChosen}
        />
      </div>

      <p className="data-warning">
        Keep backups somewhere private that you’ll remember. They’re{" "}
        <b>not encrypted</b>.
      </p>

      {/* ALWAYS mounted, empty while idle. A live region announces CHANGES to
          its contents, not a region that appears already populated — so mounting
          it together with its text meant a screen-reader user could press
          Replace and hear nothing about the entries that were skipped, which is
          the one piece of information the leniency depends on surfacing.
          `handleFileChosen` sets `idle` before opening the confirm dialog, so
          the region was guaranteed absent right up to the moment it was filled.
          Same rule the acknowledgement's portalled region follows in App.tsx —
          written down there, and then not followed here.

          One region around both parts: the message and the list of skipped
          entries are one announcement, and splitting them would either read the
          list without its headline or announce twice. */}
      <div role="status">
        {status.kind !== "idle" && (
          <>
            <p
              className={
                status.kind === "error"
                  ? "data-status--error"
                  : "data-status--ok"
              }
            >
              {status.message}
            </p>
            {status.kind === "success" && status.skipped && (
              <ul className="data-status__details">
                {/* Keyed by index, not by the text: two entries can fail the
                    same way on the same date and produce an identical sentence,
                    and React treats duplicate keys as a bug — it warns, and its
                    reconciliation for those children is undefined. (It does
                    still render both, so this is a correctness-of-the-contract
                    fix, not a visibly missing bullet.) The list is built once
                    and never reordered, so the index is stable. */}
                {status.skipped.map((line, i) => (
                  <li key={i}>{line}</li>
                ))}
              </ul>
            )}
            {status.kind === "success" && status.note && (
              <p className="data-status__note">{status.note}</p>
            )}
          </>
        )}
      </div>

      {pending && (
        <Modal
          labelledBy="import-dialog-title"
          onClose={() => setPending(null)}
          initialFocusRef={cancelRef}
          restoreFocusRef={importButtonRef}
        >
          <h3 id="import-dialog-title">Replace your data?</h3>
          <p className="dialog-text">
            This replaces your current{" "}
            <b>{pluralizeEntries(pending.currentCount)}</b> with{" "}
            <b>{pluralizeEntries(pending.incoming.length)}</b> from the backup.
            A backup of your current data downloads first — keep that file so
            you can undo this.
          </p>
          {pending.skipped.length > 0 && (
            // Said before the destructive step, not only in the report after it.
            // "Replace 12 entries with 43" is a different decision from "replace
            // 12 with 43, and one in the file cannot be restored", and the second
            // is the one actually on offer.
            <p className="dialog-text">
              <b>
                {pluralizeEntries(pending.skipped.length)} in the backup can’t
                be restored
              </b>{" "}
              and will be skipped. Your backup file isn’t changed.
            </p>
          )}
          <div className="dialog-actions">
            <button
              ref={cancelRef}
              type="button"
              className="secondary-button"
              onClick={() => setPending(null)}
            >
              Cancel
            </button>
            <button
              type="button"
              className="dialog-danger"
              onClick={confirmReplace}
            >
              Replace
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
};
