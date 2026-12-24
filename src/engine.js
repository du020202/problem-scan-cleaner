/* 이미지 처리 엔진. DOM을 쓰지 않는 순수 함수만 둔다(Worker와 메인 스레드가 같은 코드를 사용).
   이미지 형식: {w, h, data: Uint8ClampedArray(RGBA)}. 꼭짓점 순서: 좌상, 우상, 우하, 좌하. */
function engineFactory() {
  'use strict';
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;

  /* ---------- 기하 ---------- */
  // 단위 정사각형 (0,0)(1,0)(1,1)(0,1) → 사각형 q 로 가는 호모그래피
  function squareToQuad(q) {
    const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = q;
    const dx1 = x1 - x2, dx2 = x3 - x2, sx = x0 - x1 + x2 - x3;
    const dy1 = y1 - y2, dy2 = y3 - y2, sy = y0 - y1 + y2 - y3;
    const den = dx1 * dy2 - dx2 * dy1;
    const g = (sx * dy2 - dx2 * sy) / den, h = (dx1 * sy - sx * dy1) / den;
    return [x1 - x0 + g * x1, x3 - x0 + h * x3, x0, y1 - y0 + g * y1, y3 - y0 + h * y3, y0, g, h, 1];
  }
  function invert3(m) {
    const [a, b, c, d, e, f, g, h, i] = m;
    const A = e * i - f * h, B = f * g - d * i, C = d * h - e * g, D = a * A + b * B + c * C;
    return [A, c * h - b * i, b * f - c * e, B, a * i - c * g, c * d - a * f, C, b * g - a * h, a * e - b * d].map(v => v / D);
  }
  function applyH(m, x, y) {
    const w = m[6] * x + m[7] * y + m[8];
    return [(m[0] * x + m[1] * y + m[2]) / w, (m[3] * x + m[4] * y + m[5]) / w];
  }
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  function isConvex(q) {
    for (let i = 0; i < 4; i++) {
      const a = q[i], b = q[(i + 1) % 4], c = q[(i + 2) % 4];
      if ((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]) <= 0) return false;
    }
    return true;
  }
  function quadArea(q) {
    let s = 0;
    for (let i = 0; i < q.length; i++) { const a = q[i], b = q[(i + 1) % q.length]; s += a[0] * b[1] - a[1] * b[0]; }
    return Math.abs(s) / 2;
  }

  function outSize(q, maxSide) {
    let w = (dist(q[0], q[1]) + dist(q[3], q[2])) / 2, h = (dist(q[0], q[3]) + dist(q[1], q[2])) / 2;
    const k = Math.min(1, maxSide / Math.max(w, h));
    return [Math.max(8, Math.round(w * k)), Math.max(8, Math.round(h * k))];
  }

  // 원근 보정: 결과 픽셀마다 원본 위치를 역으로 찾아 이중선형 보간
  function warp(src, q, maxSide) {
    const [W, H] = outSize(q, maxSide), m = squareToQuad(q);
    const out = new Uint8ClampedArray(W * H * 4), s = src.data, sw = src.w, sh = src.h, row = sw * 4;
    let o = 0;
    for (let y = 0; y < H; y++) {
      const v = (y + .5) / H;
      let nx = m[1] * v + m[2] + m[0] * .5 / W, ny = m[4] * v + m[5] + m[3] * .5 / W, nw = m[7] * v + 1 + m[6] * .5 / W;
      const ax = m[0] / W, ay = m[3] / W, aw = m[6] / W;
      for (let x = 0; x < W; x++, o += 4) {
        const px = nx / nw - .5, py = ny / nw - .5, fx = clamp(px, 0, sw - 1.001), fy = clamp(py, 0, sh - 1.001);
        nx += ax; ny += ay; nw += aw;
        if (px < -1 || py < -1 || px > sw || py > sh) { out[o] = out[o + 1] = out[o + 2] = out[o + 3] = 255; continue; } // 사진 밖은 흰 종이
        const ix = fx | 0, iy = fy | 0, u = fx - ix, t = fy - iy, p = iy * row + ix * 4;
        const a = (1 - u) * (1 - t), b = u * (1 - t), c = (1 - u) * t, d = u * t;
        out[o] = s[p] * a + s[p + 4] * b + s[p + row] * c + s[p + row + 4] * d;
        out[o + 1] = s[p + 1] * a + s[p + 5] * b + s[p + row + 1] * c + s[p + row + 5] * d;
        out[o + 2] = s[p + 2] * a + s[p + 6] * b + s[p + row + 2] * c + s[p + row + 6] * d;
        out[o + 3] = 255;
      }
    }
    return { w: W, h: H, data: out };
  }

  function halve(img, maxSide) {
    const k = Math.max(img.w, img.h) / maxSide;
    if (k <= 1) return { w: img.w, h: img.h, data: img.data.slice() };
    const W = Math.round(img.w / k), H = Math.round(img.h / k), out = new Uint8ClampedArray(W * H * 4), s = img.data;
    for (let y = 0, o = 0; y < H; y++) {
      const y0 = Math.floor(y * img.h / H), y1 = Math.max(y0 + 1, Math.floor((y + 1) * img.h / H));
      for (let x = 0; x < W; x++, o += 4) {
        const x0 = Math.floor(x * img.w / W), x1 = Math.max(x0 + 1, Math.floor((x + 1) * img.w / W));
        let r = 0, g = 0, b = 0, n = 0;
        for (let yy = y0; yy < y1; yy++) for (let xx = x0, p = (yy * img.w + x0) * 4; xx < x1; xx++, p += 4) { r += s[p]; g += s[p + 1]; b += s[p + 2]; n++; }
        out[o] = r / n; out[o + 1] = g / n; out[o + 2] = b / n; out[o + 3] = 255;
      }
    }
    return { w: W, h: H, data: out };
  }

  /* ---------- 필터 부품 ---------- */
  // 가로·세로로 나눈 최댓값(sign=1) / 최솟값(sign=-1) 필터
  function morph(a, w, h, r, sign) {
    const t = new Float32Array(a.length), o = new Float32Array(a.length);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let m = -1e9;
      for (let k = Math.max(0, x - r), e = Math.min(w - 1, x + r); k <= e; k++) { const v = a[y * w + k] * sign; if (v > m) m = v; }
      t[y * w + x] = m;
    }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let m = -1e9;
      for (let k = Math.max(0, y - r), e = Math.min(h - 1, y + r); k <= e; k++) { const v = t[k * w + x]; if (v > m) m = v; }
      o[y * w + x] = m * sign;
    }
    return o;
  }
  function boxBlur(a, w, h, r) {
    const t = new Float32Array(a.length), o = new Float32Array(a.length);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let s = 0; for (let k = -r; k <= r; k++) s += a[y * w + clamp(x + k, 0, w - 1)];
      t[y * w + x] = s / (2 * r + 1);
    }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let s = 0; for (let k = -r; k <= r; k++) s += t[clamp(y + k, 0, h - 1) * w + x];
      o[y * w + x] = s / (2 * r + 1);
    }
    return o;
  }

  /* ---------- 종이 모서리 감지 ---------- */
  function hull(pts) {
    pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]), half = list => {
      const r = [];
      for (const p of list) { while (r.length > 1 && cr(r[r.length - 2], r[r.length - 1], p) <= 0) r.pop(); r.push(p); }
      r.pop(); return r;
    };
    return half(pts).concat(half(pts.slice().reverse()));
  }
  function lineCross(a, b, c, d) {
    const x1 = b[0] - a[0], y1 = b[1] - a[1], x2 = d[0] - c[0], y2 = d[1] - c[1], k = x1 * y2 - y1 * x2;
    if (Math.abs(k) < 1e-9) return null;
    const t = ((c[0] - a[0]) * y2 - (c[1] - a[1]) * x2) / k;
    return [a[0] + x1 * t, a[1] + y1 * t, t];
  }
  // 볼록 껍질에서, 없앴을 때 넓이가 가장 적게 늘어나는 변을 지워 가며 4각형으로 만든다
  function toQuad(h) {
    h = h.slice();
    while (h.length > 4) {
      let best = 1e18, bi = -1, bp = null; const n = h.length;
      for (let i = 0; i < n; i++) {
        const p = h[(i + n - 1) % n], a = h[i], b = h[(i + 1) % n], c = h[(i + 2) % n], x = lineCross(p, a, c, b);
        if (!x || x[2] < 1) continue;
        const ar = Math.abs((b[0] - a[0]) * (x[1] - a[1]) - (b[1] - a[1]) * (x[0] - a[0])) / 2;
        if (ar < best) { best = ar; bi = i; bp = [x[0], x[1]]; }
      }
      if (bi < 0) return null;
      h[bi] = bp; h.splice((bi + 1) % n, 1);
    }
    return h.length === 4 ? h : null;
  }
  function orderQuad(q) {
    const cx = (q[0][0] + q[1][0] + q[2][0] + q[3][0]) / 4, cy = (q[0][1] + q[1][1] + q[2][1] + q[3][1]) / 4;
    const s = q.slice().sort((a, b) => Math.atan2(a[1] - cy, a[0] - cx) - Math.atan2(b[1] - cy, b[0] - cx));
    let k = 0; for (let i = 1; i < 4; i++) if (s[i][0] + s[i][1] < s[k][0] + s[k][1]) k = i;
    return [0, 1, 2, 3].map(i => s[(k + i) % 4]);
  }
  function largestRegions(mask, w, h, count) {
    const lab = new Int32Array(w * h), st = new Int32Array(w * h), res = []; let id = 0;
    for (let i = 0; i < mask.length; i++) {
      if (!mask[i] || lab[i]) continue;
      let sp = 0, area = 0; lab[i] = ++id; st[sp++] = i;
      while (sp) {
        const p = st[--sp], x = p % w; area++;
        if (x > 0 && mask[p - 1] && !lab[p - 1]) { lab[p - 1] = id; st[sp++] = p - 1; }
        if (x < w - 1 && mask[p + 1] && !lab[p + 1]) { lab[p + 1] = id; st[sp++] = p + 1; }
        if (p >= w && mask[p - w] && !lab[p - w]) { lab[p - w] = id; st[sp++] = p - w; }
        if (p < w * (h - 1) && mask[p + w] && !lab[p + w]) { lab[p + w] = id; st[sp++] = p + w; }
      }
      res.push({ id, area });
    }
    res.sort((a, b) => b.area - a.area);
    return res.slice(0, count).map(r => {
      const pts = [];
      for (let y = 0; y < h; y++) {
        let a = -1, b = -1;
        for (let x = 0; x < w; x++) if (lab[y * w + x] === r.id) { if (a < 0) a = x; b = x; }
        if (a >= 0) { pts.push([a, y]); if (b > a) pts.push([b, y]); }
      }
      return { area: r.area, pts };
    });
  }
  // 입력은 긴 변 400px 안팎의 축소본. 반환 좌표는 0~1 비율
  function detect(img) {
    const { w, h, data } = img, n = w * h, v0 = new Float32Array(n);
    for (let i = 0, p = 0; i < n; i++, p += 4) {
      const r = data[p], g = data[p + 1], b = data[p + 2];
      v0[i] = Math.min(r, g, b) * .6 + (r * .3 + g * .59 + b * .11) * .4;
    }
    // 글자를 메운(closing) 밝기 지도
    const v = boxBlur(morph(morph(v0, w, h, 3, 1), w, h, 3, -1), w, h, 1);
    const at = (x, y) => { x = Math.round(x); y = Math.round(y); return x < 0 || y < 0 || x >= w || y >= h ? NaN : v[y * w + x]; };
    // 글씨 지도: 메우기 전후의 차이. 후보 사각형 바깥에 글씨가 많으면 종이 끝이 아니라 그림자 경계다
    const ink = [];
    for (let y = 4; y < h - 4; y++) for (let x = 4; x < w - 4; x++) { const i = y * w + x; if (v[i] - v0[i] > 10 + v[i] * .1) ink.push(x, y); }
    const masks = [];
    const hist = new Float64Array(256); for (let i = 0; i < n; i++) hist[clamp(v[i] | 0, 0, 255)]++;
    let tot = 0; for (let i = 0; i < 256; i++) tot += i * hist[i];
    let wb = 0, sb = 0, bv = -1, ot = 128;
    for (let i = 0; i < 256; i++) {
      wb += hist[i]; if (!wb || wb === n) continue; sb += i * hist[i];
      const d = sb / wb - (tot - sb) / (n - wb), k = wb * (n - wb) * d * d; if (k > bv) { bv = k; ot = i; }
    }
    for (const d of [-35, -18, 0, 18, 35]) { const m = new Uint8Array(n); for (let i = 0; i < n; i++) m[i] = v[i] > ot + d ? 1 : 0; masks.push(m); }
    // 그림자는 경계가 흐리므로, 뚜렷한 윤곽선으로 막힌 영역도 후보로 쓴다
    const gr = new Float32Array(n);
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x; gr[i] = Math.hypot(v[i + 1] - v[i - 1], v[i + w] - v[i - w]) / (30 + v[i]) * 160; }
    for (const g of [9, 15, 24, 36]) { const m = new Uint8Array(n); for (let i = 0; i < n; i++) m[i] = gr[i] < g ? 1 : 0; masks.push(m); }

    let best = null;
    for (const m of masks) for (const rg of largestRegions(m, w, h, 2)) {
      if (rg.area < n * .12) continue;
      let q = toQuad(hull(rg.pts)); if (!q) continue;
      q = orderQuad(q);
      const c = score(refine(q), rg.area);
      if (c && (!best || c.s > best.s)) best = c;
    }
    if (!best || best.s < .4) return { pts: [[0, 0], [1, 0], [1, 1], [0, 1]], conf: best ? best.s : 0, whole: true };
    // 사진 전체와 거의 같은 사각형이면 종이 끝을 본 것이 아니므로 사용자 확인을 받는다
    if (best.q.every(p => Math.min(p[0], w - 1 - p[0]) < w * .03 && Math.min(p[1], h - 1 - p[1]) < h * .03)) return { pts: [[0, 0], [1, 0], [1, 1], [0, 1]], conf: Math.min(best.s, .5), whole: true };
    return { pts: best.q.map(([x, y]) => [clamp((x + .5) / w, 0, 1), clamp((y + .5) / h, 0, 1)]), conf: Math.min(1, best.s) };

    function normal(a, b) { const L = dist(a, b) || 1; return [-(b[1] - a[1]) / L, (b[0] - a[0]) / L]; } // 안쪽 방향
    function refine(q) {
      const lines = [];
      for (let i = 0; i < 4; i++) {
        const a = q[i], b = q[(i + 1) % 4], nn = normal(a, b); let P = [];
        for (let k = 0; k <= 48; k++) {
          const f = .06 + .88 * k / 48, x = a[0] + (b[0] - a[0]) * f, y = a[1] + (b[1] - a[1]) * f; let mb = 5, mt = null;
          for (let t = -8; t <= 8; t += .5) {
            const d = at(x + nn[0] * (t + 1.5), y + nn[1] * (t + 1.5)) - at(x + nn[0] * (t - 1.5), y + nn[1] * (t - 1.5));
            if (d - Math.abs(t) * .3 > mb) { mb = d - Math.abs(t) * .3; mt = t; }
          }
          if (mt !== null) P.push([f, mt]);
        }
        let A = 0, B = 0;
        if (P.length >= 16) for (let it = 0; it < 4; it++) {
          let sx = 0, sy = 0, sxx = 0, sxy = 0; const N = P.length;
          for (const [x, y] of P) { sx += x; sy += y; sxx += x * x; sxy += x * y; }
          const D = N * sxx - sx * sx; if (Math.abs(D) < 1e-6) break;
          B = (N * sxy - sx * sy) / D; A = (sy - B * sx) / N;
          const e = P.map(p => Math.abs(p[1] - A - B * p[0])), lim = Math.max(.8, e.slice().sort((a, b) => a - b)[N >> 1] * 2.5), Q = P.filter((_, j) => e[j] <= lim);
          if (Q.length < 12) break; P = Q;
        }
        lines.push([[a[0] + nn[0] * A, a[1] + nn[1] * A], [b[0] + nn[0] * (A + B), b[1] + nn[1] * (A + B)]]);
      }
      const r = [];
      for (let i = 0; i < 4; i++) { const p = lineCross(...lines[(i + 3) % 4], ...lines[i]); if (!p || dist(p, q[i]) > 30) return q; r.push([p[0], p[1]]); }
      return r;
    }
    function score(q, area) {
      if (!isConvex(q)) return null;
      const A = quadArea(q), fr = A / n; if (fr < .15 || fr > 1.05) return null;
      if (q.some(p => p[0] < -w * .06 || p[1] < -h * .06 || p[0] > w * 1.06 || p[1] > h * 1.06)) return null;
      for (let i = 0; i < 4; i++) {
        const a = q[(i + 3) % 4], b = q[i], c = q[(i + 1) % 4];
        const cs = ((a[0] - b[0]) * (c[0] - b[0]) + (a[1] - b[1]) * (c[1] - b[1])) / (dist(a, b) * dist(b, c) || 1); if (Math.abs(cs) > .64) return null;
      }
      let e = 0, cnt = 0;
      for (let i = 0; i < 4; i++) {
        const a = q[i], b = q[(i + 1) % 4], nn = normal(a, b);
        for (let k = 1; k < 40; k++) {
          const x = a[0] + (b[0] - a[0]) * k / 40, y = a[1] + (b[1] - a[1]) * k / 40;
          const d = at(x + nn[0] * 3, y + nn[1] * 3) - at(x - nn[0] * 3, y - nn[1] * 3); cnt++;
          e += Number.isNaN(d) ? .45 : clamp(d / 28, -.5, 1);
        }
      }
      let out = 0;
      for (let k = 0; k < ink.length; k += 2) for (let i = 0; i < 4; i++) {
        const a = q[i], b = q[(i + 1) % 4]; if (((b[0] - a[0]) * (ink[k + 1] - a[1]) - (b[1] - a[1]) * (ink[k] - a[0])) / dist(a, b) < -5) { out++; break; }
      }
      const pen = ink.length < 200 ? 0 : clamp((out / Math.max(n * .03, n - A)) / ((ink.length / 2 - out) / A + 1e-6) - .2, clamp((out / (ink.length / 2) - .08) * 3, 0, 1), 1) * .8;
      return { q, s: -pen + e / cnt * .65 + Math.min(1, area / A) * .2 + Math.min(1, fr / .5) * .15 };
    }
  }

  /* ---------- 원터치 정리 ---------- */
  // 종이 바탕(조명) 추정. 결과는 격자 해상도의 채널별 밝기
  function background(img) {
    const { w, h, data } = img, c = Math.max(2, Math.round(Math.max(w, h) / 375)), gw = Math.ceil(w / c), gh = Math.ceil(h / c);
    const g = [0, 1, 2].map(() => new Float32Array(gw * gh));
    for (let y = 0; y < h; y++) {
      const gy = (y / c | 0) * gw;
      for (let x = 0, p = y * w * 4; x < w; x++, p += 4) {
        const i = gy + (x / c | 0);
        if (data[p] > g[0][i]) g[0][i] = data[p]; if (data[p + 1] > g[1][i]) g[1][i] = data[p + 1]; if (data[p + 2] > g[2][i]) g[2][i] = data[p + 2];
      }
    }
    return { c, gw, gh, ch: g.map(a => boxBlur(boxBlur(morph(morph(a, gw, gh, 6, 1), gw, gh, 6, -1), gw, gh, 2), gw, gh, 1)) };
  }

  /* p: {mode:'gray'|'color'|'bw', white, red, blue, pencil} 값은 0~100.
     색펜 자리는 흰색으로 덮지 않고 그 잉크가 옅게 보이는 채널(빨강→R, 파랑→B)로 바꿔 아래 인쇄 글씨를 살린다. */
  function clean(img, p) {
    const { w, h, data } = img, n = w * h, bg = background(img), { c, gw, gh, ch } = bg;
    const nr = new Uint8ClampedArray(n * 4), scale = Math.max(w, h) / 3000;
    const ix = new Int32Array(w), fx = new Float32Array(w);
    for (let x = 0; x < w; x++) { const g = clamp((x + .5) / c - .5, 0, gw - 1); ix[x] = Math.min(g | 0, Math.max(0, gw - 2)); fx[x] = g - ix[x]; }
    const dx = gw > 1 ? 1 : 0, rowb = [0, 1, 2].map(() => new Float32Array(gw));
    for (let y = 0; y < h; y++) {
      const g = clamp((y + .5) / c - .5, 0, gh - 1), iy = Math.min(g | 0, Math.max(0, gh - 2)), fy = g - iy, dy = gh > 1 ? gw : 0;
      for (let k = 0; k < 3; k++) for (let x = 0; x < gw; x++) { const i = iy * gw + x; rowb[k][x] = 250 / Math.max(24, ch[k][i] * (1 - fy) + ch[k][i + dy] * fy); }
      const [R, G, B] = rowb;
      for (let x = 0, q = y * w * 4; x < w; x++, q += 4) {
        const i = ix[x], f = fx[x];
        nr[q] = data[q] * (R[i] + (R[i + dx] - R[i]) * f);
        nr[q + 1] = data[q + 1] * (G[i] + (G[i + dx] - G[i]) * f);
        nr[q + 2] = data[q + 2] * (B[i] + (B[i + dx] - B[i]) * f);
      }
    }
    // 색펜 마스크: 1=빨강, 2=파랑
    const mask = new Uint8Array(n), sr = p.red / 100, sb = p.blue / 100;
    if (sr > 0 || sb > 0) {
      const cr = 95 - 70 * sr, cb = 90 - 68 * sb, hr = 14 + 16 * sr, hb0 = 208 - 20 * sb, hb1 = 250 + 22 * sb;
      const rad = Math.max(1, Math.round(2.4 * scale));
      for (let i = 0, q = 0; i < n; i++, q += 4) {
        const r = nr[q], g = nr[q + 1], b = nr[q + 2], mx = r > g ? (r > b ? r : b) : (g > b ? g : b), mn = r < g ? (r < b ? r : b) : (g < b ? g : b), d = mx - mn;
        if (d < 22) continue;
        // 어두운 픽셀일수록 색 신호가 작으므로 문턱을 비례해서 낮춘다
        const k = .45 + .55 * mx / 255;
        if (mx === r && sr > 0 && d > cr * k) { let H = 60 * (g - b) / d; if (H < 0) H = -H * .75; if (H <= hr) mask[i] = 1; }
        else if (mx === b && sb > 0 && d > cb * k) { const H = 240 + 60 * (r - g) / d; if (H >= hb0 && H <= hb1) mask[i] = 2; }
      }
      // JPEG 색 번짐을 덮도록 넓힌다(조금이라도 같은 색을 띤 픽셀만)
      for (let it = 0; it < rad; it++) {
        const add = [];
        for (let y = 1; y < h - 1; y++) for (let x = 1, i = y * w + 1; x < w - 1; x++, i++) {
          if (mask[i]) continue;
          const m = mask[i - 1] || mask[i + 1] || mask[i - w] || mask[i + w]; if (!m) continue;
          const q = i * 4, r = nr[q], g = nr[q + 1], b = nr[q + 2];
          if (m === 1 ? r - Math.min(g, b) > 7 : b - Math.min(r, g) > 7) add.push(i, m);
        }
        for (let k = 0; k < add.length; k += 2) mask[add[k]] = add[k + 1];
      }
    }
    // 밝기 지도(정규화 + 색펜 제거)
    const L = new Uint8ClampedArray(n), wr = 225 - 75 * sr, wbl = 200 - 85 * sb;
    for (let i = 0, q = 0; i < n; i++, q += 4) {
      const m = mask[i];
      if (m === 0) L[i] = nr[q] * .299 + nr[q + 1] * .587 + nr[q + 2] * .114;
      else if (m === 1) L[i] = (nr[q] - 25) * 255 / (wr - 25);
      else L[i] = (nr[q + 2] - 30) * 255 / (wbl - 30);
    }
    // 종이 끝에 남은 책상 자국: 가장자리에서 이어진 어두운 띠만 지운다(폭 1.2%까지)
    {
      const B = Math.round(.012 * Math.max(w, h)), st = [], hit = i => { if (L[i] < 238) { L[i] = 255; mask[i] = 0; st.push(i); } };
      for (let x = 0; x < w; x++) { hit(x); hit((h - 1) * w + x); } for (let y = 0; y < h; y++) { hit(y * w); hit(y * w + w - 1); }
      while (st.length) {
        const i = st.pop(), x = i % w, y = (i - x) / w;
        for (const [X, Y] of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]]) if (X >= 0 && Y >= 0 && X < w && Y < h && (X < B || Y < B || X >= w - B || Y >= h - B)) hit(Y * w + X);
      }
    }
    // 인쇄가 흐린 사진은 검정 기준을 끌어올려 또렷하게 한다
    const hist = new Float64Array(256); let inkN = 0;
    for (let i = 0; i < n; i++) if (L[i] < 205) { hist[L[i]]++; inkN++; }
    let p10 = 0; for (let k = 0; p10 < 205 && k + hist[p10] < inkN * .12; p10++) k += hist[p10];
    const black = clamp(p10 - 12, 45, 125);
    // 연한 연필·얼룩: 이어진 덩어리마다 진하기를 재어, 연한 덩어리는 통째로 지운다.
    // 픽셀마다 자르면 흐린 인쇄 글씨가 반쯤 갉아먹히므로 덩어리 단위로만 판단한다
    let drop = null;
    if (p.pencil > 0) {
      const T = 225 - p.pencil * 1.35, st = new Int32Array(n); drop = new Uint8Array(n); const specks = [], big = new Uint8Array(n);
      for (let i = 0; i < n; i++) if (!drop[i] && L[i] < 228) {
        let hd = 0, tl = 0; const hs = new Uint32Array(8); st[tl++] = i; drop[i] = 1; // 1=방문
        while (hd < tl) {
          const a = st[hd++], x = a % w; hs[0] += L[a] < T ? 1 : 0; hs[1] += L[a] < T - 25 ? 1 : 0;
          for (let yy = -1; yy <= 1; yy++) for (let xx = -1; xx <= 1; xx++) { const X = x + xx, j = a + yy * w + xx; if (X >= 0 && X < w && j >= 0 && j < n && !drop[j] && L[j] < 228) { drop[j] = 1; st[tl++] = j; } }
        }
        const small = tl < 90 * scale * scale, keep = hs[0] > tl * .22 || hs[1] > tl * .1;
        if (small && keep) specks.push(st.slice(0, tl)); else if (!keep) for (let k = 0; k < tl; k++) drop[st[k]] = 2; else for (let k = 0; k < tl; k++) big[st[k]] = 1;
      }
      // 작은 점은 진하면 소수점·마침표로 보고 남긴다. 글자 곁이 아닌 아주 작은 점만 티끌로 지운다
      const R = Math.round(26 * scale);
      for (const c of specks) {
        if (c.length > 12 * scale * scale) continue; const i = c[0], x = i % w, y = (i - x) / w; let near = false;
        for (let Y = Math.max(0, y - R); Y <= Math.min(h - 1, y + R) && !near; Y += 2) for (let X = Math.max(0, x - R); X <= Math.min(w - 1, x + R); X += 2) if (big[Y * w + X]) { near = true; break; }
        if (!near) for (const j of c) drop[j] = 2;
      }
    }
    // 톤 곡선과 출력
    const wp = p.mode === 'bw' ? 205 - p.white * .35 : 252 - p.white * .55, bp = p.mode === 'bw' ? wp - 55 : black, lut = new Uint8ClampedArray(256);
    for (let i = 0; i < 256; i++) lut[i] = (i - bp) * 255 / (wp - bp);
    const out = nr;
    for (let i = 0, q = 0; i < n; i++, q += 4) {
      let v = lut[L[i]];
      if (drop && drop[i] === 2) v = 255;
      if (p.mode === 'color' && !mask[i] && v < 255) {
        const k = L[i] ? v / L[i] : 0; out[q] = nr[q] * k; out[q + 1] = nr[q + 1] * k; out[q + 2] = nr[q + 2] * k;
      } else out[q] = out[q + 1] = out[q + 2] = v;
      out[q + 3] = 255;
    }
    return { w, h, data: out };
  }

  /* ---------- 글자 분석: 인쇄 줄 · 손글씨 후보 · 문제 박스 ----------
     인쇄와 연필은 밝기나 색으로 나뉘지 않는 사진이 많다. 대신 인쇄의 규칙성(고른 글자 높이, 곧은 줄)을 본다. */
  const med = a => { const b = a.slice().sort((x, y) => x - y); return b.length ? b[b.length >> 1] : 0; };
  function analyze(img, params) {
    const g = clean(img, { ...params, mode: 'gray', pencil: 0 }), { w, h, data } = g, n = w * h, lab = new Int32Array(n), st = new Int32Array(n), cs = [];
    const S = Math.max(w, h) / 1700;
    for (let i = 0; i < n; i++) if (!lab[i] && data[i * 4] < 185) {
      const id = cs.length + 1; let hd = 0, tl = 0, x0 = w, y0 = h, x1 = 0, y1 = 0; st[tl++] = i; lab[i] = id;
      while (hd < tl) {
        const a = st[hd++], x = a % w, y = (a - x) / w; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
        for (let yy = -1; yy <= 1; yy++) for (let xx = -1; xx <= 1; xx++) { const X = x + xx, j = a + yy * w + xx; if (X >= 0 && X < w && j >= 0 && j < n && !lab[j] && data[j * 4] < 185) { lab[j] = id; st[tl++] = j; } }
      }
      cs.push({ id, x0, y0, x1: x1 + 1, y1: y1 + 1, area: tl, ok: tl >= 5 * S * S });
    }
    const box = (l, k) => ({ x0: Math.min(...l.map(c => c.x0)), y0: Math.min(...l.map(c => c.y0)), x1: Math.max(...l.map(c => c.x1)), y1: Math.max(...l.map(c => c.y1)), ...k });
    const group = (list, join) => { // 합집합 찾기
      const p = list.map((_, i) => i), f = i => { while (p[i] !== i) i = p[i] = p[p[i]]; return i; };
      const o = list.map((c, i) => i).sort((a, b) => list[a].x0 - list[b].x0), mw = Math.max(0, ...list.map(c => c.x1 - c.x0));
      for (let a = 0; a < o.length; a++) for (let b = a + 1; b < o.length && list[o[b]].x0 - list[o[a]].x0 < mw + 90 * S; b++) if (join(list[o[a]], list[o[b]])) p[f(o[a])] = f(o[b]);
      const m = new Map(); list.forEach((c, i) => { const r = f(i); m.has(r) ? m.get(r).push(c) : m.set(r, [c]); }); return [...m.values()];
    };
    const near = (c, l, d) => c.x1 > l.x0 - d && c.x0 < l.x1 + d && c.y1 > l.y0 - d && c.y0 < l.y1 + d;
    // 1) 자모 → 글자: 글자만 한 조각끼리 겹치거나 아주 가까우면 묶는다
    const part = cs.filter(c => c.ok && c.y1 - c.y0 < 75 * S && c.x1 - c.x0 < 95 * S && (c.y1 - c.y0) < 60 * S + 15);
    const glyphs = group(part, (a, b) => {
      const gx = Math.max(a.x0, b.x0) - Math.min(a.x1, b.x1), gy = Math.max(a.y0, b.y0) - Math.min(a.y1, b.y1), hh = Math.max(a.y1, b.y1) - Math.min(a.y0, b.y0), ww = Math.max(a.x1, b.x1) - Math.min(a.x0, b.x0);
      const m = Math.max(a.y1 - a.y0, b.y1 - b.y0, a.x1 - a.x0, b.x1 - b.x0); return gx <= 1 * S && gy <= m * .35 && hh < m * 1.7 && ww < m * 1.7;
    }).map(l => box(l, { l })).map(b => ({ ...b, h: b.y1 - b.y0, w: b.x1 - b.x0, cy: (b.y0 + b.y1) / 2 }));
    // 2) 글자 → 줄: 높이가 비슷하고 나란한 이웃을 잇는다
    const tall = glyphs.filter(c => c.h >= 8 * S && c.w < c.h * 3.2);
    let lines = group(tall, (a, b) => { const hh = Math.max(a.h, b.h); return Math.max(a.x0, b.x0) - Math.min(a.x1, b.x1) < hh * 1.25 && Math.abs(a.cy - b.cy) < hh * .34 && Math.min(a.h, b.h) > hh * .55; }).map(l => {
      l.sort((a, b) => a.x0 - b.x0); const H = med(l.map(c => c.h)), k = l.length; let sx = 0, sy = 0, xx = 0, xy = 0; for (const c of l) { const x = (c.x0 + c.x1) / 2; sx += x; sy += c.cy; xx += x * x; xy += x * c.cy; }
      const d = k * xx - sx * sx, m = k > 2 && d ? (k * xy - sx * sy) / d : 0, q = (sy - m * sx) / k, res = med(l.map(c => Math.abs(c.cy - m * (c.x0 + c.x1) / 2 - q))) / H, dev = med(l.map(c => Math.abs(c.h - H))) / H;
      return box(l, { l, H, k, m, res, dev });
    });
    const good = lines.filter(l => l.k >= 5 && l.dev < .16 && l.res < .1 && Math.abs(l.m) < .2);
    const w8 = good.flatMap(l => l.l.map(() => l.H)), H = med(w8) || 0; // 인쇄 글자 높이
    const kind = new Uint8Array(cs.length + 1); // 0 모름, 1 인쇄, 2 손글씨
    if (!H) return { w, h, cs, lab, kind, lines: [], figs: [], H, slope: 0, boxes: [] };
    let print = good.filter(l => l.H > H * .55 && l.H < H * 1.9);
    const slope = med(print.flatMap(l => l.l.map(() => l.m)));
    const mid = (l, x) => l.m * (x - (l.x0 + l.x1) / 2) + (l.y0 + l.y1) / 2; // x 위치에서 줄의 가운데 높이
    // 짧은 줄은 크기가 비슷하고 바로 위아래 인쇄 줄과 왼쪽이 맞을 때만 인쇄로 본다
    for (let it = 0; it < 2; it++) for (const l of lines) if (!print.includes(l) && l.k >= 2 && l.dev < .3 && l.res < .2 && l.H > H * .7 && l.H < H * 1.3 && l.y1 - l.y0 < H * 1.7 && print.some(q => Math.abs(q.x0 - l.x0) < H * 1.4 && Math.min(Math.abs(q.y1 - l.y0), Math.abs(l.y1 - q.y0)) < H * 1.1)) { l.m = slope; print.push(l); }
    for (const l of lines) if (!print.includes(l) && l.k >= 3 && l.dev < .3 && l.res < .2 && l.H > H * .65 && l.H < H * 1.25 && print.some(q => l.x0 > q.x0 - H && l.x1 < q.x1 + H && l.y0 > q.y0 && l.y0 - q.y1 < H * .95 && l.y0 - q.y1 > -H * .2)) { l.m = slope; print.push(l); }
    // 번호나 획이 붙은 글자처럼 줄에 이어진 조각을 줄에 넣는다
    const inBand = (c, l, t) => { const m = mid(l, (c.x0 + c.x1) / 2); return c.y0 > m - l.H * (.5 + t) && c.y1 < m + l.H * (.5 + t) && c.y1 - c.y0 > l.H * .45; };
    for (let it = 0; it < 4; it++) for (const c of cs) {
      if (!c.ok || c.y1 - c.y0 < H * .45 || c.y1 - c.y0 > H * 1.7 || c.x1 - c.x0 > H * 9) continue;
      for (const l of print) { const L = l.x0 - c.x1, R = c.x0 - l.x1; if (((L > -2 && L < l.H * (c.x1 - c.x0 < l.H * 1.3 ? 1.9 : .8)) || (R > -2 && R < l.H * .8)) && inBand(c, l, .32)) { if (print.some(q => q !== l && c.x0 >= q.x0 - 1 && c.x1 <= q.x1 + 1 && inBand(c, q, .4))) continue; const nx = (Math.min(l.x0, c.x0) + Math.max(l.x1, c.x1)) / 2, d = mid(l, nx) - (l.y0 + l.y1) / 2; l.x0 = Math.min(l.x0, c.x0); l.x1 = Math.max(l.x1, c.x1); l.y0 += d; l.y1 += d; l.k++; } }
    }
    // 획이 덧그어져 끊긴 같은 줄을 다시 잇는다(사이를 메우는 조각이 있을 때만: 단 사이는 잇지 않는다)
    for (let i = 0; i < print.length; i++) for (let j = 0; j < print.length; j++) { const p = print[i], q = print[j]; if (i === j || !p || !q || q.x0 < p.x1 - H * .5 || q.x0 - p.x1 > H * 5) continue; const x = (p.x1 + q.x0) / 2; if (Math.abs(mid(p, x) - mid(q, x)) < H * .35 && (q.x0 - p.x1 < H * .4 || cs.some(c => c.ok && c.x1 - c.x0 > (q.x0 - p.x1) * .6 && c.x0 < x && c.x1 > x && inBand(c, p, .4)))) { p.x1 = Math.max(p.x1, q.x1); p.y0 = Math.min(p.y0, q.y0); p.y1 = Math.max(p.y1, q.y1); p.k += q.k; print.splice(j, 1); if (j < i) i--; j = -1; } }
    const inLine = (c, l) => { const cx = (c.x0 + c.x1) / 2, m = mid(l, cx); return cx > l.x0 - l.H * .7 && cx < l.x1 + l.H * .7 && c.y0 > m - l.H * .85 && c.y1 < m + l.H * .85; };
    const run = (c, k) => { // 거의 곧은 가장 긴 가로·세로 선
      let bh = 0, bv = 0; const on = (x, y) => x < w && y < h && lab[y * w + x] === k;
      for (let y = c.y0; y < c.y1; y++) { let t = 0, gap = 0; for (let x = c.x0; x < c.x1; x++) if (on(x, y) || on(x, y + 1)) { t += 1 + gap; gap = 0; if (t > bh) bh = t; } else if (++gap > 2) t = gap = 0; }
      for (let x = c.x0; x < c.x1; x++) { let t = 0, gap = 0; for (let y = c.y0; y < c.y1; y++) if (on(x, y) || on(x + 1, y)) { t += 1 + gap; gap = 0; if (t > bv) bv = t; } else if (++gap > 2) t = gap = 0; }
      return [bh, bv];
    };
    // 상자: 테두리 네 변 가운데 세 변 이상이 채워져 있다(기운 사진을 감안해 변마다 띠로 본다)
    const framed = (c, k) => {
      const cw = c.x1 - c.x0, ch = c.y1 - c.y0, bx = Math.max(2, Math.round(cw * .07 + ch * .03)), by = Math.max(2, Math.round(ch * .07 + cw * .03)); let sides = 0;
      for (const [horiz, from, to] of [[1, c.y0, c.y0 + by], [1, c.y1 - by, c.y1], [0, c.x0, c.x0 + bx], [0, c.x1 - bx, c.x1]]) { let hit = 0; const len = horiz ? cw : ch; for (let t = 0; t < len; t++) for (let v = from; v < to; v++) if ((horiz ? lab[v * w + c.x0 + t] : lab[(c.y0 + t) * w + v]) === k) { hit++; break; } if (hit > len * .78) sides++; } return sides >= 3;
    };
    // 가늘고 긴 조각이 자로 그은 듯 곧은가
    const straight = (c, k, horiz) => {
      const P = []; if (horiz) for (let x = c.x0; x < c.x1; x += 2) { let s = 0, m = 0; for (let y = c.y0; y < c.y1; y++) if (lab[y * w + x] === k) { s += y; m++; } if (m) P.push([x, s / m]); } else for (let y = c.y0; y < c.y1; y += 2) { let s = 0, m = 0; for (let x = c.x0; x < c.x1; x++) if (lab[y * w + x] === k) { s += x; m++; } if (m) P.push([y, s / m]); }
      let sx = 0, sy = 0, xx = 0, xy = 0; const N = P.length; for (const [x, y] of P) { sx += x; sy += y; xx += x * x; xy += x * y; } const B = (N * xy - sx * sy) / (N * xx - sx * sx || 1), A = (sy - B * sx) / N, e = P.map(p => Math.abs(p[1] - A - B * p[0])).sort((a, b) => a - b); return e[Math.floor(N * .9)] < Math.max(1.6, H * .07);
    };
    // 컴퍼스로 그린 듯한 원
    const round = (c, k) => { const cw = c.x1 - c.x0, ch = c.y1 - c.y0; if (Math.abs(cw - ch) > cw * .18) return false; const R = (cw + ch) / 4, X = (c.x0 + c.x1) / 2, Y = (c.y0 + c.y1) / 2; let on = 0; for (let y = c.y0; y < c.y1; y++) for (let x = c.x0; x < c.x1; x++) if (lab[y * w + x] === k && Math.abs(Math.hypot((x + .5 - X) * R * 2 / cw, (y + .5 - Y) * R * 2 / ch) - R) < R * .08 + 1.5) on++; return on > c.area * .92 && c.area > R * 4; };
    const figs = [], big = [];
    for (const c of cs) {
      if (!c.ok) continue; const cw = c.x1 - c.x0, ch = c.y1 - c.y0, mx = Math.max(cw, ch);
      if (print.some(l => ch < l.H * 1.7 && inLine(c, l))) { kind[c.id] = 1; continue; }
      if (mx < H * .8) continue;
      if (c.area > cw * ch * .55 && Math.min(cw, ch) > H * .8 && cw < H * 6) { kind[c.id] = 1; continue; } // 속이 찬 표식(답·풀이)
      if (mx < H * 1.2) continue; const [bh, bv] = run(c, c.id);
      const rule = (cw > H * 9 && c.area < cw * H * .3 && ch < cw * .12 && straight(c, c.id, 1)) || (ch > H * 9 && c.area < ch * H * .3 && cw < ch * .12 && straight(c, c.id, 0)), grid = bh > H * 4 && bv > H * 2.5;
      if (rule || grid || bh > H * 9 || bv > H * 9 || (Math.min(cw, ch) > H * 1.2 && (framed(c, c.id) || round(c, c.id)))) { kind[c.id] = 1; if (!rule && bv < H * 25) { figs.push(c); big.push(c); } }
    }
    // 같은 크기로 나란히 반복되는 도형(숫자 카드, 보기 번호 ①②③)
    const mids = cs.filter(c => c.ok && kind[c.id] !== 1 && c.x1 - c.x0 > H * .55 && c.y1 - c.y0 > H * .55 && c.x1 - c.x0 < H * 6).concat(big.filter(c => c.x1 - c.x0 < H * 6)), rows = [];
    for (const c of mids) {
      const cw = c.x1 - c.x0, ch = c.y1 - c.y0; let t = mids.filter(d => Math.abs(d.x1 - d.x0 - cw) < 2 + cw * .1 && Math.abs(d.y1 - d.y0 - ch) < 2 + ch * .1 && Math.abs(d.y1 - c.y1 - slope * (d.x1 - c.x1)) < 2 + H * .16);
      // 옆 단의 같은 도형까지 잇지 않도록 간격이 갑자기 넓어지는 곳에서 끊는다
      t.sort((a, b) => a.x0 - b.x0); if (t.length > 3) { const gp = t.slice(1).map((d, i) => d.x0 - t[i].x1), g = med(gp) * 1.7 + H; let a = t.indexOf(c), b = a; while (a > 0 && gp[a - 1] < g) a--; while (b < gp.length && gp[b] < g) b++; t = t.slice(a, b + 1); }
      if (t.length < (Math.min(cw, ch) > H * 1.25 ? 3 : 4) || rows.some(q => q.has(c))) continue; rows.push(new Set(t)); const B = box(t); for (const d of t) { kind[d.id] = 1; if (!figs.includes(d)) figs.push(d); }
      for (const d of cs) if (d.ok && d.y0 > B.y0 - H * .4 && d.y1 < B.y1 + H * .4 && d.x0 > B.x0 - H && d.x1 < B.x1 + H * 3 && d.y1 - d.y0 < Math.max(H * 1.4, ch * 1.1)) { kind[d.id] = 1; if (d.x1 > B.x1) figs.push(d); }
    }
    // 상자 안의 작은 글자는 인쇄로 둔다. 나머지 중 뚜렷한 것은 손글씨 후보
    for (const c of cs) if (c.ok && !kind[c.id]) {
      const mx = Math.max(c.x1 - c.x0, c.y1 - c.y0), inside = figs.some(f => f.x1 - f.x0 > H * 1.2 && f.y1 - f.y0 > H * 1.2 && c.x0 >= f.x0 && c.x1 <= f.x1 && c.y0 >= f.y0 && c.y1 <= f.y1);
      if (inside) { if (mx < H * 1.1) kind[c.id] = 1; } else if (mx > H * .45) kind[c.id] = 2;
    }
    for (let it = 0; it < 2; it++) { const hs = cs.filter(c => kind[c.id] === 2); for (const c of cs) if (!kind[c.id] && hs.some(d => near(c, d, H * .35))) kind[c.id] = 2; }
    return { w, h, cs, lab, kind, lines: print, figs, H, slope, boxes: questions(print, figs, H, w, h) };
  }
  // 문제 나누기: 단을 나누고, 본문보다 왼쪽으로 나온 줄(문제 번호)이나 넓은 여백에서 끊는다
  function questions(lines, figs, H, w, h) {
    const ls = lines.filter(l => l.k >= 2).sort((a, b) => a.y0 - b.y0), cols = [];
    for (const l of ls.slice().sort((a, b) => (b.x1 - b.x0) - (a.x1 - a.x0))) { const c = cols.find(c => Math.min(c.x1, l.x1) - Math.max(c.x0, l.x0) > Math.min(c.x1 - c.x0, l.x1 - l.x0) * .4); if (c) { c.l.push(l); if (l.x1 - l.x0 < (c.x1 - c.x0) * 1.3) { c.x0 = Math.min(c.x0, l.x0); c.x1 = Math.max(c.x1, l.x1); } } else cols.push({ x0: l.x0, x1: l.x1, l: [l] }); }
    cols.sort((a, b) => a.x0 - b.x0); const out = [];
    for (const c of cols) {
      c.l.sort((a, b) => a.y0 - b.y0); const left = Math.min(...c.l.map(l => l.x0)), bl = []; let cur = null;
      c.l.forEach((l, i) => {
        const p = c.l[i - 1], nx = c.l[i + 1], floor = p ? Math.max(p.y1, ...figs.filter(f => f.y0 > p.y0 && f.y1 < l.y0 && f.x0 < c.x1 && f.x1 > c.x0).map(f => f.y1)) : 0, gap = p ? l.y0 - p.y1 : 1e9, outd = l.x0 < left + H * .8 && ((nx && nx.x0 > l.x0 + H * .6) || (p && p.x0 > l.x0 + H * .6));
        if (!cur || (outd && gap > H * .2) || l.y0 - floor > H * 5 || (cur.l.length === 1 && p.H > l.H * 1.4)) bl.push(cur = { l: [], out: outd }); cur.l.push(l);
      });
      // 바로 아래 문제에 딸린 한 줄짜리 안내문은 합친다
      for (let i = 0; i < bl.length - 1; i++) if (bl[i].l.length === 1 && bl[i].l[0].H < H * 1.25 && bl[i + 1].l[0].y0 - bl[i].l[0].y1 < H * 1.8) { bl[i + 1].l.unshift(...bl[i].l); bl.splice(i--, 1); }
      bl.forEach((b, i) => {
        let x0 = Math.min(...b.l.map(l => l.x0)), y0 = Math.min(...b.l.map(l => l.y0)), x1 = Math.max(...b.l.map(l => l.x1)), y1 = Math.max(...b.l.map(l => l.y1)); const end = bl[i + 1] ? Math.min(...bl[i + 1].l.map(l => l.y0)) : h, near = y1 + H * 14;
        const nc = cols[cols.indexOf(c) + 1], lim = nc ? nc.x0 - H * .5 : w; for (const f of figs.slice().sort((a, b) => a.x0 - b.x0)) if (f.y0 > y0 - H && f.y1 < end && f.y0 < near && f.x1 > c.x0 && f.x0 < Math.max(x1, c.x1) + H * 3.5 && f.x1 < lim && f.y1 - f.y0 < h * .5 && (f.y1 - f.y0 > H * .5 || f.x1 - f.x0 < w * .6)) { x0 = Math.min(x0, f.x0); x1 = Math.max(x1, f.x1); y1 = Math.max(y1, f.y1); }
        if (b.l.length === 1 && y1 - y0 < H * 2.2) return; // 머리말·꼬리말
        const pad = H * .55, B = { x0: clamp(x0 - pad, 0, w), y0: clamp(y0 - pad, 0, h), x1: clamp(x1 + pad, 0, w), y1: clamp(Math.min(y1 + pad, end - H * .1), 0, h) };
        out.push({ x: B.x0 / w, y: B.y0 / h, w: (B.x1 - B.x0) / w, h: (B.y1 - B.y0) / h });
      });
    }
    return out;
  }

  // 글줄 방향: 바로 세우려면 시계 방향으로 몇 도 돌려야 하는지(turn)와, 그 뒤 남는 기울기(tilt, 도)
  function turn90(img) { const { w, h } = img, s = new Uint32Array(img.data.buffer, img.data.byteOffset, w * h), o = new Uint32Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) o[x * h + h - 1 - y] = s[y * w + x]; return { w: h, h: w, data: new Uint8ClampedArray(o.buffer) }; }
  function orient(img, params) {
    const A = analyze(img, params), B = analyze(turn90(img), params), sum = a => a.lines.reduce((t, l) => t + (l.k >= 5 ? l.k : 0), 0), sa = sum(A), sb = sum(B);
    const side = sb > sa * 1.6, a = side ? B : A, n = Math.max(sa, sb); if (n < 12 || (!side && sa < sb * 1.6)) return { turn: 0, tilt: 0, sure: 0 };
    // 위아래: 마침표·쉼표는 줄 아래쪽에 있고, 글줄은 왼쪽이 가지런하다
    let up = 0, down = 0;
    for (const c of a.cs) if (c.ok && c.x1 - c.x0 < a.H * .3 && c.y1 - c.y0 < a.H * .36) for (const l of a.lines) {
      const cx = (c.x0 + c.x1) / 2, cy = (c.y0 + c.y1) / 2, m = l.m * (cx - (l.x0 + l.x1) / 2) + (l.y0 + l.y1) / 2; if (cx < l.x0 || cx > l.x1 + a.H || Math.abs(cy - m) > l.H * .75) continue;
      if (a.cs.some(d => d !== c && d.ok && d.y1 - d.y0 > a.H * .4 && d.x0 < c.x1 && d.x1 > c.x0 && Math.abs((d.y0 + d.y1) / 2 - m) < l.H * .5)) continue; // 위아래에 다른 획이 있으면 글자의 일부
      if (cy > m + l.H * .22) up++; else if (cy < m - l.H * .22) down++;
    }
    const sd = k => { const v = a.lines.filter(l => l.k >= 5).map(l => l[k]), c = med(v); return med(v.map(x => Math.abs(x - c))) / a.H; }, al = a.lines.length > 2 ? clamp((sd('x1') - sd('x0')) * .6, -1.5, 1.5) : 0;
    const v = up - down + al, flip = v < -1.4; return { turn: (side ? 90 : 0) + (flip ? 180 : 0), tilt: Math.atan(a.slope) * 180 / Math.PI, sure: side || flip ? Math.abs(v) : 1, up, down, al };
  }

  /* ---------- 작업 창구 ---------- */
  let full = null, small = null, mid = null;
  function handle(op, a) {
    if (op === 'ping') return 1;
    if (op === 'detect') return detect(a.img);
    if (op === 'open') {
      const q = a.pts.map(([x, y]) => [x * a.img.w, y * a.img.h]);
      full = warp(a.img, q, a.maxSide); small = halve(full, a.previewSide); mid = null;
      return { w: full.w, h: full.h, data: full.data.slice() };
    }
    if (op === 'clean') return clean(a.preview ? small : full, a.params);
    if (op === 'orient' || op === 'analyze') {
      mid = mid || halve(full, 1700); if (op === 'orient') return orient(mid, a.params);
      // 조각마다 덮을 선분 목록(0~1 비율)을 만들어 보낸다: 지우개 획과 같은 방식으로 저장·회전·변형된다
      const r = analyze(mid, a.params), { w, h, lab } = r, f = v => Math.round(v * 1e5) / 1e5;
      const items = r.cs.filter(c => c.ok && (r.kind[c.id] !== 1 || c.y1 - c.y0 < h * .5)).map(c => {
        const p = []; for (let y = c.y0; y < c.y1; y += 2) { let s = -1, e = -1; for (let x = c.x0; x <= c.x1 + 3; x++) { const on = x < c.x1 && (lab[y * w + x] === c.id || (y + 1 < h && lab[(y + 1) * w + x] === c.id)); if (on) { if (s < 0) s = x; e = x; } else if (s >= 0 && x - e > 3) { p.push(f((s + .5) / w), f((y + 1) / h), f((e + .5) / w), f((y + 1) / h)); s = -1; } } }
        return { k: r.kind[c.id], x: c.x0 / w, y: c.y0 / h, w: (c.x1 - c.x0) / w, h: (c.y1 - c.y0) / h, p };
      });
      return { items, th: r.H / h, boxes: r.boxes, pen: 5 / Math.max(w, h) };
    }
    if (op === 'close') { full = small = mid = null; return 1; }
    throw new Error('unknown op ' + op);
  }
  return { handle, detect, warp, halve, clean, squareToQuad, invert3, applyH, isConvex, orderQuad, analyze, orient, turn90 };
}
if (typeof module !== 'undefined') module.exports = engineFactory;
