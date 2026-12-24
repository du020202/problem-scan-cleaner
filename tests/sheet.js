/* 브라우저 안에서 실행되는 합성 시험지 생성기.
   인쇄·색펜·연필 층을 따로 그려 두므로 정리 결과를 정답과 비교할 수 있다. */
window.makeSheet = function (seed, opt = {}) {
  let s = seed * 7919 + 17; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const W = 1654, H = 2339, layer = () => { const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d', { willReadFrequently: true }); x.fillStyle = '#fff'; x.fillRect(0, 0, W, H); return [c, x]; };
  const [pc, p] = layer(), [kc, k] = layer(), [nc, nx] = layer(), F = 'px TestFont';
  p.fillStyle = p.strokeStyle = '#161616';
  p.font = '700 46' + F; p.fillText('5학년 2학기 분수의 곱셈 단원평가', 120, 150); p.lineWidth = 3; p.beginPath(); p.moveTo(110, 185); p.lineTo(1544, 185); p.stroke();
  const qs = ['다음을 계산하여 기약분수로 나타내시오.', '색칠한 부분의 넓이는 몇 cm²입니까?', '어떤 수에 3/4을 곱했더니 12가 되었습니다.', '빈칸에 알맞은 수를 써넣으시오.', '한 변의 길이가 2.5 cm인 정사각형의 둘레', '리본 4/5 m를 3명이 똑같이 나누면?'];
  qs.forEach((t, i) => {
    const x = 120 + (i % 2) * 740, y = 290 + (i / 2 | 0) * 660;
    p.font = '700 36' + F; p.fillText(`${i + 1}.`, x, y); p.font = '400 30' + F;
    const cut = Math.ceil(t.length / 2) + 3; p.fillText(t.slice(0, cut), x + 50, y); p.fillText(t.slice(cut), x + 50, y + 46);
    p.font = '400 24' + F; p.fillText('① 1/2   ② 3.5   ③ 2/7   ④ 0.25   ⑤ 6', x + 50, y + 110);
    p.lineWidth = 2.5; if (i % 2) { p.strokeRect(x + 90, y + 160, 210, 140); p.beginPath(); p.moveTo(x + 90, y + 300); p.lineTo(x + 300, y + 160); p.stroke(); } else { p.beginPath(); p.arc(x + 190, y + 230, 72, 0, 7); p.stroke(); }
    // 채점: 빨강 동그라미/빗금은 문제 번호 위를 지나간다
    k.lineCap = 'round'; k.lineWidth = 6; k.strokeStyle = i % 3 === 2 ? '#2b48c8' : '#e0262e';
    k.beginPath(); if (i % 3 === 1) { k.moveTo(x - 30, y + 50); k.lineTo(x + 130, y - 70); } else k.ellipse(x + 40, y - 10, 80, 62, .2, 0, 6); k.stroke();
    k.lineWidth = 4; k.beginPath(); for (let j = 0; j < 40; j++) k.lineTo(x + 340 + j * 7, y + 200 + Math.sin(j * .9) * 22 + rnd() * 6); k.stroke();
    // 연필 풀이
    nx.strokeStyle = 'rgb(158,158,162)'; nx.lineWidth = 3; nx.lineCap = 'round';
    for (let r = 0; r < 4; r++) { nx.beginPath(); for (let j = 0; j < 46; j++) nx.lineTo(x + 60 + j * 10, y + 360 + r * 52 + Math.sin(j * 1.3 + r) * 14 * rnd()); nx.stroke(); }
  });
  if (opt.noMarks) { for (const x of [k, nx]) { x.fillRect(0, 0, W, H); } }
  const d = c => c.getContext('2d').getImageData(0, 0, W, H).data, a = d(pc), b = d(kc), c = d(nc);
  // 사진 합성: 원근 + 책상 + 그림자 + 누런 조명 + 노이즈
  const PW = opt.w || 2268, PH = opt.h || 3024, j = v => (rnd() - .5) * v;
  const q = opt.full ? [[-.02, -.02], [1.02, -.02], [1.02, 1.02], [-.02, 1.02]] : [[.09 + j(.07), .08 + j(.06)], [.91 + j(.07), .07 + j(.06)], [.94 + j(.05), .93 + j(.05)], [.06 + j(.05), .94 + j(.05)]];
  const E = engineFactory(), inv = E.invert3(E.squareToQuad(q.map(([x, y]) => [x * PW, y * PH])));
  const cv = document.createElement('canvas'); cv.width = PW; cv.height = PH; const ctx = cv.getContext('2d'), im = ctx.createImageData(PW, PH), o = im.data;
  const desk = opt.desk || [[92, 66, 46], [60, 64, 70], [150, 120, 88]][seed % 3], sa = rnd() * 6.28, hard = seed % 2;
  for (let y = 0, i = 0; y < PH; y++) for (let x = 0; x < PW; x++, i += 4) {
    const w = inv[6] * x + inv[7] * y + inv[8], u = (inv[0] * x + inv[1] * y + inv[2]) / w, v = (inv[3] * x + inv[4] * y + inv[5]) / w;
    let r, g, bb;
    if (u >= 0 && v >= 0 && u < 1 && v < 1) {
      const fx = Math.min(W - 2, u * W), fy = Math.min(H - 2, v * H), ix = fx | 0, iy = fy | 0, du = fx - ix, dv = fy - iy, t = (iy * W + ix) * 4;
      const sm = (A, c) => (A[t + c] * (1 - du) + A[t + 4 + c] * du) * (1 - dv) + (A[t + W * 4 + c] * (1 - du) + A[t + W * 4 + 4 + c] * du) * dv;
      const f = z => sm(a, z) * sm(b, z) * sm(c, z) / 65025; r = f(0); g = f(1); bb = f(2);
    } else { const n = Math.sin(y * .03 + Math.sin(x * .004) * 3) * 8; r = desk[0] + n; g = desk[1] + n; bb = desk[2] + n; }
    const e = (x / PW - .5) * Math.cos(sa) + (y / PH - .5) * Math.sin(sa); // 손 그림자
    const sh = 1 - .42 / (1 + Math.exp(-(e - .08) * (hard ? 60 : 14))), L = sh * (.9 + .08 * (1 - Math.hypot(x / PW - .5, y / PH - .5))), nz = (Math.random() + Math.random() - 1) * 9;
    o[i] = r * L * .97 + nz; o[i + 1] = g * L * .93 + nz; o[i + 2] = bb * L * .82 + nz; o[i + 3] = 255;
  }
  ctx.putImageData(im, 0, 0);
  return { photo: cv, corners: q, print: pc, pen: kc, pencil: nc };
};
