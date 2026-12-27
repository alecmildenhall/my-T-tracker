# Development

How to run, test and publish the app, and the parts that are easy to break. For what it should do and why, see [design decisions](design.md).

## Commands

| Command | What it does |
| --- | --- |
| `npm run dev` | Runs the app at `http://localhost:5173` |
| `npm run dev:host` | The same, open to phones on your Wi-Fi |
| `npm run build` | Checks types and builds the app |
| `npm run preview` | Serves the build |
| `npm run lint` | Checks code style |
| `npm test -- --run` | Runs every test once |
| `npm test -- --run <path>` | Runs one test file |
| `npm test -- --coverage` | Writes a coverage report to `coverage/index.html` |
| `npm run smoke` | Checks the build in a real browser |
| `npm run icons` | Redraws the app icons |
| `npm run edges` | Redraws the cards' pencil edge |

## Before the first release

The app isn't released yet, so changes that break saved data are fine. `FORMAT_VERSION` (`src/appMeta.ts`) and `STORAGE_SCHEMA_VERSION` (`src/storageKeys.ts`) stay at `1`, and `package.json` stays at `0.0.0`.

After release they mean different things:

- `FORMAT_VERSION` is for **backup files**.
- `STORAGE_SCHEMA_VERSION` is part of the **storage key**. Raising it points the app at an empty store, so it has to come with code that moves the old shots over. Without that, everyone's history is gone.

## Testing

Tests use [Vitest](https://vitest.dev/), React Testing Library and jsdom. They sit in `__tests__` folders next to the code.

**jsdom has no layout, no CSS and no `inert`.** Check these in a real browser instead:

- Tab and Shift+Tab through the whole log form. Focus must never leave it, and each part of the date and time fields must be reachable both ways.
- A visible focus ring on anything that receives focus.
- Phone widths of 320, 375, 390, 414 and 430px, **and a desktop width**. The form's layout changes at 560px, and a bug there once got past every phone width.
- Both Chrome and WebKit. Some problems only show in Safari's engine.
- A real phone, before calling phone work done. Run `npm run dev:host` and open the network address it prints.

### The browser check

`npm run smoke` runs on the build, so run `npm run build` first. To check the live site, use `npm run smoke -- <address>`. It covers:

- Installing, working offline and updating.
- Typing in every text box with a phone's keyboard faked (`scripts/smoke-typing.mjs`). **Add new text boxes to it.**
- The page above the log form as it opens (`scripts/smoke-sheet.mjs`).
- The see-through bars (`scripts/smoke-glass.mjs`).
- The milestone animation (`scripts/smoke-celebration.mjs`).
- Every tab, with a finger that slides so the tap is lost.
- Large text, and keyboard focus hidden behind the tabs.

## Publishing

Merging to `main` publishes the app to **https://my-t-tracker.com** through GitHub Pages (`.github/workflows/deploy.yml`). It runs lint, tests, the build and the browser check, publishes, then checks the live site. Pull requests run the same checks without publishing.

- **Never publish anything else on `my-t-tracker.com`.** Browser storage belongs to the whole address, so another page there could read and change every shot. Keep the domain renewed for the same reason.
- **Keep Enforce HTTPS on** in Settings → Pages. Without it the app can't work offline, and someone on the same network could read the shots.
- The domain is set in Settings → Pages. A `CNAME` file does nothing here.
- **If the address changes, saved shots stay behind.** People would have to export a backup before and import it after.
- To host it under a sub-path, set `BASE_PATH` (such as `/my-T-tracker/`) for both the build and the browser check.

## Phone quirks

- **iPhones and Chrome on Android slide the whole page up for the keyboard,** pinned things included. Use `Modal` for any full-screen or pop-up form, because it follows the keyboard (`src/utils/followKeyboard.ts`).
- **An iPhone colors the strip behind its clock** from the background of whatever is pinned at the top, ignoring opacity. A see-through dark background there turns the strip dark.
- **An iPhone can report a touch and never send the tap.** Anything that lights up on touch has to switch by itself when the finger lifts. Use `useHeldPress` for new tabs.
- **Safari doesn't tell websites when someone has asked for less transparency.** Words on see-through bars have to be readable over every color in the app.
- **Never link a manifest in `index.html`.** Safari keeps the first one it reads, so the wrong name and icon would stick. Safari gets no manifest and reads the name, icon and address from the page.
- Text boxes must be at least 16px on touch screens, or iPhone zooms in.

## Icons and card edges

**Icons:** after changing a drawing in `public/icons/2/*.svg`, run `npm run icons` and commit the results. If those icons are already published, copy them to a new folder first (`icons/3`) and point the app at it, because Chrome [never checks an icon address again](https://developer.chrome.com/blog/improvements-to-web-app-updates). Leave the old files in place.

**Card edges:** after changing `--border-control` in `src/styles.css`, run `npm run edges` and commit the results. The edge is a PNG because an SVG filter made turning a phone stutter, and Safari was slow to draw an SVG. The sides stretch rather than repeat, because repeats left a white line on iPhone.

## Updates

The app checks for a new version when it opens and when you come back to it (`src/utils/appUpdate.ts`). It never reloads by itself.

**Anything kept only in memory that someone would miss has to be added to `unsaved` in `App.tsx`,** so "Update now" asks first.

## Forms and pop-ups

This is the most fragile part of the code. Most bugs came from fixing one piece without seeing the others.

- **One list knows which dialogs are open** (`src/utils/dialogStack.ts`). Scroll lock, `inert` and the keyboard height all come from it. Don't save and restore any of these inside a component: when a parent and child close together, React cleans up the parent first, so they get restored in the wrong order.
- **Only `handOffFocus` moves focus** (`src/utils/focus.ts`). It tries, then checks that it worked.
- **`useFocusTrap` owns Tab and Escape.** It uses the `tabbable` library, because every hand-written version missed a case.
- **Back closes one dialog at a time** (`src/hooks/useBackToClose.ts`). Each history entry records how deep it is. If Back is pressed twice very quickly, one press can be lost. That's accepted, since the alternative risks closing a form nobody closed.
- **Closing takes 240ms,** set in `Modal.tsx` as `SHEET_EXIT_MS` and in `styles.css`. A test keeps them equal.

Known limits:

- **A date or time field can't be first or last in a form's Tab order.** From there, you couldn't Tab between its parts in one direction.
- **Closing runs on a timer,** not on the animation ending. If that's reworked, listen for `transitionend` and `transitioncancel` on the overlay, check `propertyName` and that the event came from the overlay itself, and keep the timer as a fallback. `transitionend` doesn't always fire, and missing it would leave the form stuck open.
- **Clicking the empty edge of a form drops focus.** Tab and Escape still work.

## Dates and schedules

- `toCivilDate` (`src/utils/civilDate.ts`) is the only way to turn text into a date. Shots store plain `YYYY-MM-DD` text.
- `ShotDraft.dateBaseline` holds the date the form would show untouched, and the date counts as typed only if it differs. Save the thing you're comparing with, not the answer. Every version that saved the answer broke.
- `scheduleAdherence.test.ts` tries thousands of schedules and asks whether perfect timing reads as zero days off. **Extend it when you change `schedule.ts`.** It has caught mistakes that several reviews missed.

## Where the older notes are

The README used to hold the full history of these decisions, including measurements and approaches that failed. It's still in [the version from December 2026](https://github.com/alecmildenhall/my-T-tracker/blob/a7d4c0f/README.md).
