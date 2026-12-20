# World of Workouts

A fantasy quest log for daily fitness goals. It is an installable web app: plain HTML, CSS and JavaScript, no build step, works offline. All data stays on the phone unless you connect a backup.

**Install on iPhone:** open the site in Safari, tap Share, then Add to Home Screen. Log from the installed app, because it keeps its own data separate from Safari.

## Working on it

| Command | What it does |
|---|---|
| `npm run serve` | Local preview at http://localhost:8123 |
| `npm test` | Tests for the game rules, backup and steps |
| `npm run stamp` | Updates the offline version. Run before every push, or phones keep the old app |

- `js/core.js`: game rules (quests, XP, raid rotation, streaks, dated targets). No DOM.
- `js/store.js`: on-device storage (IndexedDB).
- `js/net.js`: private GitHub backup and Home Assistant steps.
- `js/app.js`: screens and events.

Fonts: Cinzel and Alegreya Sans, under the SIL Open Font License (see `fonts/`).
