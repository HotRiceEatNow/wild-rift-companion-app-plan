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
mkdir -p screenshots && node tools/ui-test.js site screenshots
```

The second one needs Playwright with Chromium.

## Refresh the data

Run this for tier lists, matchups, runes and icons, then the counters command above:

```bash
sh tools/refresh.sh
```

## Credits

Tier list, matchups and rune sets come from [Meta Radar](https://metaradar.vn/) and remain theirs. PC counters come from [OP.GG](https://op.gg/). Game names and images © Riot Games. This is an unofficial fan project, not endorsed by or affiliated with Meta Radar, OP.GG or Riot Games.
