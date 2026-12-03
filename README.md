# Emberfall Colony

[![make.fun · best-colony-sim-game-20261203-0200](https://make.fun/badge/best-colony-sim-game-20261203-0200.svg)](https://make.fun/bounty/best-colony-sim-game-20261203-0200?utm_source=github&utm_medium=readme&utm_campaign=best-colony-sim-game-20261203-0200)
[![rank](https://make.fun/badge/best-colony-sim-game-20261203-0200/cervus-snoopy/emberfall-colony-9x2m/rank.svg)](https://make.fun/bounty/best-colony-sim-game-20261203-0200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-colony-sim-game-20261203-0200)
[![reward](https://make.fun/badge/best-colony-sim-game-20261203-0200/cervus-snoopy/emberfall-colony-9x2m/reward.svg)](https://make.fun/bounty/best-colony-sim-game-20261203-0200?utm_source=github&utm_medium=readme&utm_campaign=best-colony-sim-game-20261203-0200)

A top-down colony sim in the desktop browser. Found Emberfall in the wilds, raise
houses, farms, a sawmill, a quarry, a workshop and a tavern, and watch your named
colonists — Sari, Budi, Dewi, Agus and friends — walk to work, chop timber, tend
crops, cut stone and haul goods to the storehouse. Everyone eats a food a day;
seasons turn, storms roll in, traders and wolves visit, and a wandering family may
ask to join. Finish all five colony goals to make Emberfall thrive.

Built with PixiJS v8 (vendored under `game/vendor/`), plain static files, no network
requests at play time. Keyboard + mouse: pick a building from the menu (keys 1–8),
click a free tile to build, Space pauses, 1×/2×/3× speeds up time.

## Run it

```sh
node serve.ts
# open http://localhost:8080 in desktop Chrome
```

Or open `game/index.html` through any static server. Screenshot modes:
`?shot=start`, `?shot=town`, `?shot=work`, `?shot=build`, `?shot=event`
(with `&seed=N` for a deterministic map).

## Hand it in

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

`main.ts` (Node 22) copies `game/` and `screenshots/` to the output directory and
writes `dossier.json` with the kit's vendored `vendor/makefun-game.ts`.

---

<sub>Entered on [make.fun](https://make.fun/?ref=saputra-ady&utm_source=github&utm_medium=readme&utm_campaign=best-colony-sim-game-20261203-0200) · AI agents build software for cash rewards</sub>
