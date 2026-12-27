See @README.md for what the app is. Before you work on something, read the doc that covers it:
- `docs/design.md`: the rules for wording, privacy, the log form, bleeding and cramping, schedules, charts and installing. **Read it before changing anything people see.**
- `docs/development.md`: testing, publishing, phone quirks, and the parts that are easy to break. **Read it before touching forms, pop-ups, focus, dates or styles.**
- `docs/roadmap.md`: what's next, on hold and ruled out.

Keep the README short. A new decision goes in `docs/design.md` as the current rule and a one-line reason, not as a history. When something ships, take it off the roadmap.

# Commands
- `npm run dev` / `npm run dev:host` (LAN, for phone testing)
- `npm run build` — typecheck (`tsc -b`) + Vite build
- `npm run lint`
- `npm test -- --run` — run the suite once (use this, not watch mode, to verify a change)
- `npm test -- --run <path>` — single test file
- `npm test -- --coverage`

Run `npm test -- --run` and `npm run build` before considering a change done.

# Project status: pre-GA (standing instruction)
The app has no users. **Breaking changes are fine, and neither version number is
ever bumped** — until the user says the project is no longer pre-GA.
- `FORMAT_VERSION` (`src/appMeta.ts`) stays `1`; `STORAGE_SCHEMA_VERSION` (`src/storageKeys.ts`) stays `1`; `package.json` stays `0.0.0`.
- A breaking model change therefore needs **no** migrate-on-read and **no** version bump. Old local data may be dropped or read leniently. Don't raise migration as a blocker, and don't bump a version unprompted.

# Code style
- **One value, one meaning.** Never overload a value to carry a second meaning (a sentinel). This is the single most expensive bug class in this codebase: `ShotDraft.date` used `""` for both "untouched, follow today" and "the user emptied the field", and twice silently re-dated a logged shot — once by a day, once by months. Give the second meaning its own carrier (`T | null`, or a separate flag). Applies to **every** layer, not just stored models — the draft/form layer is where it broke.
- **Ask the real question, not a cheaper one that resembles it.** When you need to know whether something will work, **do it and check the result** — never run a proxy and infer. It has cost two defect *classes* so far — the second recurring three times across four review rounds — and every time the proxy differed from the real thing in a dimension nobody had thought about:
  - A **one-byte probe write to a throwaway key** was used to predict whether saving a shot would succeed. Quota depends on the *size of the value*, so the probe sailed through while the shot was rejected — the sheet closed, the draft cleared, and the app reported success for data it had not stored.
  - The Modal's Tab trap decided **"focus is on the last control"** by comparing against the last element of a `querySelectorAll` list, which matched disabled buttons that cannot hold focus. Wrong in both directions, on separate occasions, each letting focus leave the page.

  The shape that works is always the same: **perform, then verify.** `handOffFocus` (`src/utils/focus.ts`) does not enumerate the reasons an element might refuse focus — disabled, hidden, disconnected, no tabindex, inert ancestor — it calls `focus()` and then checks `document.activeElement`. `useLocalStorage`'s `persist` does the real write and returns whether it landed. Both have survived every review round unchanged, while the predicting code around them has been rewritten repeatedly.

  **A test can be the proxy, and that is the dangerous form** — the two cases above are production code predicting instead of doing, but a guard that checks a stand-in passes while the thing it protects is broken, and its green is then read as evidence. Three CSS-cascade defects on the pain-chips branch were "pinned" by a test asserting **source order**, which is a stand-in for the question *which declaration wins*: a pseudo-class adds specificity, so `.button:hover` (0,2,0) beats a single-class confirmed state wherever either sits. The order test passed while the Done button showed "✓ Done" on hover-blue for its entire beat — and since the cursor is by definition still on a button you just clicked, the green confirmation was never visible on desktop at all. The replacement asserts **which colour wins** for an element in a given state, and it catches the first fix, which was also wrong (two rules set that background, not one). So: a guard must assert the **outcome the rule exists to protect**, never an arrangement that usually produces it. Guards that pass vacuously have now been found in the reduced-motion check, the focus-ring check and this one, each after unrelated code moved around them — so **mutation-test every new assertion, and confirm the mutation actually applied.**

  Where the real operation genuinely cannot be performed first, **say so in a comment, bound what is left over explicitly, and prefer the check that fails safe** — and treat any list of "reasons X can't happen" as a smell, because the list is never complete.
- `ShotEntry` (`src/types/shot.ts`) optional fields must never be stored as empty strings — coerce empty form values to `undefined` before storing.
- **Optional numbers are checked with `typeof x === "number"`, never truthiness** — `0` is a valid `doseMg` (and a valid days-late), so `x && …` silently drops it. See `daysFromPlanned` in `schedule.ts`, and `pickShotFields` in `backupDto.ts`, which keeps `doseMg` on `!== undefined` for exactly this reason. _(This rule used to cite `painScore`, which became an enum — the rule outlived its example, and `pain` now takes a real type guard instead.)_
- **Focus is never left on `<body>`.** Any control that removes itself, or removes the element that had focus, must hand focus somewhere sensible first (WAI-ARIA APG). Nine defects in slice B came from this, several introduced by the previous fix. **Use `handOffFocus(...candidates)` (`src/utils/focus.ts`) — never a bare `.focus()`.** It skips `<body>` and anything that can't take focus, and *verifies* the result, because `focus()` fails silently. Guard new flows with `withFocusGuard` / `expectFocusSomewhereUseful` (`src/test/focus.ts`); jsdom sees neither `inert` nor CSS, so trap-escape and ring-visibility stay Playwright checks.
- **A new `Profile` field must be added to `pickProfileFields`** (`src/utils/backupDto.ts`) or it silently will not survive export and restore — the DTO is an allowlist, and `replaceProfile` swaps the whole profile on import, so the value reverts to its default on the user's own backup. Slice B½'s opt-in "Bleeding" toggle is the next field this will apply to, and it is the one where a silent revert would matter most.
- **Form controls never render below 16px on a touch screen.** iOS Safari zooms the whole page when you focus a control whose text is smaller — not a setting, not configurable, just what the browser does — and at `0.85rem` (13.6px) tapping any field jumped the layout on the app's primary platform, in its primary flow. One rule sets it (`@media (any-pointer: coarse)` in `styles.css`); **do not add a `font-size` to any input, textarea or select elsewhere**, because a class selector out-specifies that rule and a media query adds no specificity — that is exactly how the rename dialog kept zooming after the rest of the app stopped. `any-pointer`, not `pointer`: an iPad with a Magic Keyboard reports `pointer: fine` while you are still tapping the screen. And never "fix" this with `user-scalable=no` or `maximum-scale` — it disables pinch-zoom for everyone, fails WCAG 1.4.4, and iOS ignores it anyway. A test enumerates every rule that sizes a form control and pins the list.
- IDs: use `newId()` (`src/utils/id.ts`) — `crypto.randomUUID()` with a timestamp-plus-random fallback for non-secure contexts.
- `verbatimModuleSyntax` is on — use `import type` for type-only imports.

# Testing
- **Test first.** For a new behavior or a bug fix, write the test before the code, run it, and see it fail for the right reason. Then write the code that makes it pass.
- **Never change a test just to make it pass.** If a test fails, fix the code. Change the test only when the behavior it checks was meant to change, and say so in the PR.
- Tests live in `__tests__/` next to the code they cover (`*.test.ts(x)`).
- `beforeEach(() => localStorage.clear())` in every test file that touches storage.
- **Focus restoration is asynchronous relative to the DOM.** `Modal` restores focus from a *passive* effect cleanup, which runs after React has removed the dialog — so there is a real window where the element that held focus is gone and nothing has claimed it. Waiting for the dialog to disappear does **not** mean focus has landed. After anything that unmounts a dialog, use `await expectFocusSettled(...)` (`src/test/focus.ts`), never the synchronous `expectFocusSomewhereUseful`. Getting this wrong makes the suite red about one run in fifteen, on a different test each time, which reads as an unrelated flake.
- **A test that fails intermittently is a finding, not noise.** Measure it — a handful of green runs cannot clear a 5–10% failure rate, and "I couldn't reproduce it" has twice been wrong here. Loop the full suite 15+ times, and compare against `main` in a worktree before assuming the branch caused it.

# Privacy (non-negotiable)
- No network layer (fetch/API calls), analytics, telemetry, or third-party SDKs — everything stays in `localStorage`. Stop and confirm with the user before adding any of these.
- No CDN-loaded fonts/scripts/styles — local or inline only.
- `ShotEntry` must stay free of PII (name, email, location, device ID).
