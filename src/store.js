/* 기기 안 저장소. IndexedDB를 쓰고, 막혀 있으면(시크릿 모드·격리 iframe) 메모리로 동작한다.
   사진 바이트는 blobs 에 따로 두어 편집값만 바뀔 때 큰 파일을 다시 쓰지 않는다. */
const Store = (() => {
  const NAMES = ['folders', 'photos', 'cuts', 'blobs'];
  let db = null, mem = null;
  const wait = q => new Promise((ok, no) => { q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error); });
  async function open() {
    try {
      db = await new Promise((ok, no) => {
        const q = indexedDB.open('problem-scan-cleaner', 1), t = setTimeout(() => no(new Error('timeout')), 4000);
        q.onupgradeneeded = () => {
          const d = q.result; for (const n of NAMES) d.createObjectStore(n, { keyPath: 'id' });
          q.transaction.objectStore('photos').createIndex('folderId', 'folderId'); q.transaction.objectStore('cuts').createIndex('folderId', 'folderId');
        };
        q.onsuccess = () => { clearTimeout(t); ok(q.result); }; q.onerror = () => { clearTimeout(t); no(q.error); };
      });
      db.onversionchange = () => db.close();
      if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
    } catch (e) { db = null; mem = {}; for (const n of NAMES) mem[n] = new Map(); }
  }
  // ops: ['put', 저장소, 값] 또는 ['del', 저장소, id]. 한 묶음은 모두 성공하거나 모두 취소된다
  function write(ops) {
    if (!ops.length) return Promise.resolve();
    if (mem) { for (const [k, s, v] of ops) k === 'put' ? mem[s].set(v.id, structuredClone(v)) : mem[s].delete(v); return Promise.resolve(); }
    return new Promise((ok, no) => {
      const t = db.transaction([...new Set(ops.map(o => o[1]))], 'readwrite');
      t.oncomplete = () => ok(); t.onabort = () => no(t.error || new Error('abort')); t.onerror = () => {};
      try { for (const [k, s, v] of ops) k === 'put' ? t.objectStore(s).put(v) : t.objectStore(s).delete(v); } catch (e) { no(e); try { t.abort(); } catch (_) {} }
    });
  }
  const st = n => db.transaction(n).objectStore(n);
  return {
    open, write, get temporary() { return !!mem; },
    get: async (n, id) => mem ? structuredClone(mem[n].get(id)) : wait(st(n).get(id)),
    all: async n => mem ? [...mem[n].values()].map(v => structuredClone(v)) : wait(st(n).getAll()),
    inFolder: async (n, f) => mem ? [...mem[n].values()].filter(v => v.folderId === f).map(v => structuredClone(v)) : wait(st(n).index('folderId').getAll(f)),
    count: async (n, f) => mem ? [...mem[n].values()].filter(v => v.folderId === f).length : wait(st(n).index('folderId').count(f)),
    async blob(id) { const r = mem ? mem.blobs.get(id) : await wait(st('blobs').get(id)); return r ? new Blob([r.buf], { type: r.type }) : null; },
    // Safari는 IndexedDB에 넣은 Blob을 못 읽는 경우가 있어 ArrayBuffer로 저장한다
    async blobOp(id, blob) { return ['put', 'blobs', { id, type: blob.type, buf: await blob.arrayBuffer() }]; },
    async clear() {
      if (mem) { for (const n of NAMES) mem[n].clear(); return; }
      return new Promise((ok, no) => { const t = db.transaction(NAMES, 'readwrite'); for (const n of NAMES) t.objectStore(n).clear(); t.oncomplete = () => ok(); t.onabort = () => no(t.error); });
    }
  };
})();
