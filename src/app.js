(() => {
'use strict';
const $ = (s, r = document) => r.querySelector(s), app = $('#app');
const esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const LOW = navigator.deviceMemory && navigator.deviceMemory <= 3, MAX = LOW ? 2400 : 3000, PREVIEW = 1300;
const FILTER = { mode: 'gray', white: 50, red: 60, blue: 60, pencil: 50 };
const G = engineFactory();
const P = {
  back: 'M15 5l-7 7 7 7', next: 'M9 5l7 7-7 7', plus: 'M12 5v14M5 12h14', minus: 'M5 12h14', dots: 'M12 5v.01M12 12v.01M12 19v.01', x: 'M6 6l12 12M18 6L6 18',
  lock: 'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 017 0v3', sun: 'M12 8a4 4 0 100 8 4 4 0 000-8zM12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.4 1.4M17.6 17.6L19 19M5 19l1.4-1.4M17.6 6.4L19 5', moon: 'M20 14.5A8.5 8.5 0 019.500 4 8.500 8.500 0 1020 14.500z',
  image: 'M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M15.500 9v.01', camera: 'M4 8h4l1.500-3h5L16 8h4v11H4zM12 10a3.500 3.500 0 100 7 3.500 3.500 0 000-7z', folder: 'M3 6h7l2 2.500h9V19H3z',
  fit: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5', undo: 'M8 5L4 9l4 4M4 9h10a5.500 5.500 0 010 11h-3', redo: 'M16 5l4 4-4 4M20 9H10a5.500 5.500 0 000 11h3', rot: 'M19 5v5h-5M19 10a8 8 0 10.500 5', wand: 'M5 19L15 9M17 3v4M15 5h4M20 11v3M18.500 12.500h3M9 4v2M8 5h2',
  crop: 'M7 2v15h15M2 7h15v15', trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13', down: 'M12 4v11M7 11l5 5 5-5M5 20h14', check: 'M5 12.500l4.500 4.500L19 7.500'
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
let toastT;
function toast(text, act, fn) {
  const t = $('#toast'); t.innerHTML = `<span>${esc(text)}</span>` + (act ? `<button>${esc(act)}</button>` : '');
  if (act) $('button', t).onclick = () => { t.className = ''; fn(); };
  t.className = 'on'; clearTimeout(toastT); toastT = setTimeout(() => t.className = '', act ? 6000 : 2600);
}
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
  return { get stopped() { return stop; }, set(i, n) { $('.n', me.el).textContent = `${n}장 중 ${Math.min(n, i + 1)}장째`; $('.prog i', me.el).style.width = i / n * 100 + '%'; }, end() { me.close(null); } };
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
  privacy() { info('사진은 이 기기를 떠나지 않아요', '보정과 자르기는 모두 브라우저 안에서 처리합니다. 이 앱은 외부 서버와 통신하지 못하도록 막아 두었어요.\n폴더와 사진은 이 브라우저에만 임시 저장됩니다. 브라우저 데이터를 지우거나 오래 방문하지 않으면 사라질 수 있으니, 중요한 컷은 파일로 저장해 주세요.'); },
  back() { back(); }
};
async function go(v) {
  if (moving) return; moving = true;
  try {
    if (ed && !(v.n === 'edit' && ed.photo.id === v.photo)) await leaveEditor();
    view = v;
    if (v.n !== 'home' && !sentinel) try { history.pushState(1, ''); sentinel = true; } catch (e) {}
    await views[v.n](v);
  } catch (e) { console.error(e); info('화면을 열지 못했어요', '잠시 뒤 다시 시도해 주세요.'); } finally { moving = false; }
}
function back() { if (view.n === 'edit') return go({ n: 'folder', id: view.folder, tab: 'photos' }); if (view.n === 'folder') return go({ n: 'home' }); }
addEventListener('popstate', () => {
  sentinel = false;
  if (modal || view.n !== 'home') try { history.pushState(1, ''); sentinel = true; } catch (e) {}
  if (modal) { if (!modal.locked) modal.close(null); } else back();
});
app.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (b && !b.disabled && acts[b.dataset.a]) acts[b.dataset.a](b); });
const topbar = (title, backBtn, right = '') => `<header class="top">${backBtn ? `<button class="ib" data-a="back" aria-label="뒤로">${ic('back')}</button>` : ''}<h1>${esc(title)}</h1>${right}<button class="ib" data-a="theme" aria-label="밝기 테마 바꾸기">${ic(root.dataset.theme === 'dark' ? 'sun' : 'moon')}</button></header>`;
const badge = `<button class="badge" data-a="privacy">${ic('lock')}사진이 기기 밖으로 나가지 않아요</button>`;
const tempNote = () => Store.temporary ? '<div class="warn"><span><b>닫으면 사라져요.</b> 지금 환경에서는 브라우저 저장소를 쓸 수 없어요. 앱을 닫기 전에 컷을 파일로 저장해 주세요.</span></div>' : '';

/* ---------- 홈 ---------- */
views.home = async () => {
  const fs = (await Store.all('folders')).sort((a, b) => b.updated - a.updated);
  const n = await Promise.all(fs.map(f => Promise.all([Store.count('photos', f.id), Store.count('cuts', f.id)])));
  let used = ''; try { const e = await navigator.storage.estimate(); used = `이 앱이 쓰는 저장 공간 약 ${Math.max(1, Math.round(e.usage / 1048576))}MB`; } catch (e) {}
  app.innerHTML = topbar('문제 스캔 클리너') + `<main class="scroll"><div class="wrap">${badge}${tempNote()}` + (fs.length ? `<div class="grid">${fs.map((f, i) => `<div class="card"><button class="open" data-a="openFolder" data-id="${f.id}">${f.cover ? `<img class="pic" alt="" src="${f.cover}">` : `<span class="pic none">${ic('folder')}</span>`}<span class="meta" style="display:block"><b>${esc(f.name)}</b><small>사진 ${n[i][0]} · 컷 ${n[i][1]}</small></span></button><button class="ib" data-a="folderMenu" data-id="${f.id}" aria-label="${esc(f.name)} 폴더 메뉴">${ic('dots')}</button></div>`).join('')}</div><div class="foot"><span>${used}</span><button class="btn s d" data-a="wipe">${ic('trash')}모두 비우기</button></div>`
    : `<div class="empty"><svg class="art" viewBox="0 0 148 112" aria-hidden="true"><rect x="8" y="16" width="62" height="82" rx="4" fill="#cbb98f" transform="rotate(-7 39 57)"/><path d="M20 40l38-5M22 52l38-5M23 64l26-3" stroke="#7d6f4d" stroke-width="4" stroke-linecap="round"/><path d="M18 78q14-16 30-2" stroke="#d2493d" stroke-width="4" fill="none" stroke-linecap="round"/><rect x="78" y="16" width="62" height="82" rx="4" fill="#fff" stroke="#0f6b52" stroke-width="3"/><path d="M90 36h38M90 50h38M90 64h24" stroke="#16241e" stroke-width="4" stroke-linecap="round"/></svg><h2>폴더를 만들어 시작하세요</h2><p>시험지 사진을 올리면 그림자와 채점 자국을 지우고, 문제별로 잘라 모아 둘 수 있어요.</p></div>`)
    + `</div></main><div class="bar"><button class="btn p" data-a="newFolder">${ic('plus')}새 폴더</button></div>`;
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
    if (!await sure(`'${f.name}' 폴더를 삭제할까요?`, `사진 ${ps.length}장과 컷 ${cs.length}개가 함께 지워지고, 되돌릴 수 없어요.`, '삭제')) return;
    await Store.write([['del', 'folders', f.id], ...ps.flatMap(p => [['del', 'photos', p.id], ['del', 'blobs', 'p' + p.id]]), ...cs.flatMap(delCut)]).catch(saveFailed); go({ n: 'home' }); toast('폴더를 삭제했어요');
  }
};
acts.wipe = async () => { if (await sure('모두 비울까요?', '모든 폴더, 사진, 컷이 이 기기에서 지워지고 되돌릴 수 없어요.', '모두 비우기')) { await Store.clear().catch(saveFailed); go({ n: 'home' }); toast('모두 비웠어요'); } };
const delCut = c => [['del', 'cuts', c.id], ['del', 'blobs', 'c' + c.id], ['del', 'blobs', 'o' + c.id]];
const byOrder = (a, b) => a.order - b.order;

/* ---------- 폴더 ---------- */
let F = null; // {f, photos, cuts}
async function loadFolder(id) { const [f, photos, cuts] = await Promise.all([Store.get('folders', id), Store.inFolder('photos', id), Store.inFolder('cuts', id)]); return F = { f, photos: photos.sort(byOrder), cuts: cuts.sort(byOrder) }; }
const stale = () => F.photos.filter(p => p.rev !== p.cutsRev && F.cuts.some(c => c.photoId === p.id));
views.folder = async v => {
  await loadFolder(v.id); if (!F.f) return views.home(view = { n: 'home' });
  const tab = v.tab = v.tab || (F.cuts.length ? 'cuts' : 'photos'), old = stale();
  const cards = tab === 'photos' ? F.photos.map(p => {
    const c = F.cuts.filter(c => c.photoId === p.id).length;
    return `<div class="card photo"><button class="open" data-a="openPhoto" data-id="${p.id}"><img class="pic" alt="" src="${p.thumb}"><span class="meta" style="display:block"><b>${esc(p.name)}</b><small class="${c || p.edited ? 'on' : ''}">${c ? `컷 ${c}개` : p.edited ? '보정됨' : '보정 전'}</small></span></button><button class="ib" data-a="photoMenu" data-id="${p.id}" aria-label="${esc(p.name)} 메뉴">${ic('dots')}</button></div>`;
  }) : F.cuts.map(c => `<div class="card cut"><button class="open" data-a="openCut" data-id="${c.id}"><img class="pic" alt="" src="${c.thumb}"><span class="meta" style="display:block;padding-right:12px"><b>${esc(c.name)}</b></span></button></div>`);
  app.innerHTML = topbar(F.f.name, true) + `<main class="scroll"><div class="wrap"><div class="seg" style="max-width:420px"><button data-a="tab" data-t="photos" aria-pressed="${tab === 'photos'}">사진 ${F.photos.length}</button><button data-a="tab" data-t="cuts" aria-pressed="${tab === 'cuts'}">컷 ${F.cuts.length}</button></div>${tempNote()}`
    + (old.length ? `<div class="warn"><span>보정이 바뀐 사진 ${old.length}장의 컷이 예전 상태예요.</span><button class="btn s" data-a="rebuild">컷 다시 만들기</button></div>` : '')
    + (cards.length ? `<div class="grid">${cards.join('')}</div>` : tab === 'photos' ? `<div class="empty"><h2>사진을 올려 주세요</h2><p>여러 장을 한 번에 고르거나, 이어서 촬영할 수 있어요.</p></div>` : `<div class="empty"><h2>아직 담은 컷이 없어요</h2><p>${F.photos.length ? '사진을 열어 문제를 자르면 여기에 모입니다.' : '먼저 사진을 올려 주세요.'}</p></div>`)
    + `<div style="margin-top:22px">${badge}</div></div></main><div class="bar"><button class="btn" data-a="shoot">${ic('camera')}촬영</button><button class="btn p" data-a="pick">${ic('image')}사진 선택</button></div>`;
};
acts.tab = b => go({ n: 'folder', id: view.id, tab: b.dataset.t });
acts.openPhoto = b => go({ n: 'edit', folder: view.id, photo: b.dataset.id });
acts.pick = () => $('#pick').click(); acts.shoot = () => $('#shoot').click();
$('#pick').onchange = e => { const l = [...e.target.files]; e.target.value = ''; if (l.length) importFiles(l); };
$('#shoot').onchange = async e => {
  const l = [...e.target.files]; e.target.value = ''; if (!l.length || !await importFiles(l)) return;
  const v = await ask({ title: '사진을 담았어요', text: '이어서 다음 장을 찍을 수 있어요.', acts: [['그만 찍기', null], ['한 장 더', 'more', 'p']] }); if (v) $('#shoot').click();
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
async function importFiles(files) {
  const id = view.id, f = await Store.get('folders', id), bar = progress('사진을 가져오는 중'), bad = []; let done = 0, err = null;
  let order = Math.max(0, ...F.photos.map(p => p.order));
  for (let i = 0; i < files.length && !bar.stopped; i++) {
    bar.set(i, files.length); let c = null;
    try {
      const im = await decode(files[i]); c = draw(im, im.naturalWidth, im.naturalHeight, MAX); im.src = '';
    } catch (e) { bad.push(files[i].name); continue; }
    try {
      const small = draw(c, c.width, c.height, 400), det = await Eng.call('detect', { img: pixels(small) }); free(small);
      const p = { id: uid(), folderId: id, name: `사진 ${++order}`, order, w: c.width, h: c.height, rot: 0, pts: det.pts, conf: det.conf, filter: { ...FILTER, ...f.filter }, strokes: [], boxes: [], rev: 1, cutsRev: 1, edited: false, thumb: thumb(c) };
      const blob = await toBlob(c, 'image/jpeg', .92); f.cover = f.cover || p.thumb; f.updated = Date.now();
      await Store.write([['put', 'photos', p], await Store.blobOp('p' + p.id, blob), ['put', 'folders', f]]); done++;
    } catch (e) { err = e; break; } finally { free(c); }
  }
  const stopped = bar.stopped; bar.end(); await go({ n: 'folder', id, tab: 'photos' });
  if (err) { await saveFailed(err); return false; }
  if (bad.length) { await info(`${bad.length}장은 열 수 없었어요`, `${bad.slice(0, 5).join(', ')}${bad.length > 5 ? ' 외' : ''}\n이 브라우저가 지원하지 않는 형식(예: HEIC)일 수 있어요. JPG로 바꿔서 다시 올려 주세요.`); return done > 0; }
  if (done) toast(stopped ? `${done}장까지 담았어요` : `사진 ${done}장을 담았어요`); return !stopped;
}
acts.photoMenu = async b => {
  const i = F.photos.findIndex(p => p.id === b.dataset.id), p = F.photos[i];
  const v = await ask({ title: p.name, vertical: true, acts: [...(i ? [['앞으로 옮기기', -1]] : []), ...(i < F.photos.length - 1 ? [['뒤로 옮기기', 1]] : []), ['오른쪽으로 90° 회전', 'rot'], ['사진 삭제', 'del', 'd'], ['닫기', null]] });
  if (!v) return;
  try {
    if (v === 'del') {
      const cs = F.cuts.filter(c => c.photoId === p.id); let withCuts = false;
      if (cs.length) { const r = await ask({ title: `${p.name}을 삭제할까요?`, text: `이 사진에서 담은 컷이 ${cs.length}개 있어요. 사진만 지우면 컷은 남지만 다시 보정할 수는 없어요.`, vertical: true, acts: [['사진만 삭제', 'one', 'd'], [`컷 ${cs.length}개도 함께 삭제`, 'all', 'd'], ['취소', null]] }); if (!r) return; withCuts = r === 'all'; }
      else if (!await sure(`${p.name}을 삭제할까요?`, '되돌릴 수 없어요.', '삭제')) return;
      await Store.write([['del', 'photos', p.id], ['del', 'blobs', 'p' + p.id], ...(withCuts ? cs.flatMap(delCut) : [])]);
    } else if (v === 'rot') { rotate(p); const c = await source(p, 420); p.thumb = thumb(c); free(c); await Store.write([['put', 'photos', p]]); }
    else { const o = F.photos[i + v], k = p.order; p.order = o.order; o.order = k; await Store.write([['put', 'photos', p], ['put', 'photos', o]]); }
  } catch (e) { await saveFailed(e); }
  go(view);
};
acts.rebuild = async () => {
  const l = stale(), bar = progress('컷을 다시 만드는 중');
  try { for (let i = 0; i < l.length && !bar.stopped; i++) { bar.set(i, l.length); const r = await renderPhoto(l[i]); await writeCuts(l[i], r.disp, r.orig, false); free(r.disp); free(r.orig); } bar.end(); } catch (e) { bar.end(); await saveFailed(e); }
  await Eng.call('close').catch(() => {}); go(view);
};
acts.openCut = async b => {
  const c = F.cuts.find(c => c.id === b.dataset.id), [a, o] = await Promise.all([Store.blob('c' + c.id), Store.blob('o' + c.id)]), ua = URL.createObjectURL(a), uo = URL.createObjectURL(o); let orig = false;
  const v = await ask({ title: c.name, vertical: true, html: `<div class="seg"><button data-o="1" aria-pressed="false">원본</button><button data-o="" aria-pressed="true">깨끗본</button></div><img class="shot" alt="${esc(c.name)}" src="${ua}">`,
    acts: [['PNG 저장', 'save', 'p'], ['이름 바꾸기', 'name'], ['컷 삭제', 'del', 'd'], ['닫기', null]],
    onOpen: d => d.querySelectorAll('[data-o]').forEach(x => x.onclick = () => { orig = !!x.dataset.o; $('.shot', d).src = orig ? uo : ua; d.querySelectorAll('[data-o]').forEach(y => y.setAttribute('aria-pressed', y === x)); }) });
  URL.revokeObjectURL(uo); URL.revokeObjectURL(ua);
  try {
    if (v === 'save') {
      let blob = a; if (orig) { const im = await decode(o), k = draw(im, im.naturalWidth, im.naturalHeight, 4096); blob = await toBlob(k, 'image/png'); free(k); }
      saveFile(blob, `${F.f.name}_${c.name}${orig ? '_원본' : ''}.png`);
    } else if (v === 'name') { const r = await ask({ title: '컷 이름 바꾸기', input: c.name, acts: [['취소', null], ['저장', true, 'p']] }); if (r && r.text) { c.name = r.text; await Store.write([['put', 'cuts', c]]); go(view); } }
    else if (v === 'del' && await sure(`${c.name}을 삭제할까요?`, '사진은 그대로 남아 있어 다시 자를 수 있어요.', '삭제')) {
      const p = F.photos.find(p => p.id === c.photoId), ops = delCut(c); if (p) { p.boxes = p.boxes.filter(x => 'c' + x.id !== c.id); ops.push(['put', 'photos', p]); }
      await Store.write(ops); go(view);
    }
  } catch (e) { saveFailed(e); }
};
// 피클 앱은 <a download> + blob: 를 공유 시트로 연다. download 속성이 없는 WebView에서만 파일 공유로 넘긴다
function saveFile(blob, name) {
  name = name.replace(/[\\/:*?"<>|\x00-\x1f]/g, '-'); const a = document.createElement('a');
  if (!('download' in a)) { const f = new File([blob], name, { type: blob.type }); if (navigator.canShare && navigator.canShare({ files: [f] })) { navigator.share({ files: [f] }).catch(() => {}); return; } }
  const u = URL.createObjectURL(blob); a.href = u; a.download = name; a.hidden = true; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 60000); toast('파일을 저장했어요');
}

/* ---------- 사진 처리 공용 ---------- */
async function source(p, max = MAX) { const im = await decode(await Store.blob('p' + p.id)), c = draw(im, im.naturalWidth, im.naturalHeight, max, p.rot); im.src = ''; return c; }
function rotate(p) {
  const t = a => { for (let i = 0; i < a.length; i += 2) { const x = a[i]; a[i] = +(1 - a[i + 1]).toFixed(5); a[i + 1] = x; } };
  p.pts = [3, 0, 1, 2].map(i => [1 - p.pts[i][1], p.pts[i][0]]); p.rot = (p.rot + 90) % 360;
  p.strokes.forEach(s => t(s.p)); p.boxes = p.boxes.map(b => ({ id: b.id, x: 1 - b.y - b.h, y: b.x, w: b.h, h: b.w })); p.rev++;
}
// 모서리를 바꿔도 지우개 획과 박스가 같은 종이 위치에 머물도록 옮긴다
function setCorners(p, pts) {
  const a = G.squareToQuad(p.pts), b = G.invert3(G.squareToQuad(pts)), mv = (x, y) => { const q = G.applyH(a, x, y); return G.applyH(b, q[0], q[1]); };
  p.strokes.forEach(s => { for (let i = 0; i < s.p.length; i += 2) { const q = mv(s.p[i], s.p[i + 1]); s.p[i] = +q[0].toFixed(5); s.p[i + 1] = +q[1].toFixed(5); } });
  p.boxes = p.boxes.map(b => { const c = [mv(b.x, b.y), mv(b.x + b.w, b.y), mv(b.x + b.w, b.y + b.h), mv(b.x, b.y + b.h)], X = c.map(v => clamp(v[0], 0, 1)), Y = c.map(v => clamp(v[1], 0, 1)), x = Math.min(...X), y = Math.min(...Y); return { id: b.id, x, y, w: Math.max(...X) - x, h: Math.max(...Y) - y }; }).filter(b => b.w > .01 && b.h > .005);
  p.pts = pts; p.rev++;
}
function paint(ctx, strokes, soft, from = 0) {
  const { width: w, height: h } = ctx.canvas, m = Math.max(w, h); ctx.lineCap = ctx.lineJoin = 'round';
  let pat = null;
  for (const s of strokes) {
    if (s.r) { if (!soft) continue; pat = pat || ctx.createPattern(soft, 'no-repeat'); }
    ctx.strokeStyle = s.r ? pat : '#fff'; ctx.lineWidth = s.w * m; ctx.beginPath(); const i0 = Math.max(0, from);
    ctx.moveTo(s.p[i0] * w, s.p[i0 + 1] * h); if (s.p.length - i0 <= 2) ctx.lineTo(s.p[i0] * w + .01, s.p[i0 + 1] * h);
    for (let i = i0 + 2; i < s.p.length; i += 2) ctx.lineTo(s.p[i] * w, s.p[i + 1] * h); ctx.stroke();
  }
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
    const c = old || { id, folderId: p.folderId, photoId: p.id, order: ++order, num: ++num, name: `컷 ${num}` }, a = crop(disp, b), o = crop(orig, b);
    c.w = a.width; c.h = a.height; c.thumb = thumb(a);
    ops.push(['put', 'cuts', c], await Store.blobOp('c' + id, await toBlob(a, 'image/png')), await Store.blobOp('o' + id, await toBlob(o, 'image/jpeg', .88))); free(a); free(o); n++;
  }
  if (all) for (const c of mine.values()) ops.push(...delCut(c));
  p.cutsRev = p.rev; ops.push(['put', 'photos', p]); await Store.write(ops); return n;
}

/* ---------- 작업 화면 ---------- */
let ed = null;
const TABS = [['corner', '모서리'], ['clean', '정리'], ['erase', '지우개']];
views.edit = async v => {
  await loadFolder(v.folder); const i = F.photos.findIndex(p => p.id === v.photo), photo = F.photos[i]; if (!photo) return go2folder();
  ed = { photo, i, tab: photo.conf < .55 && !photo.edited ? 'corner' : 'clean', show: 'cmp', cmp: .5, v: { s: 1, x: 0, y: 0 }, size: [1, 1], ptr: new Map(), tool: 'e', brush: pref('psc-brush') * 1 || 28, redo: [], sel: null, base: mkCanvas(1, 1), disp: mkCanvas(1, 1), soft: mkCanvas(1, 1), softKey: '', busy: 0 };
  const e = ed;
  app.innerHTML = topbar(`${photo.name}`, true, `<span class="saved">${Store.temporary ? '임시 보관' : '자동 저장'}</span><button class="ib" data-a="move" data-d="-1" aria-label="이전 사진" ${i ? '' : 'disabled'}>${ic('back')}</button><button class="ib" data-a="move" data-d="1" aria-label="다음 사진" ${i < F.photos.length - 1 ? '' : 'disabled'}>${ic('next')}</button>`)
    + `<nav class="steps" aria-label="작업 단계"><button data-a="step" data-s="up">1 사진</button><button data-a="step" data-s="clean">2 보정</button><button data-a="step" data-s="crop">3 자르기</button><button data-a="step" data-s="out">4 저장</button></nav>
    <div class="work"><div class="stage"><div class="sheet"></div><svg class="over" aria-hidden="true"></svg><canvas class="lens" width="256" height="256" hidden></canvas><div class="brush" hidden></div><div class="zoom"><button class="ib" data-a="zoom" data-z="0.7" aria-label="축소">${ic('minus')}</button><button class="ib" data-a="zoom" data-z="0" aria-label="화면에 맞추기">${ic('fit')}</button><button class="ib" data-a="zoom" data-z="1.45" aria-label="확대">${ic('plus')}</button></div><div class="busy" hidden></div></div><div class="panel"></div><div class="bar"></div></div>`;
  e.stage = $('.stage'); e.sheet = $('.sheet'); e.svg = $('.over'); e.ro = new ResizeObserver(() => { if (ed === e) fit(); }); bindStage(e);
  panel(); e.ro.observe(e.stage); reopen(e).catch(x => { console.error(x); if (ed === e) info('사진을 열지 못했어요', '폴더로 돌아갔다가 다시 열어 주세요.'); });
};
const go2folder = () => views.folder(view = { n: 'folder', id: view.folder, tab: 'photos' });
function busy(e, on, text = '정리하는 중…') { e.busy += on ? 1 : -1; const b = $('.busy', e.stage); if (on) b.textContent = text; b.hidden = e.busy <= 0; }
const shape = p => JSON.stringify([p.pts, p.rot]);
// 여는 도중 모서리가 또 바뀌면 마지막 상태로 한 번 더 연다. 화면을 떠났으면 조용히 그만둔다
function reopen(e) {
  if (e.opening) return e.opening; busy(e, true, '사진을 펴는 중…');
  return e.opening = (async () => {
    try {
      let key;
      do {
        key = shape(e.photo); const r = await openPage({ id: e.photo.id, rot: e.photo.rot, pts: e.photo.pts.map(a => a.slice()) }, () => ed === e); if (!r) return;
        if (ed !== e) { free(r.src); free(r.orig); return; } free(e.src); free(e.orig); e.src = r.src; e.orig = r.orig; e.warped = key; e.softKey = ''; mount();
      } while (key !== shape(e.photo));
      await reclean(e);
    } finally { e.opening = null; busy(e, false); }
  })();
}
// 가장 마지막 요청만 처리한다. 슬라이더를 움직이는 동안은 작은 미리보기, 손을 떼면 원래 크기
function reclean(e, preview) {
  e.want = preview ? 1 : 2; if (e.run) return e.run;
  return e.run = (async () => {
    try {
      while (e.want && ed === e) {
        const pv = e.want === 1; e.want = 0; const params = { ...e.photo.filter }; if (!pv) busy(e, true);
        try { const r = await Eng.call('clean', { params, preview: pv }); if (ed !== e) return; putPixels(e.base, r); e.level = pv ? 1 : 2; if (e.photo.strokes.some(s => s.r)) await needSoft(e); compose(e); } finally { if (!pv) busy(e, false); }
      }
    } finally { e.run = null; }
  })();
}
async function needSoft(e) {
  if (ed !== e) return;
  const f = e.photo.filter, key = [f.mode, f.white, e.level, e.warped].join(); if (e.softKey === key) return;
  busy(e, true, '복원할 글씨를 준비하는 중…');
  try { const r = await Eng.call('clean', { params: softParams(f), preview: e.level === 1 }); if (ed !== e) return; putPixels(e.soft, r); e.softKey = key; } finally { busy(e, false); }
}
function compose(e) { const { base, disp } = e; if (disp.width !== base.width || disp.height !== base.height) { disp.width = base.width; disp.height = base.height; } const x = disp.getContext('2d'); x.drawImage(base, 0, 0); paint(x, e.photo.strokes, e.softKey ? e.soft : null); }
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
  ed = null; e.ro.disconnect(); [e.src, e.orig, e.base, e.disp, e.soft].forEach(free); Eng.call('close').catch(() => {});
}
acts.move = b => { const p = F.photos[ed.i + +b.dataset.d]; if (p) go({ n: 'edit', folder: view.folder, photo: p.id }); };
acts.step = b => { const s = b.dataset.s; if (s === 'up' || s === 'out') go({ n: 'folder', id: view.folder, tab: s === 'up' ? 'photos' : 'cuts' }); else setTab(s === 'crop' ? 'crop' : 'clean'); };
acts.sub = b => setTab(b.dataset.t);
async function setTab(t) {
  const e = ed; if (!e || e.tab === t) return; e.tab = t; e.sel = null; if (t !== 'clean' && e.show === 'cmp') e.show = 'clean'; if (t === 'clean') e.show = 'cmp'; panel(); if (!e.src) return; mount();
  if (t !== 'corner' && e.warped !== shape(e.photo)) await reopen(e);
}
function mount() {
  const e = ed, s = e.sheet; s.replaceChildren(...(e.tab === 'corner' ? [e.src] : [e.orig, e.disp])); const c = e.tab === 'corner' ? e.src : e.orig; e.size = [c.width, c.height]; fit();
}
function panel() {
  const e = ed, p = e.photo, el = $('.panel'), bar = $('.bar'), f = p.filter;
  document.querySelectorAll('.steps button').forEach(b => b.toggleAttribute('aria-current', b.dataset.s === (e.tab === 'crop' ? 'crop' : 'clean')));
  const subs = e.tab === 'crop' ? '' : `<div class="seg">${TABS.map(([k, t]) => `<button data-a="sub" data-t="${k}" aria-pressed="${k === e.tab}">${t}</button>`).join('')}</div>`;
  const slide = (k, t, c) => `<label class="sl"><span>${c ? `<i style="background:${c}"></i>` : ''}${t}</span><input type="range" min="0" max="100" value="${f[k]}" data-f="${k}" style="--v:${f[k]}%"><output>${f[k]}</output></label>`;
  if (e.tab === 'corner') el.innerHTML = subs + `<p class="hint">${p.conf < .55 ? '종이 모서리를 확실히 찾지 못했어요. 네 점을 종이 끝에 맞춰 주세요.' : '네 점이 종이 끝에 맞는지 확인하고, 어긋난 점은 끌어서 옮기세요.'}</p><div class="row"><button class="btn s" data-a="detect">${ic('wand')}다시 찾기</button><button class="btn s" data-a="whole">${ic('fit')}사진 전체</button><button class="btn s" data-a="rotate">${ic('rot')}회전</button></div>`;
  else if (e.tab === 'clean') el.innerHTML = subs + `<div class="seg" role="group" aria-label="보기">${[['orig', '원본'], ['cmp', '비교'], ['clean', '깨끗본']].map(([k, t]) => `<button data-a="show" data-k="${k}" aria-pressed="${k === e.show}">${t}</button>`).join('')}</div><div>${slide('white', '배경 하양')}${slide('red', '빨간펜', '#e0262e')}${slide('blue', '파란펜', '#2b48c8')}${slide('pencil', '연필·얼룩', '#9a9a9e')}</div><div class="seg" role="group" aria-label="색상">${[['gray', '회색조'], ['color', '컬러 유지'], ['bw', '선명 흑백']].map(([k, t]) => `<button data-a="mode" data-k="${k}" aria-pressed="${k === f.mode}">${t}</button>`).join('')}</div><div class="row"><button class="btn s" data-a="auto">${ic('wand')}자동 정리</button><button class="btn s" data-a="applyAll">모든 사진에 적용</button></div><p class="hint">검은 볼펜과 진한 연필은 인쇄와 구분할 수 없어요. 지우개로 지워 주세요.</p>`;
  else if (e.tab === 'erase') el.innerHTML = subs + `<div class="seg" role="group" aria-label="브러시"><button data-a="tool" data-k="e" aria-pressed="${e.tool === 'e'}">흰색 지우개</button><button data-a="tool" data-k="r" aria-pressed="${e.tool === 'r'}">복원 브러시</button></div><label class="sl"><span>굵기</span><input type="range" min="6" max="120" value="${e.brush}" data-b style="--v:${(e.brush - 6) / 1.14}%"><output>${e.brush}</output></label><div class="row"><button class="btn s" data-a="undo" ${p.strokes.length ? '' : 'disabled'}>${ic('undo')}실행 취소</button><button class="btn s" data-a="redo" ${e.redo.length ? '' : 'disabled'}>${ic('redo')}다시 실행</button><button class="btn s" data-a="peek"></button></div><p class="hint">${e.tool === 'e' ? '문지른 곳이 하얗게 지워져요.' : '필터가 지운 글씨를 되살려요. 그 자리의 펜 자국도 함께 보여요.'} 두 손가락으로 확대하고 옮길 수 있어요.</p>`;
  else el.innerHTML = `<p class="hint">${p.boxes.length ? '박스를 눌러 옮기거나 크기를 바꾸세요. 빈 곳을 끌면 박스가 추가돼요.' : '문제 하나를 감싸도록 화면을 끌어 박스를 그려 주세요. 한 장에서 여러 문제를 고를 수 있어요.'}</p><div class="row"><button class="btn s" data-a="boxAll">${ic('fit')}페이지 전체</button><button class="btn s d" data-a="boxDel" ${e.sel ? '' : 'disabled'}>${ic('trash')}박스 삭제</button><button class="btn s" data-a="peek"></button></div>`;
  bar.innerHTML = e.tab === 'corner' ? `<button class="btn p" data-a="sub" data-t="clean">${ic('check')}모서리 적용</button>` : e.tab === 'crop' ? `<button class="btn p" data-a="put">${ic('folder')}${p.boxes.length ? `컷 ${p.boxes.length}개 담기` : '페이지 통째로 담기'}</button>` : `<button class="btn p" data-a="step" data-s="crop">${ic('crop')}문제 자르기</button>`;
  overlay();
}
app.addEventListener('input', x => {
  const t = x.target; if (!ed || t.type !== 'range') return; t.nextElementSibling.textContent = t.value; t.style.setProperty('--v', (t.value - t.min) / (t.max - t.min) * 100 + '%');
  if (t.dataset.f) { ed.photo.filter[t.dataset.f] = +t.value; if (ed.show === 'orig') setShow('cmp'); touch(); if (ed.orig) reclean(ed, true); }
  else { ed.brush = +t.value; pref('psc-brush', t.value); const r = ed.stage.getBoundingClientRect(); ring(r.width / 2, r.height / 2); clearTimeout(ed.rt); ed.rt = setTimeout(() => ed && ring(), 700); }
});
app.addEventListener('change', x => { if (ed && ed.orig && x.target.dataset.f) reclean(ed); });
const press = (a, k) => document.querySelectorAll(`[data-a=${a}]`).forEach(b => b.setAttribute('aria-pressed', b.dataset.k === k));
function setShow(k) { ed.show = k; press('show', k); overlay(); }
acts.show = b => setShow(b.dataset.k);
acts.peek = () => setShow(ed.show === 'orig' ? 'clean' : 'orig');
acts.mode = b => { ed.photo.filter.mode = b.dataset.k; press('mode', b.dataset.k); touch(); if (ed.orig) reclean(ed); };
acts.auto = () => { Object.assign(ed.photo.filter, FILTER); touch(); panel(); if (ed.orig) reclean(ed); toast('추천 값으로 정리했어요'); };
acts.applyAll = async () => {
  const e = ed, l = F.photos.filter(p => p !== e.photo); if (!await ask({ title: '이 설정을 모든 사진에 적용할까요?', text: `이 폴더의 다른 사진 ${l.length}장과 앞으로 올릴 사진에 같은 보정 값을 씁니다. 지우개와 박스는 그대로 둡니다.`, acts: [['취소', null], ['적용', true, 'p']] })) return;
  try { l.forEach(p => { p.filter = { ...e.photo.filter }; p.rev++; }); F.f.filter = { ...e.photo.filter }; await Store.write([...l.map(p => ['put', 'photos', p]), ['put', 'folders', F.f]]); toast('모든 사진에 적용했어요'); } catch (x) { saveFailed(x); }
};
acts.tool = async b => { const e = ed; e.tool = b.dataset.k; panel(); if (e.tool === 'r' && e.level) { await settle(e); await needSoft(e); } };
acts.undo = () => { const s = ed.photo.strokes.pop(); if (!s) return; ed.redo.push(s); compose(ed); touch(); panel(); };
acts.redo = async () => { const e = ed, s = e.redo.pop(); if (!s) return; e.photo.strokes.push(s); touch(); panel(); if (s.r) await needSoft(e); compose(e); };
addEventListener('keydown', x => {
  if (!ed || modal) return; if ((x.ctrlKey || x.metaKey) && x.key.toLowerCase() === 'z' && ed.tab === 'erase') { x.preventDefault(); x.shiftKey ? acts.redo() : acts.undo(); }
  if ((x.key === 'Delete' || x.key === 'Backspace') && ed.sel && ed.tab === 'crop') { x.preventDefault(); acts.boxDel(); }
});
const corners = pts => { setCorners(ed.photo, pts); ed.redo = []; touch(true); overlay(); };
acts.detect = async () => { const e = ed; if (!e.src) return; const s = draw(e.src, e.src.width, e.src.height, 400), r = await Eng.call('detect', { img: pixels(s) }); free(s); if (ed !== e) return; e.photo.conf = r.conf; corners(r.pts); panel(); toast(r.conf < .55 ? '모서리를 찾지 못했어요. 직접 맞춰 주세요' : '모서리를 다시 찾았어요'); };
acts.whole = () => corners([[0, 0], [1, 0], [1, 1], [0, 1]]);
acts.rotate = async () => { const e = ed; if (!e.src || e.busy) return; rotate(e.photo); e.redo = []; touch(true); await reopen(e); };
acts.boxAll = () => { const b = { id: uid(), x: 0, y: 0, w: 1, h: 1 }; ed.photo.boxes.push(b); ed.sel = b.id; touch(); panel(); };
acts.boxDel = () => { const p = ed.photo, i = p.boxes.findIndex(b => b.id === ed.sel), b = p.boxes[i]; if (!b) return; p.boxes.splice(i, 1); ed.sel = null; touch(); panel(); toast('박스를 지웠어요', '되돌리기', () => { if (ed && ed.photo === p) { p.boxes.splice(i, 0, b); touch(); panel(); } }); };
acts.put = async b => {
  const e = ed, p = e.photo; if (!e.orig || e.putting) return; e.putting = b.disabled = true;
  try {
    if (!p.boxes.length) p.boxes.push({ id: uid(), x: 0, y: 0, w: 1, h: 1 }); p.edited = true; await settle(e); busy(e, true, '컷을 담는 중…'); clearTimeout(saveT); saveT = 0; let n; try { n = await writeCuts(p, e.disp, e.orig, true); } finally { busy(e, false); }
    F.cuts = await Store.inFolder('cuts', p.folderId); const nx = F.photos[e.i + 1]; await go(nx ? { n: 'edit', folder: view.folder, photo: nx.id } : { n: 'folder', id: view.folder, tab: 'cuts' }); toast(`컷 ${n}개를 담았어요${nx ? '. 다음 사진이에요' : ''}`);
  } catch (x) { await saveFailed(x); if (ed === e) panel(); } finally { e.putting = false; }
};

/* ---------- 캔버스 조작: 확대·이동·모서리·브러시·박스 ---------- */
function fit() { const e = ed, r = e.stage.getBoundingClientRect(), [w, h] = e.size, m = e.tab === 'corner' ? 30 : 14, low = matchMedia('(pointer:fine)').matches ? 52 : 0; if (!r.width) return; const s = Math.max(.01, Math.min((r.width - m * 2) / w, (r.height - low - m * 2) / h)); e.fit = s; e.v = { s, x: (r.width - w * s) / 2, y: (r.height - low - h * s) / 2 }; place(); }
function place() {
  const e = ed, v = e.v, r = e.stage.getBoundingClientRect(), [w, h] = e.size; v.x = clamp(v.x, 60 - w * v.s, r.width - 60); v.y = clamp(v.y, 60 - h * v.s, r.height - 60);
  e.sheet.style.width = w + 'px'; e.sheet.style.height = h + 'px'; e.sheet.style.transform = `translate(${v.x}px,${v.y}px) scale(${v.s})`; overlay();
}
function zoomAt(k, x, y) { const e = ed, v = e.v, s = clamp(v.s * k, e.fit * .6, e.fit * 14); v.x = x - (x - v.x) * s / v.s; v.y = y - (y - v.y) * s / v.s; v.s = s; place(); }
acts.zoom = b => { const r = ed.stage.getBoundingClientRect(), z = +b.dataset.z; z ? zoomAt(z, r.width / 2, r.height / 2) : fit(); };
const scr = (x, y) => [ed.v.x + x * ed.size[0] * ed.v.s, ed.v.y + y * ed.size[1] * ed.v.s];
function overlay() {
  const e = ed; if (!e || !e.svg) return; const chip = $('[data-a=peek]'), p = e.photo; let s = '';
  if (chip) chip.textContent = e.show === 'orig' ? '깨끗본 보기' : '원본 보기'; $('.zoom', e.stage).classList.toggle('moved', Math.abs(e.v.s / e.fit - 1) > .02); if (!e.src) return;
  const f = v => v.toFixed(1), g = e.tab !== 'corner'; e.disp.style.visibility = g && e.show === 'orig' ? 'hidden' : ''; e.disp.style.clipPath = e.tab === 'clean' && e.show === 'cmp' ? `inset(0 0 0 ${e.cmp * 100}%)` : '';
  if (e.tab === 'corner') { const q = p.pts.map(a => scr(...a)); s = `<polygon class="quad" points="${q.map(a => a.map(f).join()).join(' ')}"/>` + q.map(a => `<circle class="knob" cx="${f(a[0])}" cy="${f(a[1])}" r="12"/>`).join(''); }
  else if (e.tab === 'clean' && e.show === 'cmp') { const [x, y0] = scr(e.cmp, 0), y1 = scr(0, 1)[1], H = e.stage.clientHeight, y = (Math.max(0, y0) + Math.min(H, y1)) / 2; s = `<line class="cmp" x1="${f(x)}" x2="${f(x)}" y1="${f(y0)}" y2="${f(y1)}"/><circle class="grip" cx="${f(x)}" cy="${f(y)}" r="20"/><path class="arr" d="M${f(x - 5)} ${f(y - 6)}l-6 6 6 6M${f(x + 5)} ${f(y - 6)}l6 6-6 6"/>`; }
  else if (e.tab === 'crop') p.boxes.forEach((b, i) => {
    const [x, y] = scr(b.x, b.y), [X, Y] = scr(b.x + b.w, b.y + b.h), on = b.id === e.sel; s += `<rect class="box ${on ? 'sel' : ''}" x="${f(x)}" y="${f(y)}" width="${f(X - x)}" height="${f(Y - y)}"/><rect class="tag" x="${f(x)}" y="${f(y)}" width="28" height="24"/><text x="${f(x + 14)}" y="${f(y + 12.5)}">${i + 1}</text>`;
    if (on) for (const [a, c] of [[x, y], [X, y], [X, Y], [x, Y], [(x + X) / 2, y], [(x + X) / 2, Y], [x, (y + Y) / 2], [X, (y + Y) / 2]]) s += `<circle class="knob" cx="${f(a)}" cy="${f(c)}" r="7"/>`;
  });
  e.svg.innerHTML = s;
}
function ring(x, y) { const e = ed, r = $('.brush', e.stage); r.hidden = x === undefined || e.tab !== 'erase'; if (!r.hidden) { const d = brushW(e) * Math.max(...e.size) * e.v.s; r.style.cssText = `width:${d}px;height:${d}px;left:${x - d / 2}px;top:${y - d / 2}px`; } }
const brushW = e => e.brush / 1500 * Math.min(1, Math.sqrt(e.fit / e.v.s) * 1.2);
function lens(i) {
  const e = ed, L = $('.lens', e.stage); L.hidden = i === undefined; if (L.hidden) return;
  const x = L.getContext('2d'), [u, v] = e.photo.pts[i], sw = e.src.width, sh = e.src.height, n = Math.max(sw, sh) * .06, sx = u * sw - n / 2, sy = v * sh - n / 2, k = 256 / n; x.fillStyle = '#555'; x.fillRect(0, 0, 256, 256); x.drawImage(e.src, -sx * k, -sy * k, sw * k, sh * k);
  x.strokeStyle = '#18a97c'; x.lineWidth = 3; for (const j of [(i + 1) % 4, (i + 3) % 4]) { const q = e.photo.pts[j], dx = (q[0] - u) * sw, dy = (q[1] - v) * sh, l = Math.hypot(dx, dy) || 1; x.beginPath(); x.moveTo(128, 128); x.lineTo(128 + dx / l * 400, 128 + dy / l * 400); x.stroke(); }
  const left = scr(u, v)[0] > e.stage.clientWidth / 2; L.style.left = left ? '12px' : 'auto'; L.style.right = left ? 'auto' : '12px';
}
function bindStage(e) {
  const st = e.stage; let act = null, pinch = null;
  const pos = x => { const r = st.getBoundingClientRect(); return [x.clientX - r.left, x.clientY - r.top]; }, pg = (x, y) => [(x - e.v.x) / e.v.s / e.size[0], (y - e.v.y) / e.v.s / e.size[1]];
  const begin = (x, y) => {
    const p = e.photo, pan = { t: 'pan', x, y };
    if (e.tab === 'corner') { let b = 48, k = -1; p.pts.forEach((a, i) => { const q = scr(...a), d = Math.hypot(q[0] - x, q[1] - y); if (d < b) { b = d; k = i; } }); if (k < 0) return pan; const q = scr(...p.pts[k]); lens(k); return { t: 'corner', k, dx: q[0] - x, dy: q[1] - y, old: p.pts.map(a => a.slice()) }; }
    if (e.tab === 'clean') return e.show === 'cmp' && Math.abs(scr(e.cmp, 0)[0] - x) < 34 ? { t: 'cmp' } : pan;
    if (e.tab === 'erase') { if (!e.level) return pan; if (e.show === 'orig') setShow('clean'); if (e.tool === 'r' && !e.softKey) return null; const s = { w: +brushW(e).toFixed(5), p: pg(x, y).map(v => +v.toFixed(5)) }; if (e.tool === 'r') s.r = 1; paint(e.disp.getContext('2d'), [s], e.soft); return { t: 'draw', s }; }
    const sel = p.boxes.find(b => b.id === e.sel);
    if (sel) { const [x0, y0] = scr(sel.x, sel.y), [x1, y1] = scr(sel.x + sel.w, sel.y + sel.h), n = 11, inX = x > x0 - n && x < x1 + n, inY = y > y0 - n && y < y1 + n, tight = (a, b) => Math.min(24, Math.max(8, (b - a) / 3)); const L = inY && Math.abs(x - x0) < (x > x0 ? tight(x0, x1) : n), R = inY && Math.abs(x - x1) < (x < x1 ? tight(x0, x1) : n), T = inX && Math.abs(y - y0) < (y > y0 ? tight(y0, y1) : n), B = inX && Math.abs(y - y1) < (y < y1 ? tight(y0, y1) : n); if (L || R || T || B) return { t: 'size', b: sel, o: { ...sel }, s: pg(x, y), L, R, T, B }; }
    const q = pg(x, y), hit = p.boxes.filter(b => q[0] >= b.x && q[1] >= b.y && q[0] <= b.x + b.w && q[1] <= b.y + b.h).sort((a, b) => a.w * a.h - b.w * b.h)[0];
    if (hit) { e.sel = hit.id; panel(); return { t: 'move', b: hit, o: { ...hit }, s: q }; }
    const c = [clamp(q[0], 0, 1), clamp(q[1], 0, 1)]; return { t: 'new', s: c, x, y };
  };
  const cancel = () => { if (!act) return; const p = e.photo; if (act.t === 'draw') compose(e); if (act.t === 'corner') { p.pts = act.old; lens(); } if (act.t === 'new' && act.b) { p.boxes = p.boxes.filter(b => b !== act.b); e.sel = null; panel(); } if (act.o) Object.assign(act.b, act.o); act = null; ring(); overlay(); };
  st.addEventListener('pointerdown', x => {
    if (x.target.closest('button') || !e.src || x.button > 0) return; x.preventDefault(); if (document.activeElement) document.activeElement.blur(); try { st.setPointerCapture(x.pointerId); } catch (_) {}
    e.ptr.set(x.pointerId, pos(x)); if (e.ptr.size === 1) { act = begin(...pos(x)); if (act && act.t === 'draw') ring(...pos(x)); } else if (e.ptr.size === 2) { cancel(); const [a, b] = [...e.ptr.values()]; pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]) || 1, x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2 }; }
  });
  st.addEventListener('pointermove', x => {
    const [px, py] = pos(x); if (!e.ptr.has(x.pointerId)) { if (x.pointerType === 'mouse') x.target.closest('button') ? ring() : ring(px, py); return; } e.ptr.set(x.pointerId, [px, py]);
    if (pinch && e.ptr.size >= 2) { const [a, b] = [...e.ptr.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]) || 1, mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2; e.v.x += mx - pinch.x; e.v.y += my - pinch.y; zoomAt(d / pinch.d, mx, my); pinch = { d, x: mx, y: my }; return; }
    if (!act) return; const p = e.photo;
    if (act.t === 'pan') { e.v.x += px - act.x; e.v.y += py - act.y; act.x = px; act.y = py; place(); }
    else if (act.t === 'corner') { p.pts[act.k] = pg(px + act.dx, py + act.dy).map(v => clamp(v, 0, 1)); overlay(); lens(act.k); }
    else if (act.t === 'cmp') { e.cmp = clamp(pg(px, py)[0], 0, 1); overlay(); }
    else if (act.t === 'draw') { const s = act.s, from = Math.max(0, s.p.length - 2); for (const c of (x.getCoalescedEvents && x.getCoalescedEvents().length ? x.getCoalescedEvents() : [x])) s.p.push(...pg(...pos(c)).map(v => +v.toFixed(5))); paint(e.disp.getContext('2d'), [s], e.soft, from); ring(px, py); }
    else {
      const q = pg(px, py), o = act.o, b = act.b;
      if (act.t === 'new') { if (!b && Math.hypot(px - act.x, py - act.y) < 10) return; const c = q.map(v => clamp(v, 0, 1)), n = act.b || (act.b = { id: uid() }); Object.assign(n, { x: Math.min(c[0], act.s[0]), y: Math.min(c[1], act.s[1]), w: Math.abs(c[0] - act.s[0]), h: Math.abs(c[1] - act.s[1]) }); if (!b) p.boxes.push(n); e.sel = n.id; }
      else if (act.t === 'move') { b.x = clamp(o.x + q[0] - act.s[0], 0, 1 - o.w); b.y = clamp(o.y + q[1] - act.s[1], 0, 1 - o.h); act.moved = true; }
      else { const dx = q[0] - act.s[0], dy = q[1] - act.s[1], m = .015; let x0 = o.x, y0 = o.y, x1 = o.x + o.w, y1 = o.y + o.h; if (act.L) x0 = clamp(x0 + dx, 0, x1 - m); else if (act.R) x1 = clamp(x1 + dx, x0 + m, 1); if (act.T) y0 = clamp(y0 + dy, 0, y1 - m); else if (act.B) y1 = clamp(y1 + dy, y0 + m, 1); Object.assign(b, { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }); act.moved = true; }
      overlay();
    }
  });
  const up = x => {
    if (!e.ptr.delete(x.pointerId)) return; if (e.ptr.size) { if (e.ptr.size < 2) pinch = null; return; } pinch = null; const a = act; act = null; if (!a) return; if (x.type === 'pointercancel') { act = a; cancel(); return; } const p = e.photo;
    if (a.t === 'corner') { lens(); const n = p.pts; p.pts = a.old; if (!G.isConvex(n)) { toast('네 점이 사각형이 되도록 놓아 주세요'); overlay(); } else if (JSON.stringify(n) !== JSON.stringify(a.old)) corners(n); }
    else if (a.t === 'draw') { p.strokes.push(a.s); e.redo = []; touch(); panel(); if (x.pointerType !== 'mouse') ring(); }
    else if (a.t === 'new') { if (a.b && (a.b.w < .015 || a.b.h < .01)) { p.boxes = p.boxes.filter(b => b !== a.b); e.sel = null; } else if (a.b) touch(); else e.sel = null; panel(); }
    else if (a.moved) touch();
  };
  st.addEventListener('pointerup', up); st.addEventListener('pointercancel', up); st.addEventListener('pointerleave', x => { if (!e.ptr.size) ring(); });
  st.addEventListener('wheel', x => { x.preventDefault(); if (!e.src) return; if (x.ctrlKey || x.metaKey) zoomAt(Math.exp(-x.deltaY * .01), ...pos(x)); else { e.v.x -= x.deltaX; e.v.y -= x.deltaY; place(); } }, { passive: false });
  st.addEventListener('gesturestart', x => x.preventDefault()); st.addEventListener('contextmenu', x => x.preventDefault());
}

Store.open().then(() => go({ n: 'home' }));
})();
