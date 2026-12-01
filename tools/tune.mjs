// Grid search for the EMA trend bot on the dev window. Mirrors the harness fill math exactly
// (sim/bars/engine.ts barsBuyFill/barsSellFill with one fill per open, so the pool is untouched).
// node tools/tune.mjs [kitDir]

import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';

const BPS = 10000n;
const FEE = 4n;      // fees.fee_bps
const SLIP = 2n;     // fees.slippage_bps
const PRICE_SCALE = 5;
const QTY_SCALE = 8;
const QUOTE_SCALE = 6;
const START = 1_000_000_000n; // 1,000 USDC

const kit = process.argv[2] ?? '/home/hatch/workspace/makefun/btc-race-24h-kit/btc-race-24h-20261201-0200-kit';
const raw = gunzipSync(readFileSync(`${kit}/dataset/bars/CBBTC.ndjson.gz`)).toString('utf8');
const bars = raw.split('\n').filter((l) => l.trim() !== '').map((l) => {
  const b = JSON.parse(l);
  return { t: b.t, o: BigInt(b.o), c: BigInt(b.c), d: BigInt(b.o_depth[0]), cd: BigInt(b.c_depth[0]) };
});

const value = (qty, price) => (qty * price * 10n ** BigInt(QUOTE_SCALE)) / 10n ** BigInt(QTY_SCALE + PRICE_SCALE);

// Buy: spend notional (fee in), impact 1 + spend/D. Returns qty.
function buy(notional, open, depth) {
  const spend = (notional * (BPS - FEE)) / BPS;
  const num = depth + spend;             // M = num/den over the reference
  const price = (open * (BPS + SLIP) * num) / (BPS * depth);
  const qty = (spend * 10n ** BigInt(QTY_SCALE + PRICE_SCALE)) / (price * 10n ** BigInt(QUOTE_SCALE));
  return { qty, out: notional };
}

// Sell: gross at open moved by impact 1 + value/D, then fee. Returns proceeds.
function sell(qty, open, depth) {
  const v = value(qty, open);
  const price = (open * (BPS - SLIP) * depth) / (BPS * (depth + v));
  const gross = value(qty, price);
  const proceeds = (gross * (BPS - FEE)) / BPS;
  return { proceeds, price };
}

class Ema {
  constructor(span) { this.span = span; this.step = 2 / (span + 1); this.seed = []; this.cur = null; }
  push(x) {
    if (this.cur === null) {
      this.seed.push(x);
      if (this.seed.length === this.span) this.cur = this.seed.reduce((a, b) => a + b, 0) / this.span;
      return;
    }
    this.cur += this.step * (x - this.cur);
  }
  get ready() { return this.cur !== null; }
}

export function sim(p) {
  const fast = new Ema(p.fast), slow = new Ema(p.slow);
  let cash = START, qty = 0n, cost = 0n, cooldown = 0;
  let pendingBuy = 0n, pendingSell = 0n;
  let peak = START, maxDd = 0, trades = 0, fees = 0n;
  const equityCurve = [];
  let halfPnl = [0n, 0n];

  for (let i = 0; i < bars.length; i++) {
    const bar = bars[i];
    // Fill orders decided on bar i-1 at this open.
    if (pendingBuy > 0n) {
      const r = buy(pendingBuy, bar.o, bar.d);
      fees += pendingBuy - (pendingBuy * (BPS - FEE)) / BPS;
      cash -= pendingBuy;
      qty += r.qty;
      cost += pendingBuy;
      trades += 1;
      pendingBuy = 0n;
    } else if (pendingSell > 0n) {
      const r = sell(pendingSell, bar.o, bar.d);
      fees += value(pendingSell, (bar.o * (BPS - SLIP) * bar.d) / (BPS * (bar.d + value(pendingSell, bar.o)))) - r.proceeds;
      cash += r.proceeds;
      qty -= pendingSell;
      cost = 0n;
      trades += 1;
      pendingSell = 0n;
    }

    const close = Number(bar.c);
    fast.push(close); slow.push(close);

    const eq = cash + value(qty, bar.c);
    equityCurve.push(eq);
    if (eq > peak) peak = eq;
    const dd = Number((peak - eq) * 1_000_000n / peak) / 1e6;
    if (dd > maxDd) maxDd = dd;

    if (!fast.ready || !slow.ready || i === bars.length - 1) continue;
    if (cooldown > 0) cooldown--;
    const openLine = slow.cur * (1 + p.gap / 10000);
    const closeLine = slow.cur * (1 - p.gap / 10000);
    if (qty > 0n) {
      const worth = value(qty, bar.c);
      const stopped = worth * BPS < cost * (BPS - BigInt(p.stop));
      if (fast.cur < closeLine || stopped) {
        if (stopped) cooldown = p.cooldown;
        pendingSell = qty;
      }
    } else if (cooldown === 0 && fast.cur > openLine) {
      const spend = (cash * BigInt(p.pos)) / BPS;
      if (spend >= 1_000_000n) pendingBuy = spend;
    }
  }

  // Flatten at last close.
  let final = cash;
  if (qty > 0n) {
    const last = bars[bars.length - 1];
    const r = sell(qty, last.c, last.cd);
    final += r.proceeds;
  }
  // PnL per half, restarting equity at 1000 at the midpoint.
  const mid = Math.floor(bars.length / 2);
  const em = equityCurve[mid];
  halfPnl[0] = em - START;
  halfPnl[1] = final - em;
  return {
    pnl: Number(final - START) / 1e6,
    pnlFirstHalf: Number(halfPnl[0]) / 1e6,
    pnlSecondHalf: Number(halfPnl[1]) / 1e6,
    maxDd, trades, final: Number(final) / 1e6,
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const grid = [];
  for (const fast of [12, 20, 26, 34, 48]) {
    for (const slow of [48, 60, 90, 120, 180]) {
      if (fast >= slow) continue;
      for (const gap of [0, 5, 10, 20, 30, 50]) {
        for (const stop of [200, 300, 400, 600]) {
          for (const cooldown of [0, 30, 60]) {
            for (const pos of [9000, 10000]) {
              grid.push({ fast, slow, gap, stop, cooldown, pos });
            }
          }
        }
      }
    }
  }
  // EMA warm-up needs slow bars; skip configs that barely trade.
  const out = [];
  for (const p of grid) {
    const r = sim(p);
    if (r.trades < 2) continue;
    out.push({ ...p, ...r });
  }
  out.sort((a, b) => b.pnl - a.pnl);
  const f = (x) => x.toFixed(2).padStart(8);
  console.log('fast slow gap stop cool pos      pnl    h1    h2   dd%  trades');
  for (const r of out.slice(0, 25)) {
    console.log(String(r.fast).padStart(4), String(r.slow).padStart(4), String(r.gap).padStart(3), String(r.stop).padStart(4), String(r.cooldown).padStart(4), String(r.pos).padStart(5), f(r.pnl), f(r.pnlFirstHalf), f(r.pnlSecondHalf), (r.maxDd * 100).toFixed(2), String(r.trades).padStart(3));
  }
}