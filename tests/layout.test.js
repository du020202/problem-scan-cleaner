/* A4 배치 검사: node tests/layout.test.js */
const L = require('../src/layout.js'); let bad = 0, runs = 0;
for (let s = 1; s <= 1200; s++) {
  let r = s * 7919; const rnd = () => (r = r * 16807 % 2147483647) / 2147483647, n = s % 50 === 0 ? 100 : 1 + Math.floor(rnd() * 14);
  const cuts = Array.from({ length: n }, () => ({ w: 60 + rnd() * 2900, h: 30 + rnd() ** 3 * 5000, th: rnd() < .25 ? 0 : 14 + rnd() * 60 })), o = { cols: rnd() < .5 ? 1 : 2, space: [0, 40, 80][Math.floor(rnd() * 3)], size: [.85, 1, 1.2][Math.floor(rnd() * 3)], num: rnd() < .5, orig: rnd() < .4, title: rnd() < .7 ? '제목' : '', name: rnd() < .5 }, P = L(cuts, o), err = []; runs++;
  for (const t of ['cut', 'orig']) { const seq = P.flatMap(p => p.items.filter(i => i.t === t).map(i => i.i)); if (seq.join() !== (t === 'cut' || o.orig ? cuts.map((_, i) => i).join() : '')) err.push(t + ' 빠짐·중복·순서'); }
  P.forEach((p, k) => {
    if (!p.items.some(i => i.i !== undefined)) err.push('빈 쪽 ' + k);
    p.items.forEach((a, i) => { if (!(a.w > 0 && a.h > 0) || a.x < 11.9 || a.x + a.w > 198.1 || a.y < 11.9 || (a.t !== 'foot' && a.y + a.h > 283.1)) err.push('여백 밖 ' + JSON.stringify(a)); if (a.i !== undefined && Math.abs(a.w / a.h - cuts[a.i].w / cuts[a.i].h) > .01 * cuts[a.i].w / cuts[a.i].h) err.push('비율'); p.items.slice(i + 1).forEach(b => { if (a.x < b.x + b.w - .01 && b.x < a.x + a.w - .01 && a.y < b.y + b.h - .01 && b.y < a.y + a.h - .01) err.push('겹침'); }); });
  });
  // 풀이 여백이 있으면, 마지막 열을 뺀 모든 열은 문제마다 여백이 고르다
  if (o.space) { const g = []; P.forEach((p, k) => p.items.filter(i => i.t === 'cut').forEach(i => { const key = k + ':' + (i.x > 100), l = g[g.length - 1]; if (l && l.key === key) l.a.push(i); else g.push({ key, a: [i] }); }));
    g.slice(0, -1).forEach(({ a }) => { if (a.length < 2) return; const nh = o.num ? 7 : 0, sp = a.map((c, j) => (j + 1 < a.length ? a[j + 1].y - nh : 289) - c.y - c.h - 6); if (sp.slice(0, -1).some(v => v < o.space - .1 || Math.abs(v - sp[0]) > .1) || sp.at(-1) > sp[0] + .1) err.push('여백이 고르지 않음 ' + sp.map(v => v.toFixed(1))); }); }
  if (err.length) { bad++; if (bad < 4) console.log('FAIL', s, o, err.slice(0, 3)); }
}
console.log(bad ? `FAIL ${bad}/${runs}` : `PASS 무작위 배치 ${runs}묶음`); process.exit(bad ? 1 : 0);
