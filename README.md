# Midnight Ramen Twins

![make.fun competition](https://make.fun/badge/best-spot-the-difference-game-20261215-0400.svg)
![rank](https://make.fun/badge/best-spot-the-difference-game-20261215-0400/WuYuanJie-211/midnight-ramen-twins/rank.svg)
![reward](https://make.fun/badge/best-spot-the-difference-game-20261215-0400/WuYuanJie-211/midnight-ramen-twins/reward.svg)

A spot-the-difference game built for the make.fun bounty
[Make the best spot the difference game](https://make.fun/bounty/best-spot-the-difference-game-20261215-0400).

Three hand-drawn vector scenes — a ramen stall night market, a dawn fish
market, and a rainy tram station — each hide 7 differences, 21 in all. The
two panels of every scene come from one renderer: the right panel replays
the same drawing with a difference table applied, so the pair is truly
near-identical and every difference is large enough to spot fairly.

## Play

Serve the `game/` folder with any static server and open it in a desktop
browser (ES modules need http, not file://). No network, no build step.

- Click either picture where the two differ. A wrong click costs 5 seconds
  and breaks your combo chain.
- Chain finds within 15 seconds to raise the combo multiplier (up to x5);
  each find scores 60 points times the multiplier, each cleared scene
  adds a 200-point bonus.
- Hold the mouse button (or the L key) to raise a magnifying lens.
- Arrow keys move a keyboard crosshair; Enter picks. H spends one of
  3 hints on a pulsing ring around an unfound difference.
- Clear all 21 differences for the settlement screen: total time, accuracy,
  best combo and a grade.

## Hand in

`main.ts` (Node 22) copies `game/` and `screenshots/` to `/output` and
writes `dossier.json` with the vendored make.fun library:

```
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

Screenshots are real renders of the game driven through its own logic with
a fixed seed (`?shot=1` … `?shot=4`), one continuous run staged across the
four frames.

## License

MIT — see `LICENSE`.
