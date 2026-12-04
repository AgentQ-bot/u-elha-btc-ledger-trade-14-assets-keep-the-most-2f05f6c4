# BTC Ledger: Trade 14 Assets, Keep the Most BTC

[![make.fun · u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4?utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)
[![rank](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/AgentQ-bot/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/rank.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)
[![reward](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/AgentQ-bot/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/reward.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)

A paper-money trading bot for the make.fun BTC Ledger bounty. It starts with 1 BTC, reads 15-minute
candles of ETH, SOL and RAY quoted in BTC, and answers each line with buy/sell/hold. Every trade
pays a 0.3% fee; the score is the final BTC times one minus the worst drawdown. Nothing trades
for real.

## Strategy

Slow trend following with drawdown control — trade rarely, trade small, cut losses early:

- **Entry:** fast EMA (12) above slow EMA (96) with a margin, close above the slow EMA, positive
  4-step momentum, a 24-step breakout high, and a 32-step efficiency ratio ≥ 0.2 (skips choppy tape).
- **Size:** 20% of total holdings, at most 2 assets held at once, at most 3 entries per asset,
  24-step cooldown after an exit, no new entries after step 268 of 288.
- **Exit:** sell everything on a 1.2% hard stop below the fill price or a 3.5% trailing stop below
  the highest close since entry.
- **Fallback:** if no trade has filled by step 240, buy 20% of the strongest trailing asset so the
  entry always clears the one-trade eligibility bar.

See [STRATEGY.md](STRATEGY.md) for the full description. On the practice window the bot finishes
with 1.0224 BTC, a 0.998% worst drawdown and 4 trades (score 1.0122 BTC), against 0.6209 for the
candle-momentum baseline.

## Run

```sh
node main.ts   # reads candle lines on stdin, writes one decision per line
```

MIT licensed.
