# Plan

## Goal

Something like Porofessor for Wild Rift, for one person's own use on iPhone and iPad.

**In scope:** ban suggestions, pick suggestions, rune suggestions, personal notes.
**Out of scope:** item suggestions, other players' history, in-game timers, accounts, an App Store release.

## What shaped it

- No public Riot API for Wild Rift was found, so other players' ranks and history can't be shown.
- iOS doesn't let an app draw over a game, so this is a web page that you tap picks into.
- Riot's third-party policy objects to tools that reveal hidden information, act for the player or draw conclusions during gameplay. Only search excerpts of it were read, and no rule specific to Wild Rift was found. The page never touches the game and is meant for the draft only.

## Data

| Source | Used for | Notes |
| --- | --- | --- |
| [Meta Radar](https://metaradar.vn/) | Everything in version 1 | Legendary-rank win, pick and ban rates; per-lane strong, weak and synergy lists; two to four rune sets per champion and lane, each with a written "use into" and "use when" condition |
| `https://mlol.qt.qq.com/go/lgame_battle_info/hero_rank_list_v2` | Not used yet | Tencent's daily China-server rates by lane and rank bracket. No matchups. Browsers can't read it directly because it sends no `Access-Control-Allow-Origin` header |

Limits of the current data (collected 28 December 2026):

- Matchup lists are Meta Radar's judgement, not measured win rates.
- Most rune sets date from October 2026.
- Nilah has no ranked stats, and Rek'Sai has no rune set.

## Scoring

- **Pick:** win rate over 50%, reduced for rarely played champions; matchups (half weight across lanes); synergy; what the team lacks; pool +2; notes marked good +3 or avoid −4.
- **Ban:** win rate, ban rate, whether the champion beats your pool or picks, notes marked always ban +6.
- **Runes:** each set's condition is read for traits such as tanks, healing or crowd control, then compared with how common those traits are in the enemy team. 470 of 494 conditions are understood.
- Champion traits are hand-written in `tools/pack.py`. The weights are estimates and haven't been checked against match results.

## Status

Version 1 is built and passes its tests in Chromium. It hasn't been tested on a real iPhone or iPad.

## Possible next steps

1. Use it in real drafts, then adjust the weights.
2. Refresh the data weekly. The page can't fetch it itself.
3. Test a Back Tap shortcut (Take Screenshot, Extract Text from Image, Show Result) in a practice game. If the result appears over the game and champion names are readable, picks could fill in without tapping.
