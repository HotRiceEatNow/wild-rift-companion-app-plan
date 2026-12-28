# wild-rift-companion-app-plan

A personal draft helper for League of Legends: Wild Rift (Tốc Chiến) on iPhone and iPad. Tap in bans and picks, and it suggests who to ban, who to pick for your lane and which rune set fits the enemy team. Personal notes and a champion pool adjust the suggestions.

The plan and the reasons behind it are in [docs/PLAN.md](docs/PLAN.md).

## Files

| Path | What it is |
| --- | --- |
| `site/index.html`, `site/app.js` | The page |
| `site/engine.js` | Ban, pick and rune scoring, with no page access |
| `site/champions.json`, `site/runes.json` | Champion and rune data |
| `site/*.webp` | Icon sheets |
| `tools/refresh.sh` | Rebuilds the data and icons (`build.py` reads the pages, `pack.py` writes the files) |
| `tools/test.js` | Scoring and data checks |
| `tools/ui-test.js` | Runs a full draft at seven iPhone and iPad sizes |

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
mkdir -p screenshots && node tools/ui-test.js site screenshots
```

The second one needs Playwright with Chromium.

## Refresh the data

```bash
sh tools/refresh.sh
```

## Credits

Tier list, matchups and rune sets come from [Meta Radar](https://metaradar.vn/) and remain theirs. Game names and images © Riot Games. This is an unofficial fan project, not endorsed by or affiliated with Meta Radar or Riot Games.
