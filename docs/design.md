# Design decisions

How the app should look, sound and behave, and why. These are rules for new work, so check here before changing something that looks odd. What's planned is in [the roadmap](roadmap.md).

- [A shot is not a chore](#a-shot-is-not-a-chore)
- [Privacy](#privacy)
- [Keeping shots safe](#keeping-shots-safe)
- [Words](#words)
- [Look and feel](#look-and-feel)
- [Getting around](#getting-around)
- [Logging a shot](#logging-a-shot)
- [Menstrual bleeding and cramping](#menstrual-bleeding-and-cramping)
- [Schedules and timing](#schedules-and-timing)
- [Greetings and milestones](#greetings-and-milestones)
- [Charts](#charts)
- [Installing](#installing)
- [Updates](#updates)

## A shot is not a chore

Health apps record things that happened to you. Medication apps check that you complied. Habit apps hand out rewards. This app is none of those. Taking T is something you decided, often in a world that says you shouldn't have, so logging a shot gets a moment of warmth.

That moment is one line, the same every time: **"Logged for you."** Using the same words each time is what makes it sincere. The rules it follows apply to all the app's words:

- **It has to work on a bad day.** Some shots hurt. Never assume someone feels good.
- **It's about the shot, never the schedule.** No streaks, no "on track", no hint that you were late.
- **Keep it understated.** "Great job staying on track!" and "You must be feeling great 💪" both fail these rules.
- **It never needs a name.** Every message works without one.

How it behaves:

- The line takes the greeting's place, above even a milestone. It leaves on your next action, never on a timer, and only changes while no form is covering it.
- The new shot's card is washed in color, which fades over 2.2 seconds. This starts once the form has gone, so you can see it.
- The Save button turns green with a ✓ for a moment before the form closes. No bounce and no confetti: it's seen about 52 times a year, including the hard weeks.
- Nothing is said if a save fails or the form is closed without saving. A save that works on the second try gets the full moment.
- With reduced motion on, the movement goes and the words stay.
- It has no off switch. Showing it to someone who doesn't like it costs a little irritation. Hiding it by default would cost the whole feature.

## Privacy

- **Nothing leaves the device.** No server, account, analytics, crash reports or third-party code that phones home. Fonts and scripts ship with the app.
- **No personal details on a shot:** no name, email, location or device ID. The optional name for greetings is stored separately.
- **A narrow scope is part of the privacy.** The app can't leak what it never collected, so it doesn't try to manage a whole transition. Body photos and provider maps are out on purpose.
- **Be exact about what we promise.** "Local only" means nothing is uploaded. If sync ever exists, "nothing leaves your device" stops being true and has to go. Never say data is "safe forever", and never hint that a copy exists somewhere else.
- **The person using the app is the only one who can see a problem.** There are no logs to check, so a failure has to say so on screen, in words they can act on. A save that quietly does nothing is this app's worst kind of bug.

## Keeping shots safe

Local storage is private, but it isn't permanent.

- **Safari deletes a website's data after about 7 days of use without a visit.** Someone who injects weekly sits right on that line. An app added to the home screen is exempt.
- **Any browser can clear data** when a device runs low on space. The app calls `navigator.storage.persist()` when it opens to make that less likely. It doesn't protect against deleting the app or clearing website data.
- **Lost data can't be detected.** A wiped app looks just like a new one, so protection has to come before anything goes wrong.
- **A backup is the only real way back.** Text that mentions a backup links straight to Settings → Your data.

**When a save fails,** a notice stays on every tab. It can be closed, comes back on the next failure, and goes only once a save works. It offers "Try again" and "Export a backup". The log form stays open so nothing typed is lost.

**Importing a backup** is strict about the file and forgiving about the rows. The wrong file is refused. One unreadable shot is skipped, and the app says which and why, before you confirm and again after. A file with no usable shots is refused. The current data is downloaded first, since importing replaces it. An app that makes a backup it can't read has failed in the worst way it can.

**Deleting the app deletes the shots.** Say so plainly at install and in Settings, as the other side of being private.

## Words

- Plain, short sentences, in American English. Relaxed, not cute.
- Write for someone with no context. A button says what it does on its own.
- Write dates as "Dec 9", in the device's own order, with the year only when it isn't this year. Never all numbers. Stored dates, backups and the spreadsheet use `YYYY-MM-DD`.
- Say "previous shot", not "last shot", when asking about the one before. On an old entry, "last" would mean the wrong one.
- Say "shot site" and "shot", not clinical words.
- Say "No shots", never "0 of 5 shots".
- No fragments joined with dots or dashes.
- Settings are explained in a line or two at most.
- Emoji can show up as empty boxes, so the app doesn't rely on them.

## Look and feel

The style is a cozy sketchbook: warm paper, a teal accent, cards with a pencil edge, and a wavy line under titles. It should feel warm, homemade and easy to read, never corporate or clinical. The StoryGraph is the closest reference.

- The font is Nunito, upright. No italics or handwriting, which are harder to read.
- Phones come first. The computer layout is a bonus.
- Every color comes from a theme block in `styles.css`, with a light and a dark version. `themeTokens.test.ts` checks this, and contrast too.
- A filled teal button means the main action. A teal fill elsewhere means "selected". Selected tabs and active filters get the cards' pencil edge.
- **Only things that float are see-through:** the bottom tabs, the time range on Trends, and the title strip and main button of a full-screen form. Cards and charts are solid.
- **"How much" answers share one scale:** gray for none, then deeper teal. It isn't a warning color. The picked answer is also bold and outlined, so it never depends on color alone.
- Avoid purple and anything that looks like a period tracker.
- **App icons:** Shot (the default), Notebook and Chart. The last two are discreet. Each is a paper-colored drawing on teal, because iPhone darkens light icon backgrounds in dark mode. The look is saved per device, not in backups.
- On iPhone, text follows the phone's own text size, up to twice as large.

## Getting around

- There are three tabs: Home, Trends and Settings. Trends has two parts, the charts and History, the full list.
- The app always opens on Home, never the last tab. Logging is the main thing people do, and it avoids opening on private charts in public.
- Home shows the greeting, your last shot, "Log a shot" and three recent shots. You can edit and delete there, and closing the editor leaves you on Home.
- Tabs are the way around, so there's no back button. Swiping right goes back to Home. It's the only gesture, and there's always a button that does the same.
- Android's Back closes an open form instead of leaving the app.
- Filters and search last until the app is closed. A badge counts active filters, so one is never on without you knowing.
- Deleting asks first and names the date.
- **Saving gets a short ✓ before a form closes, and canceling doesn't.** Canceling can be undone, because the draft is kept.

## Logging a shot

Only the date is required. Leaving something blank is never treated as an answer: a blank pain question is stored as not answered, not as "None".

**This shot**

- **Pain:** None, Mild, Moderate or Severe.
- **Bleeding at the shot site:** None, A drop, or More than a drop. These can be judged by looking. It always says "shot site", so it isn't mistaken for menstrual bleeding.

**Since your previous shot**

These sit together in one section, with the dates said once at the top.

- **"Any days your mood or energy felt off?"** The answers are a pattern, not a rating: Not really, Early on, Here and there, Right before, Most days. T peaks a day or two after a shot and drops before the next one, and this can show either. People also notice feeling off more than they notice feeling fine. "Early on" and "Right before" are drawn as well as named, and the full meaning is read out to screen readers.
- **How long the previous shot was sore, and whether it left a lump.** These take days to find out, so they're asked when you log the next shot and saved on the shot they describe. Pain during a shot and soreness after it have different causes, so they're never combined.
  - Nothing is asked in the first 2 days. From day 3 you can answer up to "several days", and from day 7 "a week or more".
  - The answers mean the same for everyone, whatever their schedule.
- **Editing asks the same questions as logging,** always about the shot before. Shots are ordered by date, then time, then when they were logged. If there are two on one day, the second isn't asked about soreness.
- Changing the date keeps every answer except those that no longer make sense for it.

The app doesn't say when a lump needs a doctor. It can't diagnose, and a warning from a checkbox would mostly be a false alarm.

**Drafts** are kept if you close the form, but only until the app closes. The date stays as it was when you started, so finishing an entry the next day doesn't move it to today.

## Menstrual bleeding and cramping

These rules are as firm as the privacy ones.

- **Off by default.** Showing these to someone who didn't ask can cause dysphoria, and that can't be undone. Hiding them costs one tap.
- **Only Settings mentions them** until they're on. Nothing on Home points to them.
- **Two separate switches,** because cramping on T often comes without a period.
- **Neutral, fixed names:** "Menstrual bleeding" and "Pelvic cramping". Never "breakthrough" bleeding, which treats it as something gone wrong. Some people on T bleed regularly, and that's their normal.
- **Turning one off hides it everywhere but deletes nothing.** Backups keep every answer.
- **Charts show what was logged** and nothing more. No alarm, no "problem count", and no link to being late.

## Schedules and timing

People can choose certain days of the week, every so many days, or not to track it. The choice is saved as they made it, never guessed from the numbers.

- **Certain days** follow a fixed calendar. Each shot is compared with the nearest planned day, so one early or late shot doesn't shift the rest. The calendar starts from the most recent date the app knows about.
- **Every so many days** counts from the previous shot.
- **No answer means no planned day.** Picking a first day also picks "Weekly", on screen, because a day alone plans nothing.
- **The planned day is saved on the shot and never recalculated.** Changing your schedule doesn't rewrite the past. How late a shot was is worked out from the two dates.
- Shots logged before there was a schedule can be given planned days, but only if you ask, and only where there isn't one.

**The app measures the gap and never grades it.** It says "taken 2 days later", not "2 days late". Late is a verdict and later is a distance. This follows [language guidance from diabetes care](https://www.england.nhs.uk/long-read/language-matters-language-and-diabetes/), where words that blame do harm. There's no grace period, because planned days are whole days.

A shot can be dated from 1900 to today. A T start date can be in the future.

## Greetings and milestones

- The greeting shows the most important thing: a milestone, then shot day, then a welcome.
- Milestones count **time on T, not shots,** because shots shift and get skipped. They come monthly in the first year, every three months in the second, then every six months.
- A milestone shows for 7 days, or 14 for whole years and everything after the first year.
- **Each milestone gets one animated moment,** the first time Home is in view after the date. It never plays while a form covers Home or while you're typing a start date (`src/hooks/useCelebration.ts`).
  - The wavy line under the greeting draws itself and leaves a few pencil stars. Whole years add falling scraps of paper. Months stay small because there's one every month in the first year.
  - It lasts about 3.5 seconds, makes no sound and doesn't block taps. Then the message stays, without moving, for the rest of its days.
  - With reduced motion on, the stars only fade in and out.
  - `celebratedMilestone` in the profile remembers which one played. It's saved in backups, so restoring one doesn't play it again.
- With no shot day set there's no shot-day greeting. The app doesn't guess.
- The setup card on Home asks for a schedule, a name and a T start date, and only for what's missing. Once a shot is logged, only a missing schedule keeps it there. "I'd rather not track this" counts as an answer.

## Charts

A small set of charts, each with a sentence that says what it shows. No chart builder.

- **Show charts from the first shot,** and let a small sample look small.
- **Only describe what was logged.** Never claim a cause or give medical advice. Never fill in or guess at missing answers.
- **Lead with the measure:** "Pain was most common in your left glute."
- **An empty chart shows its outline** and says what to fill in. Never ask for something the app hasn't asked yet, such as soreness after a first shot. With no shots at all, one card explains what the charts are for.
- **Tapping a chart** opens a callout in that chart's own space, never over anything. Other charts in the card lightly mark the same shot. Only one callout is open per card, and tapping off the chart or pressing Escape closes it. "See this shot" opens the full entry.
- **Two shots on one spot** are listed as two buttons.
- **Shapes back up the colors** on the timing chart: a dot felt fine, a diamond felt off, a ring wasn't answered.

What's there:

- **Timing,** with how mood and energy felt before each shot. It only appears with a schedule.
- **Menstrual bleeding and cramping,** as rows of bars, if they're turned on.
- **When mood or energy felt off.** There's no "felt fine" column.
- **Shot sites,** in two charts: pain and bleeding, then lumps and soreness. Each place has a box with left and right inside, in the same order in both. Bleeding counts from "More than a drop", because a drop is ordinary.
- **Dose,** as a stepped line that breaks where a dose is missing.

## Installing

The written steps are in [the install guide](install.md), and the app has the same steps with pictures. If one changes, change both. Phone makers move these buttons, so check them after a big iOS or Android release. They were last checked in December 2026, on iOS 27.

- A slim row on Home and at the top of Settings offers the steps. It can't be dismissed, and goes once the app is opened from the home screen.
- In Safari on iPhone the row says why: Safari deletes shots if you don't use the website for 7 days.
- **On iPhone the home screen app keeps its shots apart from Safari's.** People who have logged shots are told to export a backup first and import it after.
- A first visit in a phone's browser shows what the app is, with an example chart. The setup card waits until after the first shot or the install.
- The name follows the icon: T Tracker, Notebook or Tracker.
- To change the icon on iPhone, add the new copy and import the backup before deleting the old one.

## Updates

- When a new version is ready, a slim bar says so and offers "Update now". Nothing reloads by itself, so nobody loses what they're doing.
- It has no ✕. Closing the app fully also updates it.
- It appears only at the top of a page, so nothing jumps. Updating keeps you on the same tab.
- It asks first if updating would lose something, such as an unfinished shot.
