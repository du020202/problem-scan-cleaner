/* 무압축 ZIP 읽기·쓰기와 백업 파일 검사. 화면과 저장소는 app.js 가 맡는다.
   PNG·JPG는 이미 압축돼 있어 다시 압축하지 않는다. 파일은 하나씩만 메모리에 올린다. */
const Zip = (() => {
  const T = new Uint32Array(256); for (let i = 0; i < 256; i++) { let c = i; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ c >>> 1 : c >>> 1; T[i] = c; }
  const crc = u => { let c = -1; for (let i = 0; i < u.length; i++) c = T[(c ^ u[i]) & 255] ^ c >>> 8; return ~c >>> 0; };
  const fail = code => Object.assign(new Error(code), { code });
  function writer() {
    const parts = [], dir = [], d = new Date(), time = d.getHours() << 11 | d.getMinutes() << 5 | d.getSeconds() >> 1, day = d.getFullYear() - 1980 << 9 | d.getMonth() + 1 << 5 | d.getDate(); let off = 0, ds = 0, n = 0;
    return {
      get size() { return off; },
      async add(name, blob) {
        const u = new Uint8Array(await blob.arrayBuffer()), nm = new TextEncoder().encode(name), c = crc(u);
        if (off + u.length + ds > 0xfff00000 || n >= 65000) throw fail('big'); // ZIP64는 쓰지 않는다
        const head = central => { const b = new DataView(new ArrayBuffer(central ? 46 : 30)); b.setUint32(0, central ? 0x02014b50 : 0x04034b50, true); let o = 4; if (central) { b.setUint16(o, 20, true); o += 2; } for (const v of [20, 0x800, 0, time, day]) { b.setUint16(o, v, true); o += 2; } for (const v of [c, u.length, u.length]) { b.setUint32(o, v, true); o += 4; } b.setUint16(o, nm.length, true); if (central) b.setUint32(42, off, true); return b.buffer; };
        parts.push(head(false), nm, blob); dir.push(head(true), nm); off += 30 + nm.length + u.length; ds += 46 + nm.length; n++;
      },
      end(type = 'application/zip') { const e = new DataView(new ArrayBuffer(22)); e.setUint32(0, 0x06054b50, true); e.setUint16(8, n, true); e.setUint16(10, n, true); e.setUint32(12, ds, true); e.setUint32(16, off, true); return new Blob([...parts, ...dir, e.buffer], { type }); }
    };
  }
  // 파일 끝의 목록만 읽는다. 돌려주는 값: Map(이름 → {off, size, crc})
  async function read(file) {
    if (file.size < 22) throw fail('damaged');
    const tail = new Uint8Array(await file.slice(Math.max(0, file.size - 66000)).arrayBuffer()), v = new DataView(tail.buffer); let p = -1;
    for (let i = tail.length - 22; i >= 0; i--) if (v.getUint32(i, true) === 0x06054b50) { p = i; break; }
    if (p < 0) throw fail('damaged');
    const n = v.getUint16(p + 10, true), size = v.getUint32(p + 12, true), start = v.getUint32(p + 16, true); if (start + size > file.size || n > 65535) throw fail('damaged');
    const d = new DataView(await file.slice(start, start + size).arrayBuffer()), dec = new TextDecoder('utf-8', { fatal: false }), out = new Map(); let o = 0;
    for (let i = 0; i < n; i++) {
      if (o + 46 > d.byteLength || d.getUint32(o, true) !== 0x02014b50) throw fail('damaged');
      const method = d.getUint16(o + 10, true), c = d.getUint32(o + 16, true), cs = d.getUint32(o + 20, true), us = d.getUint32(o + 24, true), nl = d.getUint16(o + 28, true), el = d.getUint16(o + 30, true), cl = d.getUint16(o + 32, true), at = d.getUint32(o + 42, true);
      if (o + 46 + nl > d.byteLength) throw fail('damaged'); const name = dec.decode(new Uint8Array(d.buffer, o + 46, nl));
      if (method !== 0 || cs !== us) throw fail('format'); if (at + 30 + us > file.size) throw fail('damaged'); out.set(name, { off: at, size: us, crc: c }); o += 46 + nl + el + cl;
    }
    return out;
  }
  // 한 파일의 내용을 읽고 손상 여부(CRC)를 확인한다
  async function get(file, ent) {
    const h = new DataView(await file.slice(ent.off, ent.off + 30).arrayBuffer()); if (h.byteLength < 30 || h.getUint32(0, true) !== 0x04034b50) throw fail('damaged');
    const at = ent.off + 30 + h.getUint16(26, true) + h.getUint16(28, true), u = new Uint8Array(await file.slice(at, at + ent.size).arrayBuffer());
    if (u.length !== ent.size || crc(u) !== ent.crc) throw fail('damaged'); return u;
  }
  return { writer, read, get, crc };
})();

const Backup = (() => {
  const APP = 'problem-scan-cleaner', FORMAT = 1, fail = code => Object.assign(new Error(code), { code });
  const isObj = v => v && typeof v === 'object' && !Array.isArray(v);
  const str = (v, max, def = '') => typeof v === 'string' ? v.replace(/[\x00-\x1f\x7f]/g, ' ').slice(0, max) : def;
  const num = (v, a, b, def) => typeof v === 'number' && isFinite(v) ? Math.min(b, Math.max(a, v)) : def;
  const int = (v, a, b, def) => Math.round(num(v, a, b, def));
  const id = v => { if (typeof v !== 'string' || !/^[A-Za-z0-9_-]{4,48}$/.test(v)) throw fail('format'); return v; };
  const pic = v => typeof v === 'string' && v.length < 600000 && /^data:image\/(jpeg|png);base64,[A-Za-z0-9+/]+=*$/.test(v) ? v : '';
  const list = (v, max) => { if (!Array.isArray(v) || v.length > max) throw fail('format'); return v; };
  const filter = v => isObj(v) ? { mode: ['gray', 'color', 'bw'].includes(v.mode) ? v.mode : 'gray', white: int(v.white, 0, 100, 55), red: int(v.red, 0, 100, 60), blue: int(v.blue, 0, 100, 60), pencil: int(v.pencil, 0, 100, 0) } : undefined;
  const nums = (v, max, a, b) => { if (!Array.isArray(v) || v.length > max) throw fail('format'); return v.map(x => { if (typeof x !== 'number' || !isFinite(x)) throw fail('format'); return Math.min(b, Math.max(a, x)); }); };
  // 화이트리스트에 있는 값만, 정해진 타입과 범위로 옮겨 담는다. 모르는 값은 버린다
  function check(m) {
    if (!isObj(m) || m.app !== APP || !Number.isInteger(m.format) || m.format < 1) throw fail('format'); if (m.format > FORMAT) throw fail('newer');
    const folders = list(m.folders, 5000).map(f => { if (!isObj(f)) throw fail('format'); const o = { id: id(f.id), name: str(f.name, 40).trim() || '이름 없는 폴더', created: num(f.created, 0, 9e15, Date.now()), updated: num(f.updated, 0, 9e15, Date.now()), cover: pic(f.cover) }; if (f.auto === true) o.auto = true; const fl = filter(f.filter); if (fl) o.filter = fl; return o; });
    const fset = new Set(folders.map(f => f.id)); if (fset.size !== folders.length) throw fail('format');
    const photos = list(m.photos, 20000).map(p => {
      if (!isObj(p) || !fset.has(p.folderId)) throw fail('format'); const pts = list(p.pts, 4); if (pts.length !== 4) throw fail('format');
      const o = { id: id(p.id), folderId: p.folderId, name: str(p.name, 40) || '사진', order: num(p.order, -1e9, 1e9, 0), w: int(p.w, 1, 20000, 1), h: int(p.h, 1, 20000, 1), rot: [0, 90, 180, 270].includes(p.rot) ? p.rot : 0, pts: pts.map(a => { const q = nums(a, 2, -1, 2); if (q.length !== 2) throw fail('format'); return q; }), conf: num(p.conf, 0, 1, 1), whole: p.whole === true, filter: filter(p.filter) || filter({}),
        strokes: list(p.strokes, 5000).map(s => { if (!isObj(s)) throw fail('format'); const k = { p: nums(s.p, 400000, -1, 2) }; if (k.p.length < 2 || k.p.length % 2) throw fail('format'); if (s.t !== undefined) { if (typeof s.t !== 'string' || k.p.length !== 4) throw fail('format'); k.t = s.t.replace(/[\x00-\x09\x0b-\x1f\x7f]/g, '').slice(0, 500); return k; } if (s.q) { if (k.p.length !== 8) throw fail('format'); k.q = 1; return k; } k.w = num(s.w, 0, 1, .01); if (s.c) { if (k.p.length % 4) throw fail('format'); k.c = 1; } if (s.r) k.r = 1; return k; }),
        boxes: list(p.boxes, 500).map(b => { if (!isObj(b)) throw fail('format'); return { id: id(b.id), x: num(b.x, 0, 1, 0), y: num(b.y, 0, 1, 0), w: num(b.w, 0, 1, 1), h: num(b.h, 0, 1, 1) }; }),
        rev: int(p.rev, 0, 1e9, 1), cutsRev: int(p.cutsRev, 0, 1e9, 1), edited: p.edited === true, ok: p.ok === true, thumb: pic(p.thumb) };
      if (isObj(p.ori)) { o.ori = { turn: [0, 90, 180, 270].includes(p.ori.turn) ? p.ori.turn : 0, tilt: num(p.ori.tilt, -20, 20, 0) }; if (p.ori.done) o.ori.done = 1; } if (p.auto) o.auto = 1; if (typeof p.th === 'number') o.th = num(p.th, 0, 1, 0); return o;
    });
    const pmap = new Map(photos.map(p => [p.id, p])); if (pmap.size !== photos.length) throw fail('format');
    const cuts = list(m.cuts, 100000).map(c => { if (!isObj(c) || !fset.has(c.folderId)) throw fail('format'); const o = { id: id(c.id), folderId: c.folderId, photoId: typeof c.photoId === 'string' && pmap.has(c.photoId) ? c.photoId : null, order: num(c.order, -1e9, 1e9, 0), num: int(c.num, 0, 1e9, 0), name: str(c.name, 40) || '문제', w: int(c.w, 1, 20000, 1), h: int(c.h, 1, 20000, 1), thumb: pic(c.thumb) }; if (typeof c.th === 'number') o.th = num(c.th, 0, 20000, 0); if (typeof c.text === 'string') o.text = c.text.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, '').slice(0, 20000); return o; });
    if (new Set(cuts.map(c => c.id)).size !== cuts.length) throw fail('format');
    return { folders, photos, cuts, created: str(m.created, 40) };
  }
  // 이미지인지 서명으로 확인한다. 파일 이름이나 적힌 타입은 믿지 않는다
  const kind = u => u[0] === 0xff && u[1] === 0xd8 && u[2] === 0xff ? 'image/jpeg' : u[0] === 0x89 && u[1] === 0x50 && u[2] === 0x4e && u[3] === 0x47 ? 'image/png' : null;
  const keys = d => [...d.photos.map(p => 'p' + p.id), ...d.cuts.flatMap(c => ['c' + c.id, 'o' + c.id])];
  // 백업 파일을 열어 목록과 내용 설명을 검사한다. 이미지는 아직 읽지 않는다
  async function open(file) {
    const ents = await Zip.read(file), me = ents.get('manifest.json'); if (!me) throw fail('format'); if (me.size > 3e8) throw fail('big');
    let m; try { m = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(await Zip.get(file, me))); } catch (e) { throw fail(e.code || 'damaged'); }
    const data = check(m); let bytes = 0; for (const k of keys(data)) { const e = ents.get('blobs/' + k); if (!e || !e.size) throw fail('damaged'); bytes += e.size; }
    return { data, ents, bytes, file };
  }
  // 모든 id를 새로 만들되 폴더·사진·박스·컷·이미지의 연결을 그대로 옮긴다. used: 이미 있는 폴더 이름
  function remap(data, uid, used) {
    const F = new Map(), P = new Map(), B = new Map(), blobs = [], names = new Set(used);
    const folders = data.folders.map(f => { const n = { ...f, id: uid() }; F.set(f.id, n.id); let name = f.name; for (let i = 2; names.has(name); i++) name = `${f.name.slice(0, 34)} (${i})`; names.add(name); n.name = name; return n; });
    const photos = data.photos.map(p => { const n = { ...p, id: uid(), folderId: F.get(p.folderId) }; P.set(p.id, n.id); n.boxes = p.boxes.map(b => { const k = uid(); B.set(p.id + '/' + b.id, k); return { ...b, id: k }; }); blobs.push(['p' + p.id, 'p' + n.id]); return n; });
    const cuts = data.cuts.map(c => { const b = c.photoId && c.id[0] === 'c' && B.get(c.photoId + '/' + c.id.slice(1)), n = { ...c, id: b ? 'c' + b : uid(), folderId: F.get(c.folderId), photoId: c.photoId ? P.get(c.photoId) : null }; blobs.push(['c' + c.id, 'c' + n.id], ['o' + c.id, 'o' + n.id]); return n; });
    return { folders, photos, cuts, blobs };
  }
  const stamp = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  return { APP, FORMAT, check, open, remap, kind, keys, name: d => `문제스캔_백업_${stamp(d)}.zip` };
})();
