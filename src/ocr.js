/* 글자 인식(OCR). 엔진(Tesseract, WebAssembly)과 한국어·영어 데이터는 이 문서 안에 들어 있고,
   처음 쓸 때만 풀어서 Worker에 넘긴다. 네트워크를 쓰지 않으며 사진과 글자는 기기 밖으로 나가지 않는다. */
const Ocr = (() => {
  const LANGS = ['kor', 'eng'];
  let worker = null, ready = null, seq = 0; const wait = new Map();
  const part = async id => { // 문서 안의 base64(gzip) 데이터를 풀어 낸다
    const el = document.getElementById('ocr-' + id); if (!el) throw Object.assign(new Error('none'), { code: 'none' });
    const bin = atob(el.textContent), u = new Uint8Array(bin.length); for (let i = 0; i < u.length; i++) u[i] = bin.charCodeAt(i);
    return new Uint8Array(await new Response(new Blob([u]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
  };
  // SIMD를 지원하면 더 빠른 판을 쓴다
  const simd = () => { try { return WebAssembly.validate(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11])); } catch (e) { return false; } };
  const DRIVER = `
let M, api, kor;
onmessage = async e => { const d = e.data; try {
  if (d.init) { M = await TesseractCore({ wasmBinary: d.wasm }); for (const [n, u] of d.langs) M.FS.writeFile(n + '.traineddata', u); api = new M.TessBaseAPI(); if (api.Init(null, d.langs.map(l => l[0]).join('+'), 1)) throw new Error('init'); api.SetVariable('preserve_interword_spaces', '1'); api.SetPageSegMode(6);
    kor = new M.TessBaseAPI(); if (kor.Init(null, d.langs[0][0], 1)) throw new Error('init'); kor.SetVariable('preserve_interword_spaces', '1'); kor.SetPageSegMode(6); postMessage({ id: d.id, ok: 1 }); }
  else { const p = M._malloc(d.g.length); M.HEAPU8.set(d.g, p); const out = [];
    for (const t of [api, kor]) { t.SetImage(p, d.w, d.h, 1, d.w); t.SetSourceResolution(200); t.Recognize(null); const l = [], ri = t.GetIterator();
      if (ri) { ri.Begin(); do { const s = ri.GetUTF8Text(M.RIL_TEXTLINE); if (s && s.trim()) { const b = ri.getBoundingBox(M.RIL_TEXTLINE); l.push({ t: s.trim(), c: ri.Confidence(M.RIL_TEXTLINE), y0: b.y0, y1: b.y1 }); } } while (ri.Next(M.RIL_TEXTLINE)); }
      out.push(l); }
    M._free(p); postMessage({ id: d.id, mixed: out[0], only: out[1] }); }
} catch (x) { postMessage({ id: d.id, err: String(x && x.message || x) }); } };`;
  const call = (msg, tr) => new Promise((ok, no) => { const id = ++seq; wait.set(id, [ok, no]); worker.postMessage({ ...msg, id }, tr || []); });
  function open() {
    if (ready) return ready;
    return ready = (async () => {
      if (typeof WebAssembly !== 'object' || typeof DecompressionStream !== 'function') throw Object.assign(new Error('unsupported'), { code: 'unsupported' });
      const v = simd() ? 'simd' : 'plain', [js, wasm, ...data] = await Promise.all([part('js-' + v), part('wasm-' + v), ...LANGS.map(part)]);
      const url = URL.createObjectURL(new Blob([js, '\n', DRIVER], { type: 'text/javascript' })); worker = new Worker(url); URL.revokeObjectURL(url);
      worker.onmessage = e => { const w = wait.get(e.data.id); if (!w) return; wait.delete(e.data.id); e.data.err ? w[1](new Error(e.data.err)) : w[0](e.data); };
      worker.onerror = e => { for (const w of wait.values()) w[1](new Error(e.message || 'worker')); wait.clear(); };
      await call({ init: 1, wasm, langs: LANGS.map((l, i) => [l, data[i]]) }, [wasm.buffer, ...data.map(d => d.buffer)]);
    })().catch(e => { close(); throw e; });
  }
  // 엔진과 언어 데이터를 메모리에서 내린다
  function close() { if (worker) worker.terminate(); worker = null; ready = null; for (const w of wait.values()) w[1](new Error('closed')); wait.clear(); }
  /* 인식 결과 다듬기. 시험지에서 자주 틀리는 것만 고친다 */
  /* 두 번 읽어 합친다. 한국어+영어로 읽으면 영문·숫자는 맞지만 영문 바로 뒤의 한글을 영문으로 읽는 일이 있고("cm인" → "cml"),
     한국어만으로 읽으면 한글은 맞지만 영문이 틀린다. 줄과 낱말 수가 같을 때만, 한글이 없는 낱말을 한국어 쪽 한글로 바꾼다 */
  const UNIT = /^(cm|mm|km|kg|mL|m|g|L)(?![a-z])/;
  const word = (w, o) => { const tail = (o.match(/[가-힣]+[.,?!]?$/) || [''])[0]; if (/[가-힣]/.test(w) || !tail || !/[A-Za-z]/.test(w)) return w; const u = w.match(UNIT);
    if (tail.length === o.length) return u ? u[1] + o : w.length <= o.length + 2 ? o : w; // 낱말 전체가 한글
    return u && tail.length <= 2 ? u[1] + tail : w; }; // 단위 뒤의 조사
  // mixed, only: [{t 글자, c 신뢰도(0~100), y0, y1}] 줄 목록. 같은 높이의 줄끼리 짝짓는다
  function merge(mixed, only) {
    const out = [];
    for (const a of mixed) {
      let b = null, best = 0; for (const o of only) { const v = Math.min(a.y1, o.y1) - Math.max(a.y0, o.y0); if (v > best) { best = v; b = o; } } if (b && best < (a.y1 - a.y0) * .5) b = null;
      let t = a.t, c = a.c;
      if (b) { const x = a.t.split(/\s+/), y = b.t.split(/\s+/); if (x.length === y.length) { let k = 0; t = a.t.replace(/\S+/g, w => word(w, y[k++])); } else if (b.c > a.c + 5) { t = b.t; c = b.c; } }
      // 신뢰도가 낮은 줄은 그림이나 낙서를 글자로 읽은 것이다
      const n = (t.match(/[가-힣A-Za-z0-9]/g) || []).length; if (c < 45 || c < 68 && n < 4) continue; out.push(t);
    }
    return out.join('\n');
  }
  const CIRC = '①②③④⑤⑥⑦⑧⑨⑩';
  function tidy(t) {
    let lines = t.replace(/\r/g, '').split('\n').map(s => s.replace(/[ \t]{2,}/g, '  ').trim());
    // 글자가 거의 없는 줄(그림·선을 잘못 읽은 것)은 버린다
    lines = lines.filter(s => !s || (s.match(/[가-힣A-Za-z0-9]/g) || []).length >= 2 && (s.match(/[가-힣A-Za-z0-9]/g) || []).length / s.replace(/\s/g, '').length > .45);
    // 보기 번호 ①②③…: 엔진이 모르는 글자라 ® @ © 로 읽힌다. 세 개 이상 이어질 때만 차례대로 바꾼다
    const mark = /(^|\s)(?:[®@©]{1,2}\)?|\([<>*®@©]\))(?=\s?\S)/g, total = lines.reduce((n, s) => n + (s.match(mark) || []).length, 0);
    if (total >= 3 && total <= 10) { let k = 0; lines = lines.map(s => s.replace(mark, (m, a) => `${a}${CIRC[k++]} `).replace(/([①-⑩]) {2,}/g, '$1 ')); }
    // "5 cm인"의 '인'이 l ! | 로 읽히는 경우
    lines = lines.map(s => s.replace(/(\d ?(?:cm|mm|km|m|kg|g|mL|L))(?:[el]?[!|?]{1,2}|l)(?= [가-힣]|$)/g, '$1인'));
    return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
  }
  /* 이미지(캔버스로 그릴 수 있는 것)를 읽어 글자를 돌려준다. th: 인쇄 글자 높이(px, 모르면 0) */
  async function read(im, w, h, th) {
    await open();
    // 글자 높이가 22px쯤일 때 가장 잘 읽는다. 둘레에 흰 여백을 둔다
    const k = Math.min(2, Math.max(.35, th > 4 ? 22 / th : 1), 3000 / Math.max(w, h)), pad = 16, cw = Math.round(w * k) + pad * 2, ch = Math.round(h * k) + pad * 2;
    const c = document.createElement('canvas'); c.width = cw; c.height = ch; const x = c.getContext('2d', { willReadFrequently: true }); x.fillStyle = '#fff'; x.fillRect(0, 0, cw, ch); x.imageSmoothingQuality = 'high'; x.drawImage(im, pad, pad, cw - pad * 2, ch - pad * 2);
    const d = x.getImageData(0, 0, cw, ch).data, g = new Uint8Array(cw * ch); for (let i = 0, j = 0; i < g.length; i++, j += 4) g[i] = (d[j] * 77 + d[j + 1] * 150 + d[j + 2] * 29) >> 8; c.width = c.height = 0;
    const r = await call({ g, w: cw, h: ch }, [g.buffer]); return tidy(merge(r.mixed, r.only));
  }
  return { open, close, read, tidy, merge, get loaded() { return !!worker; } };
})();
