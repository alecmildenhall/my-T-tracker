# T-Shot Tracker

A private app for logging your testosterone shots and how they feel. It's made for trans and gender-diverse people, and it works best on a phone.

**[Open the app](https://my-t-tracker.com)** or see [how to add it to the home screen](docs/install.md).

<p>
  <img src="docs/screenshots/readme/home.png" alt="Home, with a greeting, when and where the last shot was, a Log a shot button and recent shots" width="240">
  <img src="docs/screenshots/readme/log.png" alt="The form for logging a shot, where only the date is needed" width="240">
  <img src="docs/screenshots/readme/trends.png" alt="Trends, with a chart of which shots were taken on the planned day and when mood or energy felt off" width="240">
</p>

_The shots in these pictures are made up._

## Why it exists

Taking T is something you decided to do, and keep deciding. Most health apps treat it as a task to tick off. This one treats it as something you did for yourself, so when you save a shot it says "Logged for you." There are no streaks and no scores.

It also helps you spot patterns, like which shot site gets the most sore, or whether you feel off right before your next shot. You can bring those to your doctor.

## What it does

- **Log a shot.** Only the date is needed. You can add the time, dose, shot site, type of T, carrier oil, pain, bleeding at the shot site, mood and energy, soreness, lumps and notes.
- **See trends.** Charts show your timing, mood and energy, dose, and how each shot site compares.
- **Find past shots.** Search your notes, filter, edit and delete.
- **Set a schedule.** Pick certain days, every so many days, or no schedule at all.
- **Mark milestones.** Add your T start date and the app congratulates you along the way.
- **Track menstrual bleeding and cramping if you want to.** Both are off until you turn them on in Settings.
- **Keep it discreet.** Two of the three app icons don't show what the app is for, and the app's name changes with them.
- **Take your data with you.** Export a backup, or a spreadsheet for your doctor.

It works offline and has light and dark modes.

## Privacy

- **Your shots stay on your device.** There's no account, and the app never sends your shots anywhere.
- **No tracking.** There are no analytics, ads or crash reports.
- **Nobody else has a copy.** If you delete the app or clear your browser's data, your shots can be deleted too, and nobody can get them back. Export a backup now and then.
- **Backups aren't encrypted,** so save them somewhere private.

The website is hosted on GitHub Pages. As with any website, the host can see that a device visited, and GitHub [logs visitors' IP addresses](https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages#data-collection). It can't see what you log.

**On an iPhone, add the app to the home screen before you log much.** Safari can delete a website's data if you don't use it for 7 days. [The install guide](docs/install.md) has the steps.

## Status

The app works, but it isn't officially released yet. Until it is, an update could change how shots are saved, and older ones might not carry over.

See [the roadmap](docs/roadmap.md) for what's next.

## Run it yourself

It's built with React, TypeScript and Vite. It's tested with Node 22.

```bash
npm install
npm run dev
```

Then open the address it prints, usually `http://localhost:5173`.

## Docs

- [Install guide](docs/install.md): add the app to a phone or computer
- [Roadmap](docs/roadmap.md): what's next, on hold and ruled out
- [Design decisions](docs/design.md): how the app should look, sound and behave, and why
- [Development](docs/development.md): testing, deploying and the parts that are easy to break

## Contributing

Only approved contributors can open pull requests. If you'd like to help, open an issue to introduce yourself, and read the [contributing guide](.github/CONTRIBUTING.md), [contributor agreement](.github/CLA.md) and [code of conduct](.github/CODE_OF_CONDUCT.md).

## License

You can read the code for personal, educational and non-commercial purposes. You can't copy, change or publish it without written permission. See the [license](LICENSE).
