# wild-rift-companion-app-plan

A personal draft helper for League of Legends: Wild Rift (Tốc Chiến) on iPhone and iPad. It opens in the ban phase, moves to picks after ten bans, and suggests who to ban, who counters your lane opponent while fitting your team, and which rune set to take. Personal notes and a champion pool adjust the suggestions.

The plan and the reasons behind it are in [docs/PLAN.md](docs/PLAN.md).

## Files

| Path | What it is |
| --- | --- |
| `site/index.html`, `site/app.js` | The page |
| `site/engine.js` | Ban, pick and rune scoring, with no page access |
| `site/champions.json`, `site/runes.json` | Champion and rune data |
| `site/counters.json` | PC lane counters. Not in this repository: build it with `tools/counters.py` |
| `site/*.webp` | Icon sheets |
| `tools/refresh.sh` | Rebuilds the data and icons (`build.py` reads the pages, `pack.py` writes the files) |
| `tools/counters.py` | Collects PC lane counters from OP.GG's data server |
| `tools/test.js` | Scoring and data checks |
| `tools/ui-test.js` | Runs a full draft at seven iPhone and iPad sizes |

## iPhone and iPad app

The app in `ios/` fills in the draft by itself. It reads the screen during champion select, recognises the champions from their portraits, and shows counters in a small window that floats over the game. Everything happens on the device: the screen is never sent anywhere, and the app doesn't touch the game.

- **iOS 27 and later:** the app reads the screen directly.
- **iOS 16 to 26:** a screen recording add-on passes two small frames a second to the app.

GitHub builds it when the app or page changes on the `ios-app` branch. To get a copy to install, build the counters (see below), then run this for iOS 16 to 26:

```bash
sh tools/ipa.sh DraftHelper.ipa "iPhone app build 26"
```

For iOS 27, use this instead. That build waits longer for a Mac on GitHub:

```bash
sh tools/ipa.sh
```

`DraftHelper.ipa` isn't signed, so a tool such as [Sideloadly](https://sideloadly.io) has to sign it with your own Apple account. With a Mac, you can instead run `xcodegen` in `ios/` and open the project in Xcode.

| File | What it does |
| --- | --- |
| `ios/App/Reader.swift` | Finds and recognises portraits. It works out the column positions itself |
| `ios/App/Grab.swift`, `ios/Capture/` | Get the screen on iOS 27 and on older versions |
| `ios/App/Floater.swift` | Shows the floating window, and keeps the app awake while the add-on is recording |
| `site/live.js` | Turns what was read into a draft and into the window's text |
| `ios/Tests/scenes/` | Generated draft screens used by the tests. They are not real screenshots |

## Set up

The page needs `site/counters.json`, which this command creates in about two minutes:

```bash
python3 tools/counters.py
```

OP.GG's terms don't allow republishing its content or scraping its website. The script uses only the MCP data server OP.GG provides for tools, and the result stays out of this repository.

## Run it

```bash
python3 -m http.server 8000 --directory site
```

Then open <http://localhost:8000>. Run this way, notes stay in that browser. Opened as a Claude artifact, they are saved to the owner's private artifact database. Notes are never stored in this repository.

## Test it

```bash
node tools/test.js
```

```bash
node tools/live-test.js
```

```bash
node tools/app-page-test.js
```

```bash
mkdir -p screenshots && node tools/ui-test.js site screenshots
```

The last two need Playwright with Chromium. The app's own tests run on GitHub: on iOS 26 with every change to the app, and on iOS 27 only when started by hand, because that simulator often doesn't finish starting there.

## Refresh the data

Run this for tier lists, matchups, runes and icons, then the counters command above:

```bash
sh tools/refresh.sh
```

## Credits

Tier list, matchups and rune sets come from [Meta Radar](https://metaradar.vn/) and remain theirs. PC counters come from [OP.GG](https://op.gg/). Game names and images © Riot Games. This is an unofficial fan project, not endorsed by or affiliated with Meta Radar, OP.GG or Riot Games.
