# Roadmap

What's next, what's on hold and what's been ruled out. For how the app works today and why, see [design decisions](design.md).

The app stays a web app you can add to the home screen, for now.

## Next

- **Install guide video.** A short walkthrough for each kind of phone.
- **Milestone animation.** The message ("Congrats on 1 year on T, Lou!") is built. This adds one animated moment, shown once, the first time the app is opened after the date. It needs a saved "already shown" flag, which has to be added to `pickProfileFields`.

## Later

**Privacy and backups**

- **Encrypted backup files.** Nobody could reset a lost key, so the app has to make that very clear, and a plain backup should stay available.
- **Optional encrypted sync,** for a lost phone or more than one device. Entries would be encrypted before they leave the device, and the server would never have the key. Local-only stays the default, and it must be easy to turn sync off and delete the remote copy.
- **More disguises,** such as a clock, calculator or weather app. The three icons and names today are the first part.

**Sharing with a doctor**

- PDF export with charts and a summary.
- A better layout on a computer for charts, exporting and printing.

**Everyday use**

- A short, skippable tour of what's in Settings.
- Swipe down to close a full-screen form. It has to follow the finger, so you can change your mind halfway. The form's closing timer should be reworked at the same time (see [development](development.md#forms-and-pop-ups)).
- A high-contrast theme. In Windows high contrast mode, the bar charts' bars are hidden today.
- A check with a real screen reader. The December 2026 accessibility audit only used browsers.
- More ways to explore trends, and fields you define yourself.

**Android extras**

- An install button inside the app, pictures in Android's install message, a "Log a shot" shortcut when you hold the icon, and opening a backup straight from the Files app.

**Telling people about it**

- Friendly posters with a QR code, in community spaces rather than as marketing. They would say that the app is private, has no AI in it and never sells data. One possible line: "Made by a trans guy who loves charts."
- Working with trans femmes who want to help make a version for their needs.

## On hold: App Store and Google Play

Paused in December 2026. If it comes back, these are already decided:

- **One codebase.** [Capacitor](https://capacitorjs.com/) wraps the same web app. There's no separate native version.
- **The web version stays.** A store install is tied to an Apple or Google account and shows in its history. The home screen version leaves no such trail.
- **No cloud backup.** iCloud and Google backup would be turned off for the app's data, so shots still never leave the phone. The store pages and the app would both say that deleting the app deletes everything.

What the store apps would add:

- **Shot reminders.** Off by default, at one time of day, on the days you pick. The default wording would say nothing about T, since other people can see a lock screen. A web app can't do this without a server that knows your schedule.
- **An optional app lock** using Face ID, a fingerprint or the phone's passcode.
- **Storage the browser can't clear.**

Costs to know about: Apple charges $99 a year and Google $25 once, health apps get extra review, and iPhone builds need a recent version of Xcode.

## Ruled out

Please don't bring these back without a new reason.

- **Undo after deleting a shot.** Deleting is rare and the app asks first, naming the date. With undo, the real delete would happen seconds later, when nobody is looking, and could fail unseen.
- **Swipe to delete.** Too easy to do by accident while scrolling.
- **Streaks, scores and a shot count on Home.** A shot isn't a chore. The count is on Trends.
- **Symptom tags.** The questions about mood, soreness, lumps, bleeding and cramping cover them, and Notes covers the rest.
- **A build-your-own-chart tool.** A few good charts are more useful than a blank page.
- **A screen that shows the raw data.** The backup file already has it.
- **A timed backup reminder, or a warning banner about storage.** The install steps and Settings explain it plainly instead.
- **A switch to turn off "Logged for you."** If discretion ever calls for one, it belongs with the disguises.
- **Analytics, crash reports or any other tracking.** Not now, not later.
