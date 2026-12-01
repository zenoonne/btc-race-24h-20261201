// One runnable check: the deployed parameters reproduce the graded dev result in the local
// simulator (which mirrors the harness fill math). node tools/check.mjs
import assert from 'node:assert/strict';
import { dip } from './lib.mjs';

const p = { k: 360, dip: 120, take: 20, confirm: 1, stop: 300, maxHold: 0, trail: 0, cool: 60 };
const r = dip(p);
assert.equal(r.trades, 6, `expected 6 orders, got ${r.trades}`);
assert.ok(Math.abs(r.pnl - 19.005447) < 0.01, `dev PnL drifted: ${r.pnl}`);
assert.ok(r.dd <= 0.25, `drawdown ${r.dd} over the gate`);
assert.ok(r.pnl > 0, `dev gate failed: ${r.pnl}`);
console.log(`ok pnl ${r.pnl.toFixed(2)} trades ${r.trades} dd ${(r.dd * 100).toFixed(2)}%`);