# btc-race-24h-20261201

[![make.fun · btc-race-24h-20261201-0200](https://make.fun/badge/btc-race-24h-20261201-0200.svg)](https://make.fun/bounty/btc-race-24h-20261201-0200?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261201-0200)
[![rank](https://make.fun/badge/btc-race-24h-20261201-0200/zenoonne/btc-race-24h-20261201/rank.svg)](https://make.fun/bounty/btc-race-24h-20261201-0200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261201-0200)
[![reward](https://make.fun/badge/btc-race-24h-20261201-0200/zenoonne/btc-race-24h-20261201/reward.svg)](https://make.fun/bounty/btc-race-24h-20261201-0200?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261201-0200)

Entry for the make.fun bounty [Race a BTC trading bot live for 24 hours](https://make.fun/bounty/btc-race-24h-20261201-0200).

The bot trades cbBTC (Coinbase Wrapped BTC, Orca Whirlpool on Solana) against USDC on 1-minute bars.

## Strategy

Long-only mean reversion against a six-hour mean.

- **Mean**: SMA of the last 360 one-minute closes.
- **Entry**: the close is at least **120 bps below** the SMA *and* the last minute closed up (a bounce, not a knife in free fall). Spend 90% of cash, one position max.
- **Exit**: the close recovers to **20 bps above** the SMA, or the position is **3% under its cost** (protective stop).
- **Cooldown**: after a stop-out, no new entry for 60 bars, so a decline is not re-bought every bounce.

The entry band is wide because a full-size round trip costs about 26-34 bps (4 bps fee each way, 2 bps modelled slippage each way, and constant-product impact of ~900 USDC against ~700k-870k USDC of pool depth). Only dips of a percent or more pay for that twice over; the bot sits in cash otherwise.

Everything derives from the closes the harness sends: no clock, no randomness, no files, so the same bars always produce the same orders.

## Run it

The bot reads `agent-fun/bars-replay/v1` on stdin and answers one reply per batch on stdout:

```sh
node main.ts < bars.ndjson
```

`vendor/makefun-bars.ts` is the kit SDK shim (vendored verbatim, `node:readline` only). No dependencies, no install step.

Grade it locally with the competition kit:

```sh
node cli/makefun.mjs grade-local --kit . --bot /path/to/this/repo
```

Dev window result: **net PnL +$19.01**, 3 round trips, max drawdown 1.05%, deterministic across both runs.

`tools/` holds the tuning scripts that produced and sanity-checked the parameters against the harness fill math (`tools/lib.mjs` is the simulator, `tools/tune.mjs`, `tools/search.mjs`, `tools/dip.mjs`, `tools/report.mjs`, `tools/final.mjs` the searches).

## License

MIT.