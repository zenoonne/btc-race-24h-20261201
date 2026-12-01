// Surface around the dip-buy winner. node tools/dip.mjs
import { run, CLOSES as CL } from './lib.mjs';

function dip(p) {
  let entry = 0, entryBar = 0, peak = 0;
  const smaAt = (i, k) => { let s = 0; for (let j = i - k + 1; j <= i; j++) s += CL[j]; return s / k; };
  return run((i, s) => {
    if (i < p.k + 1) return null;
    const dev = (CL[i] / smaAt(i, p.k) - 1) * 10000;
    if (s.qty === 0n) {
      let up = 0;
      for (let j = 0; j < p.confirm; j++) if (CL[i - j] > CL[i - j - 1]) up++;
      if (dev < -p.dip && up === p.confirm) { entry = CL[i]; entryBar = i; peak = CL[i]; return 'buy'; }
      return null;
    }
    if (CL[i] > peak) peak = CL[i];
    if (p.stop > 0 && CL[i] * 10000 < entry * (10000 - p.stop)) return 'sell';
    if (p.trail > 0 && CL[i] * 10000 < peak * (10000 - p.trail)) return 'sell';
    if (p.maxHold > 0 && i - entryBar >= p.maxHold) return 'sell';
    if (dev > p.take) return 'sell';
    return null;
  });
}

const out = [];
const add = (p) => { const r = dip(p); if (r.trades >= 2) out.push({ p, ...r, log: undefined }); };

for (const k of [120, 180, 240, 300, 360, 480])
  for (const dipBps of [60, 80, 100, 120, 150, 200])
    for (const take of [0, 20, 50, 80, 120])
      for (const confirm of [1, 2, 3, 5])
        add({ k, dip: dipBps, take, confirm, stop: 400, maxHold: 0, trail: 0 });

out.sort((a, b) => b.pnl - a.pnl);
const f = (x) => x.toFixed(2).padStart(8);
console.log('k    dip take conf      pnl      h1      h2    dd%  tr');
for (const r of out.slice(0, 25))
  console.log(String(r.p.k).padStart(4), String(r.p.dip).padStart(4), String(r.p.take).padStart(4), String(r.p.confirm).padStart(4), f(r.pnl), f(r.h1), f(r.h2), (r.dd * 100).toFixed(2), String(r.trades).padStart(3));

const pos = out.filter((r) => r.pnl > 0).length;
console.log(`\npositive ${pos}/${out.length} (${(100 * pos / out.length).toFixed(0)}%), median pnl ${out.map(r=>r.pnl).sort((a,b)=>a-b)[out.length>>1].toFixed(2)}`);
console.log('--- top with h1>0 and h2>0 ---');
for (const r of out.filter((r) => r.h1 > 0 && r.h2 > 0).slice(0, 12))
  console.log(JSON.stringify(r.p), f(r.pnl), f(r.h1), f(r.h2), (r.dd * 100).toFixed(2), r.trades);