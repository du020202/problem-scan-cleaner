/* 엔진 정확도 검사: node tests/engine.test.js [결과 이미지 폴더] [시드,시드,...]
   느린 검사이므로 시드를 나눠 여러 프로세스로 동시에 돌리는 것이 좋다. */
const { chromium } = require('playwright'), fs = require('fs'), path = require('path');
(async () => {
  const root = path.join(__dirname, '..'), out = process.argv[2]; const b = await chromium.launch(), pg = await b.newPage();
  await pg.setContent('<body></body>'); const font = fs.readFileSync(root + '/src/font/PretendardVariable.woff2').toString('base64');
  await pg.evaluate(async f => { const x = new FontFace('TestFont', `url(data:font/woff2;base64,${f})`, { weight: '100 900' }); await x.load(); document.fonts.add(x); }, font);
  await pg.addScriptTag({ path: root + '/src/engine.js' }); await pg.addScriptTag({ path: __dirname + '/sheet.js' });
  let bad = 0;
  for (const seed of (process.argv[3] || '1,2,3,4,5,6,7,8').split(',').map(Number)) {
    const r = await pg.evaluate(async ({ seed, save }) => {
      const E = engineFactory(), S = makeSheet(seed);
      const img = new Image(); img.src = S.photo.toDataURL('image/jpeg', .85); await img.decode();
      const grab = (s, w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(s, 0, 0, w, h); return { w, h, data: x.getImageData(0, 0, w, h).data }; };
      const src = grab(img, img.width, img.height), t = performance.now(), det = E.detect(E.halve(src, 400)), t1 = performance.now();
      const err = Math.max(...det.pts.map((p, i) => Math.hypot((p[0] - S.corners[i][0]) * src.w, (p[1] - S.corners[i][1]) * src.h))) / Math.max(src.w, src.h);
      const wp = E.warp(src, S.corners.map(([x, y]) => [x * src.w, y * src.h]), 3000), t2 = performance.now();
      const res = E.clean(wp, { mode: 'gray', white: 50, red: 60, blue: 60, pencil: 70 }), t3 = performance.now();
      const T = [S.print, S.pen, S.pencil].map(c => grab(c, wp.w, wp.h).data), d = res.data, n = wp.w * wp.h;
      let bg = 0, bn = 0, penN = 0, penOk = 0, pcN = 0, pcOk = 0, prN = 0, prOk = 0, ovN = 0, ovOk = 0;
      const near = i => { for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) { const k = (i + y * wp.w + x) * 4; if (k >= 0 && k < d.length && d[k] < 150) return true; } return false; };
      const clear = (i, r) => { for (let y = -r; y <= r; y += 2) for (let x = -r; x <= r; x += 2) { const k = (i + y * wp.w + x) * 4; if (k >= 0 && k < d.length && T[0][k] < 235) return false; } return true; };
      for (let i = 0; i < n; i += 3) {
        const q = i * 4, pr = T[0][q], pe = Math.min(T[1][q], T[1][q + 1], T[1][q + 2]), pc = T[2][q];
        if (pr < 70) { prN++; const ok = near(i); prOk += ok; if (pe < 120) { ovN++; ovOk += ok; } }
        else if (pr > 250) {
          if (pe > 250 && pc > 250) { bg += d[q]; bn++; }
          else if (pe < 120 && clear(i, 6)) { penN++; penOk += d[q] > 225; }
          else if (pc < 185 && clear(i, 6)) { pcN++; pcOk += d[q] > 225; }
        }
      }
      // 작은 점(소수점·마침표)이 하나하나 살아 있는지
      let dots = 0, dotOk = 0; const seen = new Uint8Array(n);
      for (let i = 0; i < n; i++) if (!seen[i] && T[0][i * 4] < 150) {
        const c = [i]; seen[i] = 1; for (let k = 0; k < c.length; k++) for (const j of [c[k] - 1, c[k] + 1, c[k] - wp.w, c[k] + wp.w]) if (j >= 0 && j < n && !seen[j] && T[0][j * 4] < 150) { seen[j] = 1; c.push(j); }
        if (c.length > 6 && c.length < 90) { dots++; dotOk += near(c[c.length >> 1]); }
      }
      let png = null; if (save) { const c = document.createElement('canvas'); c.width = wp.w * 2; c.height = wp.h; const x = c.getContext('2d'); x.putImageData(new ImageData(wp.data, wp.w, wp.h), 0, 0); x.putImageData(new ImageData(d, wp.w, wp.h), wp.w, 0); png = c.toDataURL('image/jpeg', .85); }
      return { conf: det.conf, err: err * 100, bg: bg / bn, pen: penOk / penN * 100, pencil: pcOk / pcN * 100, print: prOk / prN * 100, overlap: ovOk / ovN * 100, dotN: dots, dotLost: dots - dotOk, ms: [t1 - t, t2 - t1, t3 - t2].map(Math.round).join('/'), png };
    }, { seed, save: !!out && seed <= 2 });
    if (r.png) fs.writeFileSync(`${out}/engine${seed}.jpg`, Buffer.from(r.png.split(',')[1], 'base64')); delete r.png;
    const ok = r.err < 1 && r.bg >= 250 && r.pen >= 95 && r.print >= 97 && r.overlap >= 97 && r.pencil >= 90 && r.dotN > 10 && r.dotLost === 0; if (!ok) bad++;
    console.log(ok ? 'PASS' : 'FAIL', seed, Object.entries(r).map(([k, v]) => k + '=' + (typeof v === 'number' ? v.toFixed(2) : v)).join(' '));
  }
  // 종이 끝이 안 보이는 사진: 틀린 모서리를 확신하면 안 된다
  if (!process.argv[3] || process.argv[3].includes('1')) for (const [name, o] of [['흰 책상', { desk: [225, 222, 215] }], ['꽉 찬 사진', { full: true }], ['연회색 책상', { desk: [190, 188, 184] }]]) for (let seed = 1; seed <= 6; seed++) {
    const r = await pg.evaluate(([s, o]) => {
      const S = makeSheet(s, { ...o, w: 1134, h: 1512 }), c = S.photo, E = engineFactory(), r = E.detect(E.halve({ w: c.width, h: c.height, data: c.getContext('2d').getImageData(0, 0, c.width, c.height).data }, 400));
      return { conf: r.conf, cut: 100 * Math.max(...r.pts.map((p, i) => { const t = S.corners[i], sx = i === 0 || i === 3 ? 1 : -1, sy = i < 2 ? 1 : -1; return Math.max((p[0] - Math.max(0, Math.min(1, t[0]))) * sx, (p[1] - Math.max(0, Math.min(1, t[1]))) * sy); })) };
    }, [seed, o]);
    const ok = r.cut < 1.5; if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', name, seed, `conf=${r.conf.toFixed(2)} 잘린 폭=${r.cut.toFixed(1)}%`);
  }
  // 인쇄 줄 분석: 문제 6개, 연필은 손글씨 후보, 네 방향 회전 판단
  if (!process.argv[3] || /[1-4]/.test(process.argv[3])) for (const seed of (process.argv[3] || '1,2,3,4').split(',').map(Number)) {
    const r = await pg.evaluate(seed => {
      const S = makeSheet(seed), c = S.photo, E = engineFactory(), P = { mode: 'gray', white: 55, red: 60, blue: 60, pencil: 0 }, src = { w: c.width, h: c.height, data: c.getContext('2d').getImageData(0, 0, c.width, c.height).data };
      let s = E.halve(E.warp(src, S.corners.map(([x, y]) => [x * c.width, y * c.height]), 3000), 1700); const a = E.analyze(s, P), g = t => { const k = document.createElement('canvas'); k.width = s.w; k.height = s.h; const x = k.getContext('2d'); x.drawImage(t, 0, 0, s.w, s.h); return x.getImageData(0, 0, s.w, s.h).data; }, A = g(S.print), B = g(S.pencil);
      let pn = 0, pw = 0, hn = 0, ho = 0; for (let i = 0; i < a.lab.length; i++) if (a.lab[i]) { const k = a.kind[a.lab[i]]; if (A[i * 4] < 90) { pn++; pw += k === 2; } else if (B[i * 4] < 190 && A[i * 4] > 250) { hn++; ho += k === 2; } }
      const turns = []; for (let t = 0; t < 4; t++) { turns.push(E.orient(s, P).turn); s = E.turn90(s); } return { boxes: a.boxes.length, printWrong: 100 * pw / pn, hand: 100 * ho / hn, turns: turns.join() };
    }, seed);
    const ok = r.boxes === 6 && r.printWrong < 1 && r.hand > 95 && r.turns === '0,270,180,90'; if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', '분석', seed, `문제 ${r.boxes}개, 인쇄를 손글씨로 착각 ${r.printWrong.toFixed(1)}%, 손글씨 찾음 ${r.hand.toFixed(1)}%, 회전 ${r.turns}`);
  }
  await b.close(); process.exit(bad ? 1 : 0);
})();
