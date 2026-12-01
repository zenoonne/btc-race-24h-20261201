// Strategy-family search on the dev window. Exact harness fill math (one fill per open).
// node tools/search.mjs

import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';

const BPS = 10000n;
const FEE = 4n, SLIP = 2n;
const PRICE_SCALE = 5, QTY_SCALE = 8, QUOTE_SCALE = 6;
const START = 1_000_000_000n;
const kit = process.argv[2] ?? '/home/hatch/workspace/makefun/btc-race-24h-kit/btc-race-24h-20261201-0200-kit';
const raw = gunzipSync(readFileSync(`${kit}/dataset/bars/CBBTC.ndjson.gz`)).toString('utf8');
const bars = raw.split('\n').filter((l) => l.trim() !== '').map((l) => {
  const b = JSON.parse(l);
  return { o: BigInt(b.o), c: BigInt(b.c), d: BigInt(b.o_depth[0]), cd: BigInt(b.c_depth[0]) };
});
const N = bars.length;
const CL = bars.map((b) => Number(b.c));

const value = (qty, price) => (qty * price * 10n ** BigInt(QUOTE_SCALE)) / 10n ** BigInt(QTY_SCALE + PRICE_SCALE);
const buy = (notional, open, depth) => {
  const spend = (notional * (BPS - FEE)) / BPS;
  const price = (open * (BPS + SLIP) * (depth + spend)) / (BPS * depth);
  return (spend * 10n ** BigInt(QTY_SCALE + PRICE_SCALE)) / (price * 10n ** BigInt(QUOTE_SCALE));
};
const sell = (qty, open, depth) => {
  const v = value(qty, open);
  const price = (open * (BPS - SLIP) * depth) / (BPS * (depth + v));
  return (value(qty, price) * (BPS - FEE)) / BPS;
};

export const N_BARS = N;
export const CLOSES = CL;

// Generic runner: decide(i) -> 'buy' | 'sell' | null, decided on bar i's close, fills at bar i+1 open.
export function run(decide, opts = {}) {
  const pos = opts.pos ?? 9000;
  let cash = START, qty = 0n, cost = 0n, pending = null, peak = START, maxDd = 0;
  const eq = new Array(N);
  const log = [];
  for (let i = 0; i < N; i++) {
    if (pending === 'buy') { qty = buy(cash * BigInt(pos) / BPS, bars[i].o, bars[i].d); cost = cash * BigInt(pos) / BPS; cash -= cost; log.push({ i, side: 'b', px: Number(bars[i].o) / 1e5 }); pending = null; }
    else if (pending === 'sell') { cash += sell(qty, bars[i].o, bars[i].d); qty = 0n; cost = 0n; log.push({ i, side: 's', px: Number(bars[i].o) / 1e5 }); pending = null; }
    const e = cash + value(qty, bars[i].c);
    eq[i] = e;
    if (e > peak) peak = e;
    const dd = Number((peak - e) * 1_000_000n / peak) / 1e6;
    if (dd > maxDd) maxDd = dd;
    if (i === N - 1) break;
    const sig = decide(i, { qty, cost, cash });
    if (sig === 'buy' && qty === 0n) pending = 'buy';
    else if (sig === 'sell' && qty > 0n) pending = 'sell';
  }
  let final = cash;
  if (qty > 0n) final += sell(qty, bars[N - 1].c, bars[N - 1].cd);
  const mid = N >> 1;
  return { pnl: Number(final - START) / 1e6, h1: Number(eq[mid] - START) / 1e6, h2: Number(final - eq[mid]) / 1e6, dd: maxDd, trades: log.length, log };
}

const sma = (i, k) => { let s = 0; for (let j = i - k + 1; j <= i; j++) s += CL[j]; return s / k; };
const hh = (i, k) => { let m = -Infinity; for (let j = i - k; j < i; j++) m = Math.max(m, CL[j]); return m; };
const ll = (i, k) => { let m = Infinity; for (let j = i - k; j < i; j++) m = Math.min(m, CL[j]); return m; };

function donchian(p) {
  let entry = 0; // price at entry decision, for stop
  return run((i, s) => {
    if (s.qty === 0n) {
      if (i < p.n + 1) return null;
      if (CL[i] > hh(i, p.n)) { entry = CL[i]; return 'buy'; }
      return null;
    }
    if (CL[i] < ll(i, p.m)) return 'sell';
    if (p.stop > 0 && CL[i] * 10000 < entry * (10000 - p.stop)) return 'sell';
    return null;
  });
}

function momentum(p) {
  let entry = 0;
  return run((i, s) => {
    if (i < p.k + 1) return null;
    const r = (CL[i] / CL[i - p.k] - 1) * 10000;
    if (s.qty === 0n) { if (r > p.up) { entry = CL[i]; return 'buy'; } return null; }
    if (r < -p.dn) return 'sell';
    if (p.stop > 0 && CL[i] * 10000 < entry * (10000 - p.stop)) return 'sell';
    return null;
  });
}

function dipBuy(p) {
  return run((i, s) => {
    if (i < p.k + 1) return null;
    const m = sma(i, p.k);
    const dev = (CL[i] / m - 1) * 10000;
    if (s.qty === 0n) { if (dev < -p.dip && CL[i] > CL[i - 1]) return 'buy'; return null; }
    if (dev > p.take) return 'sell';
    if (i > 0 && CL[i] * 10000 < CL[i - 1] * (10000 - p.trail)) return 'sell';
    return null;
  });
}

function emaCross(p) {
  const fast = new Float64Array(N), slow = new Float64Array(N);
  const af = 2 / (p.fast + 1), as = 2 / (p.slow + 1);
  fast[p.fast - 1] = CL.slice(0, p.fast).reduce((a, b) => a + b, 0) / p.fast;
  slow[p.slow - 1] = CL.slice(0, p.slow).reduce((a, b) => a + b, 0) / p.slow;
  for (let i = p.fast; i < N; i++) fast[i] = fast[i - 1] + af * (CL[i] - fast[i - 1]);
  for (let i = p.slow; i < N; i++) slow[i] = slow[i - 1] + as * (CL[i] - slow[i - 1]);
  let entry = 0;
  return run((i, s) => {
    if (i < p.slow) return null;
    const gap = (fast[i] / slow[i] - 1) * 10000;
    if (s.qty === 0n) { if (gap > p.up) { entry = CL[i]; return 'buy'; } return null; }
    if (gap < -p.dn) return 'sell';
    if (p.stop > 0 && CL[i] * 10000 < entry * (10000 - p.stop)) return 'sell';
    return null;
  });
}


/** Dip-buy family: buy when the close is `dip` bps under the k-SMA on an up bar, exit at `take` over it. */
export function dip(p) {
  let entry = 0, entryBar = 0, peak = 0, cool = 0;
  const smaAt = (i, k) => { let s = 0; for (let j = i - k + 1; j <= i; j++) s += CL[j]; return s / k; };
  return run((i, s) => {
    if (i < p.k + 1) return null;
    const dev = (CL[i] / smaAt(i, p.k) - 1) * 10000;
    if (s.qty === 0n) {
      if (cool > 0) { cool--; return null; }
      let up = 0;
      for (let j = 0; j < p.confirm; j++) if (CL[i - j] > CL[i - j - 1]) up++;
      if (dev < -p.dip && up === p.confirm) { entry = CL[i]; entryBar = i; peak = CL[i]; return 'buy'; }
      return null;
    }
    if (CL[i] > peak) peak = CL[i];
    if (p.stop > 0 && CL[i] * 10000 < entry * (10000 - p.stop)) { cool = p.cool ?? 0; return 'sell'; }
    if (p.trail > 0 && CL[i] * 10000 < peak * (10000 - p.trail)) return 'sell';
    if (p.maxHold > 0 && i - entryBar >= p.maxHold) return 'sell';
    if (dev > p.take) return 'sell';
    return null;
  });
}
