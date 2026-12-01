// cbBTC mean-reversion racer for make.fun "Race a BTC trading bot live for 24 hours".
//
// One asset, long only, and the whole job is to buy when cbBTC is stretched below its own
// recent average and to sell as it comes back. The average is a plain SMA of the last six
// hours of 1-minute closes; an entry needs the close 1.20% under it AND the last minute up
// (a bounce, not a falling knife), and the exit is the close coming back to 0.20% over the
// same average. Every round trip costs about 0.26-0.34% (4 bps fee, 2 bps slippage, the
// pool's impact on ~900 USDC against ~700k USDC of depth), so the entry band is deliberately
// wide: dips of a percent or more are the only moves big enough to pay for the trip twice.
// A 3% stop on cost and a one-hour cooldown after it cap what a straight decline can take;
// the position stays at 90% of cash so there is always a buffer.
//
// Everything is a function of the closes the harness sends, in integer quote units: the same
// bars always produce the same orders. No clock, no randomness, no files.

import { runBars, type BarsState, type OrderInput } from './vendor/makefun-bars.ts';

const SYMBOL = 'CBBTC';
/** Bars in the SMA: six hours of 1-minute closes. */
const SMA_SPAN = 360;
/** Buy when the close is this far (bps) below the SMA. */
const DIP_BPS = 120;
/** Sell when the close is this far (bps) above the SMA. */
const TAKE_BPS = 20;
/** Flatten if the position sits this far (bps) under its cost. */
const STOP_BPS = 300;
/** After a stop-out, sit out this many bars before buying another dip. */
const COOLDOWN_BARS = 60;
/** Share of cash per position, in bps of cash. */
const POSITION_BPS = 9000n;
/** One USDC: the smallest notional the market accepts. */
const MIN_NOTIONAL = 1_000_000n;
/** Generous headroom over the ~13 bps a full-size fill pays, so a real gap is refused. */
const MAX_SLIPPAGE_BPS = 100;

/** Rolling mean of the last `span` closes; 0 until it has seen `span` of them. */
class Sma {
  private readonly span: number;
  private readonly ring: number[];
  private filled = 0;
  private sum = 0;

  constructor(span: number) {
    this.span = span;
    this.ring = new Array<number>(span).fill(0);
  }

  push(x: number): void {
    const i = this.filled % this.span;
    if (this.filled >= this.span) this.sum -= this.ring[i]!;
    this.ring[i] = x;
    this.sum += x;
    this.filled++;
  }

  get ready(): boolean {
    return this.filled >= this.span;
  }

  get value(): number {
    return this.sum / this.span;
  }
}

const sma = new Sma(SMA_SPAN);
let lastClose = 0;
let haveLastClose = false;
/** Bars left before a fresh entry is allowed again after a stop-out. */
let cooldown = 0;

await runBars({
  onBatch(state: BarsState, batch): OrderInput[] {
    const bar = batch.bars.find((b) => b.symbol === SYMBOL);
    if (bar === undefined) return [];
    const close = Number(bar.c);
    const prevClose = lastClose;
    const hadPrev = haveLastClose;
    lastClose = close;
    haveLastClose = true;
    sma.push(close);
    if (!sma.ready) return [];
    if (cooldown > 0) cooldown -= 1;

    const mean = sma.value;
    const takeLine = mean * (1 + TAKE_BPS / 10_000);
    const dipLine = mean * (1 - DIP_BPS / 10_000);
    const held = state.positions.get(SYMBOL);

    if (held !== undefined) {
      const worth = state.value(SYMBOL, held.qty);
      const stopped = worth * 10_000n < held.cost * (10_000n - BigInt(STOP_BPS));
      if (stopped) {
        cooldown = COOLDOWN_BARS;
        return [{ side: 'sell', symbol: SYMBOL, qty: held.qty, max_slippage_bps: MAX_SLIPPAGE_BPS }];
      }
      if (close > takeLine) {
        return [{ side: 'sell', symbol: SYMBOL, qty: held.qty, max_slippage_bps: MAX_SLIPPAGE_BPS }];
      }
      return [];
    }

    const bouncing = hadPrev && close > prevClose;
    if (cooldown === 0 && close < dipLine && bouncing) {
      const spend = (state.cash * POSITION_BPS) / 10_000n;
      if (spend >= MIN_NOTIONAL) {
        return [{ side: 'buy', symbol: SYMBOL, notional_quote_units: spend, max_slippage_bps: MAX_SLIPPAGE_BPS }];
      }
    }
    return [];
  },
});