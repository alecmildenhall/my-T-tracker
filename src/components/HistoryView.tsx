// src/components/HistoryView.tsx
// The full shot list: text search, structured filters, and a "Load more" page
// control — all composed through the slice-A selector layer (queryShots), never
// by touching the raw array. This screen owns no data; it owns a *query*.
//
// Layout follows the mobile-filtering convention: the search field stays visible
// (it's the cheapest way to narrow a list), while the structured facets collapse
// behind a "Filters" toggle whose badge counts active facets, so a filter can
// never be silently on while the list looks short for no reason.
//
// Pagination (not infinite scroll or windowing) is deliberate: it's keyboard- and
// screen-reader-friendly, and right-sized for the hundreds-to-low-thousands of
// entries a shot log realistically reaches. Virtualization can drop in later if
// measurement ever demands it.
import React, { useEffect, useMemo, useRef, useState } from "react";
import type { ShotEntry } from "../types/shot";
import type { ShotFilter } from "../utils/shotQuery";
import { queryShots } from "../utils/shotQuery";
import {
  LUMP_BANDS,
  OFF_DAYS_BANDS,
  PAGE_SIZE,
  PAIN_BANDS,
  SITE_BLEED_BANDS,
  SORENESS_BANDS,
  countActiveFacets,
  emptyHistoryQuery,
  type HistoryQuery,
  withLumpBand,
  withOffDaysBand,
  withPainBand,
  withSiteBleedBand,
  withSorenessBand,
  withOptionalBand,
  withoutHiddenFacets,
} from "../utils/historyQuery";
import { SITE_BLEED_NAME } from "../utils/siteBleedLabel";
import type { Profile } from "../types/profile";
import { fieldsOn, type OptionalFieldDef } from "../utils/optionalFields";
import { toShotDate, shotDateRange } from "../utils/civilDate";
import { suggestionsFor, normalizeValue } from "../utils/suggestions";
import { useDebouncedValue } from "../hooks/useDebouncedValue";
import { ShotListItem } from "./ShotListItem";
import { useDeleteShotConfirm } from "../hooks/useDeleteShotConfirm";
import { useRowFocusAfterRemoval } from "../hooks/useRowFocusAfterRemoval";
import { handOffFocus } from "../utils/focus";

/** Pause in typing before the search re-runs. Short — the work is in-memory. */
const SEARCH_DEBOUNCE_MS = 200;

interface HistoryViewProps {
  shots: ShotEntry[];
  query: HistoryQuery;
  onQueryChange: (next: HistoryQuery) => void;
  onEditShot: (shot: ShotEntry) => void;
  /** Returns whether the deletion reached storage. */
  onDeleteShot: (id: string) => boolean;
  /** id of the shot just changed, if its wash is still owed. History shows the
   *  wash for the same reason Home does: you are returned to a list and the row
   *  you touched is the one worth finding. */
  justChangedId?: string | null;
  /** Fired when that wash finishes, so the parent can retire the state. */
  onWashEnd?: () => void;
  /** For the opt-in fields: which are on (their filters and row text show). */
  profile?: Partial<Profile>;
}

export const HistoryView: React.FC<HistoryViewProps> = ({
  shots,
  query,
  onQueryChange,
  onEditShot,
  onDeleteShot,
  justChangedId = null,
  onWashEnd,
  profile,
}) => {
  // What is actually narrowing the list. A facet for a field switched off since
  // it was set has no control left on screen, so it must stop filtering and
  // stop counting — see withoutHiddenFacets. Read everywhere below in place of
  // `query`, except where the query is written back.
  const visibleQuery = withoutHiddenFacets(query, profile);
  const optionalOn = fieldsOn(profile);
  // Same bounds the log sheet's date field carries, so a filter cannot ask for a
  // range no shot could ever have been saved in. Per render — it reads the clock.
  const dateRange = shotDateRange();
  const [filtersOpen, setFiltersOpen] = useState(false);
  const sectionRef = useRef<HTMLElement>(null);
  const filtersToggleRef = useRef<HTMLButtonElement>(null);
  // Local, not lifted: see HistoryQuery. Owning it here is also what makes the
  // render-time reset below legal — React allows a component to adjust its OWN
  // state during render, but updating a parent's from render is an error.
  const [limit, setLimit] = useState(PAGE_SIZE);
  const debouncedText = useDebouncedValue(query.text, SEARCH_DEBOUNCE_MS);
  const listRef = useRef<HTMLUListElement>(null);
  const countRef = useRef<HTMLParagraphElement>(null);
  // Shared with the Home teaser, which offers the same Delete behind the same
  // dialog and used to answer this differently. "Load more" aims at the first
  // newly revealed row; a delete aims at the row that takes its place.
  const { aimAt } = useRowFocusAfterRemoval(listRef, countRef);

  // Facet options come from the user's own logged values, so the dropdowns only
  // ever offer choices that can actually match something. The currently-selected
  // value is kept in the list even when no shot uses it any more — deleting the
  // last "glute" shot (one tap away, here in History) would otherwise leave the
  // select rendering blank while still filtering, with the badge as the only
  // clue.
  // Returns the options AND the value to render, because the two can disagree.
  // Matching is case-insensitive (as filterShots matches), so when the stored
  // selection differs only in casing from the option list — renaming "Thigh" to
  // "thigh" in Settings does exactly that, and the query survives the tab trip —
  // the select must render the *canonical* option, or its value matches nothing
  // and the control goes blank while still filtering. When the value is gone from
  // the list entirely, it is prepended so it stays visible.
  const facet = (
    options: string[],
    selected?: string,
  ): { options: string[]; value: string } => {
    if (!selected) return { options, value: "" };
    const canonical = options.find(
      (o) => normalizeValue(o) === normalizeValue(selected),
    );
    return canonical
      ? { options, value: canonical }
      : { options: [selected, ...options], value: selected };
  };

  // Sorted alphabetically, NOT by suggestionsFor's most-recently-used order.
  // Recency is right for the log form's reuse chips — the value you want next is
  // usually the one you used last — but a filter list is scanned and returned to,
  // so it has to sit still. Under recency ordering the options reshuffle every
  // time a shot is logged with a different value, and "the second one down" is a
  // different facet on the next visit.
  const stable = (values: string[]) =>
    [...values].sort((a, b) => a.localeCompare(b));

  const site = useMemo(
    () =>
      facet(stable(suggestionsFor(shots, "injectionSite")), query.filter.site),
    [shots, query.filter.site],
  );
  const position = useMemo(
    () =>
      facet(
        stable(suggestionsFor(shots, "injectionSitePosition")),
        query.filter.position,
      ),
    [shots, query.filter.position],
  );
  const ester = useMemo(
    () =>
      facet(
        stable(suggestionsFor(shots, "testosteroneEster")),
        query.filter.ester,
      ),
    [shots, query.filter.ester],
  );

  const page = useMemo(
    () =>
      queryShots(shots, {
        filter: visibleQuery.filter,
        text: debouncedText,
        sort: "newest",
        page: { offset: 0, limit },
      }),
    [shots, visibleQuery.filter, limit, debouncedText],
  );

  // Shared with the Home teaser — see useDeleteShotConfirm. Focus goes to the
  // row that takes the deleted one's place; the hook falls back to the section
  // when the list is now empty.
  const { requestDelete, deleteDialog } = useDeleteShotConfirm({
    onDeleteShot,
    fallbackFocusRef: sectionRef,
    onDeleted: (id) => {
      aimAt(page.items.findIndex((s) => s.id === id));
    },
  });

  // The wash is an animation on a row, so a wash this list cannot show has to be
  // retired here — nothing else can see it. `page.items` is not a proxy for what
  // is rendered; it IS what is rendered, including the filter, the search and
  // the page limit. App used to ask `shots.some(...)` instead, which stayed true
  // for a row a filter had hidden: editing a shot out of the active filter left
  // the wash armed, and clearing the filter minutes later played a full 2.2s
  // wash for an edit nobody had just made. No dependency list, so this also
  // covers this component's OWN state — the search debounce settling and "Load
  // more" never reach App at all.
  useEffect(() => {
    if (justChangedId && !page.items.some((s) => s.id === justChangedId)) {
      onWashEnd?.();
    }
  });

  // Typing must not reset the page window on every keystroke: the list is still
  // showing results for the *old* search until the debounce settles, so an
  // immediate reset collapses 60 visible rows to 20 of the previous results,
  // jumping the page under the user's finger and announcing a stale count. Reset
  // when the settled text actually changes instead. (Adjusted during render —
  // React's pattern for state that follows changing data.)
  const [lastSearched, setLastSearched] = useState(debouncedText);
  if (lastSearched !== debouncedText) {
    setLastSearched(debouncedText);
    setLimit(PAGE_SIZE);
  }

  const activeFacets = countActiveFacets(visibleQuery);
  const patch = (next: Partial<HistoryQuery>) => {
    // A facet change applies immediately, so its page window resets immediately
    // too — keeping a grown window would reveal several pages of the new result
    // set at once. Text is excluded: see the debounce note above.
    if (next.text === undefined) setLimit(PAGE_SIZE);
    onQueryChange({ ...query, ...next });
  };

  const setFilter = (next: Partial<ShotFilter>) =>
    patch({ filter: { ...query.filter, ...next } });

  const setPainBand = (id: string) => {
    setLimit(PAGE_SIZE);
    onQueryChange(withPainBand(query, id));
  };

  const setSiteBleedBand = (id: string) => {
    setLimit(PAGE_SIZE);
    onQueryChange(withSiteBleedBand(query, id));
  };

  const setOffDaysBand = (id: string) => {
    setLimit(PAGE_SIZE);
    onQueryChange(withOffDaysBand(query, id));
  };

  // `setLimit(PAGE_SIZE)` like every facet above: narrowing has to shrink the
  // page window back, or a window grown by "Load more" reveals several pages of
  // the new, smaller result set at once.
  const setSorenessBand = (id: string) => {
    setLimit(PAGE_SIZE);
    onQueryChange(withSorenessBand(query, id));
  };

  const setLumpBand = (id: string) => {
    setLimit(PAGE_SIZE);
    onQueryChange(withLumpBand(query, id));
  };

  const setOptionalBand = (def: OptionalFieldDef, id: string) => {
    setLimit(PAGE_SIZE);
    onQueryChange(withOptionalBand(query, def, id));
  };

  const clearAll = () => {
    setLimit(PAGE_SIZE);
    onQueryChange(emptyHistoryQuery);
    // "Clear all" is the last thing it does before removing itself — with nothing
    // left to clear the button unmounts, and focus would fall to <body>, sending
    // the next Tab back to the top of the document. Hand focus to the Filters
    // toggle beside it: it always survives, it is the control that owns what was
    // just cleared, and its badge vanishing is the confirmation a screen-reader
    // user needs. Same care as the delete and "Load more" hand-offs above; no
    // deferral needed, since this button is removed by its own click rather than
    // by a dialog closing on top of it.
    handOffFocus(filtersToggleRef, sectionRef);
  };

  return (
    // tabIndex -1 so this can actually receive focus when the delete confirm
    // falls back to it (its row having vanished underneath). Without it,
    // `section.focus()` is a silent no-op and focus lands on <body> — the same
    // trap the row and heading targets avoid by carrying tabIndex themselves.
    <section className="history" ref={sectionRef} tabIndex={-1}>
      <div className="history__controls">
        <label className="history__search">
          <span className="visually-hidden">Search notes</span>
          <input
            type="search"
            value={query.text}
            placeholder="Search notes"
            onChange={(e) => patch({ text: e.target.value })}
          />
        </label>

        <div className="history__filter-bar">
          <button
            type="button"
            className={`secondary-button${activeFacets > 0 ? " filters-on" : ""}`}
            ref={filtersToggleRef}
            aria-expanded={filtersOpen}
            aria-controls="history-filters"
            onClick={() => setFiltersOpen((open) => !open)}
          >
            {/* The accessible name keeps the visible word "Filters" first and
                appends the meaning of the badge, rather than replacing the label
                with an aria-label — a voice-control user saying what they see
                must still match (WCAG 2.5.3 Label in Name). */}
            Filters
            {activeFacets > 0 && (
              <>
                <span className="filter-count" aria-hidden="true">
                  {activeFacets}
                </span>
                <span className="visually-hidden">, {activeFacets} active</span>
              </>
            )}
          </button>
          {/* "Clear all", not "Clear": the search field already has a native ✕
              that clears only the text, so an ambiguous label would read as a
              second control for the same job. Two affordances with distinct
              scopes — clear the query, clear everything — is the standard
              faceted-search arrangement; what matters is that the wider one says
              so. */}
          {(activeFacets > 0 || query.text !== "") && (
            <button type="button" className="link-button" onClick={clearAll}>
              Clear all
            </button>
          )}
        </div>

        {/* Always rendered, toggled with `hidden`, so the aria-controls above
            never points at a missing element while collapsed. */}
        <div
          className="history__filters"
          id="history-filters"
          hidden={!filtersOpen}
        >
          <div className="form-row">
            <label>
              From
              <input
                type="date"
                min={dateRange.min}
                max={dateRange.max}
                value={query.filter.dateFrom ?? ""}
                onChange={(e) =>
                  // Brand at the boundary: an incomplete or impossible date
                  // becomes "no constraint" rather than a bad bound.
                  setFilter({
                    dateFrom: toShotDate(e.target.value) ?? undefined,
                  })
                }
              />
            </label>
            <label>
              To
              <input
                type="date"
                min={dateRange.min}
                max={dateRange.max}
                value={query.filter.dateTo ?? ""}
                onChange={(e) =>
                  setFilter({ dateTo: toShotDate(e.target.value) ?? undefined })
                }
              />
            </label>
          </div>

          <div className="form-row">
            <label>
              Injection site
              <select
                value={site.value}
                onChange={(e) => setFilter({ site: e.target.value })}
              >
                <option value="">Any</option>
                {site.options.map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Position
              <select
                value={position.value}
                onChange={(e) => setFilter({ position: e.target.value })}
              >
                <option value="">Any</option>
                {position.options.map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="form-row">
            <label>
              Type of T
              <select
                value={ester.value}
                onChange={(e) => setFilter({ ester: e.target.value })}
              >
                <option value="">Any</option>
                {ester.options.map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {/* Together in their own pair-row, as they are on the log sheet. */}
          <div className="form-row">
            <label>
              Injection pain at the shot site
              <select
                value={query.filter.pain ?? ""}
                onChange={(e) => setPainBand(e.target.value)}
              >
                <option value="">Any</option>
                {PAIN_BANDS.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {SITE_BLEED_NAME}
              <select
                value={query.filter.siteBleed ?? ""}
                onChange={(e) => setSiteBleedBand(e.target.value)}
              >
                <option value="">Any</option>
                {SITE_BLEED_BANDS.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {/* Its OWN row, not appended to the pair above. A row here holds two at
              most; a third member once made this the only one
              with three, and `.field-cell` is `flex: 1 1 0` with min-content as
              its floor — so this select claimed 237px for its longest option
              ("Right after the previous shot") and squeezed the other two to
              107px. Measured across 561–800px, where the row is side-by-side but
              the window is still narrow; it evens out only past ~900px.

              An ordinal belongs in Filters rather than in search — that is what
              `PAIN_BANDS` established, and why mood stopped being matched by
              `searchShotText`: substring-matching a closed set of five is not
              searching, it is a worse version of this control. */}
          <div className="form-row">
            <label>
              Any days your mood or energy felt off?
              <select
                value={query.filter.offDays ?? ""}
                onChange={(e) => setOffDaysBand(e.target.value)}
              >
                <option value="">Any</option>
                {OFF_DAYS_BANDS.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {/* Their OWN pair-row, never appended to an existing one. The note
              above records what a third member did to a row here: `.field-cell`
              is `flex: 1 1 0` with min-content as its floor, so the longest
              option claimed 237px and squeezed its neighbours to 107px across
              561–800px, where the row is side-by-side but the window is still
              narrow. Measured as a pair instead: 301/301 at 700px, 439/439 at
              1200, even with every row above.

              No "Not answered" option, matching the two ordinals above: "Any"
              means the facet is off, and a shot with nothing recorded matches
              no value — "not recorded" is not "not sore". */}
          <div className="form-row">
            <label>
              How long was it sore?
              <select
                value={query.filter.afterSoreness ?? ""}
                onChange={(e) => setSorenessBand(e.target.value)}
              >
                <option value="">Any</option>
                {SORENESS_BANDS.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Any lump that hasn&apos;t absorbed?
              {/* Read back through LUMP_BANDS rather than
                  `filter.afterLump ? "yes" : "no"`, which would show "No" for a
                  facet that is switched OFF — the same false/undefined
                  collapse the filter itself is written to avoid. */}
              <select
                value={
                  LUMP_BANDS.find((b) => b.value === query.filter.afterLump)
                    ?.id ?? ""
                }
                onChange={(e) => setLumpBand(e.target.value)}
              >
                <option value="">Any</option>
                {LUMP_BANDS.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {/* The opt-in fields, only while switched on, labelled with the
              user's own name for each. Their own pair-row, like the soreness
              pair above, so they never squeeze an existing row. No "Not
              answered" option, for the reason the ordinals above give. */}
          {optionalOn.length > 0 && (
            <div className="form-row">
              {optionalOn.map((def) => (
                <label key={def.id}>
                  {def.name}
                  <select
                    value={(visibleQuery.filter[def.shotKey] as string | undefined) ?? ""}
                    onChange={(e) => setOptionalBand(def, e.target.value)}
                  >
                    <option value="">Any</option>
                    {def.answers.map((a) => (
                      <option key={a.value} value={a.value}>
                        {a.label}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Announced politely so a screen reader hears the list shrink as filters
          and search change, without interrupting typing. */}
      <p
        className="history__count"
        role="status"
        aria-live="polite"
        ref={countRef}
        tabIndex={-1}
      >
        {/* An empty log is not the same as a filtered-to-nothing list —
            announcing "no matching shots" on first run implies a filter is on
            when none is. Matches the empty state below. */}
        {shots.length === 0
          ? "No shots logged yet"
          : page.total === 0
            ? "No matching shots"
            : `Showing ${page.items.length} of ${page.total} shot${page.total === 1 ? "" : "s"}`}
      </p>

      {page.total === 0 ? (
        <p className="empty-state">
          {shots.length === 0
            ? "Once you log your first shot, your shots appear here, where you can search, filter and edit them."
            : "No shots match these filters. Try clearing one."}
        </p>
      ) : (
        <ul className="shot-list__items" ref={listRef}>
          {page.items.map((shot) => (
            <ShotListItem
              key={shot.id}
              shot={shot}
              justLogged={shot.id === justChangedId}
              onWashEnd={onWashEnd}
              onEdit={onEditShot}
              onDelete={() => requestDelete(shot)}
              profile={profile}
            />
          ))}
        </ul>
      )}

      {page.hasMore && (
        <button
          type="button"
          className="secondary-button history__load-more"
          onClick={() => {
            // On the final press this button unmounts itself, which would drop
            // focus to <body> and dump a keyboard or screen-reader user at the
            // top of the document mid-task. Send focus to the first newly
            // revealed row instead — the content they asked for.
            aimAt(page.items.length);
            setLimit((current) => current + PAGE_SIZE);
          }}
        >
          Load more
        </button>
      )}

      {deleteDialog}
    </section>
  );
};
