// src/hooks/useBarRoom.ts
// A full-screen sheet's top and bottom bars float over what scrolls under them.
// This puts their real heights on the sheet, as --bar-top and --bar-bottom, so
// styles.css can leave that much room at each end and keep a box you tab to out
// from behind them.
//
// Measured, because the heights change: large text, a title on two lines, and
// above all the message for a failed save, which makes the bottom bar several
// times taller. Except the space below Save, which styles.css works out itself:
// a keyboard changes it, and a measurement would arrive a frame late.
import { useLayoutEffect, useRef } from "react";

export function useBarRoom<T extends HTMLElement>(): React.RefObject<T | null> {
  const ref = useRef<T>(null);
  useLayoutEffect(() => {
    const sheet = ref.current;
    if (!sheet) return;
    const bar = (name: string) => sheet.querySelector<HTMLElement>(name);
    const ends = [
      { room: "--bar-top", bar: bar(".shot-form__bar--top") },
      { room: "--bar-bottom", bar: bar(".shot-form__bar--bottom") },
    ];
    const measure = () => {
      for (const { room, bar } of ends) {
        const belowSave =
          bar && room === "--bar-bottom"
            ? parseFloat(getComputedStyle(bar).paddingBottom) || 0
            : 0;
        const height = (bar?.offsetHeight ?? 0) - belowSave;
        sheet.style.setProperty(room, `${height}px`);
      }
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    for (const { bar } of ends)
      if (bar) observer.observe(bar, { box: "border-box" });
    return () => observer.disconnect();
  }, []);
  return ref;
}
