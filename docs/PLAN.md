# Plan

## Goal

Something like Porofessor for Wild Rift, for one person's own use on iPhone and iPad.

**In scope:** ban suggestions, pick suggestions, rune suggestions, personal notes.
**Out of scope:** item suggestions, other players' history, in-game timers, accounts, an App Store release.

## What shaped it

- No public Riot API for Wild Rift was found, so other players' ranks and history can't be shown.
- iOS doesn't let an app draw over a game, but it does let one float a video call window. The iPhone and iPad app shows its suggestions in that window.
- Tapping in nine champions during a live draft is too slow, so the app reads them from the screen. The web page stays for looking things up and fixing mistakes.
- Riot's third-party policy objects to tools that reveal hidden information, act for the player or draw conclusions during gameplay. Only search excerpts of it were read, and no rule specific to Wild Rift was found. Neither the page nor the app touches the game. The app reads only what is on screen, and is meant for the draft only.

## Data

| Source | Used for | Notes |
| --- | --- | --- |
| [OP.GG](https://op.gg/lol/champions) data server | Lane counters from PC League | About 930 matchups. PC and Wild Rift differ, so a counter is a strong hint. Only OP.GG's own MCP server is used, because its terms forbid scraping the site |
| [Meta Radar](https://metaradar.vn/) | Runes, bans, Wild Rift rates, and counters only where PC data has fewer than four | Legendary-rank win, pick and ban rates; two to four rune sets per champion and lane, each with a written "use into" and "use when" condition |
| `https://mlol.qt.qq.com/go/lgame_battle_info/hero_rank_list_v2` | Not used yet | Tencent's daily China-server rates by lane and rank bracket. No matchups. Browsers can't read it directly because it sends no `Access-Control-Allow-Origin` header |

Limits of the current data (collected 28 December 2026):

- 38 of 193 champion lanes have fewer than four PC counters, mostly picks nobody plays in that lane on PC. Those are filled from another PC lane or Meta Radar's list, and labelled.
- Most rune sets date from October 2026.
- Nilah has no ranked stats, and Rek'Sai has no rune set.

## Scoring

- **Pick:** beating the lane opponent comes first, from PC matchups reduced when few games back them up. Then what the team lacks (tank, crowd control, engage, magic or physical damage) and what the enemy team brings, worth at most 2.2 points together. Notes marked good add 3 and avoid takes 4. Overall win rate is not used. Four or five picks are shown.
- **Ban:** win rate, ban rate, whether the champion beats your pool or picks, notes marked always ban +6.
- **Runes:** each set's condition is read for traits such as tanks, healing or crowd control, then compared with how common those traits are in the enemy team. 470 of 494 conditions are understood.
- Champion traits are hand-written in `tools/pack.py`. The weights are estimates and haven't been checked against match results.

## Status

- **Page:** built, and passes its tests in Chromium. It opens in the ban phase, and has search over every champion and a lookup sidebar.
- **App, iOS 16 to 26:** built, and passes its tests on simulated iPhones and iPads with iOS 26. The floating window could only be tested on the iPad, because iPhone simulators don't support it. After a long ban phase, the first pick shows within 5 seconds.
- **App, iOS 27:** builds, but has no full pass. The simulator didn't finish starting within 18 minutes on GitHub's Macs, even without the app. Reading the screen directly has never been run, because simulators don't support it.

Nothing has been tested on a real iPhone or iPad, or with Wild Rift itself.

## Reading the screen

1. Slide a small window over the left and right 30% of the screen at ten sizes and keep places that look like some champion.
2. Compare the fine detail of each with all 144 icons. A match needs a score of at least 0.6 and a clear lead over the next champion.
3. Keep those that form a column at one size, then scan that column closely. Later frames only scan the known columns.
4. A champion counts after two frames, and is dropped if it disappears for four while the rest of its column is still visible.
5. The app looks twice a second. After 40 looks with nothing to read, it slows down to every 2 seconds before a draft and every 4 during a match.

**Not known yet:** what champion select really looks like to this reader. It has only been tested on generated screens, which assume square or round champion icons in a column on each side, with your team on the left. If the game shows splash art instead, the reader needs different pictures to compare with. Bans aren't read.

## Possible next steps

1. Test with real screenshots of champion select from an iPhone and an iPad, and fix what they show.
2. Try the floating window and screen reading on a real device.
3. Read bans.
4. Refresh the data weekly. Neither the page nor the app fetches it.
