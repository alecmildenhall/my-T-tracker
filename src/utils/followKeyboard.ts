// src/utils/followKeyboard.ts
// Keeps an open dialog in the part of the page a phone's keyboard leaves, and
// moves it there with the keyboard. One of these runs for all open dialogs
// (dialogStack.ts), and `npm run smoke` types in every text box with a
// keyboard faked (scripts/smoke-typing.mjs).

/** The part of the page that can be seen. */
interface Space {
  height: number;
  /** How far down the page it starts. */
  top: number;
  /** How much of the page is hidden under it. */
  below: number;
}

const TEXT_BOX = 'textarea, input:not([type="radio"], [type="checkbox"])';
/** Everything an iPhone opens a keyboard or a picker for. */
const OPENS_KEYBOARD = `${TEXT_BOX}, select`;

/** What an open dialog's text box scrolls in. */
function scrollAreaOf(field: Element): HTMLElement | null {
  let area = field.parentElement;
  while (area && !/auto|scroll/.test(getComputedStyle(area).overflowY)) {
    area = area.parentElement;
  }
  return area;
}

/** The part of `area` you can see. A sheet's form runs on under the bars at its
 *  top and bottom, which show it through but still cover it. */
function roomIn(area: HTMLElement): { top: number; bottom: number } {
  let { top, bottom } = area.getBoundingClientRect();
  for (const bar of area.parentElement?.children ?? []) {
    if (bar.matches(".shot-form__bar--top"))
      top = Math.max(top, bar.getBoundingClientRect().bottom);
    if (bar.matches(".shot-form__bar--bottom"))
      bottom = Math.min(bottom, bar.getBoundingClientRect().top);
  }
  return { top, bottom };
}

/** The text box being typed in, unless it has been scrolled away from. */
function fieldInView(dialog: Element | null): Element | null {
  const field = document.activeElement;
  if (!field?.matches(TEXT_BOX) || !dialog?.contains(field)) return null;
  const area = scrollAreaOf(field);
  const room = area && roomIn(area);
  const box = field.getBoundingClientRect();
  return room && box.bottom > room.top && box.top < room.bottom ? field : null;
}

/** Where a box was last tapped, as how far down the box that was. */
let tapped: {
  field: EventTarget | null;
  y: number;
  at: number;
  /** And how far down the screen, to tell a tap from a drag. */
  onScreen: number;
} | null = null;
const noteTap = (e: PointerEvent) => {
  const field = e.target;
  const y = field instanceof Element ? e.clientY - field.getBoundingClientRect().top : 0;
  tapped = { field, y, at: performance.now(), onScreen: e.clientY };
};

/** How far down `field` its text reaches, up to the character at `end`. Nothing
 *  tells you where the typing cursor is, so measure a copy with only that text. */
function textDepth(field: HTMLTextAreaElement, end: number): number {
  const copy = field.cloneNode() as HTMLTextAreaElement;
  copy.removeAttribute("id");
  copy.value = field.value.slice(0, end);
  copy.style.cssText += `; position: absolute; visibility: hidden; height: 0; min-height: 0; width: ${field.offsetWidth}px`;
  field.after(copy);
  const depth =
    copy.scrollHeight - parseFloat(getComputedStyle(copy).paddingBottom);
  copy.remove();
  return depth - field.scrollTop;
}

const justTapped = (field: Element): boolean =>
  tapped?.field === field && performance.now() - tapped.at < 1000;

/** The middle of the line being typed on, measured from the top of `field`. The
 *  cursor goes to the line you tap, or to the end of the text if that is higher.
 *  It hasn't moved yet when this is asked, so a new tap counts for more. */
function typingLine(field: HTMLTextAreaElement): number {
  return tapped && justTapped(field)
    ? Math.min(tapped.y, textDepth(field, field.value.length) - 12)
    : textDepth(field, field.selectionEnd) - 12;
}

/**
 * Scroll the form so the box being typed in isn't left behind its Save bar when
 * the keyboard shrinks it, or bring in one just gone to (`isNew`). By hand,
 * because `scrollIntoView` would also slide the page, which is what the sheet is
 * busy following.
 */
function keepInView(field: Element, space: Space, isNew = false): void {
  const area = scrollAreaOf(field);
  if (!area) return;
  const edges = roomIn(area);
  // A small dialog scrolls in its overlay, which runs on under the keyboard.
  const top = Math.max(edges.top, space.top);
  const bottom = Math.min(edges.bottom, space.top + space.height);
  let box = field.getBoundingClientRect();
  // Notes can be taller than the space. Then the line you type on has to show.
  // Once you are typing, and Notes fills the space, you may have scrolled it.
  if (box.height > bottom - top && field instanceof HTMLTextAreaElement) {
    if (isNew || justTapped(field))
      box = new DOMRect(box.x, box.top + typingLine(field) - 20, box.width, 40);
    else if (box.top <= top && box.bottom >= bottom) return;
  }
  // How much of what is around the box to show, where there is room.
  const margin = isNew ? 32 : 8;
  const spare = Math.min(margin, Math.max(0, (bottom - top - box.height) / 2));
  const above = box.top - spare - top;
  const below = box.bottom + spare - bottom;
  if (above < 0) area.scrollTop += Math.max(above, below);
  else if (below > 0) area.scrollTop += Math.min(below, above);
}

/** How long to move for, and how fast: measured from an iPhone's keyboard in a
 *  screen recording (2026-12-25), which sets off fast and settles gently. */
const GLIDE_MS = 300;
const glided = (ms: number): number =>
  ms >= GLIDE_MS ? 1 : 1 - (1 + 0.029 * ms) * Math.exp(-0.029 * ms);
/** The keyboard has set off by the time the browser says so. */
const HEAD_START_MS = 33;

const wantsLessMotion = (): boolean =>
  typeof window.matchMedia === "function" &&
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** iPhone and iPad, in any browser: they alone know this property. */
const isAppleTouch = (): boolean =>
  typeof CSS !== "undefined" &&
  typeof CSS.supports === "function" &&
  CSS.supports("-webkit-touch-callout", "none");

/**
 * Track the part of the page that can be seen: `--sheet-h` is its height,
 * `--sheet-top` is how far down it starts, and `--sheet-below` is how much of
 * the page is hidden under it.
 *
 * A phone does two things when its keyboard opens. It covers the bottom of the
 * page without shrinking the layout viewport, so a full-height sheet would have
 * its Save button under the keyboard. And it slides the page up to show the box
 * you tapped, `position: fixed` elements included, so a sheet that is only the
 * right height sits too high: its title off the top, a gap above the keyboard
 * (seen on an iPhone, 2026-12-25). iPhones do this, and Chrome on Android since
 * version 108. A browser that shrinks the page instead reports no slide, and the
 * sheet simply fits the smaller page.
 *
 * An iPhone reports both at once, as the keyboard sets off. Going straight to
 * the new size showed the page behind while the keyboard caught up, so the sheet
 * glides there with it. The slide can't be matched as closely, and came with
 * every move to another box, so on an iPhone it is prevented: see `focusStill`.
 *
 * Returns what stops it, or null where the browser can't report any of this.
 */
export function followKeyboard(
  topmost: () => HTMLElement | null,
): (() => void) | null {
  const vv = window.visualViewport;
  if (!vv) return null;
  const { style } = document.documentElement;
  const apple = isAppleTouch();

  let screenWidth = 0;
  let unpinched = 1;
  /** Where the sheet belongs, and where it is on its way there. */
  let goal: Space = { height: 0, top: 0, below: 0 };
  let now = goal;
  let zoomed = false;
  /** When the phone was last turned, or the page changed size or how small it is
   *  shown. A turn is reported in parts, so what follows closely isn't a keyboard. */
  let resizedAt = -Infinity;
  let page = 0;

  const measure = (): Space => {
    // Pinched in, the visible part is a window onto the sheet, not the space it
    // has, and `offsetTop` is where you are looking. So the sheet stays where it
    // was, moving only if a keyboard opens or closes meanwhile.
    //
    // Pinched compared with what? Usually a scale of 1, but Android's "Desktop
    // site" shows the whole page small, so it rests well below that, at a scale
    // that changes when the phone is turned. So: the smallest scale seen at this
    // screen width. Not worked out from the page's width, which an iPhone can
    // leave at its sideways value for a while after a turn.
    const { scale } = vv;
    const width = vv.width * scale;
    const turned = Math.abs(width - screenWidth) > 2;
    // Pinching out can go a little past the whole page and spring back to 1.
    const rested = unpinched;
    const sprungBack = unpinched > 0.8 && Math.abs(scale - 1) < 0.001;
    if (turned || sprungBack) unpinched = Math.min(1, scale);
    unpinched = Math.min(unpinched, scale);
    screenWidth = width;
    const zoom = scale / unpinched;
    zoomed = zoom > 1.01;
    const { clientHeight } = document.documentElement;
    if (turned || unpinched !== rested || clientHeight !== page)
      resizedAt = performance.now();
    page = clientHeight;
    // Without the zoom, so the start of a pinch doesn't look like a keyboard.
    const height = vv.height * zoom;
    const top = zoomed
      ? Math.min(goal.top, Math.max(0, page - height))
      : vv.offsetTop;
    return { height, top, below: Math.max(0, page - top - height) };
  };

  const place = (space: Space) => {
    now = space;
    style.setProperty("--sheet-h", `${space.height}px`);
    style.setProperty("--sheet-top", `${space.top}px`);
    style.setProperty("--sheet-below", `${space.below}px`);
  };

  /** Where a form is scrolling to while the sheet glides. */
  let scrolling: { area: HTMLElement; to: number } | null = null;
  /** The box gone to while the sheet was already on its way somewhere. */
  let caughtUp: HTMLElement | null = null;
  let frame = 0;
  const keepCaughtUp = () => {
    if (caughtUp && caughtUp === document.activeElement)
      keepInView(caughtUp, now);
  };
  /** Go straight to wherever the glide was heading. */
  const arrive = () => {
    cancelAnimationFrame(frame);
    frame = 0;
    if (now !== goal) place(goal);
    if (scrolling) scrolling.area.scrollTop = scrolling.to;
    scrolling = null;
    keepCaughtUp();
    caughtUp = null;
  };
  /** A finger moving on the form decides where it scrolls from then on. */
  const letGo = () => {
    scrolling = null;
    caughtUp = null;
  };
  /** Not for the small wobble of a finger that is only tapping. */
  const drag = (e: TouchEvent) => {
    const moved = e.touches[0].clientY - (tapped?.onScreen ?? Infinity);
    if (Math.abs(moved) > 10) letGo();
  };
  /** The browser brings a box you go to into view, so stop scrolling to the last
   *  one, and keep this one in view for the rest of the way. */
  const switchTo = (e: FocusEvent) => {
    if (frame === 0) return;
    letGo();
    const next = e.target;
    if (
      next instanceof HTMLElement &&
      topmost()?.contains(next) &&
      !("holdsFocus" in next.dataset)
    )
      caughtUp = next;
  };

  /** Go to `space`, scrolled to where `reveal` leaves the form. It is given the
   *  box being typed in, if that was in view. */
  const go = (
    space: Space,
    reveal: (typingIn: Element | null) => void,
    glide: boolean,
  ) => {
    const from = now;
    const field = document.activeElement;
    const dialog = topmost();
    const area =
      field && dialog?.contains(field)
        ? scrollAreaOf(field) ??
          dialog.querySelector<HTMLElement>(".shot-form__scroll")
        : null;
    const start = area?.scrollTop ?? 0;
    // Arrive first and look at the result, then go back and glide to it. In view
    // means once any earlier glide is over, as a box can still be on its way.
    arrive();
    const typingIn = fieldInView(dialog);
    goal = space;
    place(space);
    reveal(typingIn);
    if (!glide || wantsLessMotion()) return;
    const end = area?.scrollTop ?? 0;
    scrolling = area && Math.abs(end - start) >= 1 ? { area, to: end } : null;
    const setOff = performance.now() - HEAD_START_MS;
    const step = () => {
      const part = glided(performance.now() - setOff);
      if (part === 1) {
        arrive();
        return;
      }
      const between = (a: number, b: number) => a + (b - a) * part;
      const height = between(from.height, goal.height);
      // Android reports its slide as it happens, so the page is already there.
      const top = apple ? between(from.top, goal.top) : goal.top;
      place({ height, top, below: Math.max(0, page - top - height) });
      if (scrolling) scrolling.area.scrollTop = between(start, end);
      keepCaughtUp();
      frame = requestAnimationFrame(step);
    };
    step();
  };

  let focusedAt = -Infinity;

  // One answer to both events, since either can bring the news of a keyboard.
  const follow = () => {
    const before = goal;
    const space = measure();
    const grew = space.height - before.height;
    if (
      grew === 0 &&
      space.top === before.top &&
      space.below === before.below
    )
      return;
    // Nearly always prevented on an iPhone (see `focusStill`). If one slides the
    // page anyway, it says so at once and then takes as long as its keyboard.
    // It can also say so a moment after the keyboard, with the sheet on its way.
    const since = performance.now() - focusedAt;
    const slides = apple && since < 500;
    const gliding = frame !== 0;
    const resized = performance.now() - resizedAt < 500;
    go(
      space,
      (field) => {
        // Only when a keyboard took space away: the form stays where it was put
        // when the keyboard closes, or while you pinch to zoom.
        if (field && grew < -1) keepInView(field, space, since < 1000);
      },
      // Not for a turned phone or a resized window, which are already there.
      (Math.abs(grew) >= 1 || slides || gliding) && !resized && !zoomed,
    );
  };

  /**
   * An iPhone slides the page to center each box you go to, even one already in
   * view. It leaves the page alone when focus is moved with `preventScroll`, so
   * do that just before it would, and scroll the form instead. React Aria does
   * the same (usePreventScroll).
   */
  const focusStill = (e: FocusEvent) => {
    const dialog = topmost();
    const left = e.target;
    if (!dialog || !(left instanceof HTMLElement) || !dialog.contains(left))
      return;
    const next = e.relatedTarget;
    if (next instanceof HTMLElement) {
      // Zoomed in, only the phone can bring a box into view.
      if (zoomed) return;
      if (!dialog.contains(next) || !next.matches(OPENS_KEYBOARD)) return;
      focusedAt = performance.now();
      next.focus({ preventScroll: true });
      if (document.activeElement !== next) return;
      go(goal, () => keepInView(next, goal, true), true);
    } else if (left.matches(OPENS_KEYBOARD)) {
      // To what is around the box, not the dialog: VoiceOver would go to its top.
      const near = left.parentElement ?? dialog;
      // The keyboard's Done button leaves nothing focused. Tapping the same box
      // again would then not come through here, and nothing should be on <body>.
      // Once the blur is over, so anywhere the app itself sends focus wins.
      setTimeout(() => {
        if (
          document.activeElement === document.body &&
          document.hasFocus() &&
          topmost() === dialog
        ) {
          if (!near.hasAttribute("tabindex")) near.tabIndex = -1;
          near.dataset.holdsFocus = "";
          near.focus({ preventScroll: true });
        }
      });
    }
  };

  goal = measure();
  place(goal);
  resizedAt = -Infinity;
  vv.addEventListener("resize", follow);
  vv.addEventListener("scroll", follow);
  document.addEventListener("touchmove", drag, { passive: true });
  document.addEventListener("wheel", letGo, { passive: true });
  document.addEventListener("pointerdown", noteTap, true);
  document.addEventListener("focusin", switchTo);
  if (apple) document.addEventListener("blur", focusStill, true);
  return () => {
    cancelAnimationFrame(frame);
    vv.removeEventListener("resize", follow);
    vv.removeEventListener("scroll", follow);
    document.removeEventListener("touchmove", drag);
    document.removeEventListener("pointerdown", noteTap, true);
    document.removeEventListener("focusin", switchTo);
    document.removeEventListener("wheel", letGo);
    document.removeEventListener("blur", focusStill, true);
    style.removeProperty("--sheet-h");
    style.removeProperty("--sheet-top");
    style.removeProperty("--sheet-below");
  };
}
