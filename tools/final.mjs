// Final knob check around the dip-buy base: stop, cooldown after a stop, take, confirm.
import { run, CLOSES as CL } from './lib.mjs';

function dip(p) {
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
    if (p.stop > 0 && CL[i] * 10000 < entry * (10000 - p.stop)) { cool = p.cool; return 'sell'; }
    if (p.trail > 0 && CL[i] * 10000 < peak * (10000 - p.trail)) return 'sell';
    if (p.maxHold > 0 && i - entryBar >= p.maxHold) return 'sell';
    if (dev > p.take) return 'sell';
    return null;
  });
}

const f = (x) => x.toFixed(2).padStart(8);
const out = [];
for (const k of [240, 300, 360, 480])
  for (const dipBps of [100, 110, 120, 130])
    for (const take of [0, 20, 40])
      for (const stop of [250, 300, 400])
        for (const cool of [0, 30, 120])
          { const p = { k, dip: dipBps, take, confirm: 1, stop, maxHold: 0, trail: 0, cool }; out.push({ p, ...dip(p), log: undefined }); }

out.sort((a, b) => b.pnl - a.pnl);
console.log('k    dip take stop cool      pnl      h1      h2    dd%  tr');
for (const r of out.slice(0, 20))
  console.log(String(r.p.k).padStart(4), String(r.p.dip).padStart(4), String(r.p.take).padStart(4), String(r.p.stop).padStart(5), String(r.p.cool).padStart(4),
    f(r.pnl), f(r.h1), f(r.h2), (r.dd * 100).toFixed(2), String(r.trades).padStart(3));
const pos = out.filter((r) => r.pnl > 0).length;
console.log(`positive ${pos}/${out.length}; median ${out.map((r) => r.pnl).sort((a, b) => a - b)[out.length >> 1].toFixed(2)}`);
console.log('worst', out.at(-1).pnl.toFixed(2), JSON.stringify(out.at(-1).p));