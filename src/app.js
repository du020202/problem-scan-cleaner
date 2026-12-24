(() => {
'use strict';
const $ = (s, r = document) => r.querySelector(s), app = $('#app');
const esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const LOW = navigator.deviceMemory && navigator.deviceMemory <= 3, MAX = LOW ? 2400 : 3000, PREVIEW = 1300;
const FILTER = { mode: 'gray', white: 55, red: 60, blue: 60, pencil: 0 };
const G = engineFactory();
const P = {
  back: 'M15 5l-7 7 7 7', next: 'M9 5l7 7-7 7', plus: 'M12 5v14M5 12h14', minus: 'M5 12h14', dots: 'M12 5v.01M12 12v.01M12 19v.01', x: 'M6 6l12 12M18 6L6 18',
  lock: 'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 017 0v3', sun: 'M12 8a4 4 0 100 8 4 4 0 000-8zM12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.4 1.4M17.6 17.6L19 19M5 19l1.4-1.4M17.6 6.4L19 5', moon: 'M20 14.5A8.5 8.5 0 019.500 4 8.500 8.500 0 1020 14.500z',
  image: 'M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M15.500 9v.01', camera: 'M4 8h4l1.500-3h5L16 8h4v11H4zM12 10a3.500 3.500 0 100 7 3.500 3.500 0 000-7z', folder: 'M3 6h7l2 2.500h9V19H3z',
  fit: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5', undo: 'M8 5L4 9l4 4M4 9h10a5.500 5.500 0 010 11h-3', redo: 'M16 5l4 4-4 4M20 9H10a5.500 5.500 0 000 11h3', rot: 'M19 5v5h-5M19 10a8 8 0 10.500 5', wand: 'M5 19L15 9M17 3v4M15 5h4M20 11v3M18.500 12.500h3M9 4v2M8 5h2',
  crop: 'M7 2v15h15M2 7h15v15', trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13', down: 'M12 4v11M7 11l5 5 5-5M5 20h14', check: 'M5 12.500l4.500 4.500L19 7.500', merge: 'M5 3v5h14V3M5 21v-5h14v5M12 10v4M10 12h4', split: 'M5 4v5h14V4M5 20v-5h14v5M3 12h18', print: 'M7 9V3h10v6M7 18H4V9h16v9h-3M7 14h10v7H7z', file: 'M6 3h8l4 4v14H6zM14 3v4h4M9 13h6M9 17h6', adj: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 4.500v5M9 14.500v5', erase: 'M9 19l-5-5L14 4l6 6-9 9zM9 9l6 6M11 19h9', fplus: 'M3 6h7l2 2.500h9V19H3zM12 11.500v5M9.500 14h5', zip: 'M5 4h14v16H5zM12 4v2M12 8v2M12 12v2M10 15h4v3h-4z'
};
const ic = n => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="${P[n]}"/></svg>`;
const mkCanvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const free = c => { if (c) c.width = c.height = 0; };
const toBlob = (c, type, q) => new Promise((ok, no) => c.toBlob(b => b ? ok(b) : no(new Error('encode')), type, q));
const pixels = c => ({ w: c.width, h: c.height, data: c.getContext('2d').getImageData(0, 0, c.width, c.height).data });
function putPixels(c, im) { if (c.width !== im.w || c.height !== im.h) { c.width = im.w; c.height = im.h; } c.getContext('2d').putImageData(new ImageData(im.data, im.w, im.h), 0, 0); return c; }

/* ---------- 엔진 호출: Worker가 막힌 환경이면 메인 스레드에서 같은 코드를 실행 ---------- */
const Eng = (() => {
  let w = null, ready = null, seq = 0; const jobs = new Map();
  const start = () => ready = ready || new Promise(ok => {
    const fall = () => { if (w) { try { w.terminate(); } catch (_) {} } w = null; for (const j of jobs.values()) j.no(new Error('worker')); jobs.clear(); ok(); };
    try {
      const u = URL.createObjectURL(new Blob([`const E=(${engineFactory})();onmessage=e=>{const{id,op,a}=e.data;try{const r=E.handle(op,a);postMessage({id,r},r&&r.data?[r.data.buffer]:[])}catch(x){postMessage({id,x:String(x)})}}`], { type: 'text/javascript' }));
      w = new Worker(u); const t = setTimeout(fall, 2500);
      w.onerror = () => { clearTimeout(t); fall(); };
      w.onmessage = e => { const { id, r, x } = e.data; if (id === 0) { clearTimeout(t); ok(); return; } const j = jobs.get(id); jobs.delete(id); if (j) x ? j.no(new Error(x)) : j.ok(r); };
      w.postMessage({ id: 0, op: 'ping' });
    } catch (e) { fall(); }
  });
  return { async call(op, a) {
    await start();
    if (!w) { await new Promise(r => setTimeout(r, 16)); return G.handle(op, a); }
    return new Promise((ok, no) => { const id = ++seq; jobs.set(id, { ok, no }); w.postMessage({ id, op, a }, a && a.img ? [a.img.data.buffer] : []); });
  }, get worker() { return !!w; } };
})();

/* ---------- 알림·모달 (alert/confirm/prompt 미사용) ---------- */
let toastT, toastMsg = '';
function toast(text) { toastMsg = text; clearTimeout(toastT); toastT = setTimeout(() => { toastMsg = ''; showToast(); }, 3200); showToast(); }
function showToast() { const t = $('#toast'); if (t) { t.textContent = toastMsg; t.classList.toggle('on', !!toastMsg); } }
let modal = null;
// acts: [글자, 값, 클래스]. 입력칸이 있으면 {v, text}를, 없으면 값을 돌려준다. 닫으면 null
function ask({ title, text = '', html = '', input, acts = [['확인', true, 'p']], vertical, locked, onOpen }) {
  if (modal) modal.close(null);
  return new Promise(done => {
    const last = document.activeElement, d = document.createElement('div'); d.className = 'dim';
    d.innerHTML = `<div class="modal" role="dialog" aria-modal="true" aria-label="${esc(title)}" tabindex="-1"><h2>${esc(title)}</h2>${text ? `<p>${esc(text)}</p>` : ''}${html}${input !== undefined ? `<input type="text" maxlength="40" value="${esc(input)}" aria-label="${esc(title)}">` : ''}<div class="acts ${vertical ? 'v' : ''}">${acts.map((a, i) => `<button class="btn ${a[2] || ''}" data-i="${i}">${esc(a[0])}</button>`).join('')}</div></div>`;
    const box = $('input[type=text]', d);
    const close = v => { if (modal !== me) return; modal = null; d.remove(); app.inert = false; if (last && last.isConnected) last.focus({ preventScroll: true }); done(v); };
    const pick = v => close(v !== null && box ? { v, text: box.value.trim() } : v);
    const me = modal = { close, el: d, locked };
    d.onclick = e => { const b = e.target.closest('[data-i]'); if (b) pick(acts[b.dataset.i][1]); else if (e.target === d && !locked) close(null); };
    d.onkeydown = e => { if (e.key === 'Escape' && !locked) close(null); if (e.key === 'Enter' && box && e.target === box && !e.isComposing) { e.preventDefault(); pick(acts.find(a => a[2] === 'p')[1]); } };
    $('#layer').append(d); app.inert = true; if (box) { box.focus(); box.select(); } else $('.modal', d).focus();
    if (onOpen) onOpen(d);
  });
}
const sure = (title, text, go) => ask({ title, text, acts: [['취소', null], [go, true, 'd']] });
const info = (title, text) => ask({ title, text });
function progress(title) {
  let stop = false;
  ask({ title, locked: true, html: '<p class="n"></p><div class="prog"><i></i></div>', acts: [['취소', 'stop']] }).then(v => { if (v === 'stop') stop = true; });
  const me = modal;
  return { get stopped() { return stop; }, set(i, n, unit = '장') { $('.n', me.el).textContent = `${n}${unit} 중 ${Math.min(n, i + 1)}${unit}째`; $('.prog i', me.el).style.width = i / n * 100 + '%'; }, end() { me.close(null); } };
}
function saveFailed(e) {
  console.error(e); setSaved('저장 실패');
  const full = /quota/i.test(e && (e.name + e.message) || '');
  return info(full ? '저장 공간이 부족해요' : '저장하지 못했어요', full ? '이 기기의 브라우저 저장 공간이 가득 찼습니다. 이미 저장된 내용은 그대로 있어요.\n필요 없는 폴더나 사진을 지운 뒤 다시 시도해 주세요.' : '방금 바꾼 내용이 저장되지 않았을 수 있어요. 다시 시도해 주세요.');
}
const setSaved = t => { const e = $('.saved'); if (e) e.textContent = t; };

/* ---------- 테마 ---------- */
const pref = (k, v) => { try { return v === undefined ? localStorage.getItem(k) : localStorage.setItem(k, v); } catch (e) { return null; } };
const root = document.documentElement;
function theme(t) { root.dataset.theme = t; $('meta[name=theme-color]').content = t === 'dark' ? '#0f1714' : '#f3f6f4'; const b = $('[data-a=theme]'); if (b) b.innerHTML = ic(t === 'dark' ? 'sun' : 'moon'); }
theme(pref('psc-theme') || (matchMedia('(prefers-color-scheme:dark)').matches ? 'dark' : 'light'));

/* ---------- 화면 이동 ---------- */
let view = { n: 'home' }, sentinel = false, moving = false;
const views = {}, acts = {
  theme() { const t = root.dataset.theme === 'dark' ? 'light' : 'dark'; pref('psc-theme', t); theme(t); },
  privacy() { info('사진은 이 기기를 떠나지 않아요', '보정과 자르기는 모두 브라우저 안에서 처리합니다. 이 앱은 외부 서버와 통신하지 못하도록 막아 두었어요.\n폴더와 사진은 이 브라우저에만 임시 저장됩니다. 브라우저 데이터를 지우거나 오래 방문하지 않으면 사라질 수 있으니, 중요한 문제는 파일로 저장해 주세요.'); },
  back() { back(); }
};
async function go(v) {
  if (moving) return; moving = true;
  try {
    if (ed && !(v.n === 'edit' && ed.photo.id === v.photo)) await leaveEditor();
    leaveOut(); await leaveText(); view = v;
    if (v.n !== 'home' && !sentinel) try { history.pushState(1, ''); sentinel = true; } catch (e) {}
    await views[v.n](v); showToast();
  } catch (e) { console.error(e); info('화면을 열지 못했어요', '잠시 뒤 다시 시도해 주세요.'); } finally { moving = false; }
}
function back() { if (ed && ed.k !== null) return leaveDetail(); if (view.n === 'edit') return go({ n: 'folder', id: view.folder, tab: 'photos' }); if (view.n === 'out') return go({ n: 'folder', id: view.id, tab: 'cuts' }); if (view.n === 'text') return go(view.from === 'out' ? { n: 'out', id: view.id } : { n: 'folder', id: view.id, tab: 'cuts' }); if (view.n === 'folder') return go({ n: 'home' }); }
addEventListener('popstate', () => {
  sentinel = false;
  if (modal || view.n !== 'home') try { history.pushState(1, ''); sentinel = true; } catch (e) {}
  if (modal) { if (!modal.locked) modal.close(null); } else back();
});
app.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (b && !b.disabled && acts[b.dataset.a]) acts[b.dataset.a](b); });
const topbar = (title, backBtn, right = '') => `<header class="top">${backBtn ? `<button class="ib" data-a="back" aria-label="뒤로">${ic('back')}</button>` : ''}<h1>${esc(title)}</h1>${right}<button class="ib" data-a="theme" aria-label="밝기 테마 바꾸기">${ic(root.dataset.theme === 'dark' ? 'sun' : 'moon')}</button></header><div id="toast" class="note" role="status" aria-live="polite"></div>`;
const badge = `<button class="badge" data-a="privacy">${ic('lock')}사진이 기기 밖으로 나가지 않아요</button>`;
const tempNote = () => Store.temporary ? '<div class="warn"><span><b>닫으면 사라져요.</b> 지금 환경에서는 브라우저 저장소를 쓸 수 없어요. 앱을 닫기 전에 문제를 파일로 저장해 주세요.</span></div>' : '';

/* ---------- 홈 ---------- */
views.home = async () => {
  const fs = (await Store.all('folders')).sort((a, b) => b.updated - a.updated);
  const n = await Promise.all(fs.map(f => Promise.all([Store.count('photos', f.id), Store.count('cuts', f.id)])));
  let used = ''; try { const e = await navigator.storage.estimate(); used = `이 앱이 쓰는 저장 공간 약 ${Math.max(1, Math.round(e.usage / 1048576))}MB`; } catch (e) {}
  app.innerHTML = topbar('문제 스캔 클리너', false, `<button class="ib" data-a="newFolder" aria-label="새 폴더">${ic('fplus')}</button><button class="ib" data-a="homeMenu" aria-label="백업과 관리 메뉴">${ic('dots')}</button>`) + `<main class="scroll"><div class="wrap">${badge}${tempNote()}${remind(fs)}` + (fs.length ? `<div class="grid">${fs.map((f, i) => `<div class="card"><button class="open" data-a="openFolder" data-id="${f.id}">${f.cover ? `<img class="pic" alt="" src="${f.cover}">` : `<span class="pic none">${ic('folder')}</span>`}<span class="meta" style="display:block"><b>${esc(f.name)}</b><small>사진 ${n[i][0]} · 문제 ${n[i][1]}</small></span></button><button class="ib" data-a="folderMenu" data-id="${f.id}" aria-label="${esc(f.name)} 폴더 메뉴">${ic('dots')}</button></div>`).join('')}</div><div class="foot"><span>${used}</span><span class="bk">${lastBackup(fs) ? `마지막 백업 ${day(lastBackup(fs))}` : '아직 백업한 적이 없어요'}</span></div>`
    : `<div class="empty"><svg class="art" viewBox="0 0 148 112" aria-hidden="true"><rect x="8" y="16" width="62" height="82" rx="4" fill="#cbb98f" transform="rotate(-7 39 57)"/><path d="M20 40l38-5M22 52l38-5M23 64l26-3" stroke="#7d6f4d" stroke-width="4" stroke-linecap="round"/><path d="M18 78q14-16 30-2" stroke="#d2493d" stroke-width="4" fill="none" stroke-linecap="round"/><rect x="78" y="16" width="62" height="82" rx="4" fill="#fff" stroke="#0f6b52" stroke-width="3"/><path d="M90 36h38M90 50h38M90 64h24" stroke="#16241e" stroke-width="4" stroke-linecap="round"/></svg><h2>사진을 올려 시작하세요</h2><p>시험지 사진을 올리면 그림자와 채점 자국을 지우고, 문제별로 잘라 모아 둘 수 있어요. 오늘 날짜 폴더에 자동으로 담깁니다.</p></div>`)
    + `</div></main><div class="bar"><button class="btn" data-a="shoot">${ic('camera')}촬영</button><button class="btn p" data-a="pick">${ic('image')}사진 선택</button></div>`;
};
acts.openFolder = b => go({ n: 'folder', id: b.dataset.id });
acts.newFolder = async () => {
  const d = new Date(), r = await ask({ title: '새 폴더', text: '날짜나 단원 이름을 붙여 보세요. 예: 분수 1단원', input: `${d.getMonth() + 1}/${d.getDate()}`, acts: [['취소', null], ['만들기', true, 'p']] });
  if (!r) return; const f = { id: uid(), name: r.text || '이름 없는 폴더', created: +d, updated: +d };
  try { await Store.write([['put', 'folders', f]]); go({ n: 'folder', id: f.id }); } catch (e) { saveFailed(e); }
};
acts.folderMenu = async b => {
  const f = await Store.get('folders', b.dataset.id), v = await ask({ title: f.name, vertical: true, acts: [['이름 바꾸기', 'name'], ['폴더 삭제', 'del', 'd'], ['닫기', null]] });
  if (v === 'name') {
    const r = await ask({ title: '폴더 이름 바꾸기', input: f.name, acts: [['취소', null], ['저장', true, 'p']] });
    if (r && r.text) { f.name = r.text; await Store.write([['put', 'folders', f]]).catch(saveFailed); go(view); }
  } else if (v === 'del') {
    const ps = await Store.inFolder('photos', f.id), cs = await Store.inFolder('cuts', f.id);
    if (!await sure(`'${f.name}' 폴더를 삭제할까요?`, `사진 ${ps.length}장과 문제 ${cs.length}개가 함께 지워지고, 되돌릴 수 없어요.`, '삭제')) return;
    await Store.write([['del', 'folders', f.id], ...ps.flatMap(p => [['del', 'photos', p.id], ['del', 'blobs', 'p' + p.id]]), ...cs.flatMap(delCut)]).catch(saveFailed); go({ n: 'home' }); toast('폴더를 삭제했어요');
  }
};
acts.wipe = async () => { if (await sure('모두 비울까요?', '모든 폴더, 사진, 문제가 이 기기에서 지워지고 되돌릴 수 없어요. 남겨 둘 자료는 먼저 백업해 주세요.', '모두 비우기')) { await Store.clear().catch(saveFailed); go({ n: 'home' }); toast('모두 비웠어요'); } };
acts.homeMenu = async () => { const v = await ask({ title: '백업과 관리', text: '백업 파일 하나에 폴더, 원본 사진, 문제, 보정값이 모두 담겨요. 다른 기기나 브라우저에서 불러와 이어서 편집할 수 있어요.', vertical: true, acts: [['백업하기', 'backup', 'p'], ['백업 불러오기', 'restore'], ['모두 비우기', 'wipe', 'd'], ['닫기', null]] }); if (v) acts[v](); };

/* ---------- 백업과 복원 ---------- */
const day = t => { const d = new Date(t); return `${d.getFullYear()}년 ${d.getMonth() + 1}월 ${d.getDate()}일`; }, WEEK = 7 * 864e5;
const lastBackup = fs => Math.max(+pref('psc-backup-at') || 0, ...fs.map(f => f.backedAt || 0));
// 7일 넘게 백업하지 않은 새 작업이 있으면 한 줄로 알린다
function remind(fs) {
  const fresh = fs.filter(f => f.updated > (f.backedAt || 0)); if (!fresh.length) return ''; const last = lastBackup(fs), since = last || Math.min(...fresh.map(f => f.created)); if (Date.now() - since < WEEK) return '';
  return `<p class="remind"><span>${last ? `백업한 지 ${Math.floor((Date.now() - last) / 864e5)}일 지났어요.` : '아직 백업한 적이 없어요.'} 새로 작업한 폴더 ${fresh.length}개</span><button data-a="backup">백업하기</button></p>`;
}
const size = n => n > 1048576 * 1024 ? (n / 1073741824).toFixed(1) + 'GB' : Math.max(1, Math.round(n / 1048576)) + 'MB';
acts.backup = async () => {
  const fs = (await Store.all('folders')).sort((a, b) => b.updated - a.updated); if (!fs.length) return info('백업할 자료가 없어요', '사진을 올린 뒤에 백업할 수 있어요.');
  const r = await ask({ title: '백업하기', text: '백업할 폴더를 고르세요. 파일 하나로 저장됩니다.', html: `<div class="chk"><label><input type="checkbox" data-all checked><b>전체 (${fs.length}개)</b></label>${fs.map(f => `<label><input type="checkbox" data-id="${f.id}" checked><span>${esc(f.name)}</span></label>`).join('')}</div>`, acts: [['취소', null], ['백업하기', true, 'p']],
    onOpen: d => { const all = $('[data-all]', d), each = [...d.querySelectorAll('[data-id]')], go = d.querySelector('.btn.p'); d.addEventListener('change', x => { if (x.target === all) each.forEach(c => c.checked = all.checked); else all.checked = each.every(c => c.checked); go.disabled = !each.some(c => c.checked); d.pickedIds = each.filter(c => c.checked).map(c => c.dataset.id); }); d.pickedIds = each.map(c => c.dataset.id); picks = d; } });
  if (!r) return; const ids = new Set(picks.pickedIds), sel = fs.filter(f => ids.has(f.id)), bar = progress('백업 파일을 만드는 중');
  try {
    const photos = [], cuts = []; for (const f of sel) { photos.push(...await Store.inFolder('photos', f.id)); cuts.push(...await Store.inFolder('cuts', f.id)); }
    const data = { folders: sel, photos, cuts }, keys = Backup.keys(data), z = Zip.writer(), now = new Date();
    await z.add('manifest.json', new Blob([JSON.stringify({ app: Backup.APP, format: Backup.FORMAT, created: now.toISOString(), counts: { folders: sel.length, photos: photos.length, cuts: cuts.length }, folders: sel.map(({ backedAt, ...f }) => f), photos, cuts })]));
    for (let i = 0; i < keys.length; i++) { if (bar.stopped) { bar.end(); return; } bar.set(i, keys.length, '개'); const b = await Store.blob(keys[i]); if (!b) throw Object.assign(new Error('missing'), { code: 'missing' }); await z.add('blobs/' + keys[i], b); }
    if (bar.stopped) { bar.end(); return; } const out = z.end(); bar.end(); saveFile(out, Backup.name(now)); pref('psc-backup-at', String(+now));
    await Store.write(sel.map(f => ['put', 'folders', { ...f, backedAt: +now }])).catch(() => {}); if (view.n === 'home') go(view); toast(`백업 파일을 저장했어요 (${size(out.size)})`);
  } catch (e) { console.error(e); bar.end(); info('백업하지 못했어요', e.code === 'big' ? '자료가 4GB를 넘어 파일 하나에 담을 수 없어요. 폴더를 나눠서 백업해 주세요.' : e.code === 'missing' ? '일부 사진을 읽지 못했어요. 폴더를 나눠서 다시 시도해 주세요.' : '메모리나 저장 공간이 부족할 수 있어요. 폴더를 나눠서 다시 시도해 주세요.'); }
};
let picks = null;
acts.restore = () => $('#bk').click();
$('#bk').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) restore(f); };
const WHY = { damaged: '파일이 손상됐거나 끝까지 받아지지 않았어요. 백업 파일을 다시 받아서 시도해 주세요.', format: '문제 스캔 클리너의 백업 파일이 아니거나 내용이 올바르지 않아요.', newer: '더 새로운 버전의 앱에서 만든 백업이에요. 앱을 최신으로 바꾼 뒤 불러와 주세요.', big: '백업 파일이 너무 커서 이 기기에서 열 수 없어요.', full: '이 기기의 저장 공간이 부족해요. 필요 없는 폴더를 지우거나 공간을 비운 뒤 다시 시도해 주세요.' };
const JOURNAL = 'psc-restoring';
// 복원하다 앱이 꺼졌으면, 주인(사진·컷 레코드)이 없는 이미지를 지운다
async function sweep() {
  let l; try { l = JSON.parse(pref(JOURNAL) || 'null'); } catch (e) {} if (!Array.isArray(l)) return;
  try { const ops = []; for (const k of l) if (typeof k === 'string' && !await Store.get(k[0] === 'p' ? 'photos' : 'cuts', k.slice(1))) ops.push(['del', 'blobs', k]); await Store.write(ops); try { localStorage.removeItem(JOURNAL); } catch (e) {} } catch (e) { console.error(e); }
}
async function restore(file) {
  let bk; try { bk = await Backup.open(file); } catch (e) { console.warn(e); return info('백업을 불러올 수 없어요', (WHY[e.code] || WHY.damaged) + '\n기존 자료는 그대로 있어요.'); }
  const d = bk.data; if (!d.folders.length) return info('백업에 담긴 자료가 없어요', '빈 백업 파일이에요.');
  const made = Date.parse(d.created); if (!await ask({ title: '백업 불러오기', text: `폴더 ${d.folders.length}개 · 사진 ${d.photos.length}장 · 문제 ${d.cuts.length}개${made ? `\n${day(made)}에 만든 백업` : ''} (${size(bk.bytes)})\n\n지금 있는 자료는 그대로 두고 새 폴더로 추가합니다.`, acts: [['취소', null], ['불러오기', true, 'p']] })) return;
  const bar = progress('백업을 불러오는 중'), done = [], undo = () => Store.write(done.map(k => ['del', 'blobs', k])).catch(x => console.error(x)); let err = null;
  try {
    try { const q = await navigator.storage.estimate(); if (!Store.temporary && q.quota && q.quota - q.usage < bk.bytes * 1.05) throw Object.assign(new Error('full'), { code: 'full' }); } catch (e) { if (e.code) throw e; }
    const m = Backup.remap(d, uid, (await Store.all('folders')).map(f => f.name)); pref(JOURNAL, JSON.stringify(m.blobs.map(b => b[1])));
    for (let i = 0; i < m.blobs.length && !bar.stopped; i++) {
      bar.set(i, m.blobs.length, '개'); const [from, to] = m.blobs[i], u = await Zip.get(file, bk.ents.get('blobs/' + from)), type = Backup.kind(u); if (!type) throw Object.assign(new Error('format'), { code: 'format' });
      done.push(to); await Store.write([['put', 'blobs', { id: to, type, buf: u.buffer }]]);
    }
    if (!bar.stopped) await Store.write([...m.folders.map(f => ['put', 'folders', f]), ...m.photos.map(p => ['put', 'photos', p]), ...m.cuts.map(c => ['put', 'cuts', c])]); // 레코드는 한꺼번에: 모두 들어가거나 하나도 안 들어간다
  } catch (e) { console.warn(e); err = e; }
  const stopped = bar.stopped; if (err || stopped) await undo(); try { localStorage.removeItem(JOURNAL); } catch (e) {} bar.end();
  if (err) return info('백업을 불러오지 못했어요', (/quota/i.test(err.name + err.message) ? WHY.full : WHY[err.code] || WHY.damaged) + '\n불러오던 것은 모두 취소했고, 기존 자료는 그대로 있어요.');
  if (stopped) return toast('불러오기를 취소했어요. 기존 자료는 그대로예요');
  await go({ n: 'home' }); toast(`폴더 ${d.folders.length}개를 불러왔어요`);
}
const delCut = c => [['del', 'cuts', c.id], ['del', 'blobs', 'c' + c.id], ['del', 'blobs', 'o' + c.id]];
const byOrder = (a, b) => a.order - b.order;

/* ---------- 폴더 ---------- */
let F = null; // {f, photos, cuts}
const picked = new Set(); // 선택한 문제
async function loadFolder(id) { const [f, photos, cuts] = await Promise.all([Store.get('folders', id), Store.inFolder('photos', id), Store.inFolder('cuts', id)]); cuts.forEach(c => { c.name = c.name.replace(/^\uCEF7 (\d+)$/, '문제 $1'); }); return F = { f, photos: photos.sort(byOrder), cuts: cuts.sort(byOrder) }; }
const stale = () => F.photos.filter(p => p.rev !== p.cutsRev && F.cuts.some(c => c.photoId === p.id));
views.folder = async v => {
  await loadFolder(v.id); if (!F.f) return views.home(view = { n: 'home' });
  for (const i of picked) if (!F.cuts.some(c => c.id === i)) picked.delete(i);
  const tab = v.tab = v.tab || (F.cuts.length ? 'cuts' : 'photos'), old = stale();
  const cards = tab === 'photos' ? F.photos.map(p => {
    const c = F.cuts.filter(c => c.photoId === p.id).length;
    return `<div class="card photo"><button class="open" data-a="openPhoto" data-id="${p.id}"><img class="pic" alt="" src="${p.thumb}"><span class="meta" style="display:block"><b>${esc(p.name)}</b><small class="${c || p.edited ? 'on' : ''}">${c ? `문제 ${c}개` : p.edited ? '보정됨' : '보정 전'}</small></span></button><button class="ib" data-a="photoMenu" data-id="${p.id}" aria-label="${esc(p.name)} 메뉴">${ic('dots')}</button></div>`;
  }) : F.cuts.map(c => `<div class="card cut ${picked.has(c.id) ? 'sel' : ''}"><button class="open" data-a="openCut" data-id="${c.id}"><img class="pic" alt="" src="${c.thumb}"><span class="meta" style="display:block"><b>${esc(c.name)}</b></span></button><button class="ck" role="checkbox" aria-checked="${picked.has(c.id)}" data-a="ck" data-id="${c.id}" aria-label="${esc(c.name)} 선택"><span>${ic('check')}</span></button></div>`);
  app.innerHTML = topbar(F.f.name, true) + `<main class="scroll"><div class="wrap"><div class="seg" style="max-width:420px"><button data-a="tab" data-t="photos" aria-pressed="${tab === 'photos'}">사진 ${F.photos.length}</button><button data-a="tab" data-t="cuts" aria-pressed="${tab === 'cuts'}">문제 ${F.cuts.length}</button></div>${tempNote()}`
    + (old.length ? `<div class="warn"><span>보정이 바뀐 사진 ${old.length}장의 문제가 예전 상태예요.</span><button class="btn s" data-a="rebuild">문제 다시 자르기</button></div>` : '')
    + (tab === 'photos' && uncut().length ? `<p class="next">${ic('crop')}<span>다음 단계: <b>문제를 하나씩 잘라 담으면</b> 저장·출력할 수 있어요.</span></p>` : '')
    + (cards.length ? `<div class="grid">${cards.join('')}</div>` : tab === 'photos' ? `<div class="empty"><h2>사진을 올려 주세요</h2><p>여러 장을 한 번에 고르거나, 이어서 촬영할 수 있어요.</p></div>` : `<div class="empty"><h2>아직 담은 문제가 없어요</h2><p>${F.photos.length ? '사진을 열어 문제를 자르면 여기에 모입니다.' : '먼저 사진을 올려 주세요.'}</p></div>`)
    + `<div style="margin-top:22px">${badge}</div></div></main>` + (tab === 'cuts' && F.cuts.length ? '<div class="bar" id="cutbar"></div>' : !F.photos.length ? `<div class="bar"><button class="btn" data-a="shoot">${ic('camera')}촬영</button><button class="btn p" data-a="pick">${ic('image')}사진 선택</button></div>`
      : `<div class="bar"><button class="btn ib2" data-a="shoot" aria-label="촬영해서 사진 추가">${ic('camera')}</button><button class="btn ib2" data-a="pick" aria-label="사진 선택해서 추가">${ic('image')}</button>${uncut().length ? `<button class="btn p" data-a="nextCrop">${ic('crop')}문제 자르기</button>` : `<button class="btn p" data-a="tab" data-t="cuts">문제 ${F.cuts.length}개 보기</button>`}</div>`); cutbar();
};
// 아직 컷을 담지 않은 사진
const uncut = () => F.photos.filter(p => !F.cuts.some(c => c.photoId === p.id));
acts.nextCrop = () => { const p = uncut()[0]; if (p) go({ n: 'edit', folder: view.id, photo: p.id, tool: 'crop' }); };
function cutbar() { const b = $('#cutbar'), n = picked.size, all = n === F.cuts.length; if (b) b.innerHTML = `<button class="btn" data-a="ckAll">${all ? '선택 해제' : '전체 선택'}</button>${n ? `<button class="btn ib2" data-a="cutsMenu" aria-label="선택한 문제 메뉴">${ic('dots')}</button>` : ''}<button class="btn" data-a="saveCuts" ${n ? '' : 'disabled'}>${ic('file')}저장</button><button class="btn p" data-a="out" ${n ? '' : 'disabled'}>${ic('print')}${n ? `${n}개 ` : ''}출력</button>`; }
const ckDraw = () => { document.querySelectorAll('.ck').forEach(b => { const on = picked.has(b.dataset.id); b.setAttribute('aria-checked', on); b.parentNode.classList.toggle('sel', on); }); cutbar(); };
acts.ck = b => { const i = b.dataset.id; picked.has(i) ? picked.delete(i) : picked.add(i); ckDraw(); };
acts.ckAll = () => { const all = picked.size === F.cuts.length; picked.clear(); if (!all) F.cuts.forEach(c => picked.add(c.id)); ckDraw(); };
const chosen = () => F.cuts.filter(c => picked.has(c.id));
// 컷을 없애거나 옮길 때 사진의 박스도 함께 정리해, 다음에 담을 때 되살아나지 않게 한다
function dropBoxes(l) { const ops = []; for (const p of F.photos) { const n = p.boxes.filter(b => !l.some(c => c.id === 'c' + b.id)); if (n.length !== p.boxes.length) { p.boxes = n; ops.push(['put', 'photos', p]); } } return ops; }
acts.cutsMenu = async () => {
  const l = chosen(), v = await ask({ title: `문제 ${l.length}개`, vertical: true, acts: [['다른 폴더로 옮기기', 'mv'], ['문제 삭제', 'del', 'd'], ['닫기', null]] });
  try {
    if (v === 'del') { if (!await sure(`문제 ${l.length}개를 삭제할까요?`, '사진은 그대로 남아 있어 다시 자를 수 있어요.', '삭제')) return; await Store.write([...l.flatMap(delCut), ...dropBoxes(l)]); toast(`문제 ${l.length}개를 삭제했어요`); }
    else if (v === 'mv') {
      const fs = (await Store.all('folders')).filter(f => f.id !== view.id).sort((a, b) => b.updated - a.updated); if (!fs.length) return info('옮길 폴더가 없어요', '홈에서 폴더를 하나 더 만든 뒤 다시 시도해 주세요.');
      const to = await ask({ title: '어느 폴더로 옮길까요?', vertical: true, acts: [...fs.map(f => [f.name, f.id]), ['취소', null]] }); if (!to) return;
      const ops = [], there = await Store.inFolder('cuts', to); let o = Math.max(0, ...there.map(c => c.order));
      for (const c of l) { const id = uid(); ops.push(['put', 'cuts', { ...c, id, folderId: to, photoId: null, order: ++o }], await Store.blobOp('c' + id, await Store.blob('c' + c.id)), await Store.blobOp('o' + id, await Store.blob('o' + c.id)), ...delCut(c)); }
      await Store.write([...ops, ...dropBoxes(l)]); toast(`문제 ${l.length}개를 옮겼어요`);
    } else return;
    picked.clear(); go(view);
  } catch (e) { saveFailed(e); }
};
/* ---------- 저장: 버튼 하나, 누르면 형식 선택 ---------- */
// 마지막으로 고른 형식을 기억해 다음에 맨 위 강조 버튼으로 보여 준다
async function pickFormat(key, title, list, withOrig) {
  const k = 'psc-fmt-' + key, last = list.some(x => x[1] === pref(k)) ? pref(k) : list[0][1]; let box = null;
  const v = await ask({ title, vertical: true, html: (withOrig ? `<label class="chk1"><input type="checkbox" data-orig ${pref('psc-fmt-orig') === '1' ? 'checked' : ''}><span>원본 사진도 함께 담기</span></label>` : '') + '<label class="chk1"><input type="checkbox" data-text><span>Word에 인식한 글자도 넣기</span></label>', acts: [...list.map(([t, x]) => [t, x, x === last ? 'p' : '']), ['취소', null]], onOpen: d => box = d });
  if (!v) return null; pref(k, v); const c = withOrig && $('[data-orig]', box), orig = !!(c && c.checked); if (c) pref('psc-fmt-orig', orig ? '1' : '0'); return { fmt: v, orig, text: $('[data-text]', box).checked };
}
const CUT_FORMATS = [['PNG (가장 선명)', 'png'], ['JPG (용량 작게)', 'jpg'], ['Word 문서 (.docx)', 'docx'], ['TXT (글자 인식)', 'txt']];
const OUT_FORMATS = [['PDF', 'pdf'], ['JPG (한 쪽이 한 장)', 'jpg'], ['Word 문서 (.docx)', 'docx'], ['TXT (글자 인식)', 'txt']];
async function toJpg(blob, max = 4096) { if (blob.type === 'image/jpeg') return blob; const im = await decode(blob), c = draw(im, im.naturalWidth, im.naturalHeight, max), x = c.getContext('2d'); x.globalCompositeOperation = 'destination-over'; x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); const b = await toBlob(c, 'image/jpeg', .92); free(c); im.src = ''; return b; }
const outOpts = () => { let saved = {}; try { saved = JSON.parse(pref('psc-out')) || {}; } catch (e) {} return { ...OPT, ...saved }; };
const today = () => { const d = new Date(); return `${d.getFullYear()}. ${d.getMonth() + 1}. ${d.getDate()}.`; };
// 컷 여러 개: PNG·JPG는 ZIP 하나(한 개면 그 파일 그대로), Word는 문서 하나
async function saveCutFiles(l, fmt, orig, base, text) {
  if (fmt === 'docx') return saveDocx(l, { ...outOpts(), title: base, orig, text }, base);
  const bar = progress('파일을 만드는 중'), files = [], pad = String(l.length).length, one = l.length === 1;
  try {
    for (let i = 0; i < l.length && !bar.stopped; i++) {
      bar.set(i, l.length, '개'); const n = one ? `${safe(base)}_${safe(l[i].name)}` : `${String(i + 1).padStart(pad, '0')}_${safe(l[i].name)}`, a = await Store.blob('c' + l[i].id);
      files.push([`${orig && !one ? '깨끗본/' : ''}${n}.${fmt}`, fmt === 'jpg' ? await toJpg(a) : a]); if (orig) files.push([one ? `${n}_원본.jpg` : `원본/${n}.jpg`, await Store.blob('o' + l[i].id)]);
    }
    if (bar.stopped) return bar.end(); if (files.length === 1) { bar.end(); return saveFile(files[0][1], files[0][0]); }
    const z = await zip(files); bar.end(); saveFile(z, `${base}.zip`);
  } catch (e) { console.error(e); bar.end(); info('저장하지 못했어요', '문제 수를 줄여서 다시 시도해 주세요.'); }
}
// Word: 그림 크기는 A4 배치와 같은 규칙(글자 크기 맞춤)으로 정한다
async function saveDocx(l, o, base) {
  if (o.text && !await ocrMissing(l)) return;
  const bar = progress('Word 문서를 만드는 중');
  try {
    const cols = o.cols === 1 ? 1 : 2, size = new Map(); layoutPages(l, { cols, size: o.size, space: 0 }).forEach(p => p.items.forEach(t => { if (t.t === 'cut') size.set(t.i, [t.w, t.h]); }));
    const fit = i => { let [w, h] = size.get(i); if (h > 235) { w *= 235 / h; h = 235; } return { w, h }; }, items = [], origs = [];
    for (let i = 0; i < l.length; i++) { items.push({ num: i + 1, ...fit(i), blob: await Store.blob('c' + l[i].id), text: o.text && l[i].text || '' }); if (o.orig) origs.push({ num: i + 1, ...fit(i), blob: await Store.blob('o' + l[i].id) }); }
    const out = await Docx.build({ title: o.title, name: o.name, cols, space: o.space, date: o.name ? '' : today() }, items, origs, Zip, (i, n) => { bar.set(i, n, '개'); return !bar.stopped; });
    bar.end(); if (out) saveFile(out, `${base}.docx`);
  } catch (e) { console.error(e); bar.end(); info('Word 문서를 만들지 못했어요', '문제 수를 줄여서 다시 시도해 주세요.'); }
}
acts.saveCuts = async () => { const l = chosen(); if (!l.length) return; const r = await pickFormat('cut', `문제 ${l.length}개 저장`, CUT_FORMATS, true); if (!r) return; if (r.fmt === 'txt') return go({ n: 'text', id: view.id }); saveCutFiles(l, r.fmt, r.orig, F.f.name, r.text); };
async function zip(files) { const z = Zip.writer(); for (const [n, b] of files) await z.add(n, b); return z.end(); }
acts.tab = b => go({ n: 'folder', id: view.id, tab: b.dataset.t });
acts.openPhoto = b => go({ n: 'edit', folder: view.id, photo: b.dataset.id });
acts.pick = () => $('#pick').click(); acts.shoot = () => $('#shoot').click();
$('#pick').onchange = e => { const l = [...e.target.files]; e.target.value = ''; if (l.length) importFiles(l, true); };
// 이어 찍기: 그만 찍으면 이번에 찍은 첫 장의 편집 화면을 연다
let shots = null;
$('#shoot').onchange = async e => {
  const l = [...e.target.files]; e.target.value = ''; if (!l.length) return; const r = await importFiles(l, false); if (!r.first) return;
  if (!shots || shots.id !== r.id || Date.now() - shots.at > 6e5) shots = { id: r.id, first: r.first }; shots.at = Date.now();
  const v = await ask({ title: '사진을 담았어요', text: '이어서 다음 장을 찍을 수 있어요.', acts: [['한 장 더', 'more'], ['편집하기', 'edit', 'p']] });
  if (v === 'more') return $('#shoot').click(); const s = shots; shots = null; if (v === 'edit') go({ n: 'edit', folder: s.id, photo: s.first });
};
async function decode(blob) {
  const u = URL.createObjectURL(blob), im = new Image();
  try { im.src = u; await im.decode().catch(() => new Promise((ok, no) => { if (im.complete) return im.naturalWidth ? ok() : no(new Error('decode')); im.onload = ok; im.onerror = no; })); if (!im.naturalWidth) throw new Error('decode'); return im; } finally { setTimeout(() => URL.revokeObjectURL(u), 1000); }
}
function draw(im, iw, ih, max, rot = 0) {
  const k = Math.min(1, max / Math.max(iw, ih)), w = Math.max(1, Math.round(iw * k)), h = Math.max(1, Math.round(ih * k)), s = rot % 180, c = mkCanvas(s ? h : w, s ? w : h), x = c.getContext('2d', { willReadFrequently: true });
  x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.imageSmoothingQuality = 'high'; x.translate(c.width / 2, c.height / 2); x.rotate(rot * Math.PI / 180); x.drawImage(im, -w / 2, -h / 2, w, h); return c;
}
function thumb(c, max = 420) { const t = draw(c, c.width, c.height, max), u = t.toDataURL('image/jpeg', .72); free(t); return u; }
// 폴더 밖에서 올리면 오늘 날짜 폴더에 담는다. 이름은 폴더 메뉴에서 바꿀 수 있다
async function targetFolder() {
  if (view.n === 'folder') return [view.id]; if (view.n === 'edit') return [view.folder];
  const d = new Date(), name = `${d.getMonth() + 1}/${d.getDate()}`, old = (await Store.all('folders')).find(f => f.auto && f.name === name && new Date(f.created).toDateString() === d.toDateString()); if (old) return [old.id];
  const f = { id: uid(), name, created: +d, updated: +d, auto: true }; await Store.write([['put', 'folders', f]]); return [f.id, true];
}
// open: 가져온 첫 사진의 편집 화면을 바로 연다. 돌려주는 값 {id: 폴더, first: 처음 담긴 사진}
async function importFiles(files, open) {
  const bar = progress('사진을 가져오는 중'), bad = []; let done = 0, err = null, first = null, id, made;
  try {
    [id, made] = await targetFolder(); const f = await Store.get('folders', id); let order = Math.max(0, ...(await Store.inFolder('photos', id)).map(p => p.order));
    for (let i = 0; i < files.length && !bar.stopped; i++) {
      bar.set(i, files.length); let c = null;
      try {
        const im = await decode(files[i]); c = draw(im, im.naturalWidth, im.naturalHeight, MAX); im.src = '';
      } catch (e) { bad.push(files[i].name); continue; }
      try {
        const small = draw(c, c.width, c.height, 400), det = await Eng.call('detect', { img: pixels(small) }); free(small);
        const p = { id: uid(), folderId: id, name: `사진 ${++order}`, order, w: c.width, h: c.height, rot: 0, pts: det.pts, conf: det.conf, whole: !!det.whole, filter: { ...FILTER, ...f.filter }, strokes: [], boxes: [], rev: 1, cutsRev: 1, edited: false, todo: 1, thumb: thumb(c) };
        const blob = await toBlob(c, 'image/jpeg', .92); f.cover = f.cover || p.thumb; f.updated = Date.now();
        await Store.write([['put', 'photos', p], await Store.blobOp('p' + p.id, blob), ['put', 'folders', f]]); done++; first = first || p.id;
      } catch (e) { err = e; break; } finally { free(c); }
    }
    if (made && !done) { await Store.write([['del', 'folders', id]]).catch(() => {}); id = null; }
  } catch (e) { err = e; }
  const stopped = bar.stopped; bar.end();
  if (id) await go(first && open && !err ? { n: 'edit', folder: id, photo: first } : { n: 'folder', id, tab: 'photos' });
  if (err) { await saveFailed(err); return {}; }
  if (bad.length) await info(`${bad.length}장은 열 수 없었어요`, `${bad.slice(0, 5).join(', ')}${bad.length > 5 ? ' 외' : ''}\n이 브라우저가 지원하지 않는 형식(예: HEIC)일 수 있어요. JPG로 바꿔서 다시 올려 주세요.`);
  else if (done) toast(stopped ? `${done}장까지 담았어요` : `사진 ${done}장을 담았어요`);
  return { id, first };
}
acts.photoMenu = async b => {
  const i = F.photos.findIndex(p => p.id === b.dataset.id), p = F.photos[i];
  const v = await ask({ title: p.name, vertical: true, acts: [...(i ? [['앞으로 옮기기', -1]] : []), ...(i < F.photos.length - 1 ? [['뒤로 옮기기', 1]] : []), ['오른쪽으로 90° 회전', 'rot'], ['사진 삭제', 'del', 'd'], ['닫기', null]] });
  if (!v) return;
  try {
    if (v === 'del') {
      const cs = F.cuts.filter(c => c.photoId === p.id); let withCuts = false;
      if (cs.length) { const r = await ask({ title: `${p.name}을 삭제할까요?`, text: `이 사진에서 담은 문제가 ${cs.length}개 있어요. 사진만 지우면 문제는 남지만 다시 보정할 수는 없어요.`, vertical: true, acts: [['사진만 삭제', 'one', 'd'], [`문제 ${cs.length}개도 함께 삭제`, 'all', 'd'], ['취소', null]] }); if (!r) return; withCuts = r === 'all'; }
      else if (!await sure(`${p.name}을 삭제할까요?`, '되돌릴 수 없어요.', '삭제')) return;
      await Store.write([['del', 'photos', p.id], ['del', 'blobs', 'p' + p.id], ...(withCuts ? cs.flatMap(delCut) : [])]);
    } else if (v === 'rot') { rotate(p); const c = await source(p, 420); p.thumb = thumb(c); free(c); await Store.write([['put', 'photos', p]]); }
    else { const o = F.photos[i + v], k = p.order; p.order = o.order; o.order = k; await Store.write([['put', 'photos', p], ['put', 'photos', o]]); }
  } catch (e) { await saveFailed(e); }
  go(view);
};
acts.rebuild = async () => {
  const l = stale(), bar = progress('문제를 다시 자르는 중');
  try { for (let i = 0; i < l.length && !bar.stopped; i++) { bar.set(i, l.length); const r = await renderPhoto(l[i]); if (!l[i].th) l[i].th = (await Eng.call('analyze', { params: l[i].filter })).th; await writeCuts(l[i], r.disp, r.orig, false); free(r.disp); free(r.orig); } bar.end(); } catch (e) { bar.end(); await saveFailed(e); }
  await Eng.call('close').catch(() => {}); go(view);
};
acts.openCut = async b => {
  const c = F.cuts.find(c => c.id === b.dataset.id), at = F.cuts.indexOf(c), [a, o] = await Promise.all([Store.blob('c' + c.id), Store.blob('o' + c.id)]), ua = URL.createObjectURL(a), uo = URL.createObjectURL(o); let orig = false;
  const v = await ask({ title: c.name, vertical: true, html: `<div class="seg"><button data-o="1" aria-pressed="false">원본</button><button data-o="" aria-pressed="true">깨끗본</button></div><img class="shot" alt="${esc(c.name)}" src="${ua}">`,
    acts: [['저장', 'save', 'p'], ['이름 바꾸기', 'name'], ...(at ? [['앞으로 옮기기', -1]] : []), ...(at < F.cuts.length - 1 ? [['뒤로 옮기기', 1]] : []), ['문제 삭제', 'del', 'd'], ['닫기', null]],
    onOpen: d => d.querySelectorAll('[data-o]').forEach(x => x.onclick = () => { orig = !!x.dataset.o; $('.shot', d).src = orig ? uo : ua; d.querySelectorAll('[data-o]').forEach(y => y.setAttribute('aria-pressed', y === x)); }) });
  URL.revokeObjectURL(uo); URL.revokeObjectURL(ua);
  try {
    if (v === 1 || v === -1) { const n = F.cuts[at + v], k = c.order; c.order = n.order; n.order = k; await Store.write([['put', 'cuts', c], ['put', 'cuts', n]]); go(view); }
    else if (v === 'save') {
      const r = await pickFormat('cut', `${c.name} 저장`, CUT_FORMATS); if (!r) return;
      if (r.fmt === 'txt') return go({ n: 'text', id: view.id, only: c.id });
      if (r.fmt === 'docx') return saveDocx([c], { ...outOpts(), title: F.f.name, orig, text: r.text }, `${F.f.name}_${c.name}`);
      let blob = orig ? o : a; if (orig && r.fmt === 'png') { const im = await decode(o), k = draw(im, im.naturalWidth, im.naturalHeight, 4096); blob = await toBlob(k, 'image/png'); free(k); } else if (r.fmt === 'jpg') blob = await toJpg(blob);
      saveFile(blob, `${F.f.name}_${c.name}${orig ? '_원본' : ''}.${r.fmt}`);
    } else if (v === 'name') { const r = await ask({ title: '문제 이름 바꾸기', input: c.name, acts: [['취소', null], ['저장', true, 'p']] }); if (r && r.text) { c.name = r.text; await Store.write([['put', 'cuts', c]]); go(view); } }
    else if (v === 'del' && await sure(`${c.name}을 삭제할까요?`, '사진은 그대로 남아 있어 다시 자를 수 있어요.', '삭제')) {
      await Store.write([...delCut(c), ...dropBoxes([c])]); go(view);
    }
  } catch (e) { saveFailed(e); }
};
// 피클 앱은 <a download> + blob: 를 공유 시트로 연다. download 속성이 없는 WebView에서만 파일 공유로 넘긴다
const safe = s => s.replace(/[\\/:*?"<>|\x00-\x1f]/g, '-');
function saveFile(blob, name) {
  name = safe(name); const a = document.createElement('a');
  if (!('download' in a)) { const f = new File([blob], name, { type: blob.type }); if (navigator.canShare && navigator.canShare({ files: [f] })) { navigator.share({ files: [f] }).catch(() => {}); return; } }
  const u = URL.createObjectURL(blob); a.href = u; a.download = name; a.hidden = true; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 60000); toast('파일을 저장했어요');
}

/* ---------- 출력: A4 미리보기 · 인쇄 · PDF ---------- */
let O = null;
const OPT = { cols: 2, space: 40, size: 1, name: true, num: false, orig: false };
acts.out = () => { if (picked.size) go({ n: 'out', id: view.id }); };
views.out = async v => {
  await loadFolder(v.id); const l = chosen(); if (!F.f || !l.length) return views.folder(view = { n: 'folder', id: v.id, tab: 'cuts' });
  let saved = {}; try { saved = JSON.parse(pref('psc-out')) || {}; } catch (e) {}
  O = { cuts: l, o: { ...OPT, ...saved, title: F.f.name }, url: new Map() };
  app.innerHTML = topbar('출력', true) + `<div class="work"><div class="sheets" tabindex="0" aria-label="A4 미리보기"></div><div class="panel"></div><div class="bar"><button class="btn" data-a="print">${ic('print')}인쇄</button><button class="btn p" data-a="saveOut">${ic('file')}저장</button></div></div>`;
  const o = O.o, seg = (k, t, l) => `<div class="opt"><span>${t}</span><div class="seg" role="group" aria-label="${t}">${l.map(([x, n]) => `<button data-a="opt" data-k="${k}" data-v="${x}" aria-pressed="${o[k] === x}">${n}</button>`).join('')}</div></div>`;
  $('.panel').innerHTML = seg('cols', '배치', [[1, '1열'], [2, '2열']]) + seg('space', '풀이 여백', [[0, '없음'], [40, '보통'], [80, '넓게']]) + seg('size', '글자 크기', [[.85, '작게'], [1, '보통'], [1.2, '크게']])
    + `<label class="opt"><span>제목</span><input type="text" maxlength="40" data-title value="${esc(o.title)}" placeholder="제목 없음"></label><div class="row">${[['name', '날짜·이름 칸'], ['num', '새 번호'], ['orig', '원본 포함']].map(([k, t]) => `<button class="btn s tog" data-a="flag" data-k="${k}" aria-pressed="${o[k]}">${ic('check')}${t}</button>`).join('')}</div>`;
  O.ro = new ResizeObserver(scaleSheets); O.ro.observe($('.sheets')); O.io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) sharpen(e.target); }), { root: $('.sheets'), rootMargin: '300px' }); relay();
};
function leaveOut() { if (!O) return; O.ro.disconnect(); O.io.disconnect(); for (const u of O.url.values()) URL.revokeObjectURL(u); $('#print').innerHTML = ''; O = null; }
function scaleSheets() { const s = $('.sheets'); if (s) s.style.setProperty('--mm', Math.min(4, (s.clientWidth - 32) / 210) + 'px'); }
// 미리보기와 인쇄가 같은 HTML을 쓴다. 길이는 모두 --mm 의 배수
const pageHTML = (p, src) => `<div class="pg">${p.line ? `<i class="mid" style="--y:${p.top};--h:${297 - 14 - p.top}"></i>` : ''}${p.items.map(t => { const st = `--x:${t.x.toFixed(2)};--y:${t.y.toFixed(2)};--w:${t.w.toFixed(2)};--h:${t.h.toFixed(2)}`; return t.i === undefined ? `<div class="it ${t.t}" style="${st}">${esc(t.text)}</div>` : `<img class="it" alt="" style="${st}" data-i="${t.i}" data-t="${t.t}" src="${src(t)}">`; }).join('')}</div>`;
function relay() {
  O.pages = layoutPages(O.cuts, O.o); const s = $('.sheets'); O.io.disconnect(); s.innerHTML = `<p class="count">A4 ${O.pages.length}쪽 · 문제 ${O.cuts.length}개</p>` + O.pages.map(p => pageHTML(p, t => t.t === 'cut' ? O.url.get('c' + O.cuts[t.i].id) || O.cuts[t.i].thumb : O.url.get('o' + O.cuts[t.i].id) || O.cuts[t.i].thumb)).join(''); scaleSheets(); s.querySelectorAll('.pg').forEach(p => O.io.observe(p));
}
async function urlOf(me, t) { const k = (t === 'cut' ? 'c' : 'o') + me.cuts[this].id; if (!me.url.has(k)) { const b = await Store.blob(k); if (O !== me) return ''; if (!me.url.has(k)) me.url.set(k, URL.createObjectURL(b)); } return me.url.get(k); }
async function sharpen(pg) { const me = O; for (const im of pg.querySelectorAll('img')) { const u = await urlOf.call(+im.dataset.i, me, im.dataset.t).catch(() => ''); if (O !== me) return; if (u && im.isConnected) im.src = u; } }
const keepOpt = () => { const { title, ...r } = O.o; pref('psc-out', JSON.stringify(r)); };
acts.opt = b => { O.o[b.dataset.k] = +b.dataset.v; b.parentNode.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === b)); keepOpt(); relay(); };
acts.flag = b => { const k = b.dataset.k; b.setAttribute('aria-pressed', O.o[k] = !O.o[k]); keepOpt(); relay(); };
app.addEventListener('input', e => { if (O && e.target.dataset.title !== undefined) { O.o.title = e.target.value.trim(); clearTimeout(O.t); const me = O; O.t = setTimeout(() => O === me && relay(), 250); } });
// 글자는 이미지로 그려 넣는다: PDF에 한글 글꼴을 통째로 담지 않아도 된다
const FONT = 'Pretendard,"Pretendard Variable","Pretendard UI",-apple-system,"Apple SD Gothic Neo","Noto Sans KR",sans-serif', TXT = { title: [5.6, 700], num: [4.6, 700], name: [3.6, 400], foot: [3, 400] };
function textCanvas(t) {
  const k = 12, c = mkCanvas(Math.round(t.w * k), Math.round(t.h * k)), x = c.getContext('2d'), [s, b] = TXT[t.t]; x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.fillStyle = '#111'; x.font = `${b} ${s * k}px ${FONT}`; x.textBaseline = 'middle';
  if (t.t === 'name') { x.fillText('날짜', 0, c.height / 2); x.fillText('이름', 36 * k, c.height / 2); x.fillRect(0, c.height - 6, 33 * k, 2); x.fillRect(36 * k, c.height - 6, 42 * k, 2); return c; }
  if (t.t === 'foot') { x.textAlign = 'center'; x.fillText(t.text, c.width / 2, c.height / 2); return c; }
  let s2 = t.text; while (s2.length > 1 && x.measureText(s2).width > c.width) s2 = s2.slice(0, -2) + '…'; x.fillText(s2, 0, c.height / 2); return c;
}
acts.pdf = async () => {
  clearTimeout(O.t); relay(); const me = O, total = me.pages.reduce((n, p) => n + p.items.length, 0), bar = progress('PDF를 만드는 중'); let r = null;
  try {
    await document.fonts.load('700 20px "Pretendard UI"').catch(() => {});
    r = await buildPDF(me.pages, me.o.title || F.f.name, async t => {
      let c; if (t.i === undefined) c = textCanvas(t); else { const im = await decode(await Store.blob((t.t === 'cut' ? 'c' : 'o') + me.cuts[t.i].id)), w = Math.min(im.naturalWidth, Math.round(t.w / 25.4 * 300)); c = mkCanvas(w, Math.max(1, Math.round(w * im.naturalHeight / im.naturalWidth))); const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.imageSmoothingQuality = 'high'; x.drawImage(im, 0, 0, c.width, c.height); im.src = ''; }
      const b = await toBlob(c, 'image/jpeg', .92), q = { w: c.width, h: c.height, bytes: new Uint8Array(await b.arrayBuffer()) }; free(c); return q;
    }, n => { bar.set(n, total, '개'); return !bar.stopped; });
    bar.end(); if (r) saveFile(r, `${me.o.title || F.f.name}.pdf`);
  } catch (e) { console.error(e); bar.end(); info('PDF를 만들지 못했어요', '문제 수를 줄여서 다시 시도해 주세요.'); }
};
acts.saveOut = async () => { const r = await pickFormat('out', '어떤 형식으로 저장할까요?', OUT_FORMATS); if (!r || !O) return; if (r.fmt === 'pdf') return acts.pdf(); if (r.fmt === 'jpg') return savePages(); if (r.fmt === 'txt') return go({ n: 'text', id: view.id, from: 'out', base: O.o.title || F.f.name }); clearTimeout(O.t); relay(); saveDocx(O.cuts, { ...O.o, text: r.text }, O.o.title || F.f.name); };
// A4 한 쪽을 200dpi JPG 한 장으로. 여러 쪽이면 ZIP 하나
async function savePages() {
  clearTimeout(O.t); relay(); const me = O, base = me.o.title || F.f.name, bar = progress('JPG를 만드는 중'), k = 200 / 25.4, files = [];
  try {
    await document.fonts.load('700 20px "Pretendard UI"').catch(() => {});
    for (let i = 0; i < me.pages.length && !bar.stopped; i++) {
      bar.set(i, me.pages.length, '쪽'); const p = me.pages[i], c = mkCanvas(Math.round(210 * k), Math.round(297 * k)), x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.imageSmoothingQuality = 'high';
      if (p.line) { x.fillStyle = '#ccc'; x.fillRect(Math.round(105 * k), p.top * k, 2, (297 - 14 - p.top) * k); }
      for (const t of p.items) { if (t.i === undefined) { const tc = textCanvas(t); x.drawImage(tc, t.x * k, t.y * k, t.w * k, t.h * k); free(tc); } else { const im = await decode(await Store.blob((t.t === 'cut' ? 'c' : 'o') + me.cuts[t.i].id)); x.drawImage(im, t.x * k, t.y * k, t.w * k, t.h * k); im.src = ''; } }
      files.push([`${safe(base)}_${String(i + 1).padStart(String(me.pages.length).length, '0')}.jpg`, await toBlob(c, 'image/jpeg', .92)]); free(c);
    }
    if (bar.stopped) return bar.end(); const out = files.length === 1 ? files[0][1] : await zip(files); bar.end(); saveFile(out, files.length === 1 ? `${base}.jpg` : `${base}_JPG.zip`);
  } catch (e) { console.error(e); bar.end(); info('JPG를 만들지 못했어요', '문제 수를 줄여서 다시 시도해 주세요.'); }
}
/* ---------- 글자 인식 · TXT ---------- */
let T = null;
const ocrFail = e => { console.error(e); Ocr.close(); return info('글자를 인식하지 못했어요', e && e.code === 'unsupported' ? '이 브라우저는 글자 인식에 필요한 기능(WebAssembly)을 지원하지 않아요.' : '메모리가 부족할 수 있어요. 다른 앱을 닫고 다시 시도해 주세요.'); };
// 컷 하나를 읽어 글자를 컷에 저장한다. 사진과 글자는 기기 밖으로 나가지 않는다
async function ocrCut(c) { const im = await decode(await Store.blob('c' + c.id)); try { c.text = await Ocr.read(im, im.naturalWidth, im.naturalHeight, c.th || 0); } finally { im.src = ''; } await Store.write([['put', 'cuts', c]]); return c.text; }
// 아직 읽지 않은 컷만 읽는다(Word에 글자 넣기). 끝나면 엔진을 메모리에서 내린다
async function ocrMissing(l) {
  const todo = l.filter(c => typeof c.text !== 'string'); if (!todo.length) return true; const bar = progress('글자를 인식하는 중');
  try { for (let i = 0; i < todo.length; i++) { if (bar.stopped) return false; bar.set(i, todo.length, '개'); await ocrCut(todo[i]); } return !bar.stopped; } catch (e) { bar.end(); await ocrFail(e); return false; } finally { bar.end(); Ocr.close(); }
}
views.text = async v => {
  await loadFolder(v.id); const l = v.only ? F.cuts.filter(c => c.id === v.only) : chosen(); if (!F.f || !l.length) return views.folder(view = { n: 'folder', id: v.id, tab: 'cuts' });
  const me = T = { cuts: l, urls: [], base: v.only ? `${F.f.name}_${l[0].name}` : v.base || F.f.name, dirty: new Set(), busy: false };
  app.innerHTML = topbar('글자 확인', true) + `<main class="scroll"><div class="wrap"><div class="warn"><span><b>수식과 분수는 틀릴 수 있으니 확인해 주세요.</b> 틀린 곳은 바로 고칠 수 있고, 고친 글자는 문제에 저장됩니다. 글자 인식은 이 기기 안에서만 합니다.</span></div><p class="count" id="ocrState" role="status" aria-live="polite"></p>`
    + l.map((c, i) => `<section class="tx" data-id="${c.id}"><h2>${i + 1}번<small>${esc(c.name)}</small></h2><img alt="${i + 1}번 문제 이미지" src="${c.thumb}"><textarea rows="5" aria-label="${i + 1}번 글자" spellcheck="false" ${typeof c.text === 'string' ? '' : 'disabled placeholder="인식을 기다리는 중…"'}>${esc(c.text || '')}</textarea><button class="btn s" data-a="reocr" data-id="${c.id}">다시 인식</button></section>`).join('')
    + `</div></main><div class="bar"><button class="btn" data-a="reocrAll">모두 다시 인식</button><button class="btn p" data-a="saveTxt">${ic('file')}TXT 저장</button></div>`;
  for (const c of l) Store.blob('c' + c.id).then(b => { if (T !== me || !b) return; const u = URL.createObjectURL(b); me.urls.push(u); const im = $(`.tx[data-id="${c.id}"] img`); if (im) im.src = u; }).catch(() => {});
  runOcr(l.filter(c => typeof c.text !== 'string'));
};
const txState = t => { const e = $('#ocrState'); if (e) e.textContent = t; };
async function runOcr(list) {
  const me = T; if (!me || me.busy) return; if (!list.length) return txState(`문제 ${me.cuts.length}개 · 저장해 둔 글자를 불러왔어요`);
  me.busy = true; document.querySelectorAll('[data-a=saveTxt],[data-a=reocrAll],[data-a=reocr]').forEach(b => b.disabled = true);
  try {
    for (let i = 0; i < list.length; i++) {
      if (T !== me) return; txState(`글자를 인식하는 중 ${i + 1} / ${list.length}`); const c = list[i], box = $(`.tx[data-id="${c.id}"] textarea`); if (box) { box.disabled = true; box.placeholder = '인식하는 중…'; box.value = ''; }
      const text = await ocrCut(c); if (T !== me) return; me.dirty.delete(c.id); if (box) { box.value = text; box.disabled = false; box.placeholder = '인식된 글자가 없어요. 직접 입력할 수 있어요.'; }
    }
    txState(`문제 ${me.cuts.length}개 · 인식을 마쳤어요. 틀린 곳을 고친 뒤 저장하세요`);
  } catch (e) { if (T === me) { txState('인식하지 못했어요'); document.querySelectorAll('.tx textarea').forEach(b => b.disabled = false); await ocrFail(e); } }
  finally { if (T === me) { me.busy = false; document.querySelectorAll('[data-a=saveTxt],[data-a=reocrAll],[data-a=reocr]').forEach(b => b.disabled = false); } }
}
acts.reocr = b => { const c = T.cuts.find(c => c.id === b.dataset.id); if (c) runOcr([c]); };
acts.reocrAll = async () => { if (await sure('모두 다시 인식할까요?', '직접 고친 글자가 새로 인식한 글자로 바뀝니다.', '다시 인식')) runOcr(T.cuts); };
// 고친 글자는 컷에 저장해 다음에 다시 쓴다
const flushText = async () => { const me = T; if (!me || !me.dirty.size) return; const l = me.cuts.filter(c => me.dirty.has(c.id)); me.dirty.clear(); clearTimeout(me.t); await Store.write(l.map(c => ['put', 'cuts', c])).catch(saveFailed); };
app.addEventListener('input', e => { const s = T && e.target.tagName === 'TEXTAREA' && e.target.closest('.tx'); if (!s) return; const c = T.cuts.find(c => c.id === s.dataset.id); c.text = e.target.value.slice(0, 20000); T.dirty.add(c.id); clearTimeout(T.t); T.t = setTimeout(flushText, 600); });
async function leaveText() { if (!T) return; await flushText(); const me = T; T = null; me.urls.forEach(u => URL.revokeObjectURL(u)); Ocr.close(); }
// TXT: 문제 번호별로 나눈 UTF-8 글자 파일. 메모장에서도 한글이 깨지지 않게 BOM을 붙인다
const txtOf = l => '\ufeff' + l.map((c, i) => `${i + 1}번\r\n${(c.text || '').replace(/\r?\n/g, '\r\n').trim()}`).join('\r\n\r\n') + '\r\n';
acts.saveTxt = async () => { if (!T || T.busy) return; await flushText(); saveFile(new Blob([txtOf(T.cuts)], { type: 'text/plain;charset=utf-8' }), `${T.base}.txt`); };
let printed = 0; addEventListener('beforeprint', () => printed = 1);
acts.print = async () => {
  clearTimeout(O.t); relay(); const me = O, toPdf = async () => { if (O !== me) return; if (await ask({ title: '이 앱에서는 바로 인쇄할 수 없어요', text: 'PDF로 저장한 뒤 열어서 인쇄해 주세요. 지금 보이는 배치 그대로 저장됩니다.', acts: [['닫기', null], ['PDF 저장', true, 'p']] }) && O === me) acts.pdf(); };
  if (typeof window.print !== 'function') return toPdf();
  const bar = progress('인쇄를 준비하는 중'); try {
    const box = $('#print'); for (let i = 0; i < me.cuts.length && !bar.stopped; i++) { bar.set(i, me.cuts.length, '개'); await urlOf.call(i, me, 'cut'); if (me.o.orig) await urlOf.call(i, me, 'orig'); }
    if (bar.stopped) return bar.end(); box.innerHTML = me.pages.map(p => pageHTML(p, t => me.url.get((t.t === 'cut' ? 'c' : 'o') + me.cuts[t.i].id))).join('');
    await Promise.all([...box.querySelectorAll('img')].map(i => i.decode().catch(() => {}))); if (bar.stopped) { box.innerHTML = ''; return; } bar.end();
  } catch (e) { console.error(e); bar.end(); return toPdf(); }
  printed = 0; try { window.print(); } catch (e) { return toPdf(); } setTimeout(() => { if (!printed) toPdf(); }, 1500);
};

/* ---------- 사진 처리 공용 ---------- */
async function source(p, max = MAX) { const im = await decode(await Store.blob('p' + p.id)), c = draw(im, im.naturalWidth, im.naturalHeight, max, p.rot); im.src = ''; return c; }
function rotate(p) {
  const t = s => { const a = s.p.slice(); for (let i = 0; i < a.length; i += 2) { const x = a[i]; a[i] = +(1 - a[i + 1]).toFixed(5); a[i + 1] = x; } return { ...s, p: a }; };
  p.pts = [3, 0, 1, 2].map(i => [1 - p.pts[i][1], p.pts[i][0]]); p.rot = (p.rot + 90) % 360;
  p.strokes = p.strokes.map(t); p.boxes = p.boxes.map(b => ({ id: b.id, x: 1 - b.y - b.h, y: b.x, w: b.h, h: b.w })); p.rev++;
}
// 모서리를 바꿔도 지우개 획과 박스가 같은 종이 위치에 머물도록 옮긴다
function setCorners(p, pts) {
  const a = G.squareToQuad(p.pts), b = G.invert3(G.squareToQuad(pts)), mv = (x, y) => { const q = G.applyH(a, x, y); return G.applyH(b, q[0], q[1]); };
  p.strokes = p.strokes.map(s => { const a = s.p.slice(); for (let i = 0; i < a.length; i += 2) { const q = mv(a[i], a[i + 1]); a[i] = +q[0].toFixed(5); a[i + 1] = +q[1].toFixed(5); } return { ...s, p: a }; });
  p.boxes = p.boxes.map(b => { const c = [mv(b.x, b.y), mv(b.x + b.w, b.y), mv(b.x + b.w, b.y + b.h), mv(b.x, b.y + b.h)], X = c.map(v => clamp(v[0], 0, 1)), Y = c.map(v => clamp(v[1], 0, 1)), x = Math.min(...X), y = Math.min(...Y); return { id: b.id, x, y, w: Math.max(...X) - x, h: Math.max(...Y) - y }; }).filter(b => b.w > .01 && b.h > .005);
  p.pts = pts; p.rev++;
}
// 넣은 글자: {t 글자, p: [첫 줄의 왼쪽 위 x, y, 왼쪽 아래 x, y]}. 두 점이 크기와 방향을 정하므로 회전·자르기 때 획과 똑같이 옮겨진다
const TFONT = '"Nanum Myeongjo","Noto Serif KR","Noto Serif CJK KR",AppleMyungjo,Batang,serif', LINE = 1.4;
const tctx = mkCanvas(1, 1).getContext('2d');
function textBox(s, w, h) {
  const x = s.p[0] * w, y = s.p[1] * h, dx = s.p[2] * w - x, dy = s.p[3] * h - y, fs = Math.max(1, Math.hypot(dx, dy)), l = s.t.split('\n'); tctx.font = `500 100px ${TFONT}`;
  return { x, y, fs, l, ang: Math.atan2(dy, dx) - Math.PI / 2, w: Math.max(fs * .5, ...l.map(v => tctx.measureText(v).width * fs / 100)), h: fs * (1 + (l.length - 1) * LINE) };
}
function paintText(ctx, s) { const b = textBox(s, ctx.canvas.width, ctx.canvas.height); ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(b.ang); ctx.fillStyle = '#111'; ctx.font = `500 ${b.fs}px ${TFONT}`; ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left'; b.l.forEach((v, i) => ctx.fillText(v, 0, b.fs * (.86 + i * LINE))); ctx.restore(); }
function paint(ctx, strokes, soft, from = 0) {
  const { width: w, height: h } = ctx.canvas, m = Math.max(w, h); ctx.lineCap = ctx.lineJoin = 'round';
  let pat = null;
  for (const s of strokes) {
    if (s.t !== undefined) continue;
    if (s.q) { ctx.fillStyle = '#fff'; ctx.beginPath(); for (let i = 0; i < 8; i += 2) ctx.lineTo(s.p[i] * w, s.p[i + 1] * h); ctx.fill(); continue; }
    if (s.c) { ctx.strokeStyle = s.color || '#fff'; ctx.lineWidth = s.w * m; ctx.beginPath(); for (let i = 0; i < s.p.length; i += 4) { ctx.moveTo(s.p[i] * w, s.p[i + 1] * h); ctx.lineTo(s.p[i + 2] * w + .01, s.p[i + 3] * h); } ctx.stroke(); continue; }
    if (s.r) { if (!soft) continue; pat = pat || ctx.createPattern(soft, 'no-repeat'); }
    ctx.strokeStyle = s.r ? pat : '#fff'; ctx.lineWidth = s.w * m; ctx.beginPath(); const i0 = Math.max(0, from);
    ctx.moveTo(s.p[i0] * w, s.p[i0 + 1] * h); if (s.p.length - i0 <= 2) ctx.lineTo(s.p[i0] * w + .01, s.p[i0 + 1] * h);
    for (let i = i0 + 2; i < s.p.length; i += 2) ctx.lineTo(s.p[i] * w, s.p[i + 1] * h); ctx.stroke();
  }
  for (const s of strokes) if (s.t !== undefined) paintText(ctx, s); // 글자는 언제나 지운 자리 위에
}
const softParams = f => ({ ...f, red: 0, blue: 0, pencil: 0 });
async function openPage(p, alive) { const c = await source(p); if (alive && !alive()) { free(c); return null; } const img = pixels(c); const src = draw(c, c.width, c.height, 1600); free(c); const r = await Eng.call('open', { img, pts: p.pts, maxSide: MAX, previewSide: PREVIEW }); return { src, orig: putPixels(mkCanvas(r.w, r.h), r) }; }
async function renderPhoto(p) {
  const { src, orig } = await openPage(p); free(src);
  const disp = putPixels(mkCanvas(1, 1), await Eng.call('clean', { params: p.filter })); let soft = null;
  if (p.strokes.some(s => s.r)) soft = putPixels(mkCanvas(1, 1), await Eng.call('clean', { params: softParams(p.filter) }));
  paint(disp.getContext('2d'), p.strokes, soft); free(soft); return { disp, orig };
}
// all=true: 박스와 컷을 똑같이 맞춘다(새 박스 추가, 없앤 박스의 컷 정리). false: 이미 담긴 컷만 새로 그린다
async function writeCuts(p, disp, orig, all) {
  const cuts = await Store.inFolder('cuts', p.folderId), mine = new Map(cuts.filter(c => c.photoId === p.id).map(c => [c.id, c])), ops = [];
  let order = Math.max(0, ...cuts.map(c => c.order)), num = Math.max(0, ...cuts.map(c => c.num || 0)), n = 0;
  const crop = (s, b) => { const x = Math.round(b.x * s.width), y = Math.round(b.y * s.height), w = Math.max(1, Math.round(b.w * s.width)), h = Math.max(1, Math.round(b.h * s.height)), c = mkCanvas(w, h), k = c.getContext('2d'); k.fillStyle = '#fff'; k.fillRect(0, 0, w, h); k.drawImage(s, x, y, w, h, 0, 0, w, h); return c; };
  for (const b of p.boxes) {
    const id = 'c' + b.id, old = mine.get(id); mine.delete(id); if (!old && !all) continue;
    const c = old || { id, folderId: p.folderId, photoId: p.id, order: ++order, num: ++num, name: `문제 ${num}` }, a = crop(disp, b), o = crop(orig, b);
    if (old && (old.w !== a.width || old.h !== a.height)) delete c.text; c.w = a.width; c.h = a.height; if (p.th) c.th = p.th * disp.height; c.thumb = thumb(a);
    ops.push(['put', 'cuts', c], await Store.blobOp('c' + id, await toBlob(a, 'image/png')), await Store.blobOp('o' + id, await toBlob(o, 'image/jpeg', .88))); free(a); free(o); n++;
  }
  if (all) for (const c of mine.values()) ops.push(...delCut(c));
  p.cutsRev = p.rev; ops.push(['put', 'photos', p]); await Store.write(ops); return n;
}

/* ---------- 작업 화면 ---------- */
let ed = null;
const TOOLS = [['auto', '자동 정리', 'wand'], ['corner', '모서리·회전', 'fit'], ['clean', '조절', 'adj'], ['erase', '지우개·글자', 'erase'], ['crop', '문제 자르기', 'crop']];
const ADJ = [['white', '배경', '', '배경 하양'], ['red', '빨간펜', '#e0262e'], ['blue', '파란펜', '#2b48c8'], ['pencil', '연한 자국', '#9a9a9e'], ['mode', '색상']];
const HINTS = {
  corner: '네모의 모서리나 변을 끌어 남길 곳을 맞추세요. 종이가 비뚤면 세밀 조정을 켜세요.', auto: "기울기를 맞추고 그림자·채점·손글씨를 지운 뒤 문제를 찾아 둔 모습이에요. 마음에 안 드는 곳은 실행 취소하거나 아래 탭에서 고치고, 다 됐으면 오른쪽 위 버튼을 누르세요.", fine: '네 점을 하나씩 끌어 비뚤어진 종이 끝에 맞추세요. 반듯하게 펴집니다.', t: '글자를 넣을 자리를 톡 누르세요. 넣은 글자는 끌어서 옮길 수 있어요.', pclean: '여기서 바꾼 값은 이 사진의 모든 문제에 함께 적용돼요.', clean: "연필 풀이는 '지우개'의 손글씨로 골라 지우세요. '연한 자국'을 올리면 흐린 인쇄도 함께 지워질 수 있어요.",
  h: '주황색이 손글씨로 보이는 곳이에요. 톡 눌러 빼거나 더하고, 끌어서 한꺼번에 고를 수 있어요.', q: '끌어서 네모를 그리면 그 안이 하얗게 지워져요.', e: '문지른 곳이 하얗게 지워져요. 두 손가락으로 확대하고 옮길 수 있어요.', r: '지운 글씨를 되살려요. 그 자리의 펜 자국도 함께 보여요.',
  crop: '빈 곳을 끌어 문제를 감싸는 박스를 그리세요. 박스를 누르면 옮기거나 크기를 바꿀 수 있어요.'
};
// 실행 취소용 상태 복사본. 획은 만든 뒤 고치지 않으므로 배열만 복사한다
const snap = p => ({ rot: p.rot, pts: p.pts.map(a => a.slice()), whole: p.whole, conf: p.conf, filter: { ...p.filter }, strokes: p.strokes.slice(), boxes: p.boxes.map(b => ({ ...b })) });
views.edit = async v => {
  await loadFolder(v.folder); const i = F.photos.findIndex(p => p.id === v.photo), photo = F.photos[i]; if (!photo) return go2folder();
  ed = { photo, i, tab: v.tool || (photo.conf < .55 && !photo.whole && !photo.edited ? 'corner' : 'auto'), show: 'clean', adj: 'white', v: { s: 1, x: 0, y: 0 }, size: [1, 1], ptr: new Map(), tool: 'h', brush: pref('psc-brush') * 1 || 28, hist: [], fut: [], last: snap(photo), hints: new Map(), sel: null, k: null, tx: null, base: mkCanvas(1, 1), disp: mkCanvas(1, 1), soft: mkCanvas(1, 1), softKey: '', busy: 0 };
  const e = ed;
  app.innerHTML = `<header class="top et"><button class="ib" data-a="back" aria-label="뒤로">${ic('back')}</button><button class="ib" data-a="undo" aria-label="실행 취소" disabled>${ic('undo')}</button><button class="ib" data-a="redo" aria-label="다시 실행" disabled>${ic('redo')}</button>
    <div class="status"><span class="busy" hidden></span><span id="toast" role="status" aria-live="polite"></span><span class="idle"><b class="nm">${esc(photo.name)}</b><span class="saved">${Store.temporary ? '임시 보관' : '자동 저장'}</span></span></div><button class="btn s p" data-a="done">완료</button></header>
    <div class="work ew"><div class="stage"><div class="sheet"></div><svg class="over" aria-hidden="true"></svg><canvas class="lens" width="256" height="256" hidden></canvas><div class="brush" hidden></div>
      <div class="boxbar" hidden><button class="d" data-a="boxDel">${ic('trash')}삭제</button><button data-a="boxMerge">${ic('merge')}합치기</button><button data-a="boxSplit">${ic('split')}나누기</button></div>
      <button class="hold" aria-pressed="false" hidden>원본</button><div class="zoom"><button class="ib" data-a="zoom" data-z="0.7" aria-label="축소">${ic('minus')}</button><button class="ib" data-a="zoom" data-z="0" aria-label="화면에 맞추기">${ic('fit')}</button><button class="ib" data-a="zoom" data-z="1.45" aria-label="확대">${ic('plus')}</button></div></div>
    <div class="tip" hidden></div><div class="thumbs" ${F.photos.length < 2 ? 'hidden' : ''}>${F.photos.map(p => `<button data-a="openThumb" data-id="${p.id}" aria-label="${esc(p.name)}" aria-current="${p === photo}" class="${p.ok ? 'ok' : ''}"><img alt="" src="${p.thumb}"></button>`).join('')}</div>
    <div class="probs" hidden></div><div class="panel"></div><nav class="tools" aria-label="도구">${TOOLS.map(([k, t, i]) => `<button data-a="sub" data-t="${k}">${ic(i)}<span>${t}</span></button>`).join('')}</nav></div>`;
  e.stage = $('.stage'); e.sheet = $('.sheet'); e.svg = $('.over'); e.ro = new ResizeObserver(() => { if (ed === e) fit(); }); bindStage(e);
  const cur = $('.thumbs [aria-current=true]'); if (cur) cur.scrollIntoView({ block: 'nearest', inline: 'center' });
  // 원본: 누르고 있는 동안만 보여 준다
  const hold = $('.hold'), on = v => { if (ed === e) setShow(v ? 'orig' : 'clean'); };
  hold.addEventListener('pointerdown', x => { x.preventDefault(); try { hold.setPointerCapture(x.pointerId); } catch (_) {} on(true); }); for (const n of ['pointerup', 'pointercancel', 'lostpointercapture', 'blur']) hold.addEventListener(n, () => on(false));
  hold.addEventListener('keydown', x => { if (x.key === ' ' || x.key === 'Enter') { x.preventDefault(); on(true); } }); hold.addEventListener('keyup', () => on(false)); hold.addEventListener('contextmenu', x => x.preventDefault());
  panel(); e.ro.observe(e.stage); reopen(e).catch(x => { console.error(x); if (ed === e) info('사진을 열지 못했어요', '폴더로 돌아갔다가 다시 열어 주세요.'); });
};
acts.openThumb = b => { if (b.dataset.id !== ed.photo.id) go({ n: 'edit', folder: view.folder, photo: b.dataset.id }); };
// 편집 한 번을 기록한다. 바꾼 뒤에 부른다
function rec() { const e = ed; e.hist.push(e.last); if (e.hist.length > 50) e.hist.shift(); e.last = snap(e.photo); e.fut = []; histBtns(); }
function histBtns() { const u = $('[data-a=undo]'), r = $('[data-a=redo]'); if (u) { u.disabled = !ed.hist.length; r.disabled = !ed.fut.length; } }
async function travel(from, to) {
  const e = ed, p = e.photo; if (!from.length || e.putting) return; to.push(e.last); const s = e.last = from.pop(), was = shape(p), rot = p.rot, fk = JSON.stringify(p.filter);
  Object.assign(p, snap(s)); if (!p.boxes.some(b => b.id === e.sel)) e.sel = null; e.pick = null; e.tx = null; if (e.k !== null && !p.boxes[e.k]) leaveDetail(); touch(); panel();
  if (was !== shape(p)) { if (e.tab === 'corner' && rot === p.rot) overlay(); else await reopen(e); }
  else if (e.warped !== shape(p)) await reopen(e); // 모서리를 바꾼 뒤에는 새 종이 위치로 다시 그린다
  else if (fk !== JSON.stringify(p.filter)) { if (e.orig) await reclean(e); }
  else if (e.level) { if (p.strokes.some(k => k.r)) await needSoft(e); if (ed === e) compose(e); }
  if (ed === e && e.k !== null && e.boxKey !== JSON.stringify(p.boxes[e.k])) fit();
  if (ed === e && e.tab === 'erase' && e.tool === 'h') handStart(e);
}
const go2folder = () => views.folder(view = { n: 'folder', id: view.folder, tab: 'photos' });
function busy(e, on, text = '정리하는 중…') { e.busy += on ? 1 : -1; const b = $('.busy'); if (!b) return; if (on) b.textContent = text; b.hidden = e.busy <= 0; }
const shape = p => JSON.stringify([p.pts, p.rot]);
// 여는 도중 모서리가 또 바뀌면 마지막 상태로 한 번 더 연다. 화면을 떠났으면 조용히 그만둔다
function reopen(e) {
  e.stage.dataset.dirty = 1; if (e.opening) return e.opening; busy(e, true, '사진을 펴는 중…');
  return e.opening = (async () => {
    try {
      let key;
      do {
        key = shape(e.photo); const r = await openPage({ id: e.photo.id, rot: e.photo.rot, pts: e.photo.pts.map(a => a.slice()) }, () => ed === e); if (!r) return;
        if (ed !== e) { free(r.src); free(r.orig); return; } free(e.src); free(e.orig); e.src = r.src; e.orig = r.orig; e.warped = key; e.softKey = ''; e.stale = true; mount();
        if (e.photo.todo && !e.photo.ori && e.tab !== 'corner' && key === shape(e.photo)) await autoTurn(e, key);
      } while (key !== shape(e.photo));
      await reclean(e); if (ed === e) { orientHint(e); enter(e); }
    } finally { e.opening = null; busy(e, false); if (e.level === 2 && !e.run && !e.want) delete e.stage.dataset.dirty; }
  })();
}
// 글줄 방향을 보고 회전을 제안한다. 사진마다 한 번만 판단하고, 돌리는 것은 사용자가 정한다
async function orientHint(e) {
  const p = e.photo; if (ed !== e) return;
  if (!p.ori) { const key = shape(p), r = await Eng.call('orient', { params: p.filter }).catch(() => null); if (ed !== e || !r || key !== shape(p)) return; p.ori = { turn: r.turn, tilt: Math.abs(r.tilt) >= 1.2 && Math.abs(r.tilt) < 20 ? +r.tilt.toFixed(1) : 0 }; if (!saveT) Store.write([['put', 'photos', p]]).catch(() => {}); }
  const { turn, tilt, done } = p.ori, t = $('.tip'); if (done || (!turn && !tilt)) { t.hidden = true; return; }
  t.innerHTML = `<span>${turn === 180 ? '글줄이 거꾸로 뒤집힌 것 같아요' : turn ? '글줄이 옆으로 누운 것 같아요' : `글줄이 ${Math.abs(tilt)}° 기울었어요`}</span><button data-a="turn">${turn ? '바로 세우기' : '수평 맞추기'}</button><button data-a="noturn" aria-label="제안 닫기">${ic('x')}</button>`; t.hidden = false;
}
acts.noturn = () => { ed.photo.ori.done = 1; $('.tip').hidden = true; touch(true); };
function applyTurn(e, turn, tilt) {
  const p = e.photo; for (let i = 0; i < turn; i += 90) rotate(p);
  if (tilt) { let W = e.orig.width, H = e.orig.height; if (turn % 180) [W, H] = [H, W]; const a = tilt * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), m = G.squareToQuad(p.pts); setCorners(p, [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => G.applyH(m, .5 + (x * W * c - y * H * s) / 2 / W, .5 + (x * W * s + y * H * c) / 2 / H))); }
  touch(true); rec();
}
acts.turn = async () => { const e = ed, { turn, tilt } = e.photo.ori; if (e.opening) return; e.photo.ori.done = 1; $('.tip').hidden = true; applyTurn(e, turn, tilt); await reopen(e); toast('글줄에 맞춰 돌렸어요'); };
/* ---------- 처음 여는 사진: 할 수 있는 정리를 모두 해 둔 모습으로 보여 준다. 단계마다 실행 취소로 되돌릴 수 있다 ---------- */
async function autoTurn(e, key) {
  const p = e.photo, r = await Eng.call('orient', { params: p.filter }).catch(() => null); if (ed !== e || !r || key !== shape(p) || e.tab === 'corner') return;
  const turn = r.turn, tilt = Math.abs(r.tilt) >= 1.2 && Math.abs(r.tilt) < 20 ? +r.tilt.toFixed(1) : 0; p.ori = { turn, tilt, done: 1 }; if (!turn && !tilt) return;
  applyTurn(e, turn, tilt); (e.did = e.did || []).push(turn ? '바로 세움' : '수평 맞춤');
}
async function autoFirst(e) {
  const p = e.photo, did = e.did = e.did || [];
  try {
    const r = await scan(e); if (!r || ed !== e || e.tab === 'corner' || !p.todo) return; if (!r.guarded) { guard(e, r); fractions(e, r); sums(e, r); }
    const l = p.strokes.length ? [] : r.items.filter(t => t.k === 2 && !t.print);
    if (l.length) { p.strokes.push({ c: 1, w: +r.pen.toFixed(5), p: l.flatMap(t => t.p) }); l.forEach(t => t.gone = true); e.pick = null; compose(e); touch(); rec(); did.push(`손글씨 ${l.length}조각 지움`); }
    if (!p.boxes.length && !p.auto) { p.auto = 1; if (r.boxes.length) { p.boxes = r.boxes.map(b => ({ id: uid(), ...b })); touch(); rec(); did.push(`문제 ${p.boxes.length}개 찾음`); } }
  } catch (x) { console.error(x); }
  if (ed !== e || e.tab === 'corner') return; delete p.todo; touch(true); panel(); if (did.length) toast(`자동 정리: ${did.join(' · ')}`); e.did = null;
}
// 가장 마지막 요청만 처리한다. 슬라이더를 움직이는 동안은 작은 미리보기, 손을 떼면 원래 크기
function reclean(e, preview) {
  e.want = preview ? 1 : 2; e.stage.dataset.dirty = 1; if (e.run) return e.run;
  return e.run = (async () => {
    try {
      while (e.want && ed === e) {
        const pv = e.want === 1; e.want = 0; const params = { ...e.photo.filter }; if (!pv) busy(e, true);
        try { const r = await Eng.call('clean', { params, preview: pv }); if (ed !== e) return; putPixels(e.base, r); e.level = pv ? 1 : 2; if (e.photo.strokes.some(s => s.r)) await needSoft(e); compose(e); } finally { if (!pv) busy(e, false); }
      }
    } finally { e.run = null; if (e.level === 2 && !e.want && !e.opening) delete e.stage.dataset.dirty; }
  })();
}
async function needSoft(e) {
  if (ed !== e) return;
  const f = e.photo.filter, key = [f.mode, f.white, e.level, e.warped].join(); if (e.softKey === key) return;
  busy(e, true, '복원할 글씨를 준비하는 중…');
  try { const r = await Eng.call('clean', { params: softParams(f), preview: e.level === 1 }); if (ed !== e) return; putPixels(e.soft, r); e.softKey = key; } finally { busy(e, false); }
}
function compose(e) { const { base, disp } = e; if (disp.width !== base.width || disp.height !== base.height) { disp.width = base.width; disp.height = base.height; } const x = disp.getContext('2d'); x.drawImage(base, 0, 0); paint(x, e.photo.strokes, e.softKey ? e.soft : null); if (e.stale || e.tab === 'corner') { e.stale = false; layer(e); if (e.sheet.contains(e.disp)) overlay(); } }
let saveT = 0;
function touch(photoOnly) { const p = ed.photo; if (!photoOnly) p.rev++; p.edited = true; setSaved('저장 중…'); clearTimeout(saveT); saveT = setTimeout(flush, 500); }
async function flush() { if (!saveT || !ed) return; clearTimeout(saveT); saveT = 0; try { await Store.write([['put', 'photos', ed.photo]]); setSaved(Store.temporary ? '임시 보관' : '저장됨'); } catch (e) { await saveFailed(e); } }
addEventListener('pagehide', flush); document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); });
async function settle(e) { if (e.warped !== shape(e.photo)) await reopen(e); else if (e.level !== 2 || e.run) await reclean(e); }
async function leaveEditor() {
  const e = ed, p = e.photo;
  try {
    if (!e.orig) { clearTimeout(saveT); saveT = 0; if (p.edited) await Store.write([['put', 'photos', p]]); } else if (p.edited) {
      const has = p.rev !== p.cutsRev && F.cuts.some(c => c.photoId === p.id); if (has) await settle(e);
      if (e.level) p.thumb = thumb(e.disp); clearTimeout(saveT); saveT = 0;
      if (has) await writeCuts(p, e.disp, e.orig, false); else await Store.write([['put', 'photos', p]]);
      const f = await Store.get('folders', p.folderId); f.updated = Date.now(); f.cover = F.photos[0] === p ? p.thumb : f.cover; await Store.write([['put', 'folders', f]]);
    }
  } catch (x) { await saveFailed(x); }
  ed = null; e.ro.disconnect(); [e.src, e.orig, e.base, e.disp, e.soft, e.hl].forEach(free); Eng.call('close').catch(() => {});
}
acts.sub = b => setTab(b.dataset.t);
async function setTab(t) {
  const e = ed; if (!e) return; const same = e.tab === t, p = e.photo; if (same) return; const k = e.k; if (t !== 'erase' && t !== 'clean') e.k = null; e.tab = t; e.sel = t === 'crop' && k !== null && p.boxes[k] ? p.boxes[k].id : null; e.tx = null; e.show = 'clean'; if (t === 'corner') e.fine = undefined;
  // 탭을 옮기는 것만으로는 어떤 수정도 바뀌지 않는다. 사진 줄의 작은 그림도 지금 모습으로 바꾼다
  if (e.level === 2 && !e.run && !e.stale && p.edited && e.warped === shape(p)) { p.thumb = thumb(e.disp); const m = $(`.thumbs [data-id="${p.id}"] img`); if (m) m.src = p.thumb; }
  panel(); if (!e.src || same) return; mount();
  if (t !== 'corner' && (e.opening || e.warped !== shape(e.photo) || p.todo && !p.ori)) reopen(e).catch(x => console.error(x)); else enter(e);
}
// 탭에 들어왔거나 사진이 막 열렸을 때 필요한 자동 작업
function enter(e) {
  if (e.photo.todo && e.tab !== 'corner') { if (!e.first) e.first = autoFirst(e).finally(() => { e.first = null; if (ed === e) enter(e); }); return; }
  mark(e); if (e.tab === 'erase' && e.tool === 'h') handStart(e); if (e.tab === 'crop' && !e.photo.boxes.length && !e.photo.auto) findBoxes(e); }
async function findBoxes(e) {
  const r = await scan(e); if (!r || ed !== e || e.tab !== 'crop') return; const p = e.photo; p.auto = 1; const old = p.boxes; e.sel = null;
  if (!r.boxes.length) { touch(true); toast('문제를 찾지 못했어요. 직접 그려 주세요'); return; }
  p.boxes = r.boxes.map(b => ({ id: uid(), ...b })); touch(); rec(); panel(); toast(`문제 ${p.boxes.length}개를 찾았어요`);
}
acts.findBoxes = async () => { const e = ed; if (!e.src) return; if (e.photo.boxes.length && !await ask({ title: '박스를 다시 찾을까요?', text: '지금 있는 박스는 새로 찾은 박스로 바뀌어요.', acts: [['취소', null], ['다시 찾기', true, 'p']] })) return; if (ed === e) findBoxes(e); };
acts.boxMerge = () => { const p = ed.photo, a = p.boxes.find(b => b.id === ed.sel), i = p.boxes.indexOf(a), o = p.boxes[i + 1]; if (!o) return; const x = Math.min(a.x, o.x), y = Math.min(a.y, o.y); Object.assign(a, { w: Math.max(a.x + a.w, o.x + o.w) - x, h: Math.max(a.y + a.h, o.y + o.h) - y, x, y }); p.boxes.splice(i + 1, 1); touch(); rec(); panel(); };
// 가운데에서 가장 가까운 빈 줄을 찾아 위아래로 나눈다
acts.boxSplit = () => {
  const e = ed, p = e.photo, a = p.boxes.find(b => b.id === e.sel); if (!a) return; const D = e.disp, X = Math.round(a.x * D.width), Y = Math.round(a.y * D.height), w = Math.max(1, Math.round(a.w * D.width)), h = Math.max(4, Math.round(a.h * D.height)), d = D.getContext('2d').getImageData(X, Y, w, h).data, q = [];
  for (let y = 0; y < h; y++) { let n = 0; for (let x = 0; x < w; x += 2) if (d[(y * w + x) * 4] < 150) n++; q.push(n); }
  let best = h >> 1, bs = -1e9, from = -1; for (let y = 0; y <= h; y++) { if (y < h && q[y] <= 1) { if (from < 0) from = y; } else if (from >= 0) { const m = (from + y) / 2, s = Math.min((y - from) / h, .12) * 4 - Math.abs(m / h - .5); if (m > h * .1 && m < h * .9 && s > bs) { bs = s; best = m; } from = -1; } }
  const k = best / h; p.boxes.splice(p.boxes.indexOf(a) + 1, 0, { id: uid(), x: a.x, w: a.w, y: a.y + a.h * k, h: a.h * (1 - k) }); a.h *= k; touch(); rec(); panel();
};
// 모서리 탭: 지금까지 정리하고 지운 결과를 사진 위 제자리에 겹친다. 네모를 끄는 동안에도 결과는 종이에 붙어 있다
function layer(e) {
  const d = e.disp.style; if (e.tab !== 'corner') { d.cssText = ''; return; } if (!e.src || !e.warped) return;
  const W = e.src.width, H = e.src.height, w = e.disp.width, h = e.disp.height, q = JSON.parse(e.warped)[0].map(([x, y]) => [x * W, y * H]), m = G.squareToQuad(q), k = m[8] || 1, [a, b, c, f, g, i, u, v] = m.map(z => z / k);
  d.cssText = `inset:auto;left:0;top:0;width:${w}px;height:${h}px;transform-origin:0 0;transform:matrix3d(${[a / w, f / w, 0, u / w, b / h, g / h, 0, v / h, 0, 0, 1, 0, c, i, 0, 1].map(z => +z.toPrecision(10)).join()})`;
}
function mount() {
  const e = ed, s = e.sheet; s.replaceChildren(...(e.tab === 'corner' ? [e.src, e.disp] : [e.orig, e.disp])); layer(e); const c = e.tab === 'corner' ? e.src : e.orig; e.size = [c.width, c.height]; if (e.tab === 'corner' && e.fine === undefined) { e.fine = skew(e) > 15; panel(); } fit();
}
function hint(k) {
  const e = ed; if (!e.hints.has(k)) { e.hints.set(k, !pref('psc-hint-' + k)); pref('psc-hint-' + k, '1'); }
  return e.hints.get(k) ? `<p class="hint"><span>${HINTS[k]}</span><button data-a="hintOk" data-k="${k}" aria-label="설명 닫기">${ic('x')}</button></p>` : '';
}
acts.hintOk = b => { ed.hints.set(b.dataset.k, false); panel(); };
// 고른 도구의 옵션만 도구 줄 위에 보여 준다
function panel() {
  const e = ed, p = e.photo, el = $('.panel'), f = p.filter, t = e.tab, many = F.photos.length > 1;
  document.querySelectorAll('.tools button').forEach(b => b.setAttribute('aria-pressed', b.dataset.t === t)); histBtns(); probs();
  const chips = (a, l, cur, name) => `<div class="chips" role="group" aria-label="${name}">${l.map(([k, n, c]) => `<button data-a="${a}" data-k="${k}" aria-pressed="${k === cur}">${c ? `<i style="background:${c}"></i>` : ''}${n}</button>`).join('')}</div>`;
  const all = many ? `<button class="btn s" data-a="applyAll" aria-label="모든 사진에 적용">모두 적용</button>` : '';
  let h;
  if (t === 'auto') h = hint('auto') + `<div class="row fit"><button class="btn s" data-a="autoSet" ${isAuto(p) ? 'disabled' : ''}>추천 값으로 정리</button>${all}</div>`;
  else if (t === 'corner') h = (p.whole && !e.fine && p.pts.flat().every(v => v === 0 || v === 1) ? `<p class="hint"><span>종이 끝이 보이지 않아 사진 전체를 쓰고 있어요. 네모를 끌어 남길 곳만 잡아 주세요.</span></p>` : hint(e.fine ? 'fine' : 'corner')) + `<div class="row fit"><button class="btn s" data-a="detect">다시 찾기</button><button class="btn s" data-a="whole">사진 전체</button><button class="btn s" data-a="rotate">회전</button><button class="btn s tog" data-a="fine" aria-pressed="${!!e.fine}">세밀 조정</button></div>`;
  else if (t === 'clean') { const a = ADJ.find(x => x[0] === e.adj); h = hint(e.k === null ? 'clean' : 'pclean') + chips('adj', ADJ, e.adj, '조절할 항목') + `<div class="row one">${e.adj === 'mode' ? `<div class="seg" role="group" aria-label="색상">${[['gray', '회색조'], ['color', '컬러 유지'], ['bw', '선명 흑백']].map(([k, n]) => `<button data-a="mode" data-k="${k}" aria-pressed="${k === f.mode}">${n}</button>`).join('')}</div>` : `<label class="sl"><input type="range" min="0" max="100" value="${f[e.adj]}" data-f="${e.adj}" aria-label="${a[3] || a[1]}" style="--v:${f[e.adj]}%"><output>${f[e.adj]}</output></label>`}${all}</div>`; }
  else if (t === 'erase') h = hint(e.tool) + chips('tool', [['h', '손글씨'], ['q', '네모'], ['e', '지우개'], ['r', '복원'], ['t', '글자']], e.tool, '지우기와 글자 넣기') + (e.tool === 'h' ? `<div class="row"><button class="btn s" data-a="handNone" ${e.pick && e.pick.size ? '' : 'disabled'}>선택 해제</button><button class="btn s p" data-a="handGo" ${e.pick && e.pick.size ? '' : 'disabled'}>선택한 ${e.pick ? e.pick.size : 0}조각 지우기</button></div>` : e.tool === 'q' ? '' : e.tool === 't' ? textRow(e) : `<div class="row one"><label class="sl"><input type="range" min="6" max="120" value="${e.brush}" data-b aria-label="굵기" style="--v:${(e.brush - 6) / 1.14}%"><output>${e.brush}</output></label></div>`);
  else h = hint('crop') + `<div class="row fit"><button class="btn s" data-a="findBoxes">자동 찾기</button><button class="btn s" data-a="boxAll">페이지 전체</button>${p.boxes.length ? `<button class="btn s p" data-a="detail">다음 · 문제 ${p.boxes.length}개</button>` : '<button class="btn s p" data-a="put">통째로 담기</button>'}</div>`;
  el.innerHTML = h; const on = $('.chips [aria-pressed=true]', el); if (on) { const c = on.parentNode; c.scrollLeft = on.offsetLeft - c.offsetLeft - (c.clientWidth - on.offsetWidth) / 2; } overlay();
}
/* ---------- 문제별 수정: 영역을 잡은 다음 단계. 문제 하나만 크게 보며 지우고 글자를 넣는다 ---------- */
function probs() {
  const e = ed, n = e.photo.boxes.length, on = e.k !== null, s = $('.probs'), d = $('.top .btn.p'); $('.ew').classList.toggle('prob', on); s.hidden = !on; $('.thumbs').hidden = on || F.photos.length < 2;
  $('.tools [data-t=crop] span').textContent = on ? '영역 다시' : '문제 자르기'; d.textContent = on ? '담기' : nextOf(e) ? '다음 사진' : '완료'; d.dataset.a = on ? 'put' : 'done'; if (!on) return;
  const old = $('.pl', s), x = old ? old.scrollLeft : 0;
  s.innerHTML = `<div class="pl" role="group" aria-label="문제 고르기">${e.photo.boxes.map((b, i) => `<button data-a="prob" data-i="${i}" aria-current="${i === e.k}" aria-label="${i + 1}번 문제">${i + 1}</button>`).join('')}</div>${e.k < n - 1 ? `<button class="btn s p" data-a="prob" data-i="${e.k + 1}">다음 문제</button>` : `<button class="btn s p" data-a="put">${n}개 담기</button>`}`;
  const l = $('.pl', s), c = $('[aria-current=true]', l); l.scrollLeft = x; if (c.offsetLeft - l.offsetLeft < l.scrollLeft || c.offsetLeft - l.offsetLeft + c.offsetWidth > l.scrollLeft + l.clientWidth) l.scrollLeft = c.offsetLeft - l.offsetLeft - l.clientWidth / 2 + 22;
}
acts.detail = () => { const e = ed, p = e.photo; if (!e.orig || !p.boxes.length) return; e.k = Math.max(0, p.boxes.findIndex(b => b.id === e.sel)); e.tool = 'h'; e.pick = null; setTab('erase'); };
acts.prob = b => { const e = ed; e.k = +b.dataset.i; e.tx = null; e.pick = null; panel(); fit(); mark(e); if (e.tab === 'erase' && e.tool === 'h') handStart(e); };
function leaveDetail() { setTab('crop'); }
// 문제별 수정에서는 그 문제 안의 조각만 다룬다
const inProb = (e, t) => { if (e.k === null) return true; const b = e.photo.boxes[e.k], x = t.x + t.w / 2, y = t.y + t.h / 2; return !!b && x > b.x && x < b.x + b.w && y > b.y && y < b.y + b.h; };
/* ---------- 글자 넣기 ---------- */
const SYM = '÷×□■▲●★※㉠㉡㉢㉣①②③④⑤°', textAt = e => e.tx && e.photo.strokes.includes(e.tx) ? e.tx : null;
function textRow(e) {
  const s = textAt(e); if (!s) return `<div class="row"><button class="btn s p" data-a="textNew">${ic('plus')}글자 넣기</button></div>`;
  const v = Math.round(clamp(textBox(s, ...e.size).fs / e.size[1] * 1000, 6, 80)); return `<div class="row one"><label class="sl"><input type="range" min="6" max="80" value="${v}" data-ts aria-label="글자 크기" style="--v:${(v - 6) / .74}%"><output>${v}</output></label><button class="btn s" data-a="textEdit">수정</button><button class="btn s d" data-a="textDel">삭제</button></div>`;
}
async function askText(title, val) {
  let box; const v = await ask({ title, html: `<textarea class="ta" rows="3" maxlength="500" aria-label="넣을 글자">${esc(val)}</textarea><div class="sym" role="group" aria-label="기호 넣기">${[...SYM].map(c => `<button type="button" data-c="${c}">${c}</button>`).join('')}</div>`, acts: [['취소', null], [val ? '바꾸기' : '넣기', true, 'p']],
    onOpen: d => { box = $('.ta', d); box.focus(); box.setSelectionRange(val.length, val.length); $('.sym', d).addEventListener('click', x => { const b = x.target.closest('[data-c]'); if (!b) return; box.setRangeText(b.dataset.c, box.selectionStart, box.selectionEnd, 'end'); box.focus(); }); } });
  return v ? box.value.replace(/\r/g, '').replace(/^\n+|\s+$/g, '') : null;
}
// 획은 만든 뒤 고치지 않으므로(실행 취소) 바꿀 때마다 새 것으로 갈아 끼운다
function swapText(e, n) { const l = e.photo.strokes, i = l.indexOf(e.tx); if (i < 0) return; l[i] = e.tx = n; }
const textDone = e => { compose(e); touch(); rec(); panel(); };
async function newText(e, x, y) {
  const t = await askText('글자 넣기', ''); if (!t || ed !== e) return; const r = await scan(e).catch(() => null); if (ed !== e) return;
  const last = [...e.photo.strokes].reverse().find(s => s.t !== undefined), h = last ? textBox(last, ...e.size).fs / e.size[1] : clamp((r && r.th || .014) * 1.18, .008, .06), s = { t, p: [x, y - h / 2, x, y + h / 2] }, b = textBox(s, ...e.size), area = e.k !== null ? e.photo.boxes[e.k] : { x: 0, w: 1 }; // 오른쪽으로 넘치면 안으로 당긴다
  const over = x + b.w / e.size[0] - (area.x + area.w); if (over > 0) s.p[0] = s.p[2] = Math.max(area.x, x - over); s.p = s.p.map(v => +v.toFixed(5)); e.photo.strokes.push(s); e.tx = s; textDone(e);
}
acts.textNew = () => { const e = ed, r = e.stage.getBoundingClientRect(); if (!e.level) return; newText(e, clamp((r.width * .3 - e.v.x) / e.v.s / e.size[0], .02, .9), clamp((r.height * .5 - e.v.y) / e.v.s / e.size[1], .02, .96)); };
acts.textEdit = async () => { const e = ed, s = textAt(e); if (!s) return; const t = await askText('글자 수정', s.t); if (t === null || ed !== e || !textAt(e)) return; if (!t) return acts.textDel(); if (t !== s.t) { swapText(e, { ...e.tx, t }); textDone(e); } };
acts.textDel = () => { const e = ed, l = e.photo.strokes, i = l.indexOf(e.tx); if (i < 0) return; l.splice(i, 1); e.tx = null; textDone(e); };
function hitText(e, x, y) { // 화면 좌표의 글자. 작은 글자도 누를 수 있게 둘레를 넓게 잡는다
  const X = (x - e.v.x) / e.v.s, Y = (y - e.v.y) / e.v.s, m = 12 / e.v.s; return [...e.photo.strokes].reverse().find(s => { if (s.t === undefined) return false; const b = textBox(s, ...e.size), c = Math.cos(-b.ang), n = Math.sin(-b.ang), u = (X - b.x) * c - (Y - b.y) * n, v = (X - b.x) * n + (Y - b.y) * c; return u > -m && u < b.w + m && v > -m && v < b.h + m; });
}
const soon = e => { if (!e.raf) e.raf = requestAnimationFrame(() => { e.raf = 0; if (ed === e && e.level) compose(e); }); };
const isAuto = p => Object.keys(FILTER).every(k => p.filter[k] === FILTER[k]);
acts.autoSet = () => { const e = ed; Object.assign(e.photo.filter, FILTER); touch(); rec(); panel(); if (e.orig) reclean(e); toast('추천 값으로 정리했어요'); };
acts.adj = b => { ed.adj = b.dataset.k; panel(); };
app.addEventListener('input', x => {
  const t = x.target; if (!ed || t.type !== 'range') return; t.nextElementSibling.textContent = t.value; t.style.setProperty('--v', (t.value - t.min) / (t.max - t.min) * 100 + '%');
  if (t.dataset.f) { ed.photo.filter[t.dataset.f] = +t.value; touch(); if (ed.orig) reclean(ed, true); }
  else if (t.dataset.ts !== undefined) { const s = textAt(ed); if (!s) return; const [w, h] = ed.size, b = textBox(s, w, h), k = t.value / 1000 * h / b.fs; swapText(ed, { ...s, p: [s.p[0], s.p[1], ...[(s.p[2] - s.p[0]) * k + s.p[0], (s.p[3] - s.p[1]) * k + s.p[1]].map(v => +v.toFixed(5))] }); soon(ed); overlay(); }
  else { ed.brush = +t.value; pref('psc-brush', t.value); const r = ed.stage.getBoundingClientRect(); ring(r.width / 2, r.height / 2); clearTimeout(ed.rt); ed.rt = setTimeout(() => ed && ring(), 700); }
});
app.addEventListener('change', x => { if (ed && x.target.dataset.ts !== undefined && textAt(ed)) textDone(ed); if (ed && x.target.dataset.f) { if (ed.orig) reclean(ed); rec(); } });
function setShow(k) { const e = ed; if (e.show === k) return; e.show = k; overlay(); mark(e); }
acts.mode = b => { const e = ed; if (e.photo.filter.mode === b.dataset.k) return; e.photo.filter.mode = b.dataset.k; touch(); rec(); panel(); if (e.orig) reclean(e); };
acts.applyAll = async () => {
  const e = ed, l = F.photos.filter(p => p !== e.photo); if (!await ask({ title: '이 설정을 모든 사진에 적용할까요?', text: `이 폴더의 다른 사진 ${l.length}장과 앞으로 올릴 사진에 같은 보정 값을 씁니다. 지우개와 박스는 그대로 둡니다.`, acts: [['취소', null], ['적용', true, 'p']] })) return;
  try { l.forEach(p => { p.filter = { ...e.photo.filter }; p.rev++; }); F.f.filter = { ...e.photo.filter }; await Store.write([...l.map(p => ['put', 'photos', p]), ['put', 'folders', F.f]]); toast('모든 사진에 적용했어요'); } catch (x) { saveFailed(x); }
};
acts.tool = async b => { const e = ed; e.tool = b.dataset.k; e.tx = null; panel(); mark(e); if (e.tool === 'h') return handStart(e); if (e.tool === 'r' && e.level) { await settle(e); await needSoft(e); } };
// 손글씨 고르기: 엔진이 고른 후보를 주황색으로 보여 주고, 지우는 것은 사용자가 확정한다
async function scan(e) {
  await settle(e); const f = e.photo.filter, key = [e.warped, f.red, f.blue, f.white].join(); if (ed !== e) return null; if (e.scanKey === key) return e.scan;
  busy(e, true, '글자를 살펴보는 중…'); try { const r = await Eng.call('analyze', { params: f }); if (ed !== e) return null; e.scanKey = key; e.pick = null; e.photo.th = r.th; return e.scan = r; } finally { busy(e, false); }
}
// 인쇄 줄 안에 나란히 놓인 비슷한 크기의 조각(문제 번호, =, 괄호)은 인쇄일 수 있어 자동으로 고르지 않는다. 손글씨면 톡 눌러 더할 수 있다
function guard(e, r) {
  if (r.guarded) return; r.guarded = 1; const H = r.th, k = e.orig.width / e.orig.height; if (!H) return;
  const flat = t => t.h < H * 1.45 && t.w * k < H * 6, row = r.items.filter(t => t.k === 1 && flat(t) && t.h > H * .45), all = r.items.filter(t => t.k === 1 && flat(t) && t.h > H * .2), mid = t => t.y + t.h / 2;
  for (let n = -1; n !== all.length;) { n = all.length; for (const t of r.items) { if (t.k !== 2 || t.print || !flat(t)) continue;
    if (all.some(q => t.y > q.y - H * .3 && t.y + t.h < q.y + Math.max(q.h, H) + H * .3 && Math.max(q.x - t.x - t.w, t.x - q.x - q.w) * k < H * 1.3) && row.filter(q => Math.abs(mid(q) - mid(t)) < H * .45 && Math.abs(q.x - t.x) * k < H * 16).length >= 4) { t.print = 1; all.push(t); } } }
}
// 줄 가운데 낀 분수(글자 사이의 빈칸에 위아래로 놓인 작은 숫자와 가로줄)도 인쇄로 본다
function fractions(e, r) {
  const H = r.th, k = e.orig.width / e.orig.height; if (!H) return; const mid = t => t.y + t.h / 2, row = r.items.filter(t => (t.k === 1 || t.print) && t.h > H * .45 && t.h < H * 1.45);
  for (const t of r.items) {
    if (t.k !== 2 || t.print || t.h > H * 1.2 || t.w * k > H * 1.8) continue; const near = row.filter(q => Math.abs(mid(q) - mid(t)) < H * 1.3 && Math.abs(q.x - t.x) * k < H * 16);
    const left = near.filter(q => q.x + q.w <= t.x + H * .15 / k && (t.x - q.x - q.w) * k < H * 1.6), right = near.filter(q => q.x >= t.x + t.w - H * .15 / k && (q.x - t.x - t.w) * k < H * 1.6);
    if (left.some(a => right.some(b => { const m = (mid(a) + mid(b)) / 2; return Math.abs(mid(a) - mid(b)) < H * .5 && !near.some(q => Math.abs(mid(q) - m) < H * .5 && q.x < t.x + t.w && q.x + q.w > t.x) && near.filter(q => Math.abs(mid(q) - m) < H * .5).length >= 5; }))) t.print = 1;
  }
}
// 세로셈: 크기가 똑같고 가로·세로로 줄이 맞는 숫자들은 인쇄로 본다
function sums(e, r) {
  const H = r.th, k = e.orig.width / e.orig.height; if (!H) return; const mid = t => t.y + t.h / 2, X = t => (t.x + t.w / 2) * k, l = r.items.filter(t => t.k === 2 && t.h > H * .55 && t.h < H && t.w * k > H * .25 && t.w * k < H * .75);
  const same = (a, b) => a !== b && Math.abs(a.h - b.h) < H * .065, row = (a, b) => same(a, b) && Math.abs(mid(a) - mid(b)) < H * .1 && Math.abs(X(a) - X(b)) < H * 3, col = (a, b) => same(a, b) && Math.abs(X(a) - X(b)) < H * .3 && Math.abs(mid(a) - mid(b)) < H * 3.6;
  const on = new Set(l.filter(a => l.some(b => row(a, b)) && l.some(b => col(a, b)))); for (let n = -1; n !== on.size;) { n = on.size; for (const a of l) if ([...on].some(b => row(a, b))) on.add(a); }
  if (on.size < 4) return; const g = [...on]; for (const t of g) t.print = 1;
  for (const t of r.items) { // 숫자 옆의 +·−, 숫자 줄 사이의 가로줄, 끊어진 숫자 조각
    if (t.k !== 2 || t.print) continue; const w = t.w * k, m = mid(t), beside = g.filter(b => Math.abs(mid(b) - m) < H * .3);
    if (w < H * .9 && t.h < H * .85 && beside.some(b => { const d = X(b) - X(t); return d > 0 && d < H * 1.8; }) && beside.length > 1) t.print = 1;
    else if (w > H * 2 && w < H * 9 && t.h < H * .3 && g.filter(b => X(b) > t.x * k && X(b) < t.x * k + w && Math.abs(mid(b) - m) < H * 1.5).length > 1) t.print = 1;
  }
}
async function handStart(e) {
  if (!e.src) return; const r = await scan(e); if (!r || ed !== e || e.tab !== 'erase' || e.tool !== 'h') return; if (!r.guarded) { guard(e, r); fractions(e, r); sums(e, r); }
  const x = e.disp.getContext('2d', { willReadFrequently: true }), W = e.disp.width, H = e.disp.height, d = x.getImageData(0, 0, W, H).data; // 이미 지운 조각은 뺀다
  r.items.forEach(t => { let on = 0; for (let i = 0; i < t.p.length && !on; i += 4) for (let k = 0; k <= 4; k++) { const X = Math.min(W - 1, (t.p[i] + (t.p[i + 2] - t.p[i]) * k / 4) * W | 0), Y = Math.min(H - 1, t.p[i + 1] * H | 0); if (d[(Y * W + X) * 4] < 225) { on = 1; break; } } t.gone = !on; });
  if (!e.pick) e.pick = new Set(r.items.filter(t => t.k === 2 && !t.gone && !t.print && inProb(e, t))); else for (const t of e.pick) if (t.gone) e.pick.delete(t); panel(); mark(e);
}
function mark(e) {
  const on = e.tab === 'erase' && e.tool === 'h' && e.pick && e.show !== 'orig'; if (!e.hl) e.hl = mkCanvas(1, 1); if (!on) { e.hl.remove(); return; }
  const k = Math.min(1, 1700 / Math.max(e.disp.width, e.disp.height)); e.hl.width = e.disp.width * k; e.hl.height = e.disp.height * k; const x = e.hl.getContext('2d'); paint(x, [...e.pick].map(t => ({ c: 1, w: e.scan.pen, p: t.p, color: '#f07a13' }))); e.sheet.append(e.hl);
}
function pickAt(e, x, y, px) {
  const [w, h] = e.size; let best = null, bd = px; for (const t of e.scan.items) { if (t.gone || !inProb(e, t)) continue; const dx = Math.max(t.x - x, 0, x - t.x - t.w) * w, dy = Math.max(t.y - y, 0, y - t.y - t.h) * h; if (Math.hypot(dx, dy) > bd) continue; for (let i = 0; i < t.p.length; i += 4) { const d = Math.hypot(Math.max(t.p[i] - x, 0, x - t.p[i + 2]) * w, (t.p[i + 1] - y) * h); if (d < bd) { bd = d; best = t; } } }
  if (best) { e.pick.has(best) ? e.pick.delete(best) : e.pick.add(best); panel(); mark(e); }
}
acts.handNone = () => { ed.pick.clear(); panel(); mark(ed); };
acts.handGo = () => { const e = ed, l = [...e.pick]; if (!l.length) return; e.photo.strokes.push({ c: 1, w: +e.scan.pen.toFixed(5), p: l.flatMap(t => t.p) }); l.forEach(t => t.gone = true); e.pick.clear(); compose(e); touch(); rec(); panel(); mark(e); toast(`${l.length}조각을 지웠어요`); };
acts.undo = () => travel(ed.hist, ed.fut);
acts.redo = () => travel(ed.fut, ed.hist);
addEventListener('keydown', x => {
  if (!ed || modal) return; if ((x.ctrlKey || x.metaKey) && x.key.toLowerCase() === 'z') { x.preventDefault(); x.shiftKey ? acts.redo() : acts.undo(); }
  if ((x.key === 'Delete' || x.key === 'Backspace') && ed.sel && ed.tab === 'crop') { x.preventDefault(); acts.boxDel(); }
});
const corners = pts => { setCorners(ed.photo, pts); touch(true); rec(); panel(); };
// 네 점이 직사각형에서 얼마나 벗어났는지(가장 많이 틀어진 모서리의 각도)
function skew(e) { const q = e.photo.pts.map(([x, y]) => [x * e.src.width, y * e.src.height]); return Math.max(...q.map((a, i) => { const b = q[(i + 1) % 4], c = q[(i + 3) % 4], u = Math.atan2(b[1] - a[1], b[0] - a[0]) - Math.atan2(c[1] - a[1], c[0] - a[0]); return Math.abs(Math.abs(Math.atan2(Math.sin(u), Math.cos(u))) * 180 / Math.PI - 90); })); }
const HANDLES = [[0, 0], [1, 0], [1, 1], [0, 1], [.5, 0], [1, .5], [.5, 1], [0, .5]];
const handles = p => { const m = G.squareToQuad(p.pts); return HANDLES.map(([u, v]) => G.applyH(m, u, v)); };
// 세밀 조정을 끄면 비뚤어진 네 점을 반듯한 네모로 바꾼다
acts.fine = () => {
  const e = ed, p = e.photo; if (!e.src) return; e.fine = !e.fine; if (e.fine || skew(e) <= 15) return panel(); const X = p.pts.map(a => clamp(a[0], 0, 1)), Y = p.pts.map(a => clamp(a[1], 0, 1)), x0 = Math.min(...X), x1 = Math.max(...X), y0 = Math.min(...Y), y1 = Math.max(...Y); corners([[x0, y0], [x1, y0], [x1, y1], [x0, y1]]);
};
acts.detect = async () => { const e = ed; if (!e.src) return; const s = draw(e.src, e.src.width, e.src.height, 400), r = await Eng.call('detect', { img: pixels(s) }); free(s); if (ed !== e) return; e.photo.conf = r.conf; e.photo.whole = !!r.whole; e.fine = false; corners(r.pts); toast(r.conf < .55 ? '모서리를 찾지 못했어요. 직접 맞춰 주세요' : '모서리를 다시 찾았어요'); };
acts.whole = () => { ed.fine = false; corners([[0, 0], [1, 0], [1, 1], [0, 1]]); };
acts.rotate = async () => { const e = ed; if (!e.src || e.busy) return; rotate(e.photo); touch(true); rec(); await reopen(e); };
acts.boxAll = () => { const b = { id: uid(), x: 0, y: 0, w: 1, h: 1 }; ed.photo.boxes.push(b); ed.sel = b.id; touch(); rec(); panel(); };
acts.boxDel = () => { const p = ed.photo, i = p.boxes.findIndex(b => b.id === ed.sel), b = p.boxes[i]; if (!b) return; p.boxes.splice(i, 1); ed.sel = null; touch(); rec(); panel(); };
// next: 담은 뒤 다음 사진으로 넘어간다
async function putCuts(b, next) {
  const e = ed, p = e.photo; if (!e.orig || e.putting) return; e.putting = true; if (b) b.disabled = true;
  try {
    if (!p.boxes.length) p.boxes.push({ id: uid(), x: 0, y: 0, w: 1, h: 1 }); p.edited = p.ok = true; await settle(e); await scan(e).catch(() => {}); busy(e, true, '문제를 담는 중…'); clearTimeout(saveT); saveT = 0; let n; try { n = await writeCuts(p, e.disp, e.orig, true); } finally { busy(e, false); }
    F.cuts = await Store.inFolder('cuts', p.folderId); const nx = next && nextOf(e); await (nx ? toNext(nx) : go({ n: 'folder', id: view.folder, tab: 'cuts' })); toast(`문제 ${n}개를 담았어요${nx ? '. 다음 사진이에요' : ''}`);
  } catch (x) { await saveFailed(x); if (ed === e) panel(); } finally { e.putting = false; if (b) b.disabled = false; }
}
acts.put = b => putCuts(b, true);
// 문제만 자르는 차례(폴더의 '문제 자르기')에서는 아직 안 담은 사진만 이어서 연다
const nextOf = e => view.tool === 'crop' ? F.photos.slice(e.i + 1).find(p => !F.cuts.some(c => c.photoId === p.id)) : F.photos[e.i + 1];
const toNext = p => go({ n: 'edit', folder: view.folder, photo: p.id, tool: view.tool });
// 사진 한 장을 마친다. 묻지 않고 다음 사진으로 넘어가고, 문제를 어떻게 담을지는 마지막 사진에서 한 번만 묻는다
acts.done = async b => {
  const e = ed, p = e.photo, nx = nextOf(e); if (e.putting) return; if (e.orig) { p.ok = true; touch(true); }
  if (e.orig && p.boxes.length && (p.rev !== p.cutsRev || !F.cuts.some(c => c.photoId === p.id))) return putCuts(b, true);
  if (nx) { await toNext(nx); return toast(`${p.name}을 마쳤어요`); }
  const l = uncut(), id = view.folder; if (e.orig && l.length) {
    const many = l.length > 1, v = await ask({ title: '문제를 하나씩 잘라 담을까요?', text: `${F.photos.length > 1 ? '마지막 사진까지 왔어요. ' : ''}문제를 담아야 저장하거나 A4로 출력할 수 있어요.${many ? `\n아직 담지 않은 사진이 ${l.length}장 있어요.` : ''}`, vertical: true, acts: [['문제 자르기', 'crop', 'p'], [many ? `사진 ${l.length}장을 통째로 하나씩 담기` : '페이지 전체를 문제 하나로 담기', 'whole'], ['나중에 하기', 'later']] });
    if (ed !== e || !v) return; if (v === 'crop') return l[0] === p ? setTab('crop') : go({ n: 'edit', folder: id, photo: l[0].id, tool: 'crop' });
    if (v === 'whole') { await go({ n: 'folder', id, tab: 'photos' }); return putWhole(l); }
  }
  go({ n: 'folder', id, tab: F.cuts.length ? 'cuts' : 'photos' });
};
// 아직 담지 않은 사진들을 한꺼번에 담는다. 영역을 잡아 둔 사진은 그 영역대로, 없으면 페이지 전체를 문제 하나로
async function putWhole(l) {
  const bar = progress('문제를 담는 중'), id = l[0].folderId; let n = 0;
  try {
    for (let i = 0; i < l.length && !bar.stopped; i++) {
      bar.set(i, l.length); const p = l[i], { disp, orig } = await renderPhoto(p); const r = await Eng.call('analyze', { params: p.filter }).catch(() => null); if (r) p.th = r.th;
      if (!p.boxes.length) p.boxes.push({ id: uid(), x: 0, y: 0, w: 1, h: 1 }); p.edited = true; n += await writeCuts(p, disp, orig, true); free(disp); free(orig);
    }
    bar.end();
  } catch (x) { bar.end(); await saveFailed(x); } finally { Eng.call('close').catch(() => {}); }
  if (view.n === 'folder' && view.id === id) await go({ n: 'folder', id, tab: n ? 'cuts' : 'photos' }); if (n) toast(`문제 ${n}개를 담았어요`);
}
/* ---------- 캔버스 조작: 확대·이동·모서리·브러시·박스 ---------- */
function fit() {
  const e = ed, r = e.stage.getBoundingClientRect(), b = e.k !== null && e.photo.boxes[e.k] || { x: 0, y: 0, w: 1, h: 1 }, w = e.size[0] * b.w, h = e.size[1] * b.h, m = e.tab === 'corner' ? 30 : 14, low = matchMedia('(pointer:fine)').matches ? 52 : 0; if (!r.width) return;
  const s = Math.max(.01, Math.min((r.width - m * 2) / w, (r.height - low - m * 2) / h)); e.boxKey = JSON.stringify(b); e.fit = s; e.v = { s, x: (r.width - w * s) / 2 - b.x * e.size[0] * s, y: (r.height - low - h * s) / 2 - b.y * e.size[1] * s }; place();
}
function place() {
  const e = ed, v = e.v, r = e.stage.getBoundingClientRect(), [w, h] = e.size; v.x = clamp(v.x, 60 - w * v.s, r.width - 60); v.y = clamp(v.y, 60 - h * v.s, r.height - 60);
  e.sheet.style.width = w + 'px'; e.sheet.style.height = h + 'px'; e.sheet.style.transform = `translate(${v.x}px,${v.y}px) scale(${v.s})`; overlay();
}
function zoomAt(k, x, y) { const e = ed, v = e.v, s = clamp(v.s * k, e.fit * .6, e.fit * 14); v.x = x - (x - v.x) * s / v.s; v.y = y - (y - v.y) * s / v.s; v.s = s; place(); }
acts.zoom = b => { const r = ed.stage.getBoundingClientRect(), z = +b.dataset.z; z ? zoomAt(z, r.width / 2, r.height / 2) : fit(); };
const scr = (x, y) => [ed.v.x + x * ed.size[0] * ed.v.s, ed.v.y + y * ed.size[1] * ed.v.s];
function overlay() {
  const e = ed; if (!e || !e.svg) return; const p = e.photo, hold = $('.hold', e.stage), bb = $('.boxbar', e.stage); let s = '';
  $('.zoom', e.stage).classList.toggle('moved', Math.abs(e.v.s / e.fit - 1) > .02); if (!e.src) return;
  const f = v => v.toFixed(1), g = e.tab !== 'corner'; e.disp.style.visibility = e.show === 'orig' || !g && (e.stale || !e.level) ? 'hidden' : ''; hold.hidden = !e.level; hold.setAttribute('aria-pressed', e.show === 'orig');
  const shade = d => `<path class="shade" fill-rule="evenodd" d="M0 0H${e.stage.clientWidth}V${e.stage.clientHeight}H0Z${d}"/>`;
  if (e.tab === 'corner') {
    const q = p.pts.map(a => scr(...a)), l = q.map(a => a.map(f).join(' ')).join('L');
    if (e.fine) s = `<polygon class="quad" points="${q.map(a => a.map(f).join()).join(' ')}"/>`;
    else { const a = handles(p).map(v => scr(...v)); s = shade(`M${l}Z`) + `<path class="crop" d="M${l}Z"/>` + [[4, 0, 1], [5, 1, 2], [6, 2, 3], [7, 3, 0]].map(([k, m, n]) => { const L = Math.hypot(q[n][0] - q[m][0], q[n][1] - q[m][1]) || 1, u = Math.min(15, L / 5), dx = (q[n][0] - q[m][0]) / L * u, dy = (q[n][1] - q[m][1]) / L * u; return `<path class="grip" d="M${f(a[k][0] - dx)} ${f(a[k][1] - dy)}L${f(a[k][0] + dx)} ${f(a[k][1] + dy)}"/>`; }).join(''); }
    s += q.map(a => `<circle class="knob" cx="${f(a[0])}" cy="${f(a[1])}" r="${e.fine ? 12 : 9}"/>`).join('');
  }
  else if (e.tab === 'crop' || e.tab === 'auto') p.boxes.forEach((b, i) => {
    const [x, y] = scr(b.x, b.y), [X, Y] = scr(b.x + b.w, b.y + b.h), on = b.id === e.sel; s += `<rect class="box ${on ? 'sel' : e.tab === 'auto' ? 'ro' : ''}" x="${f(x)}" y="${f(y)}" width="${f(X - x)}" height="${f(Y - y)}"/><rect class="tag" x="${f(x)}" y="${f(y)}" width="28" height="24"/><text x="${f(x + 14)}" y="${f(y + 12.5)}">${i + 1}</text>`;
    if (on) for (const [a, c] of [[x, y], [X, y], [X, Y], [x, Y], [(x + X) / 2, y], [(x + X) / 2, Y], [x, (y + Y) / 2], [X, (y + Y) / 2]]) s += `<circle class="knob" cx="${f(a)}" cy="${f(c)}" r="7"/>`;
  });
  if (e.k !== null && p.boxes[e.k]) { const b = p.boxes[e.k], [x, y] = scr(b.x, b.y), [X, Y] = scr(b.x + b.w, b.y + b.h); s = shade(`M${f(x)} ${f(y)}H${f(X)}V${f(Y)}H${f(x)}Z`); }
  if (e.tab === 'erase' && e.tool === 't') for (const t of p.strokes) if (t.t !== undefined) { const b = textBox(t, ...e.size), k = e.v.s; s += `<rect class="txt ${t === e.tx ? 'sel' : ''}" x="-4" y="-3" width="${f(b.w * k + 8)}" height="${f(b.h * k + 6)}" transform="translate(${f(b.x * k + e.v.x)} ${f(b.y * k + e.v.y)}) rotate(${f(b.ang * 180 / Math.PI)})"/>`; }
  e.svg.innerHTML = s;
  // 고른 박스 근처에 작업 버튼을 띄운다. 아래 → 위 → 박스 안 순서로 자리를 찾는다
  const i = e.tab === 'crop' && !e.drag ? p.boxes.findIndex(b => b.id === e.sel) : -1; bb.hidden = i < 0;
  if (i >= 0) { const b = p.boxes[i], [x0, y0] = scr(b.x, b.y), [x1, y1] = scr(b.x + b.w, b.y + b.h), W = bb.offsetWidth, H = bb.offsetHeight, sw = e.stage.clientWidth, sh = e.stage.clientHeight; $('[data-a=boxMerge]', bb).disabled = i >= p.boxes.length - 1;
    let top = y1 + 12; if (top + H > sh - 6) top = y0 - H - 12; if (top < 6) top = clamp(y1 - H - 12, 6, sh - H - 6); bb.style.left = clamp((x0 + x1) / 2 - W / 2, 6, Math.max(6, sw - W - 6)) + 'px'; bb.style.top = top + 'px'; }
}
function ring(x, y) { const e = ed, r = $('.brush', e.stage); r.hidden = x === undefined || e.tab !== 'erase' || e.tool === 'h' || e.tool === 'q'; if (!r.hidden) { const d = brushW(e) * Math.max(...e.size) * e.v.s; r.style.cssText = `width:${d}px;height:${d}px;left:${x - d / 2}px;top:${y - d / 2}px`; } }
const brushW = e => e.brush / 1500 * Math.min(1, Math.sqrt(e.fit / e.v.s) * 1.2);
function lens(i) {
  const e = ed, L = $('.lens', e.stage); L.hidden = i === undefined; if (L.hidden) return;
  const x = L.getContext('2d'), [u, v] = e.photo.pts[i], sw = e.src.width, sh = e.src.height, n = Math.max(sw, sh) * .06, sx = u * sw - n / 2, sy = v * sh - n / 2, k = 256 / n; x.fillStyle = '#555'; x.fillRect(0, 0, 256, 256); x.drawImage(e.src, -sx * k, -sy * k, sw * k, sh * k);
  x.strokeStyle = '#18a97c'; x.lineWidth = 3; for (const j of [(i + 1) % 4, (i + 3) % 4]) { const q = e.photo.pts[j], dx = (q[0] - u) * sw, dy = (q[1] - v) * sh, l = Math.hypot(dx, dy) || 1; x.beginPath(); x.moveTo(128, 128); x.lineTo(128 + dx / l * 400, 128 + dy / l * 400); x.stroke(); }
  const left = scr(u, v)[0] > e.stage.clientWidth / 2; L.style.left = left ? '12px' : 'auto'; L.style.right = left ? 'auto' : '12px';
}
function bindStage(e) {
  const st = e.stage; let act = null, pinch = null, tap = null, last = null;
  const pos = x => { const r = st.getBoundingClientRect(); return [x.clientX - r.left, x.clientY - r.top]; }, pg = (x, y) => [(x - e.v.x) / e.v.s / e.size[0], (y - e.v.y) / e.v.s / e.size[1]];
  const begin = (x, y) => {
    const p = e.photo, pan = { t: 'pan', x, y };
    if (e.tab === 'corner' && !e.fine) {
      let b = 40, k = -1; handles(p).forEach((a, i) => { const q = scr(...a), d = Math.hypot(q[0] - x, q[1] - y) + (i > 3 ? 6 : 0); if (d < b) { b = d; k = i; } }); const old = p.pts.map(a => a.slice()), m = G.squareToQuad(old);
      // 손잡이 말고 변의 아무 곳이나 잡아도 된다
      if (k < 0) { const q = G.applyH(G.invert3(m), ...pg(x, y)), w = Math.hypot(...scr(...old[1]).map((v, i) => v - scr(...old[0])[i])), h = Math.hypot(...scr(...old[3]).map((v, i) => v - scr(...old[0])[i])), inn = q[0] > 0 && q[0] < 1, inv = q[1] > 0 && q[1] < 1; if (inn && Math.abs(q[1]) * h < 22) k = 4; else if (inn && Math.abs(q[1] - 1) * h < 22) k = 6; else if (inv && Math.abs(q[0]) * w < 22) k = 7; else if (inv && Math.abs(q[0] - 1) * w < 22) k = 5; else return inn && inv && Math.abs(e.v.s / e.fit - 1) < .02 ? { t: 'corner', move: 1, s: pg(x, y), old } : pan; }
      const q = scr(...G.applyH(m, ...HANDLES[k])); if (k < 4) lens(k); return { t: 'corner', h: HANDLES[k], k, m, inv: G.invert3(m), dx: k < 4 ? q[0] - x : HANDLES[k][0] === .5 ? 0 : q[0] - x, dy: k < 4 ? q[1] - y : HANDLES[k][1] === .5 ? 0 : q[1] - y, old };
    }
    if (e.tab === 'corner') { let b = 48, k = -1; p.pts.forEach((a, i) => { const q = scr(...a), d = Math.hypot(q[0] - x, q[1] - y); if (d < b) { b = d; k = i; } }); if (k < 0) return pan; const q = scr(...p.pts[k]); lens(k); return { t: 'corner', k, dx: q[0] - x, dy: q[1] - y, old: p.pts.map(a => a.slice()) }; }
    if (e.tab === 'clean' || e.tab === 'auto') return pan;
    if (e.tab === 'erase') { if (!e.level) return pan; if (e.show === 'orig') setShow('clean'); if (e.tool === 't') { const s = hitText(e, x, y), was = e.tx; if (!s) return { ...pan, put: pg(x, y), was: textAt(e) }; e.tx = s; if (was !== s) panel(); return { t: 'text', s, q: pg(x, y) }; } if (e.tool === 'q' || e.tool === 'h') { if (e.tool === 'h' && !e.pick) return pan; return { t: 'rect', s: pg(x, y), x, y }; } if (e.tool === 'r' && !e.softKey) return null; const s = { w: +brushW(e).toFixed(5), p: pg(x, y).map(v => +v.toFixed(5)) }; if (e.tool === 'r') s.r = 1; paint(e.disp.getContext('2d'), [s], e.soft); return { t: 'draw', s }; }
    const sel = p.boxes.find(b => b.id === e.sel);
    if (sel) { const [x0, y0] = scr(sel.x, sel.y), [x1, y1] = scr(sel.x + sel.w, sel.y + sel.h), n = 11, inX = x > x0 - n && x < x1 + n, inY = y > y0 - n && y < y1 + n, tight = (a, b) => Math.min(24, Math.max(8, (b - a) / 3)); const L = inY && Math.abs(x - x0) < (x > x0 ? tight(x0, x1) : n), R = inY && Math.abs(x - x1) < (x < x1 ? tight(x0, x1) : n), T = inX && Math.abs(y - y0) < (y > y0 ? tight(y0, y1) : n), B = inX && Math.abs(y - y1) < (y < y1 ? tight(y0, y1) : n); if (L || R || T || B) return { t: 'size', b: sel, o: { ...sel }, s: pg(x, y), L, R, T, B }; }
    const q = pg(x, y), hit = p.boxes.filter(b => q[0] >= b.x && q[1] >= b.y && q[0] <= b.x + b.w && q[1] <= b.y + b.h).sort((a, b) => a.w * a.h - b.w * b.h)[0];
    if (hit) { e.sel = hit.id; panel(); return { t: 'move', b: hit, o: { ...hit }, s: q }; }
    const c = [clamp(q[0], 0, 1), clamp(q[1], 0, 1)]; return { t: 'new', s: c, x, y };
  };
  const cancel = () => { if (!act) return; const p = e.photo; if (act.t === 'draw') compose(e); if (act.t === 'text' && act.far) { swapText(e, act.s); compose(e); } if (act.t === 'corner') { p.pts = act.old; lens(); } if (act.t === 'new' && act.b) { p.boxes = p.boxes.filter(b => b !== act.b); e.sel = null; panel(); } if (act.o) Object.assign(act.b, act.o); act = null; ring(); overlay(); };
  st.addEventListener('pointerdown', x => {
    if (x.target.closest('button') || !e.src || x.button > 0) return; x.preventDefault(); if (document.activeElement) document.activeElement.blur(); try { st.setPointerCapture(x.pointerId); } catch (_) {}
    e.ptr.set(x.pointerId, pos(x)); tap = e.ptr.size === 1 ? { t: x.timeStamp, p: pos(x) } : null; if (e.ptr.size === 1) { act = begin(...pos(x)); if (act && act.t === 'draw') ring(...pos(x)); } else if (e.ptr.size === 2) { cancel(); const [a, b] = [...e.ptr.values()]; pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]) || 1, x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2 }; }
  });
  st.addEventListener('pointermove', x => {
    const [px, py] = pos(x); if (tap && Math.hypot(px - tap.p[0], py - tap.p[1]) > 10) tap = null; if (!e.ptr.has(x.pointerId)) { if (x.pointerType === 'mouse') x.target.closest('button') ? ring() : ring(px, py); return; } e.ptr.set(x.pointerId, [px, py]);
    if (pinch && e.ptr.size >= 2) { const [a, b] = [...e.ptr.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]) || 1, mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2; e.v.x += mx - pinch.x; e.v.y += my - pinch.y; zoomAt(d / pinch.d, mx, my); pinch = { d, x: mx, y: my }; return; }
    if (!act) return; const p = e.photo;
    if (act.t === 'pan') { e.v.x += px - act.x; e.v.y += py - act.y; act.x = px; act.y = py; place(); }
    else if (act.move) { const q = pg(px, py), X = act.old.map(a => a[0]), Y = act.old.map(a => a[1]), lim = (d, v) => clamp(d, Math.min(0, -Math.min(...v)), Math.max(0, 1 - Math.max(...v))), dx = lim(q[0] - act.s[0], X), dy = lim(q[1] - act.s[1], Y); p.pts = act.old.map(a => [a[0] + dx, a[1] + dy]); overlay(); }
    else if (act.h) { // 네모 모양을 지키며 잡은 변만 옮긴다
      const [u, v] = G.applyH(act.inv, ...pg(px + act.dx, py + act.dy).map(v => clamp(v, 0, 1))), [a, b] = act.h; let x0 = 0, y0 = 0, x1 = 1, y1 = 1; const W = Math.max(.02, 44 / (e.size[0] * e.v.s * Math.abs(act.old[1][0] - act.old[0][0]) || 1)), Hh = Math.max(.02, 44 / (e.size[1] * e.v.s * Math.abs(act.old[3][1] - act.old[0][1]) || 1));
      if (a === 0) x0 = Math.min(u, 1 - W); if (a === 1) x1 = Math.max(u, W); if (b === 0) y0 = Math.min(v, 1 - Hh); if (b === 1) y1 = Math.max(v, Hh);
      const n = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(c => G.applyH(act.m, ...c)); if (n.every(c => c.every(z => z > -.15 && z < 1.15))) p.pts = n; overlay(); if (act.k < 4) lens(act.k);
    }
    else if (act.t === 'corner') { p.pts[act.k] = pg(px + act.dx, py + act.dy).map(v => clamp(v, -.15, 1.15)); overlay(); lens(act.k); }
    else if (act.t === 'text') { if (!act.far && tap) return; act.far = 1; const q = pg(px, py), dx = q[0] - act.q[0], dy = q[1] - act.q[1], n = { ...act.s, p: act.s.p.map((v, i) => +(v + (i % 2 ? dy : dx)).toFixed(5)) }; if (n.p[0] < -.02 || n.p[0] > .98 || n.p[1] < -.02 || n.p[1] > .985) return; swapText(e, n); soon(e); overlay(); }
    else if (act.t === 'rect') { act.e = pg(px, py); act.far = act.far || Math.hypot(px - act.x, py - act.y) > 8; if (act.far) { const [a, b] = [scr(...act.s), [px, py]]; overlay(); e.svg.innerHTML += `<rect class="box sel" x="${Math.min(a[0], b[0])}" y="${Math.min(a[1], b[1])}" width="${Math.abs(a[0] - b[0])}" height="${Math.abs(a[1] - b[1])}"/>`; } }
    else if (act.t === 'draw') { const s = act.s, from = Math.max(0, s.p.length - 2); for (const c of (x.getCoalescedEvents && x.getCoalescedEvents().length ? x.getCoalescedEvents() : [x])) s.p.push(...pg(...pos(c)).map(v => +v.toFixed(5))); paint(e.disp.getContext('2d'), [s], e.soft, from); ring(px, py); }
    else {
      const q = pg(px, py), o = act.o, b = act.b;
      if (act.t === 'new') { if (!b && Math.hypot(px - act.x, py - act.y) < 10) return; const c = q.map(v => clamp(v, 0, 1)), n = act.b || (act.b = { id: uid() }); Object.assign(n, { x: Math.min(c[0], act.s[0]), y: Math.min(c[1], act.s[1]), w: Math.abs(c[0] - act.s[0]), h: Math.abs(c[1] - act.s[1]) }); if (!b) p.boxes.push(n); e.sel = n.id; }
      else if (act.t === 'move') { b.x = clamp(o.x + q[0] - act.s[0], 0, 1 - o.w); b.y = clamp(o.y + q[1] - act.s[1], 0, 1 - o.h); act.moved = true; }
      else { const dx = q[0] - act.s[0], dy = q[1] - act.s[1], m = .015; let x0 = o.x, y0 = o.y, x1 = o.x + o.w, y1 = o.y + o.h; if (act.L) x0 = clamp(x0 + dx, 0, x1 - m); else if (act.R) x1 = clamp(x1 + dx, x0 + m, 1); if (act.T) y0 = clamp(y0 + dy, 0, y1 - m); else if (act.B) y1 = clamp(y1 + dy, y0 + m, 1); Object.assign(b, { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }); act.moved = true; }
      e.drag = true; overlay();
    }
  });
  const up = x => {
    if (!e.ptr.delete(x.pointerId)) return; if (e.ptr.size) { if (e.ptr.size < 2) pinch = null; return; } pinch = null; const a = act; act = null; if (e.drag) { e.drag = false; setTimeout(() => ed === e && overlay(), 0); }
    // 두 번 탭: 그 자리 확대 ↔ 화면 맞춤. 지우개에서는 톡톡 누르는 일이 많아 끈다
    if (tap && x.type === 'pointerup' && x.timeStamp - tap.t < 300) { const [tx, ty] = tap.p; if (last && x.timeStamp - last.t < 380 && Math.hypot(tx - last.p[0], ty - last.p[1]) < 32) { last = null; if (e.tab !== 'erase') setTimeout(() => { if (ed === e) Math.abs(e.v.s / e.fit - 1) > .02 ? fit() : zoomAt(2.5, tx, ty); }, 0); } else last = { t: x.timeStamp, p: tap.p }; } const tapped = tap && x.type === 'pointerup'; tap = null;
    if (!a) return; if (x.type === 'pointercancel') { act = a; cancel(); return; } const p = e.photo;
    if (a.put && tapped) { if (a.was) { e.tx = null; panel(); } else newText(e, ...a.put.map(v => clamp(v, .005, .98))); return; }
    if (a.t === 'text') { if (a.far) textDone(e); return; }
    if (a.t === 'corner') { lens(); const n = p.pts; p.pts = a.old; if (!G.isConvex(n)) { toast('네 점이 사각형이 되도록 놓아 주세요'); overlay(); } else if (JSON.stringify(n) !== JSON.stringify(a.old)) corners(n); }
    else if (a.t === 'draw') { p.strokes.push(a.s); compose(e); touch(); rec(); panel(); if (x.pointerType !== 'mouse') ring(); }
    else if (a.t === 'rect') {
      overlay(); if (!a.far) { if (e.tool === 'h') pickAt(e, ...a.s, 16 / e.v.s); return; } const [x0, x1] = [a.s[0], a.e[0]].sort((m, n) => m - n), [y0, y1] = [a.s[1], a.e[1]].sort((m, n) => m - n);
      if (e.tool === 'h') { for (const t of e.scan.items) if (!t.gone && t.k !== 1 && inProb(e, t) && t.x + t.w / 2 > x0 && t.x + t.w / 2 < x1 && t.y + t.h / 2 > y0 && t.y + t.h / 2 < y1) e.pick.add(t); panel(); mark(e); }
      else { p.strokes.push({ q: 1, p: [x0, y0, x1, y0, x1, y1, x0, y1].map(v => +clamp(v, 0, 1).toFixed(5)) }); compose(e); touch(); rec(); panel(); }
    }
    else if (a.t === 'new') { if (a.b && (a.b.w < .015 || a.b.h < .01)) { p.boxes = p.boxes.filter(b => b !== a.b); e.sel = null; } else if (a.b) { touch(); rec(); } else e.sel = null; panel(); }
    else if (a.moved) { touch(); rec(); }
  };
  st.addEventListener('pointerup', up); st.addEventListener('pointercancel', up); st.addEventListener('pointerleave', x => { if (!e.ptr.size) ring(); });
  st.addEventListener('wheel', x => { x.preventDefault(); if (!e.src) return; if (x.ctrlKey || x.metaKey) zoomAt(Math.exp(-x.deltaY * .01), ...pos(x)); else { e.v.x -= x.deltaX; e.v.y -= x.deltaY; place(); } }, { passive: false });
  st.addEventListener('gesturestart', x => x.preventDefault()); st.addEventListener('contextmenu', x => x.preventDefault());
}

Store.open().then(sweep).then(() => go({ n: 'home' }));
})();
