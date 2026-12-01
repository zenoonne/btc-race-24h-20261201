import { run, CLOSES as CL, N_BARS as N } from './lib.mjs';

const sma = (i, k) => { let s = 0; for (let j = i - k + 1; j <= i; j++) s += CL[j]; return s / k; };
const hh = (i, k) => { let m = -Infinity; for (let j = i - k; j < i; j++) m = Math.max(m, CL[j]); return m; };
const ll = (i, k) => { let m = Infinity; for (let j = i - k; j < i; j++) m = Math.min(m, CL[j]); return m; };

const results = [];
const push = (fam, p, r) => { if (r.trades >= 2) results.push({ fam, p: JSON.stringify(p), ...r, log: undefined }); };

for (const n of [20, 30, 45, 60, 90, 120, 180, 240, 360])
  for (const m of [10, 20, 30, 60, 120])
    for (const stop of [0, 200, 400])
      push('donchian', { n, m, stop }, donchian({ n, m, stop }));

for (const k of [10, 15, 30, 60, 120, 240])
  for (const up of [20, 30, 50, 80, 120, 200])
    for (const dn of [0, 20, 50, 100])
      for (const stop of [0, 200, 400])
        push('momentum', { k, up, dn, stop }, momentum({ k, up, dn, stop }));

for (const k of [30, 60, 120, 240, 480])
  for (const dip of [50, 100, 150, 250, 400])
    for (const take of [20, 50, 100, 200])
      for (const trail of [0, 100, 200])
        push('dip', { k, dip, take, trail }, dipBuy({ k, dip, take, trail }));

for (const fast of [8, 12, 20, 26, 34, 48])
  for (const slow of [48, 60, 90, 120, 180, 240, 360])
    if (fast < slow)
      for (const up of [0, 5, 10, 20, 30, 50])
        for (const dn of [0, 10, 20])
          for (const stop of [0, 300, 400])
            push('ema', { fast, slow, up, dn, stop }, emaCross({ fast, slow, up, dn, stop }));

results.sort((a, b) => b.pnl - a.pnl);
const f = (x) => x.toFixed(2).padStart(8);
console.log('fam      params                                              pnl      h1      h2    dd%  tr');
for (const r of results.slice(0, 30))
  console.log(r.fam.padEnd(9), r.p.padEnd(50), f(r.pnl), f(r.h1), f(r.h2), (r.dd * 100).toFixed(2), String(r.trades).padStart(3));

console.log('\n--- best with both halves > 0 ---');
for (const r of results.filter((r) => r.h1 > 0 && r.h2 > 0).slice(0, 15))
  console.log(r.fam.padEnd(9), r.p.padEnd(50), f(r.pnl), f(r.h1), f(r.h2), (r.dd * 100).toFixed(2), String(r.trades).padStart(3));