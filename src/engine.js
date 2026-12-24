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
        const fx = clamp(nx / nw - .5, 0, sw - 1.001), fy = clamp(ny / nw - .5, 0, sh - 1.001);
        nx += ax; ny += ay; nw += aw;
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
    if (!best || best.s < .4) return { pts: [[0, 0], [1, 0], [1, 1], [0, 1]], conf: best ? best.s : 0 };
    // 사진 전체와 거의 같은 사각형이면 종이 끝을 본 것이 아니므로 사용자 확인을 받는다
    if (best.q.every(p => Math.min(p[0], w - 1 - p[0]) < w * .03 && Math.min(p[1], h - 1 - p[1]) < h * .03)) best.s = Math.min(best.s, .5);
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
    // 연필·얼룩: 충분히 진한 핵심에서 몇 픽셀 안쪽만 남긴다
    let keep = null;
    if (p.pencil > 0) {
      const T = 205 - p.pencil * 1.45, R = Math.max(1.5, 4.5 * scale), minA = Math.max(3, Math.round(14 * scale * scale)), specks = [];
      const seed = new Uint8Array(n); for (let i = 0; i < n; i++) seed[i] = L[i] < T ? 1 : 0;
      const st = new Int32Array(n), D = new Float32Array(n).fill(1e6);
      for (let i = 0; i < n; i++) if (seed[i] === 1) {
        let hd = 0, tl = 0, dark = 255; st[tl++] = i; seed[i] = 2;
        while (hd < tl) {
          const a = st[hd++], x = a % w; if (L[a] < dark) dark = L[a];
          for (let yy = -1; yy <= 1; yy++) for (let xx = -1; xx <= 1; xx++) {
            const X = x + xx, j = a + yy * w + xx; if (X < 0 || X >= w || j < 0 || j >= n) continue;
            if (seed[j] === 1) { seed[j] = 2; st[tl++] = j; }
          }
        }
        if (tl >= minA || dark < T * .6) for (let k = 0; k < tl; k++) D[st[k]] = 0;
        else specks.push(st.slice(0, tl));
      }
      const spread = () => {
        for (let y = 0; y < h; y++) for (let x = 0, i = y * w; x < w; x++, i++) {
          let d = D[i]; if (!d) continue;
          if (x && D[i - 1] + 1 < d) d = D[i - 1] + 1;
          if (y) { if (D[i - w] + 1 < d) d = D[i - w] + 1; if (x && D[i - w - 1] + 1.41 < d) d = D[i - w - 1] + 1.41; if (x < w - 1 && D[i - w + 1] + 1.41 < d) d = D[i - w + 1] + 1.41; }
          D[i] = d;
        }
        for (let y = h - 1; y >= 0; y--) for (let x = w - 1, i = y * w + x; x >= 0; x--, i--) {
          let d = D[i]; if (!d) continue;
          if (x < w - 1 && D[i + 1] + 1 < d) d = D[i + 1] + 1;
          if (y < h - 1) { if (D[i + w] + 1 < d) d = D[i + w] + 1; if (x && D[i + w - 1] + 1.41 < d) d = D[i + w - 1] + 1.41; if (x < w - 1 && D[i + w + 1] + 1.41 < d) d = D[i + w + 1] + 1.41; }
          D[i] = d;
        }
      };
      spread();
      // 소수점·마침표 보호: 작은 점이라도 진한 글자 바로 곁에 있으면 남긴다
      const near = specks.filter(c => D[c[0]] < 26 * scale);
      if (near.length) { for (const c of near) for (const i of c) D[i] = 0; spread(); }
      keep = D; keep.R = R;
    }
    // 톤 곡선과 출력
    const wp = p.mode === 'bw' ? 205 - p.white * .35 : 252 - p.white * .55, bp = p.mode === 'bw' ? wp - 55 : 45, lut = new Uint8ClampedArray(256);
    for (let i = 0; i < 256; i++) lut[i] = (i - bp) * 255 / (wp - bp);
    const out = nr, KR = keep ? keep.R : 0;
    for (let i = 0, q = 0; i < n; i++, q += 4) {
      let v = lut[L[i]];
      if (keep && keep[i] > KR) v = 255;
      if (p.mode === 'color' && !mask[i] && v < 255) {
        const k = L[i] ? v / L[i] : 0; out[q] = nr[q] * k; out[q + 1] = nr[q + 1] * k; out[q + 2] = nr[q + 2] * k;
      } else out[q] = out[q + 1] = out[q + 2] = v;
      out[q + 3] = 255;
    }
    return { w, h, data: out };
  }

  /* ---------- 작업 창구 ---------- */
  let full = null, small = null;
  function handle(op, a) {
    if (op === 'ping') return 1;
    if (op === 'detect') return detect(a.img);
    if (op === 'open') {
      const q = a.pts.map(([x, y]) => [x * a.img.w, y * a.img.h]);
      full = warp(a.img, q, a.maxSide); small = halve(full, a.previewSide);
      return { w: full.w, h: full.h, data: full.data.slice() };
    }
    if (op === 'clean') return clean(a.preview ? small : full, a.params);
    if (op === 'close') { full = small = null; return 1; }
    throw new Error('unknown op ' + op);
  }
  return { handle, detect, warp, halve, clean, squareToQuad, invert3, applyH, isConvex, orderQuad };
}
if (typeof module !== 'undefined') module.exports = engineFactory;
