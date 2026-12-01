import { run, CLOSES as CL, dip } from './lib.mjs';

const base = { k: 360, dip: 120, take: 20, confirm: 1, stop: 300, maxHold: 0, trail: 0, cool: 60 };
const cands = [
  base,
  { ...base, take: 0 },
  { ...base, take: 100 },
  { ...base, stop: 300 },
  { ...base, stop: 600 },
  { ...base, trail: 100 },
  { ...base, trail: 200 },
  { ...base, maxHold: 360 },
  { ...base, regime: 60 },
  { ...base, regime: 120 },
  { ...base, pos: 10000 },
];

const f = (x) => x.toFixed(2).padStart(8);
console.log('params                                                       pnl      h1      h2    dd%  tr');
for (const p of cands) {
  const r = dip(p);
  console.log(JSON.stringify(p).padEnd(60), f(r.pnl), f(r.h1), f(r.h2), (r.dd * 100).toFixed(2), String(r.trades).padStart(3));
}

const w = dip({ pos: 9000, ...base });
console.log('\ntrades for base:', JSON.stringify(base));
for (let i = 0; i < w.log.length; i += 2) {
  const b = w.log[i], s = w.log[i + 1];
  console.log(`  buy  bar ${String(b.i).padStart(4)} h${(b.i / 60).toFixed(1).padStart(5)} @${b.px}  ->  sell bar ${String(s.i).padStart(4)} h${(s.i / 60).toFixed(1).padStart(5)} @${s.px}`);
}

console.log('\nsensitivity: rows k, cols dip, take=20 confirm=1 stop=400');
const header = [120, 180, 240, 300, 360, 480, 600].map((k) => `k${k}`.padStart(8)).join('');
console.log('dip'.padStart(6) + header);
for (const dipBps of [60, 80, 100, 120, 150, 200]) {
  let row = String(dipBps).padStart(6);
  for (const k of [120, 180, 240, 300, 360, 480, 600])
    row += f(dip({ k, dip: dipBps, take: 20, confirm: 1, stop: 400, maxHold: 0, trail: 0 }).pnl);
  console.log(row);
}