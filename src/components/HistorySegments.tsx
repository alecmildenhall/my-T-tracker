// src/components/HistorySegments.tsx
// The History tab's two halves — Trends (charts) and History (the list) —
// behind a segmented control, so neither has to scroll past the other.
//
// Marked up as tabs, which is what a segmented control that swaps a panel is:
// it gives arrow keys a meaning assistive tech already announces, and the
// selected segment is exposed as state rather than by colour alone. Activation
// follows focus, since switching is instant and costs nothing to undo.
import React, { useRef } from "react";
import { useHeldPress } from "../hooks/useHeldPress";
import { handOffFocus } from "../utils/focus";

export type HistorySegment = "trends" | "list";

const SEGMENTS: { id: HistorySegment; label: string }[] = [
  { id: "trends", label: "Trends" },
  { id: "list", label: "History" },
];

interface HistorySegmentsProps {
  segment: HistorySegment;
  onChange: (segment: HistorySegment) => void;
  children: React.ReactNode;
  /** Filled with whichever segment is selected, for as long as the segments
   *  are on screen. The Trends tab has no visible page title, so this is where
   *  App sends focus that has nowhere else to go. */
  selectedTabRef?: React.MutableRefObject<HTMLButtonElement | null>;
}

export const HistorySegments: React.FC<HistorySegmentsProps> = ({
  segment,
  onChange,
  children,
  selectedTabRef,
}) => {
  const refs = useRef<Record<HistorySegment, HTMLButtonElement | null>>({
    trends: null,
    list: null,
  });

  const { heldProps, release } = useHeldPress<HistorySegment>();

  const onKeyDown = (e: React.KeyboardEvent) => {
    const i = SEGMENTS.findIndex((s) => s.id === segment);
    let next: number | null = null;
    if (e.key === "ArrowRight") next = (i + 1) % SEGMENTS.length;
    else if (e.key === "ArrowLeft")
      next = (i - 1 + SEGMENTS.length) % SEGMENTS.length;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = SEGMENTS.length - 1;
    if (next === null) return;
    e.preventDefault();
    const target = SEGMENTS[next].id;
    onChange(target);
    handOffFocus(refs.current[target]);
  };

  return (
    <>
      <div
        className="segments"
        role="tablist"
        aria-label="Show"
      >
        {SEGMENTS.map((s) => {
          const on = s.id === segment;
          return (
            <button
              key={s.id}
              ref={(el) => {
                refs.current[s.id] = el;
                if (on && selectedTabRef) selectedTabRef.current = el;
              }}
              id={`segment-${s.id}`}
              type="button"
              role="tab"
              className="segments__tab"
              aria-selected={on}
              aria-controls="segment-panel"
              tabIndex={on ? 0 : -1}
              {...heldProps(s.id)}
              onClick={() => {
                release();
                onChange(s.id);
              }}
              onKeyDown={onKeyDown}
            >
              {s.label}
            </button>
          );
        })}
      </div>
      <div
        id="segment-panel"
        role="tabpanel"
        aria-labelledby={`segment-${segment}`}
      >
        {children}
      </div>
    </>
  );
};
