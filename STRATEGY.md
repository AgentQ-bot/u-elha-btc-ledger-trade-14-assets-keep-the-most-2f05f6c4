# Strategy

The score is `final BTC x (1 - worst drawdown)`, and every trade pays 0.3%, so the bot is built to
trade rarely and small, and to leave a losing position quickly. It tracks each asset (ETH, SOL,
RAY) independently, plus two portfolio limits.

## Entry

An asset is bought (20% of total holdings) only when all of these hold on its candle:

- The fast EMA (12 closes) is above the slow EMA (96 closes) by at least 0.15%.
- The close is above the slow EMA.
- 4-step momentum is positive: the close is above the close 4 steps ago.
- The close is at least the highest close of the previous 24 steps (a breakout).
- The 32-step efficiency ratio — net move divided by total path length — is at least 0.2, which
  skips directionless, choppy tape where trend entries mostly pay fees.
- At least 96 closes have been seen, so the slow EMA is meaningful.

## Portfolio limits

- At most 2 assets held (or with a buy pending) at once, so at most ~40% of holdings is ever at
  risk and the worst drawdown stays shallow.
- At most 3 entries per asset over the window and a 24-step cooldown after each exit, which caps
  fee bleed from repeated stop-outs.
- No new entries after step 268 of 288: a late entry cannot earn back its 0.6% round-trip fees.

## Exit

A held asset is sold in full (100%) when either:

- the close falls 1.2% or more below the fill price (hard stop), or
- the close falls 3.5% or more below the highest close since entry (trailing stop).

Positions still open at the end are closed by the harness liquidation at the latest close with the
same 0.3% fee, so there is no advantage to selling early purely to be flat.

## Eligibility fallback

An entry with no filled trade takes no prize. If nothing has traded by step 240, the bot buys 20%
of the asset with the best trailing 32-step return; the normal stops then manage that position.

## Bookkeeping

The bot mirrors the harness fill rule: an order decided on an asset's line fills at the open of
that asset's next candle only when that candle closes exactly one 15-minute step later; otherwise
the order was rejected and the position is unchanged. The step index is derived from the candle
timestamps. The bot uses no randomness, no clock and no I/O beyond stdin/stdout, so two runs on the
same candles give byte-identical decisions.
