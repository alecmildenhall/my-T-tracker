import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { followKeyboard } from "../followKeyboard";

// Where things end up on screen, and that they glide there, is measured in a
// real browser: scripts/smoke-typing.mjs. This is who gets focus, and how.
describe("moving between text boxes with a phone's keyboard open", () => {
  let dialog: HTMLElement;
  let stop: (() => void) | null = null;
  const phone = (apple: boolean, scale = 1) => {
    vi.stubGlobal("visualViewport", {
      width: 390 / scale,
      height: 800 / scale,
      offsetTop: 0,
      scale,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    });
    vi.stubGlobal("CSS", {
      supports: (property: string) => apple && property === "-webkit-touch-callout",
    });
    stop = followKeyboard(() => dialog);
  };
  const get = (id: string) => document.getElementById(id) as HTMLElement;
  /** Tap another box, or press Done, and see where the focus was sent. */
  const leave = (from: string, to: string | null) => {
    get(from).focus();
    const focus = vi.spyOn(HTMLElement.prototype, "focus");
    if (to === null) get(from).blur();
    else get(to).focus();
    vi.runAllTimers();
    // Without options is the browser's own move, made just above.
    return focus.mock.calls.flatMap(([options], i) =>
      options ? [[(focus.mock.contexts[i] as HTMLElement).id, options]] : [],
    );
  };

  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(document, "hasFocus").mockReturnValue(true);
    document.body.innerHTML = `
      <input id="outside" />
      <div id="dialog" tabindex="-1">
        <input id="dose" /><label id="around"><textarea id="notes"></textarea></label>
        <input id="date" type="date" /><button id="save">Save</button>
      </div>`;
    dialog = get("dialog");
  });
  afterEach(() => {
    stop?.();
    stop = null;
    document.body.innerHTML = "";
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it.each(["notes", "date"])("doesn't let an iPhone slide the page for %s", (to) => {
    phone(true);
    expect(leave("dose", to)).toEqual([[to, { preventScroll: true }]]);
    expect(document.activeElement).toBe(get(to));
  });

  it("keeps your place in the form when the keyboard's Done is pressed", () => {
    // Not the whole dialog: VoiceOver would start again from its top.
    phone(true);
    expect(leave("notes", null)).toEqual([["around", { preventScroll: true }]]);
    expect(document.activeElement).toBe(get("around"));
  });

  it("leaves focus alone when you switch to another app", () => {
    phone(true);
    vi.mocked(document.hasFocus).mockReturnValue(false);
    expect(leave("notes", null)).toEqual([]);
  });

  it("doesn't take focus back from wherever the app has put it", () => {
    phone(true);
    get("notes").focus();
    get("notes").blur();
    get("save").focus();
    vi.runAllTimers();
    expect(document.activeElement).toBe(get("save"));
  });

  it("leaves buttons, and anything outside the dialog, to the browser", () => {
    phone(true);
    expect(leave("dose", "save")).toEqual([]);
    vi.restoreAllMocks();
    expect(leave("dose", "outside")).toEqual([]);
  });

  it("lets an iPhone follow the box you go to while you are zoomed in", () => {
    // The form can't bring a box into a zoomed-in view. Only the phone can.
    phone(true, 2);
    expect(leave("dose", "notes")).toEqual([]);
  });

  it("leaves other devices to the browser", () => {
    phone(false);
    expect(leave("dose", "notes")).toEqual([]);
    vi.restoreAllMocks();
    expect(leave("notes", null)).toEqual([]);
  });

  it("stops when the dialog closes", () => {
    phone(true);
    stop?.();
    stop = null;
    expect(leave("dose", "notes")).toEqual([]);
  });
});

describe("changes that aren't a keyboard", () => {
  const vv = Object.assign(new EventTarget(), { width: 390, height: 800, offsetTop: 0, scale: 1 });
  const height = () => document.documentElement.style.getPropertyValue("--sheet-h");
  const change = (to: Partial<typeof vv>) => {
    Object.assign(vv, to);
    vv.dispatchEvent(new Event("resize"));
  };
  let stop: (() => void) | null = null;
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("visualViewport", vv);
    stop = followKeyboard(() => null);
  });
  afterEach(() => {
    stop?.();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("fits a turned phone at once, even when the news comes in parts", () => {
    change({ width: 844, height: 390 });
    expect(height()).toBe("390px");
    vi.advanceTimersByTime(100);
    change({ height: 340 });
    expect(height()).toBe("340px");
    // And a keyboard after that is a keyboard again.
    vi.advanceTimersByTime(1000);
    change({ height: 160 });
    expect(height()).not.toBe("160px");
    vi.advanceTimersByTime(400);
    expect(height()).toBe("160px");
  });
});
