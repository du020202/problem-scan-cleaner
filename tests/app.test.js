/* 화면 흐름 검사: node tests/app.test.js <사진 폴더> <스크린샷 폴더> <묶음>
   묶음: flow | persist | blocked | wide | m2 | m3 | ui | region | steps | backup | save | ocr | real(직접 준비한 사진) */
const { chromium } = require('playwright'), http = require('http'), fs = require('fs'), path = require('path');
const [, , FX, OUT, CASE] = process.argv, html = fs.readFileSync(path.join(__dirname, '../index.html')); let bad = 0;
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + CASE + ': ' + m); if (!c) bad++; };
(async () => {
  const srv = http.createServer((q, r) => { r.setHeader('content-type', 'text/html'); r.end(q.url === '/' ? html : ''); }).listen(0); const url = `http://localhost:${srv.address().port}/`;
  const phone = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }, prof = fs.mkdtempSync(path.join(OUT, 'prof-'));
  let ctx, pg; const reqs = [], errs = [];
  const start = async (o = phone) => {
    ctx = await chromium.launchPersistentContext(prof, { ...o, acceptDownloads: true, env: { ...process.env, LC_ALL: 'C.UTF-8' } }); pg = ctx.pages()[0]; pg.setDefaultTimeout(15000);
    ctx.on('request', r => reqs.push(r.url())); pg.on('pageerror', e => errs.push(String(e))); pg.on('console', m => m.type() === 'error' && errs.push(m.text())); pg.on('dialog', d => { errs.push('native dialog'); d.dismiss(); });
  };
  const a = (n, x = '') => pg.locator(`[data-a=${n}]${x}`).first(), shot = n => pg.screenshot({ path: `${OUT}/${CASE}-${n}.png` }), m = t => pg.locator('.modal .btn', { hasText: t }).first();
  // 편집 화면이 할 일을 모두 끝낼 때까지 기다린다(사진 펴기, 정리, 글자 분석)
  const idle = async () => { await pg.waitForTimeout(120); await pg.waitForFunction(() => { const s = document.querySelector('.stage'), b = document.querySelector('.busy'); return s && b && b.hidden && !s.dataset.dirty && document.querySelectorAll('.sheet canvas').length; }, null, { polling: 50 }); await pg.waitForTimeout(120); };
  const title = t => pg.waitForFunction(t => (document.querySelector('.top h1, .nm') || {}).textContent === t, t);
  const mk = async n => { await a('newFolder').click(); await pg.locator('.modal input').fill(n); await m('만들기').click(); await title(n); };
  const up = async f => { await pg.setInputFiles('#pick', f.map(x => `${FX}/${x}`)); };
  const tool = async t => { await a('sub', `[data-t=${t}]`).click(); await idle(); }, kind = async k => { await a('tool', `[data-k=${k}]`).click(); await idle(); };
  const thumbAt = async i => { await pg.locator('.thumbs button').nth(i).click(); await title(`사진 ${i + 1}`); await idle(); };
  // 좌표는 종이(.sheet) 기준 0~1
  const at = async (x, y) => { const b = await pg.locator('.sheet').boundingBox(); return [b.x + x * b.width, b.y + y * b.height]; };
  const drag = async (x0, y0, x1, y1) => { const p = await at(x0, y0), q = await at(x1, y1); await pg.mouse.move(...p); await pg.mouse.down(); for (let i = 1; i <= 8; i++) await pg.mouse.move(p[0] + (q[0] - p[0]) * i / 8, p[1] + (q[1] - p[1]) * i / 8); await pg.mouse.up(); };
  const boxes = () => pg.locator('.over .tag').count();
  // 박스 가운데를 눌러 고른 뒤, 박스 옆에 뜨는 버튼으로 지운다
  const pickBox = async i => { const r = await pg.locator('.over rect.box').nth(i).boundingBox(); await pg.mouse.click(r.x + r.width / 2, r.y + r.height / 2); await pg.locator('.boxbar').waitFor(); };
  const clear = async () => { await idle(); while (await boxes()) { await pickBox(0); await a('boxDel').click(); } };
  const sum = () => pg.evaluate(() => { const c = document.querySelectorAll('.sheet canvas')[1], d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let s = 0; for (let i = 0; i < d.length; i += 4) s += d[i] < 215; return s; });
  const db = s => pg.evaluate(s => new Promise(k => { const q = indexedDB.open('problem-scan-cleaner'); q.onsuccess = () => { const r = q.result.transaction(s).objectStore(s).getAll(); r.onsuccess = () => { q.result.close(); k(r.result.map(v => ({ ...v, buf: undefined, thumb: undefined, len: v.buf && v.buf.byteLength }))); }; }; }), s);
  // 영역을 잡은 뒤 '다음' → 문제별 수정 → '담기'
  const put = async () => { if (await a('detail').count()) { await a('detail').click(); await pg.locator('.probs').waitFor(); await idle(); } await a('put').click(); };
  const saved = async () => { await pg.waitForTimeout(750); return db('photos'); };
  // 처음 열 때 자동으로 해 둔 정리(바로 세우기, 손글씨 지우기, 문제 찾기)를 모두 되돌려, 손으로 하는 흐름을 검사한다
  const manual = async () => { while (await a('undo').isEnabled()) { await a('undo').click(); await idle(); } };
  const scale = () => pg.evaluate(() => +document.querySelector('.sheet').style.transform.match(/scale\((.+)\)/)[1]);
  try {
    if (CASE === 'flow') {
      await start(); await pg.goto(url); await shot('1home'); await mk('분수 1단원'); await up(['p1.jpg', 'bad.heic', 'p2.jpg']);
      await pg.locator('.modal', { hasText: '열 수 없었어요' }).waitFor(); ok(true, '깨진 파일은 알리고 나머지는 담음'); await m('확인').click();
      await title('사진 1'); await idle(); ok(await pg.locator('.thumbs button').count() === 2, '여러 장 업로드: 첫 사진 편집 화면이 바로 열리고 썸네일 2장'); await shot('3clean');
      { const p = (await saved()).find(p => p.order === 1); ok(p.strokes.length === 1 && p.boxes.length === 6 && !p.todo && await boxes() === 6 && await a('undo').isEnabled(), '올리자마자 손글씨를 지우고 문제 6개를 찾아 둔 모습으로 열림'); const q = (await db('photos')).find(p => p.order === 2); ok(q.todo === 1 && !q.strokes.length, '아직 열지 않은 사진은 그대로'); }
      const s0 = await sum(); await tool('clean'); await a('adj', '[data-k=pencil]').click(); await pg.locator('[data-f=pencil]').fill('0'); await idle(); const s1 = await sum();
      await a('adj', '[data-k=red]').click(); await pg.locator('[data-f=red]').fill('0'); await idle(); const s2 = await sum(); ok(s2 > s1 * 1.03, `빨간펜 슬라이더 0이면 채점이 다시 보임 (${s1}→${s2})`);
      const sKeep = await sum(); await tool('auto'); ok(await sum() === sKeep, '자동 정리 탭을 누르기만 하면 조절한 값 유지'); await a('autoSet').click(); await idle(); ok(await sum() === s0, '자동 정리로 기본값 복귀');
      await tool('corner'); await shot('4corner'); const p0 = (await db('photos'))[0].pts; const k = await pg.locator('.knob').first().boundingBox();
      await pg.mouse.move(k.x + k.width / 2, k.y + k.height / 2); await pg.mouse.down(); await pg.mouse.move(k.x + 16, k.y + 14, { steps: 4 }); await pg.mouse.move(k.x + 24, k.y + 22, { steps: 4 }); await pg.mouse.up();
      const p1 = (await saved()).find(p => p.edited).pts; ok(Math.abs(p1[0][0] - p0[0][0]) > .01, '모서리 드래그 저장'); await a('detect').click(); await pg.waitForTimeout(500);
      await tool('erase'); await kind('e'); const e0 = await sum(); await drag(.1, .053, .44, .053); const e1 = await sum(); ok(e1 < e0, `지우개 (${e0}→${e1})`); await shot('5erase');
      await a('undo').click(); await pg.waitForTimeout(150); ok(await sum() === e0, '실행 취소'); await a('redo').click(); await pg.waitForTimeout(150); ok(await sum() === e1, '다시 실행');
      await kind('r'); await drag(.1, .053, .44, .053); ok(await sum() > e1, '복원 브러시로 되살림');
      await tool('crop'); await clear(); await drag(.1, .12, .48, .38); await drag(.52, .12, .92, .38); await drag(.1, .45, .48, .64); ok(await boxes() === 3, '박스 3개'); await shot('6crop');
      await a('boxDel').click(); ok(await boxes() === 2, '박스 삭제'); await a('undo').click(); await pg.waitForTimeout(150); ok(await boxes() === 3, '박스 삭제 되돌리기');
      await put(); await title('사진 2'); await idle(); ok((await db('cuts')).length === 3, '문제 3개 담고 다음 사진으로 이동');
      await tool('crop'); await clear(); await put(); await pg.locator('.card.cut').first().waitFor(); ok(await pg.locator('.card.cut').count() === 4, '문제 목록 4개'); await shot('7cuts'); await a('openCut').click(); await shot('8cut');
      await m('저장').click(); const [d] = await Promise.all([pg.waitForEvent('download'), m('PNG').click()]); await d.saveAs(`${OUT}/cut.png`); ok(d.url().startsWith('blob:') && d.suggestedFilename() === '분수 1단원_문제 1.png' && fs.readFileSync(`${OUT}/cut.png`).slice(1, 4).toString() === 'PNG', 'blob: 다운로드 ' + d.suggestedFilename());
      await a('tab', '[data-t=photos]').click(); await a('openPhoto').click(); await idle(); const c0 = (await db('blobs')).find(b => b.id.startsWith('cc')).len;
      await tool('clean'); await a('adj', '[data-k=mode]').click(); await a('mode', '[data-k=bw]').click(); await idle(); await a('back').click(); await pg.locator('.card.photo').first().waitFor(); const cn = await db('cuts'); ok(cn.length === 4 && (await db('blobs')).find(b => b.id.startsWith('cc')).len !== c0, '보정을 바꾸고 나가면 문제 자동 갱신');
      await a('openPhoto').click(); await idle(); await tool('clean'); await a('applyAll').click(); await m('적용').click(); await pg.waitForTimeout(300); await a('back').click(); await a('rebuild').click(); await pg.waitForFunction(() => !document.querySelector('[data-a=rebuild]') && !document.querySelector('.modal')); ok((await db('photos')).every(p => p.filter.mode === 'bw' && p.rev === p.cutsRev), '모든 사진에 적용 + 문제 다시 자르기');
      await a('openPhoto').click(); await a('back').click(); await pg.locator('.card.photo').first().waitFor({ timeout: 700 }); ok(true, '사진을 여는 중에도 뒤로 가기');
      await pg.locator('[data-a=openPhoto]').nth(1).click(); await title('사진 2'); await pg.locator('.thumbs button').nth(0).click(); await pg.locator('.thumbs button').nth(1).click(); await idle(); ok(await pg.locator('.nm').textContent() === '사진 2', '빠르게 사진 넘기기');
    } else if (CASE === 'persist') {
      await start(); await pg.goto(url); await mk('12/24'); await up(['p3.jpg']); await title('사진 1'); await idle(); await tool('crop'); await clear(); await drag(.15, .15, .5, .4); const p = JSON.stringify(await saved()); await ctx.close();
      await start({ ...phone, colorScheme: 'dark' }); await pg.goto(url); ok(await pg.locator('.card b').textContent() === '12/24', '브라우저를 닫았다 열어도 폴더 유지'); ok(JSON.stringify(await db('photos')) === p, '편집값 유지'); await shot('dark-home');
      await ctx.setOffline(true); await a('openFolder').click(); await a('openPhoto').click(); await idle(); await shot('dark-edit');
      await tool('corner'); const b0 = (await db('photos'))[0]; await a('rotate').click(); await idle(); const b1 = (await saved())[0]; ok(b1.rot === 90 && Math.abs(b1.boxes[0].w - b0.boxes[0].h) < 1e-6, '회전하면 박스도 함께 회전'); await shot('rotated');
      await a('undo').click(); await idle(); const b2 = (await saved())[0]; ok(b2.rot === 0 && Math.abs(b2.boxes[0].w - b0.boxes[0].w) < 1e-6, '회전 실행 취소'); await a('redo').click(); await idle();
      await tool('crop'); await put(); await pg.locator('.card.cut').waitFor(); ok(true, '오프라인에서 문제 담기'); await pg.goBack(); await a('homeMenu').waitFor(); ok(true, '기기 뒤로 가기로 홈 이동');
      await a('homeMenu').click(); await m('모두 비우기').click(); await pg.locator('.modal h2', { hasText: '모두 비울까요' }).waitFor(); await shot('wipe'); await m('모두 비우기').click(); await pg.locator('.empty').waitFor(); ok((await db('photos')).length + (await db('blobs')).length + (await db('cuts')).length === 0, '비우기 후 데이터 0건');
    } else if (CASE === 'blocked') {
      await start(); await pg.addInitScript(() => { Object.defineProperty(window, 'indexedDB', { get() { throw new DOMException('blocked', 'SecurityError'); } }); Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('blocked', 'SecurityError'); } }); window.Worker = function () { throw new Error('blocked'); }; });
      await pg.goto(url); ok(await pg.getByText('닫으면 사라져요').isVisible(), '저장소가 막히면 안내'); await up(['p1.jpg']); await title('사진 1'); await idle(); await tool('crop'); await clear(); await put(); await pg.locator('.card.cut').waitFor(); ok(true, 'IndexedDB·Worker 차단 상태로 완주(홈에서 바로 올리기)');
      await ctx.close(); await start(); await pg.goto(url); await mk('공간'); await pg.evaluate(() => { IDBObjectStore.prototype.put = () => { throw new DOMException('full', 'QuotaExceededError'); }; }); await up(['p1.jpg']); await pg.getByText('저장 공간이 부족해요').waitFor(); ok(true, '저장 공간 부족 안내'); await shot('quota'); errs.length = 0;
    } else if (CASE === 'm2') {
      await start(); await pg.goto(url); await mk('받을 폴더'); await a('back').click(); await mk('분수'); await up(['p1.jpg', 'side.jpg']); await title('사진 1'); await idle(); const nAuto = await sum(); await manual(); ok(await sum() > nAuto / .8, '자동으로 지운 손글씨를 실행 취소로 되살림'); await thumbAt(1);
      const side = async () => (await saved()).find(p => p.order === 2); let sp = await side(); ok(sp.rot === 90 && sp.strokes.length === 1 && sp.boxes.length === 6 && !await pg.locator('.tip').isVisible(), '옆으로 누운 사진: 열면 바로 세우고 손글씨를 지우고 문제를 찾아 둠'); await shot('2upright');
      await a('undo').click(); await idle(); sp = await side(); ok(sp.rot === 90 && sp.strokes.length === 1 && !sp.boxes.length, '실행 취소 1: 찾은 문제만 되돌림'); await a('undo').click(); await idle(); sp = await side(); ok(sp.rot === 90 && !sp.strokes.length, '실행 취소 2: 지운 손글씨를 되살림');
      await a('undo').click(); await idle(); sp = await side(); ok(sp.rot === 0 && !await a('undo').isEnabled(), '실행 취소 3: 돌리기 전으로'); await shot('1turn'); await a('redo').click(); await idle(); await a('redo').click(); await idle(); sp = await side(); ok(sp.rot === 90 && sp.strokes.length === 1, '다시 실행');
      await thumbAt(0); await pg.waitForTimeout(600); ok(!await pg.locator('.tip').isVisible(), '바른 사진에는 제안하지 않음');
      const pieces = () => pg.waitForFunction(() => /[1-9]\d*조각/.test((document.querySelector('[data-a=handGo]') || {}).textContent));
            await tool('erase'); await pieces(); await idle(); await shot('3hand'); const n0 = await sum(); await a('handGo').click(); const n1 = await sum(); await shot('4hand'); ok(n1 < n0 * .8 && n1 === nAuto, `손글씨 한 번에 지우기 (${n0}→${n1})`);
      await a('undo').click(); await pg.waitForTimeout(300); ok(await sum() === n0, '손글씨 지우기 되돌리기'); await pieces(); ok(true, '되돌리면 손글씨 후보가 다시 선택됨');
      await kind('q'); await drag(.1, .1, .9, .5); ok(await sum() < n0, '네모 지우기'); await a('undo').click(); await pg.waitForTimeout(150); ok(await sum() === n0, '네모 되돌리기');
      await tool('crop'); ok(await boxes() === 0, '되돌린 박스는 탭을 옮겨도 다시 생기지 않음'); await a('findBoxes').click(); await pg.waitForFunction(() => document.querySelectorAll('.over .tag').length === 6); ok(true, '자동 박스 6개'); await shot('5boxes'); await pickBox(0); await shot('5boxbar'); await a('boxMerge').click(); ok(await boxes() === 5, '다음과 합치기'); await a('boxSplit').click(); ok(await boxes() === 6, '나누기');
      await put(); await title('사진 2'); await idle(); await a('done').click(); await pg.locator('.modal h2', { hasText: '문제를 하나씩 잘라 담을까요?' }).waitFor(); ok(true, '자르지 않고 완료를 누르면 다음에 할 일을 물어봄'); await shot('next-ask'); await m('나중에 하기').click(); await pg.locator('.card.cut').nth(5).waitFor(); ok(true, "'나중에 하기'를 고르면 폴더로");
      await a('tab', '[data-t=photos]').click(); await pg.locator('.next').waitFor(); ok(await a('nextCrop').isVisible() && await a('pick').isVisible() && await a('shoot').isVisible(), "사진 탭: 아직 자르지 않은 사진이 있으면 '문제 자르기' 버튼과 안내 표시"); await shot('next-bar');
      await a('nextCrop').click(); await title('사진 2'); await idle(); ok(await pg.locator('[data-a=sub][data-t=crop]').getAttribute('aria-pressed') === 'true', "'문제 자르기'를 누르면 자르지 않은 사진이 자르기 도구로 열림"); await a('back').click(); await pg.locator('.card.photo').first().waitFor(); await a('tab', '[data-t=cuts]').click(); await pg.locator('.card.cut').nth(5).waitFor();
      await a('ckAll').click(); ok(await pg.locator('.card.sel').count() === 6, '전체 선택'); await pg.locator('[data-a=ck]').first().click(); await pg.locator('[data-a=ck]').nth(1).click(); ok(await pg.locator('.card.sel').count() === 4, '개별 선택 해제'); await shot('6select');
      await a('saveCuts').click(); await pg.locator('.modal [data-orig]').check(); const [d] = await Promise.all([pg.waitForEvent('download'), m('PNG').click()]); await d.saveAs(`${OUT}/cuts.zip`); ok(d.suggestedFilename() === '분수.zip', 'ZIP 저장'); await pg.waitForTimeout(200);
      await a('cutsMenu').click(); await m('다른 폴더로').click(); await m('받을 폴더').click(); await pg.waitForFunction(() => document.querySelectorAll('.card.cut').length === 2); const cs = await db('cuts'); ok(cs.filter(c => !c.photoId).length === 4 && cs.length === 6 && (await db('blobs')).filter(b => /^[co]/.test(b.id)).length === 12, '다른 폴더로 옮기기');
      await a('openCut').click(); await m('뒤로 옮기기').click(); await pg.waitForFunction(() => document.querySelector('.card.cut b').textContent === '문제 2'); ok(true, '문제 순서 바꾸기');
      await a('ckAll').click(); await a('cutsMenu').click(); await m('문제 삭제').click(); await pg.locator('.modal h2', { hasText: '삭제할까요' }).waitFor(); await m('삭제').click(); await pg.waitForFunction(() => !document.querySelector('.card.cut')); ok((await db('cuts')).length === 4, '선택한 문제 삭제');
    } else if (CASE === 'm3') {
      await start(); await pg.goto(url); await mk('분수 1단원'); const rs = fs.readdirSync(FX).filter(f => /^p[123]\.jpg$|-image\.jpg$/.test(f)); await up(rs);
      for (let i = 0; i < rs.length; i++) {
        await title(`사진 ${i + 1}`); await idle();
        await tool('crop'); await pg.waitForFunction(() => document.querySelectorAll('.over .tag').length > 0); await put();
      }
      await pg.locator('.card.cut').first().waitFor(); const n = await pg.locator('.card.cut').count(); ok((await db('cuts')).every(c => c.th > 10), '문제마다 글자 높이 저장'); await a('ckAll').click(); await a('out').click(); await pg.locator('.pg').first().waitFor(); await pg.waitForTimeout(400); await shot('1out');
      const count = () => pg.evaluate(() => [document.querySelectorAll('.sheets .pg').length, new Set([...document.querySelectorAll('.sheets img[data-t=cut]')].map(i => i.dataset.i)).size]);
      const save = async f => { await a('saveOut').click(); const [d] = await Promise.all([pg.waitForEvent('download'), m('PDF').click()]); await d.saveAs(`${OUT}/${f}.pdf`); await pg.waitForFunction(() => !document.querySelector('.modal')); return d.suggestedFilename(); };
      const c2 = await count(); ok(c2[1] === n, `2열: ${c2[0]}쪽에 문제 ${n}개 모두`); ok(await save('two') === '분수 1단원.pdf', 'PDF 저장 파일 이름');
      await pg.locator('[data-k=orig]').click(); await pg.locator('[data-k=num]').click(); await a('opt', '[data-k=cols][data-v="1"]').click(); await pg.locator('[data-title]').fill('12월 24일 오답 <복습>'); await pg.waitForTimeout(400); const c1 = await count(); ok(c1[0] > c2[0] && c1[1] === n, `1열+원본: ${c1[0]}쪽`); await shot('2one'); await save('one');
      // 인쇄: 준비된 인쇄 영역을 실제 인쇄 결과로 뽑아 비교한다
      await pg.evaluate(() => { window.print = () => { dispatchEvent(new Event('beforeprint')); window.__p = 1; }; }); await a('print').click(); await pg.waitForFunction(() => window.__p); await pg.pdf({ path: `${OUT}/print.pdf`, preferCSSPageSize: true, printBackground: true }); await pg.waitForTimeout(1700); ok(!await pg.locator('.modal').count(), '인쇄가 되면 PDF 안내를 띄우지 않음');
      await pg.evaluate(() => { window.print = () => {}; }); await a('print').click(); await pg.getByText('바로 인쇄할 수 없어요').waitFor(); ok(true, '인쇄 무반응이면 PDF 안내'); await shot('3nopr'); const [d2] = await Promise.all([pg.waitForEvent('download'), m('PDF 저장').click()]); ok(/\.pdf$/.test(d2.suggestedFilename()) && !/[<>]/.test(d2.suggestedFilename()), '안내에서 바로 PDF 저장'); await pg.waitForFunction(() => !document.querySelector('.modal'));
      await pg.evaluate(() => { window.print = undefined; }); await a('print').click(); await pg.getByText('바로 인쇄할 수 없어요').waitFor(); ok(true, 'window.print가 없으면 PDF 안내'); await m('닫기').click(); await a('back').click(); await pg.locator('.card.sel').first().waitFor(); ok(await pg.locator('.card.sel').count() === n, '뒤로 가도 선택 유지');
      await a('out').click(); ok(await a('opt', '[data-k=cols][data-v="1"]').getAttribute('aria-pressed') === 'true', '출력 옵션 기억'); await pg.setViewportSize({ width: 1180, height: 820 }); await pg.waitForTimeout(500); await shot('4wide');
    } else if (CASE === 'ui') {
      // 폰 세로 390×844 기준: 홈에서 바로 올리기, 도구별 화면 비율, 통합 실행 취소, 조작
      await start(); await pg.goto(url); const d = new Date(), today = `${d.getMonth() + 1}/${d.getDate()}`; await shot('0home');
      await up(['p1.jpg', 'p2.jpg']); await title('사진 1'); await idle(); await shot('tool-0first'); await manual(); const f0 = await db('folders'); ok(f0.length === 1 && f0[0].name === today && f0[0].auto, `폴더 없이 올리면 오늘 날짜 폴더(${today})가 생기고 첫 사진 편집 화면이 열림`);
      const ratio = () => pg.evaluate(() => document.querySelector('.stage').getBoundingClientRect().height / innerHeight), small = () => pg.evaluate(() => [...document.querySelectorAll('#app button, #app input[type=range]')].filter(b => b.offsetParent && !b.closest('[hidden]')).map(b => { const r = b.getBoundingClientRect(); return r.width < 43.5 || r.height < 43.5 ? `${b.dataset.a || b.className}(${r.width | 0}×${r.height | 0})` : ''; }).filter(Boolean));
      const controls = () => pg.evaluate(() => [...document.querySelectorAll('#app button, #app input')].filter(b => b.offsetParent && !b.closest('.thumbs')).length);
      const rows = [], tiny = new Set((await small()));
      const measure = async (name, file) => { const r1 = await ratio(); await shot(file); let r2 = r1; if (await a('hintOk').count()) { await a('hintOk').click(); r2 = await ratio(); await shot(file + '-nohint'); } rows.push([name, r1, r2, await controls()]); (await small()).forEach(x => tiny.add(x)); };
      await measure('자동 정리', 'tool-1auto'); await tool('corner'); await measure('모서리·회전', 'tool-2corner'); await tool('clean'); await measure('조절(슬라이더)', 'tool-3adjust'); await a('adj', '[data-k=mode]').click(); await measure('조절(색상)', 'tool-3adjust-mode');
      await tool('erase'); await pg.waitForFunction(() => /[1-9]\d*조각/.test((document.querySelector('[data-a=handGo]') || {}).textContent)); await measure('지우개(손글씨)', 'tool-4erase-hand'); await kind('q'); await measure('지우개(네모)', 'tool-4erase-rect'); await kind('e'); await measure('지우개(브러시)', 'tool-4erase-brush'); await kind('r'); await measure('지우개(복원)', 'tool-4erase-restore');
      await tool('crop'); await a('findBoxes').click(); await pg.waitForFunction(() => document.querySelectorAll('.over .tag').length === 6); await measure('문제 자르기', 'tool-5crop'); await pickBox(1); await shot('tool-5crop-box');
      for (const [n, r1, r2, c] of rows) console.log(`  사진 영역 ${n}: ${(r1 * 100).toFixed(1)}% (설명 닫은 뒤 ${(r2 * 100).toFixed(1)}%), 보이는 버튼·슬라이더 ${c}개`);
      ok(rows.every(r => r[1] >= .6 && r[2] >= .6), `모든 도구에서 사진 영역이 화면 세로의 60% 이상 (최소 ${(Math.min(...rows.map(r => r[1])) * 100).toFixed(1)}%)`); ok(Math.max(...rows.map(r => r[3])) <= 20, `한 화면의 버튼·슬라이더 최대 ${Math.max(...rows.map(r => r[3]))}개`); ok(!tiny.size, '편집 화면의 버튼은 모두 44px 이상 ' + [...tiny].join(' '));
      // 박스 근처 버튼
      const near = await pg.evaluate(() => { const s = document.querySelector('.stage').getBoundingClientRect(), b = document.querySelector('.boxbar').getBoundingClientRect(), r = document.querySelector('.over rect.box.sel').getBoundingClientRect(); return b.left >= s.left && b.right <= s.right && b.top >= s.top && b.bottom <= s.bottom && Math.min(Math.abs(b.top - r.bottom), Math.abs(r.top - b.bottom)) < 20; }); ok(near, '박스를 고르면 삭제·합치기·나누기가 박스 근처, 사진 영역 안에 뜸');
      // 실행 취소: 박스 작업
      const st = async () => { const p = (await saved()).find(p => p.order === 1); return JSON.stringify([p.rot, p.pts, p.filter, p.strokes, p.boxes.map(b => [b.x, b.y, b.w, b.h].map(v => +v.toFixed(4)))]); };
      const steps = [await st()]; const step = async (name, fn) => { await fn(); await idle(); const s = await st(); ok(s !== steps[steps.length - 1], '바뀜: ' + name); steps.push(s); };
      await step('박스 합치기', () => a('boxMerge').click()); await step('박스 나누기', () => a('boxSplit').click()); await step('박스 삭제', () => a('boxDel').click());
      await step('박스 옮기기', async () => { const r = await pg.locator('.over rect.box').nth(0).boundingBox(); await pg.mouse.move(r.x + r.width / 2, r.y + r.height / 2); await pg.mouse.down(); await pg.mouse.move(r.x + r.width / 2 + 12, r.y + r.height / 2 + 9, { steps: 4 }); await pg.mouse.up(); });
      await step('박스 그리기', () => drag(.3, .9, .7, .97));
      await tool('clean'); await a('adj', '[data-k=red]').click();
      await step('슬라이더 끌기(여러 번 움직여도 한 단계)', async () => { const r = await pg.locator('[data-f=red]').boundingBox(); await pg.mouse.move(r.x + r.width * .6, r.y + r.height / 2); await pg.mouse.down(); for (const k of [.5, .4, .3, .2, .1]) await pg.mouse.move(r.x + r.width * k, r.y + r.height / 2); await pg.mouse.up(); });
      await a('adj', '[data-k=mode]').click(); await step('색상 모드', () => a('mode', '[data-k=color]').click());
      await tool('erase'); await kind('e'); await step('지우개', () => drag(.2, .3, .6, .3)); await kind('q'); await step('네모 지우기', () => drag(.2, .5, .6, .6));
      await kind('h'); await pg.waitForFunction(() => /[1-9]\d*조각/.test((document.querySelector('[data-a=handGo]') || {}).textContent)); await step('손글씨 지우기', () => a('handGo').click());
      await tool('corner'); await step('모서리 끌기', async () => { const k = await pg.locator('.knob').nth(2).boundingBox(); await pg.mouse.move(k.x + 12, k.y + 12); await pg.mouse.down(); await pg.mouse.move(k.x - 6, k.y - 4, { steps: 5 }); await pg.mouse.up(); });
      await step('회전', () => a('rotate').click());
      await tool('auto'); await a('autoSet').click(); await idle(); steps.push(await st()); ok(steps[steps.length - 1] !== steps[steps.length - 2], '바뀜: 자동 정리');
      let good = true; for (let i = steps.length - 2; i >= 0; i--) { await a('undo').click(); await idle(); if (await st() !== steps[i]) { good = false; console.log('  실행 취소 불일치: 단계', i); break; } }
      ok(good, `실행 취소 ${steps.length - 1}번으로 처음 상태까지 (박스·슬라이더·색상·모서리·회전·지우개·자동 정리)`);
      good = true; for (let i = 1; i < steps.length; i++) { await a('redo').click(); await idle(); if (await st() !== steps[i]) { good = false; console.log('  다시 실행 불일치: 단계', i); break; } } ok(good && await a('redo').isDisabled(), '다시 실행으로 마지막 상태까지');
      for (let i = 1; i < steps.length; i++) { await a('undo').click(); await idle(); }
      // 알림은 사진·버튼을 덮지 않는다
      await tool('clean'); await a('adj', '[data-k=white]').click(); await pg.locator('[data-f=white]').fill('20'); await a('sub', '[data-t=auto]').click(); await a('autoSet').click();
      const cover = await pg.evaluate(() => { const t = document.querySelector('#toast'), r = t.getBoundingClientRect(), hit = q => { const b = q.getBoundingClientRect(); return b.width && r.left < b.right && b.left < r.right && r.top < b.bottom && b.top < r.bottom; }; return { on: t.classList.contains('on') && r.width > 0, text: t.textContent, stage: hit(document.querySelector('.stage')), btn: [...document.querySelectorAll('#app button')].filter(hit).length }; });
      ok(cover.on && !cover.stage && !cover.btn, `알림("${cover.text}")이 사진과 버튼을 가리지 않음`); await shot('toast'); await idle();
      // 원본: 누르고 있는 동안만
      const vis = () => pg.evaluate(() => getComputedStyle(document.querySelectorAll('.sheet canvas')[1]).visibility), hb = await pg.locator('.hold').boundingBox(); await pg.mouse.move(hb.x + 20, hb.y + 20); await pg.mouse.down(); const v1 = await vis(); await shot('hold'); await pg.mouse.up(); ok(v1 === 'hidden' && await vis() === 'visible', "'원본'을 누르고 있는 동안만 원본 표시");
      // 두 번 탭 확대, 지우개에서는 끔
      const sb = await pg.locator('.stage').boundingBox(), cx = sb.x + sb.width / 2, cy = sb.y + sb.height / 2, tap2 = async () => { await pg.touchscreen.tap(cx, cy); await pg.waitForTimeout(90); await pg.touchscreen.tap(cx, cy); await pg.waitForTimeout(250); };
      const z0 = await scale(); await tap2(); const z1 = await scale(); await shot('zoomed'); await tap2(); ok(z1 > z0 * 2 && Math.abs(await scale() - z0) < 1e-6, `두 번 탭하면 확대(${(z1 / z0).toFixed(1)}배), 다시 두 번 탭하면 화면 맞춤`);
      await tool('erase'); await kind('h'); await tap2(); ok(Math.abs(await scale() - z0) < 1e-6, '지우개 도구에서는 두 번 탭 확대가 꺼짐');
      // 두 손가락 확대: 박스가 생기지 않아야 한다
      await tool('crop'); const nb = await boxes(), c = await ctx.newCDPSession(pg), T = (t, p) => c.send('Input.dispatchTouchEvent', { type: t, touchPoints: p.map((q, i) => ({ x: sb.x + q[0], y: sb.y + q[1], id: i })) });
      await T('touchStart', [[150, 200]]); await T('touchMove', [[154, 204]]); await T('touchStart', [[154, 204], [240, 300]]); await T('touchMove', [[110, 150], [290, 360]]); await T('touchEnd', []); ok(await scale() > z0 * 1.4 && await boxes() === nb, '문제 자르기에서도 두 손가락 확대·이동, 박스는 생기지 않음');
      for (const t of ['auto', 'corner', 'clean']) { await tool(t); const b = await scale(); await T('touchStart', [[150, 200], [240, 300]]); await T('touchMove', [[110, 150], [290, 360]]); await T('touchEnd', []); if (!(await scale() > b * 1.4)) ok(false, t + ' 도구에서 두 손가락 확대'); }
      ok(true, '자동 정리·모서리·조절 도구에서도 두 손가락 확대');
      // 설명은 처음 한 번만, 다시 홈에서 올리면 같은 날짜 폴더
      await a('back').click(); await pg.locator('.card.photo').first().waitFor(); await a('openPhoto').click(); await idle(); let again = 0; for (const t of ['corner', 'clean', 'erase', 'crop']) { await tool(t); again += await a('hintOk').count(); } ok(!again, '긴 설명은 처음 한 번만 보임');
      await a('back').click(); await pg.locator('.card.photo').first().waitFor(); await a('back').click(); await pg.locator('.card').first().waitFor(); await shot('home'); await up(['p3.jpg']); await title('사진 3'); await idle(); ok((await db('folders')).length === 1 && (await db('photos')).length === 3, '같은 날 다시 올리면 같은 폴더에 이어 담고 새 사진을 엶');
    } else if (CASE === 'steps') {
      await start(); await pg.goto(url);
      // 사진 단위 흐름: 첫 사진에서는 묻지 않고 다음 사진으로, 마지막에 한 번만 묻고 한꺼번에 담기
      { const cut0 = (await db('cuts')).length; await mk('차례로'); await up(['p1.jpg', 'p2.jpg', 'p1.jpg']); await title('사진 1'); await idle(); await manual(); const lab = () => a('done').textContent(); ok(await lab() === '다음 사진', "마지막이 아니면 버튼이 '다음 사진'"); await tool('erase'); await kind('q'); await drag(.1, .1, .4, .2); await a('done').click(); await title('사진 2'); await idle(); await manual(); ok(!await pg.locator('.modal').count() && await pg.locator('.thumbs .ok').count() === 1, '묻지 않고 다음 사진으로, 마친 사진에 표시'); await shot('next-photo');
        await a('done').click(); await title('사진 3'); await idle(); await manual(); ok(await lab() === '완료', "마지막 사진에서만 '완료'"); await a('done').click(); await pg.locator('.modal').waitFor(); await shot('last-ask'); await m('사진 3장을 통째로 하나씩 담기').click(); await pg.locator('.card.cut').nth(2).waitFor(); const cs = await db('cuts'), ph = (await saved()).filter(p => cs.slice().some(c => c.photoId === p.id && c.folderId === p.folderId) && p.strokes.length && p.boxes.length === 1); ok(cs.length === cut0 + 3 && ph.length === 1, '세 장을 한꺼번에 담고 지운 내용도 유지'); }
    } else if (CASE === 'region') {
      // 네모로 자르기, 세밀 조정, 문제별 수정, 글자 넣기, 좁은 폰에서 깨지지 않는지
      await start(); await pg.goto(url); await up(['p1.jpg', 'p2.jpg']); await title('사진 1'); await idle();
      const P = async () => (await saved()).find(p => p.order === 1), near = (x, y, e = .012) => Math.abs(x - y) < e, knob = async i => { const r = await pg.locator('.over .knob').nth(i).boundingBox(); return [r.x + r.width / 2, r.y + r.height / 2]; }, pull = async (from, to) => { await pg.mouse.move(...from); await pg.mouse.down(); for (let i = 1; i <= 6; i++) await pg.mouse.move(from[0] + (to[0] - from[0]) * i / 6, from[1] + (to[1] - from[1]) * i / 6); await pg.mouse.up(); await pg.waitForTimeout(80); };
      const rect = p => near(p[0][1], p[1][1], .001) && near(p[2][1], p[3][1], .001) && near(p[0][0], p[3][0], .001) && near(p[1][0], p[2][0], .001);
      await tool('corner'); ok(await a('fine').getAttribute('aria-pressed') === 'false' && await pg.locator('.over .grip').count() === 4, '모서리 도구: 네모로 자르기가 기본, 세밀 조정은 따로'); await a('whole').click(); await idle();
      let k = await knob(2); await pull(k, [k[0] - 60, k[1] - 90]); let p = (await P()).pts; ok(rect(p) && p[2][0] < .9 && p[2][1] < .9 && near(p[0][0], 0) && near(p[0][1], 0), `모서리를 끌어도 네모 유지 (${p.map(q => q.map(v => v.toFixed(2)).join()).join(' ')})`); await shot('1rect');
      const g = await pg.locator('.over .grip').nth(0).boundingBox(), top = [g.x + g.width / 2, g.y + g.height / 2]; await pull(top, [top[0] + 30, top[1] + 50]); let q = (await P()).pts; ok(rect(q) && q[0][1] > .05 && near(q[0][0], p[0][0], .002) && near(q[1][0], p[1][0], .002) && near(q[2][1], p[2][1], .002), '윗변을 끌면 윗변만 움직임');
      const mid = await at((q[0][0] + q[1][0]) / 2, (q[0][1] + q[2][1]) / 2); await pull(mid, [mid[0] + 25, mid[1] + 10]); p = (await P()).pts; ok(rect(p) && near(p[1][0] - p[0][0], q[1][0] - q[0][0], .002) && p[0][0] > q[0][0] + .03, '안쪽을 끌면 네모가 통째로 이동');
      k = await knob(0); await pull(k, [k[0] + 900, k[1] + 900]); q = (await P()).pts; ok(rect(q) && q[1][0] - q[0][0] > .05 && q[2][1] - q[0][1] > .05, '반대쪽까지 끌어도 뒤집히지 않음'); await a('undo').click(); await idle();
      await a('fine').click(); k = await knob(2); await pull(k, [k[0] - 70, k[1] - 20]); q = (await P()).pts; ok(!rect(q) && await a('fine').getAttribute('aria-pressed') === 'true', '세밀 조정: 점 하나만 따로 움직임'); await shot('2fine');
      await tool('auto'); await tool('corner'); await a('fine').click(); await idle(); ok(rect((await P()).pts) && await pg.locator('.over .grip').count() === 4, '세밀 조정을 끄면 반듯한 네모로'); await a('detect').click(); await pg.waitForTimeout(600); await idle();
      // 지운 내용이 모서리·회전 탭과 회전·자르기 뒤에도 그대로 보이는지: 화면 픽셀로 비교
      const px = async (u, v) => { const [x, y] = await at(u, v), b = await pg.screenshot({ clip: { x: x - 5, y: y - 5, width: 10, height: 10 } }); return pg.evaluate(async s => { const i = await createImageBitmap(await (await new Promise(k => { const c = Uint8Array.from(atob(s), c => c.charCodeAt(0)); k(new Response(c)); })).blob()), c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const x = c.getContext('2d'); x.drawImage(i, 0, 0); const d = x.getImageData(0, 0, c.width, c.height).data; let n = 0; for (let k = 0; k < d.length; k += 4) n = Math.max(n, 255 - Math.min(d[k], d[k + 1], d[k + 2])); return n; }, b.toString('base64')); };
      await tool('erase'); await kind('q'); await drag(.05, .05, .95, .95); await idle(); await tool('corner'); await idle(); const cq = (await P()).pts, cx = cq.reduce((s, v) => s + v[0], 0) / 4, cy = cq.reduce((s, v) => s + v[1], 0) / 4; let dark = 0; for (const [u, v] of [[0, 0], [-.15, -.2], [.15, .2], [-.15, .1], [.15, -.1]]) dark = Math.max(dark, await px(cx + u, cy + v)); ok(dark < 12, `모서리·회전 탭에서도 지운 자리가 그대로 하얗게 (가장 어두운 정도 ${dark})`); await shot('2keep');
      const hb = await pg.locator('.hold').boundingBox(); await pg.mouse.move(hb.x + 20, hb.y + 20); await pg.mouse.down(); await pg.waitForTimeout(80); ok(await px(cx, cy) > 30, "모서리 탭에서도 '원본'을 누르면 원본 사진"); await pg.mouse.up();
      await a('rotate').click(); await idle(); ok(await px(.5, .5) < 12, '회전해도 지운 자리 유지'); k = await knob(0); await pull(k, [k[0] + 40, k[1] + 40]); ok(await px(.5, .5) < 12, '자른 뒤에도 지운 자리 유지'); await tool('clean'); await idle(); const kept = (await P()).strokes.length; ok(kept > 0 && await px(.5, .5) < 12, '다른 탭으로 옮겨도 유지'); await a('undo').click(); await idle(); await a('undo').click(); await idle(); await a('undo').click(); await idle(); await tool('auto');
      // 영역 → 다음 → 문제별 수정
      await tool('crop'); await clear(); await a('findBoxes').click(); await pg.waitForFunction(() => document.querySelectorAll('.over .tag').length === 6); await idle(); await shot('3area'); const rev0 = await sum(); await a('detail').click(); await pg.locator('.probs').waitFor(); await idle();
      const cur = () => pg.locator('.pl [aria-current=true]').textContent(), n = () => pg.evaluate(() => +((document.querySelector('[data-a=handGo]') || {}).textContent || '').replace(/\D/g, '')), box = async i => (await P()).boxes[i];
      const fits = async i => { const b = await box(i), s = await pg.locator('.stage').boundingBox(), [x0, y0] = await at(b.x, b.y), [x1, y1] = await at(b.x + b.w, b.y + b.h); return x0 >= s.x && y0 >= s.y && x1 <= s.x + s.width + 1 && y1 <= s.y + s.height + 1 && Math.max((x1 - x0) / s.width, (y1 - y0) / s.height) > .85; };
      ok(await cur() === '1' && await fits(0) && await pg.locator('.pl button').count() === 6, "'다음'을 누르면 1번 문제만 화면에 꽉 차게"); await shot('4prob');
      await a('prob', '[data-i="1"]').click(); await idle(); ok(await cur() === '2' && await fits(1), '번호를 누르면 그 문제로 이동');
      await kind('e'); const s0 = await sum(), b1 = await box(1); await drag(b1.x + b1.w * .2, b1.y + b1.h * .15, b1.x + b1.w * .8, b1.y + b1.h * .15); const s1 = await sum(); ok(s1 < s0, `문제 안에서 지우기 (${s0}→${s1})`);
      // 글자 넣기
      await kind('t'); await pg.mouse.click(...await at(b1.x + b1.w * .2, b1.y + b1.h * .15)); await pg.locator('.modal .ta').waitFor(); await pg.locator('.modal .ta').fill('㉠과 <b>㉡</b>'); await pg.locator('.sym [data-c="÷"]').click(); await shot('5textask'); await m('넣기').click(); await idle();
      const T = async () => (await P()).strokes.filter(s => s.t !== undefined); let t = await T(); const s2 = await sum(); ok(t.length === 1 && t[0].t === '㉠과 <b>㉡</b>÷' && s2 > s1 && !await pg.locator('.over b').count(), `지운 자리에 글자와 기호 넣기 (${s1}→${s2})`); await shot('6text');
      const c = await pg.locator('.over .txt').boundingBox(), cc = [c.x + c.width / 2, c.y + c.height / 2]; await pull(cc, [cc[0] + 20, cc[1] + 40]); let t2 = await T(); ok(t2[0].p[1] > t[0].p[1] + .005 && t2[0].p[0] > t[0].p[0], '글자를 끌어서 옮기기');
      await pg.locator('[data-ts]').fill('40'); await idle(); t = await T(); ok(near(t[0].p[3] - t[0].p[1], .04, .002), '글자 크기 조절'); await a('textEdit').click(); await pg.locator('.modal .ta').fill('두 줄\n글자'); await m('바꾸기').click(); await idle(); ok((await T())[0].t === '두 줄\n글자', '글자 수정');
      await a('textDel').click(); await idle(); ok(!(await T()).length && await sum() === s1, '글자 삭제'); await a('undo').click(); await idle(); ok((await T())[0].t === '두 줄\n글자', '글자 작업도 실행 취소');
      await a('prob', '[data-i="5"]').click(); await idle(); ok(await pg.locator('.probs [data-a=put]').textContent() === '6개 담기', "마지막 문제에서 '6개 담기'"); await pg.goBack(); await idle(); ok(await boxes() === 6 && await pg.locator('.probs').isHidden(), '뒤로 가면 영역 잡기로'); await put(); await title('사진 2'); await idle();
      const cuts = (await db('cuts')).sort((x, y) => x.order - y.order); ok(cuts.length === 6, '문제 6개 담고 다음 사진으로');
      // 글자가 담긴 문제 이미지에 들어갔는지: 글자를 지운 것과 비교
      const ink = id => pg.evaluate(async id => { const b = await Store.blob('c' + id), i = await createImageBitmap(b), c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const x = c.getContext('2d'); x.drawImage(i, 0, 0); const d = x.getImageData(0, 0, c.width, c.height).data; let s = 0; for (let k = 0; k < d.length; k += 4) s += d[k] < 128; return s; }, id);
      const i1 = await ink(cuts[1].id); await thumbAt(0); await tool('erase'); await kind('t'); const tb = await pg.locator('.over .txt').boundingBox(); await pg.mouse.click(tb.x + tb.width / 2, tb.y + tb.height / 2); await a('textDel').click(); await a('done').click(); await title('사진 2'); await idle(); await a('back').click(); await pg.locator('.card').first().waitFor(); const i2 = await ink(cuts[1].id); ok(i1 > i2, `넣은 글자가 담은 문제 이미지에 들어감 (${i2}→${i1})`);
      // 회전·자르기를 해도 글자가 같은 자리에 붙어 있는지
      await a('tab', '[data-t=photos]').click(); await a('openPhoto').click(); await idle(); await tool('erase'); await kind('t'); await pg.mouse.click(...await at(.5, .9)); await pg.locator('.modal .ta').fill('가나다'); await m('넣기').click(); await idle(); const h0 = (await T())[0].p; await tool('corner'); for (let i = 0; i < 4; i++) { await a('rotate').click(); await idle(); } const h1 = (await T())[0].p; ok(h0.every((v, i) => near(v, h1[i], .001)), '네 번 돌리면 글자가 제자리'); await a('back').click(); await pg.locator('.card.photo').first().waitFor();
      // 좁은 폰: 잘리거나 겹치는 버튼이 없어야 한다
      const broken = () => pg.evaluate(() => { const out = [], vis = [...document.querySelectorAll('.top button, .panel button, .panel input, .panel .seg, .tools button, .probs .btn, .status .idle')].filter(b => b.offsetParent && !b.closest('[hidden]')), W = innerWidth; for (const b of vis) { const r = b.getBoundingClientRect(), n = (b.textContent || b.dataset.f || '').trim(); if (r.left < -.5 || r.right > W + .5 || (b.dataset.a !== 'hintOk' && r.right > b.parentNode.getBoundingClientRect().right + 1)) out.push('밖으로 나감: ' + n); if (b.tagName === 'BUTTON' && b.scrollWidth > b.clientWidth + 1) out.push('글자 잘림: ' + n); for (const c of vis) if (b !== c && !b.contains(c) && !c.contains(b)) { const q = c.getBoundingClientRect(); if (r.left < q.right - 1 && q.left < r.right - 1 && r.top < q.bottom - 1 && q.top < r.bottom - 1) out.push('겹침: ' + n + '/' + c.textContent.trim()); } } if (document.documentElement.scrollWidth > W) out.push('가로 스크롤'); return out; });
      const all = []; let low = 1; for (const [w, h] of [[320, 640], [344, 780], [360, 780], [390, 844], [412, 915]]) {
        await pg.setViewportSize({ width: w, height: h }); await a('openPhoto').click(); await idle(); const see = async name => { (await broken()).forEach(x => all.push(`${w}px ${name}: ${x}`)); if (h > 700) low = Math.min(low, await pg.evaluate(() => document.querySelector('.stage').offsetHeight / innerHeight)); };
        await see('자동 정리'); await tool('corner'); await see('모서리'); await tool('clean'); for (const x of ['white', 'pencil', 'mode']) { await a('adj', `[data-k=${x}]`).click(); await see('조절 ' + x); } if (w === 360) await shot('w360-mode'); await tool('erase'); for (const x of ['h', 'q', 'e', 'r', 't']) { await kind(x); await see('지우개 ' + x); }
        await pg.locator('.over .txt').first().waitFor(); const r = await pg.locator('.over .txt').first().boundingBox(); await pg.mouse.click(r.x + r.width / 2, r.y + r.height / 2); await see('글자 고름'); await tool('crop'); await see('문제 자르기'); if (w === 360) await shot('w360-crop'); await a('detail').click(); await idle(); await see('문제별 수정'); if (w === 360) await shot('w360-prob'); await tool('clean'); await see('문제별 조절'); await a('back').click(); await idle(); await a('back').click(); await pg.locator('.card.photo').first().waitFor();
      }
      all.slice(0, 12).forEach(x => console.log('  ' + x)); ok(!all.length, '폭 320·344·360·390·412px의 모든 도구에서 잘림·겹침 없음'); ok(low >= .58, `좁은 폰에서도 사진 영역 ${(low * 100).toFixed(1)}% 이상`);
    } else if (CASE === 'backup') {
      // 백업 → 삭제 → 복원, 두 번 불러오기, 손상된 백업, 공간 부족, 취소
      await start(); await pg.goto(url); await mk('분수 <b>1</b>단원'); await up(['p1.jpg', 'p2.jpg']); await title('사진 1'); await idle();
      await tool('clean'); await a('adj', '[data-k=red]').click(); await pg.locator('[data-f=red]').fill('35'); await idle(); await tool('erase'); await kind('e'); await drag(.1, .053, .44, .053); await kind('q'); await drag(.5, .3, .9, .4); await kind('t'); await pg.mouse.click(...await at(.55, .35)); await pg.locator('.modal .ta').fill('<img src=x onerror="window.__x=1">가÷나'); await m('넣기').click(); await idle();
      await tool('crop'); await pg.waitForFunction(() => document.querySelectorAll('.over .tag').length === 6); await put(); await title('사진 2'); await idle(); await tool('corner'); await a('rotate').click(); await idle(); await tool('crop'); await clear(); await drag(.1, .1, .6, .4); await a('done').click(); await pg.locator('.card.cut').nth(6).waitFor();
      // 전체 내용을 id와 무관하게 비교할 수 있는 모양으로 뽑는다. 이미지는 해시로 비교한다
      const dump = () => pg.evaluate(async () => {
        const all = s => new Promise(k => { const q = indexedDB.open('problem-scan-cleaner'); q.onsuccess = () => { const r = q.result.transaction(s).objectStore(s).getAll(); r.onsuccess = () => { q.result.close(); k(r.result); }; }; });
        const [fs, ps, cs, bs] = await Promise.all(['folders', 'photos', 'cuts', 'blobs'].map(all)), hash = new Map(); for (const b of bs) hash.set(b.id, b.type + ':' + [...new Uint8Array(await crypto.subtle.digest('SHA-256', b.buf))].slice(0, 8).join('.'));
        const links = []; let orphans = bs.length;
        const out = fs.sort((a, b) => a.created - b.created || (a.name < b.name ? -1 : 1)).map(f => ({ name: f.name, cover: !!f.cover, filter: f.filter, updated: f.updated,
          photos: ps.filter(p => p.folderId === f.id).sort((a, b) => a.order - b.order).map(p => { orphans--; if (!hash.has('p' + p.id)) links.push('사진 이미지 없음'); return { name: p.name, order: p.order, w: p.w, h: p.h, rot: p.rot, pts: p.pts, conf: p.conf, whole: p.whole, filter: p.filter, strokes: p.strokes, boxes: p.boxes.map(b => [b.x, b.y, b.w, b.h]), rev: p.rev, cutsRev: p.cutsRev, edited: p.edited, thumb: p.thumb, ori: p.ori, th: p.th, img: hash.get('p' + p.id) }; }),
          cuts: cs.filter(c => c.folderId === f.id).sort((a, b) => a.order - b.order).map(c => { orphans -= 2; const p = ps.find(p => p.id === c.photoId); if (c.photoId && (!p || !p.boxes.some(b => 'c' + b.id === c.id))) links.push('문제와 박스 연결 끊김'); if (!hash.has('c' + c.id) || !hash.has('o' + c.id)) links.push('문제 이미지 없음'); return { name: c.name, order: c.order, num: c.num, w: c.w, h: c.h, th: c.th, thumb: c.thumb, from: p ? p.name + '#' + p.boxes.findIndex(b => 'c' + b.id === c.id) : null, clean: hash.get('c' + c.id), orig: hash.get('o' + c.id) }; }) }));
        const canon = v => Array.isArray(v) ? v.map(canon) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().filter(k => v[k] !== undefined).map(k => [k, canon(v[k])])) : v;
        return { out: canon(out), links, orphans, n: [fs.length, ps.length, cs.length, bs.length], ids: [...fs, ...ps, ...cs].map(x => x.id).sort().join() };
      });
      const A = await dump(); ok(A.n.join() === '1,2,7,16' && !A.links.length && !A.orphans && A.out[0].photos[0].strokes.length === 4 && /가÷나$/.test(A.out[0].photos[0].strokes[3].t) && A.out[0].photos[1].rot === 90, `준비: 폴더 1 · 사진 2 · 문제 7 · 이미지 16`);
      await a('back').click(); await a('homeMenu').click(); await shot('1menu'); await m('백업하기').click(); await pg.locator('.chk').waitFor(); await shot('2pick');
      const [d] = await Promise.all([pg.waitForEvent('download'), m('백업하기').click()]); const zipPath = `${OUT}/backup.zip`; await d.saveAs(zipPath); const today = new Date(), ymd = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
      ok(d.suggestedFilename() === `문제스캔_백업_${ymd}.zip`, '백업 파일 이름 ' + d.suggestedFilename()); await pg.waitForFunction(() => /마지막 백업/.test(document.querySelector('.foot').textContent)); ok(true, '홈에 마지막 백업 날짜 표시'); await shot('3home');
      const wipe = async () => { await a('homeMenu').click(); await m('모두 비우기').click(); await pg.locator('.modal h2', { hasText: '모두 비울까요' }).waitFor(); await m('모두 비우기').click(); await pg.locator('.empty').waitFor(); };
      const load = async (file, go = true) => { await pg.setInputFiles('#bk', file); if (go) { await pg.locator('.modal h2', { hasText: '백업 불러오기' }).waitFor(); } };
      await wipe(); ok((await dump()).n.join() === '0,0,0,0', '앱 데이터 삭제');
      await load(zipPath); const txt = await pg.locator('.modal p').first().textContent(); ok(/폴더 1개 · 사진 2장 · 문제 7개/.test(txt), '불러오기 전에 개수 표시: ' + txt.split('\n')[0]); await shot('4confirm'); await m('불러오기').click(); await pg.locator('.card').first().waitFor();
      const B = await dump(); { const diff = (x, y, p) => { if (JSON.stringify(x) === JSON.stringify(y)) return; if (x && y && typeof x === 'object' && typeof y === 'object') { for (const k of new Set([...Object.keys(x), ...Object.keys(y)])) diff(x[k], y[k], p + '.' + k); } else console.log('  다름', p, String(JSON.stringify(x)).slice(0, 60), String(JSON.stringify(y)).slice(0, 60)); }; diff(A.out, B.out, ''); }
      ok(JSON.stringify(B.out) === JSON.stringify(A.out), '복원 후 폴더·사진·문제·보정값·지우개 기록·박스·순서·이미지가 모두 같음'); ok(!B.links.length && !B.orphans && B.ids !== A.ids, 'id는 모두 새로 만들고 폴더·사진·박스·문제·이미지 연결 유지');
      ok(await pg.evaluate(() => !window.__x && document.querySelector('.card b').textContent === '분수 <b>1</b>단원' && !document.querySelector('.card b b')), '이름의 HTML은 글자로만 표시');
      // 이어서 편집
      await a('openFolder').click(); await a('tab', '[data-t=photos]').click(); await a('openPhoto').click(); await idle(); await tool('erase'); await kind('e'); const s0 = await sum(); await a('undo').count(); await drag(.1, .2, .4, .2); ok(await sum() < s0, '복원한 사진을 이어서 편집'); await a('undo').click(); await pg.waitForTimeout(200);
      await tool('crop'); ok(await boxes() === 6, '복원한 박스 6개'); await a('back').click(); await pg.locator('.card.photo').first().waitFor(); await a('back').click(); await pg.locator('.card').first().waitFor();
      // 같은 백업을 한 번 더
      const C0 = await dump(); await load(zipPath); await m('불러오기').click(); await pg.waitForFunction(() => document.querySelectorAll('.card').length === 2); const C = await dump();
      ok(C.n.join() === '2,4,14,32' && !C.links.length && !C.orphans && C.out.filter(f => JSON.stringify({ ...f, name: 0 }) === JSON.stringify({ ...C0.out[0], name: 0 })).length >= 1 && C0.ids.split(',').every(i => C.ids.split(',').includes(i)), '같은 백업을 두 번 불러와도 기존 자료는 그대로, 새 폴더로 추가');
      ok(C.out.map(f => f.name).sort().join('|') === '분수 <b>1</b>단원|분수 <b>1</b>단원 (2)', '같은 이름 폴더는 덮어쓰지 않고 (2)로 추가'); await shot('5twice');
      // 손상된 백업들: 기존 자료가 그대로여야 한다
      const raw = fs.readFileSync(zipPath), cut = `${OUT}/bad-cut.zip`, junk = `${OUT}/bad-junk.zip`, flip = `${OUT}/bad-flip.zip`; fs.writeFileSync(cut, raw.subarray(0, raw.length >> 1)); fs.writeFileSync(junk, Buffer.from(Array.from({ length: 5000 }, (_, i) => i * 7 % 256)));
      const pos = raw.indexOf(Buffer.from('blobs/p')), bad = Buffer.from(raw); bad[pos + 2000] ^= 255; fs.writeFileSync(flip, bad);
      // 내용 설명(manifest)을 바꾼 백업은 앱의 ZIP 코드를 빌려 만든다
      const remake = async (name, fn) => { const b64 = await pg.evaluate(async ([b, fn]) => { const file = new File([Uint8Array.from(atob(b), c => c.charCodeAt(0))], 'b.zip'), ents = await Zip.read(file), z = Zip.writer(); let m = JSON.parse(new TextDecoder().decode(await Zip.get(file, ents.get('manifest.json')))); const drop = new Set(), X = '<img src=x onerror=window.__x=1>';
        const edits = { newer() { m.format = 99; }, app() { m.app = 'other'; }, json() { m = '{"app":'; }, link() { m.photos[0].folderId = 'zzzzzzzz'; }, type() { m.photos[0].strokes[0].p = [X, 1]; }, text() { m.photos[0].strokes[2].t = { a: 1 }; }, id() { m.folders[0].id = X; }, missing() { drop.add('blobs/p' + m.photos[1].id); }, keep() {},
          xss() { m.folders[0].name = X; m.photos[0].name = '<svg onload=window.__x=1>'; m.cuts[0].name = '"><script>window.__x=1<' + '/script>'; m.photos[0].thumb = 'javascript:window.__x=1'; m.folders[0].cover = 'data:text/html;base64,PHNjcmlwdD53aW5kb3cuX194PTE8L3NjcmlwdD4='; m.folders[0].extra = { a: 1 }; m.photos[0].filter.mode = '<b>'; } }; edits[fn](); await z.add('manifest.json', new Blob([typeof m === 'string' ? m : JSON.stringify(m)])); for (const [n, e] of ents) if (n !== 'manifest.json' && !drop.has(n)) await z.add(n, new Blob([await Zip.get(file, e)])); const u = new Uint8Array(await z.end().arrayBuffer()); let s = ''; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(s); }, [raw.toString('base64'), fn]); const p = `${OUT}/${name}.zip`; fs.writeFileSync(p, Buffer.from(b64, 'base64')); return p; };
      const cases = [['잘린 파일', cut], ['zip이 아닌 파일', junk], ['이미지 한 바이트가 바뀐 파일', flip, true],
        ['더 새로운 형식 버전', await remake('bad-newer', 'newer')], ['다른 앱의 파일', await remake('bad-app', 'app')], ['JSON이 깨진 설명', await remake('bad-json', 'json')],
        ['없는 폴더를 가리키는 사진', await remake('bad-link', 'link')], ['숫자 자리에 글자', await remake('bad-type', 'type')], ['넣은 글자 자리에 다른 값', await remake('bad-text', 'text')], ['이상한 id', await remake('bad-id', 'id')],
        ['이미지가 빠진 백업', await remake('bad-missing', 'missing')], ['이미지가 아닌 내용', await remake('bad-kind', 'keep'), true]];
      // 마지막 경우: 사진 이미지 자리에 다른 파일을 넣는다
      { const p = await pg.evaluate(async b => { const file = new File([Uint8Array.from(atob(b), c => c.charCodeAt(0))], 'b.zip'), ents = await Zip.read(file), z = Zip.writer(), m = JSON.parse(new TextDecoder().decode(await Zip.get(file, ents.get('manifest.json')))); await z.add('manifest.json', new Blob([JSON.stringify(m)])); let first = true; for (const [n, e] of ents) if (n !== 'manifest.json') { await z.add(n, first && n.startsWith('blobs/c') ? new Blob(['<script>window.__x=1</script>'.repeat(50)]) : new Blob([await Zip.get(file, e)])); if (n.startsWith('blobs/c')) first = false; } const u = new Uint8Array(await z.end().arrayBuffer()); let s = ''; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(s); }, raw.toString('base64')); fs.writeFileSync(cases[cases.length - 1][1], Buffer.from(p, 'base64')); }
      const safe0 = JSON.stringify(await dump()); let allSafe = true;
      for (const [name, file, late] of cases) {
        await load(file, false); if (late) { await pg.locator('.modal h2', { hasText: '백업 불러오기' }).waitFor(); await m('불러오기').click(); }
        await pg.locator('.modal h2', { hasText: /불러올 수 없어요|불러오지 못했어요/ }).waitFor(); const why = (await pg.locator('.modal p').first().textContent()).split('\n')[0]; if (name === '이미지 한 바이트가 바뀐 파일') await shot('6damaged'); await m('확인').click();
        const same = JSON.stringify(await dump()) === safe0; if (!same) allSafe = false; console.log(`  ${same ? '안전' : '바뀜!'} ${name} → "${why}"`);
      }
      ok(allSafe, `손상되거나 형식이 틀린 백업 ${cases.length}가지: 이유를 알리고 기존 자료와 이미지 개수 그대로`); ok(!await pg.evaluate(() => window.__x), '백업에 든 HTML·스크립트는 실행되지 않음');
      // HTML이 든 이름은 형식이 맞으므로 복원되지만 글자로만 보인다
      const xss = await remake('xss', 'xss');
      await load(xss); await m('불러오기').click(); await pg.waitForFunction(() => document.querySelectorAll('.card').length === 3); await pg.locator('.card', { hasText: '<img src=x' }).locator('[data-a=openFolder]').click(); await pg.locator('.card.cut').first().waitFor(); await shot('7xss'); await a('openCut').click(); await m('닫기').click(); await a('tab', '[data-t=photos]').click(); await a('openPhoto').click(); await idle(); await tool('clean');
      const xp = (await db('photos')).find(p => p.name.startsWith('<svg')); ok(!await pg.evaluate(() => window.__x) && xp.filter.mode === 'gray' && (await db('folders')).every(f => !f.extra && !/text\/html/.test(f.cover || '')), 'HTML이 든 이름·그림 주소: 실행되지 않고, 틀린 값은 기본값으로, 모르는 값은 버림'); await a('back').click(); await pg.locator('.card.photo').first().waitFor(); await a('back').click(); await pg.locator('.card').first().waitFor();
      // 저장 공간 부족: 일부만 복원된 상태가 남지 않는다
      const D0 = JSON.stringify(await dump()); await pg.evaluate(() => { const put = IDBObjectStore.prototype.put; let n = 0; window.__put = put; IDBObjectStore.prototype.put = function (...a) { if (this.name === 'blobs' && ++n > 5) throw new DOMException('full', 'QuotaExceededError'); return put.apply(this, a); }; });
      await load(zipPath); await m('불러오기').click(); await pg.getByText('저장 공간이 부족해요').waitFor(); await shot('8full'); await m('확인').click(); ok(JSON.stringify(await dump()) === D0, '저장 공간 부족: 이유를 알리고, 쓰던 이미지 5개를 지워 기존 상태 그대로');
      // 취소: 세 번째 이미지를 쓰는 순간 취소 버튼을 누른다
      await pg.evaluate(() => { let n = 0; IDBObjectStore.prototype.put = function (...a) { if (this.name === 'blobs' && ++n === 3) document.querySelector('.modal .btn').click(); return window.__put.apply(this, a); }; });
      await load(zipPath); await pg.locator('.modal .prog').waitFor({ state: 'attached', timeout: 100 }).catch(() => {}); await m('불러오기').click(); await pg.waitForFunction(() => /취소했어요/.test((document.querySelector('#toast') || {}).textContent)); ok(JSON.stringify(await dump()) === D0, '진행 중 취소: 기존 상태 그대로'); await pg.evaluate(() => { IDBObjectStore.prototype.put = window.__put; });
      // 도중에 앱이 꺼진 경우: 주인 없는 이미지를 다음 실행 때 치운다
      await pg.evaluate(() => new Promise(k => { const q = indexedDB.open('problem-scan-cleaner'); q.onsuccess = () => { const t = q.result.transaction('blobs', 'readwrite'); t.objectStore('blobs').put({ id: 'pghost0001', type: 'image/jpeg', buf: new ArrayBuffer(10) }); t.oncomplete = () => { q.result.close(); localStorage.setItem('psc-restoring', JSON.stringify(['pghost0001', 'p' + 'x'])); k(); }; }; }));
      await pg.reload(); await pg.locator('.card').first().waitFor(); ok(JSON.stringify(await dump()) === D0 && !await pg.evaluate(() => localStorage.getItem('psc-restoring')), '복원 도중 꺼졌다 켜면 남은 조각을 정리');
      // 폴더를 골라 백업, 7일 알림
      await a('homeMenu').click(); await m('백업하기').click(); await pg.locator('.chk [data-all]').uncheck(); await pg.locator('.chk [data-id]').first().check(); const [d2] = await Promise.all([pg.waitForEvent('download'), m('백업하기').click()]); await d2.saveAs(`${OUT}/backup-one.zip`);
      const one = await pg.evaluate(async b => { const f = new File([Uint8Array.from(atob(b), c => c.charCodeAt(0))], 'b.zip'), o = await Backup.open(f); return [o.data.folders.length, o.ents.size]; }, fs.readFileSync(`${OUT}/backup-one.zip`).toString('base64')); ok(one[0] === 1, `고른 폴더만 백업 (폴더 ${one[0]}개, 파일 ${one[1]}개)`);
      await pg.evaluate(() => new Promise(k => { localStorage.setItem('psc-backup-at', String(Date.now() - 9 * 864e5)); const q = indexedDB.open('problem-scan-cleaner'); q.onsuccess = () => { const t = q.result.transaction('folders', 'readwrite'), s = t.objectStore('folders'); s.getAll().onsuccess = e => e.target.result.forEach(f => s.put({ ...f, backedAt: Date.now() - 9 * 864e5, updated: Date.now() })); t.oncomplete = () => { q.result.close(); k(); }; }; }));
      await pg.reload(); await pg.locator('.remind').waitFor(); const rm = await pg.locator('.remind span').textContent(); ok(/백업한 지 9일/.test(rm), '7일 넘게 백업하지 않은 새 작업을 한 줄로 알림: ' + rm); await shot('9remind');
    } else if (CASE === 'save') {
      // 저장 버튼 하나 → 형식 선택: PNG / JPG / Word, 출력 화면은 PDF / JPG / Word
      const { execFileSync } = require('child_process');
      await start(); await pg.goto(url); await mk('분수 1단원'); await up(['p1.jpg', 'p2.jpg']);
      for (let i = 0; i < 2; i++) { await title(`사진 ${i + 1}`); await idle(); await tool('crop'); await pg.waitForFunction(() => document.querySelectorAll('.over .tag').length === 6); await put(); }
      await pg.locator('.card.cut').nth(11).waitFor();
      const dl = async (btn, f) => { const [d] = await Promise.all([pg.waitForEvent('download'), m(btn).click()]); const p = `${OUT}/save-${f}`; await d.saveAs(p); await pg.waitForFunction(() => !document.querySelector('.modal')); return { name: d.suggestedFilename(), buf: fs.readFileSync(p), path: p, blob: d.url().startsWith('blob:') }; };
      const jpg = b => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff, png = b => b.subarray(1, 4).toString() === 'PNG';
      const dim = b => pg.evaluate(async s => { const i = await createImageBitmap(new Blob([Uint8Array.from(atob(s), c => c.charCodeAt(0))])); return [i.width, i.height]; }, b.toString('base64'));
      const unzip = b => pg.evaluate(async s => { const f = new File([Uint8Array.from(atob(s), c => c.charCodeAt(0))], 'a.zip'), out = []; for (const [n, e] of await Zip.read(f)) { const u = await Zip.get(f, e); out.push([n, u[0] === 0xff && u[1] === 0xd8 ? 'jpg' : u[1] === 0x50 && u[2] === 0x4e ? 'png' : '?', u.length]); } return out; }, b.toString('base64'));
      const docx = p => JSON.parse(execFileSync(process.env.PY || 'python3', ['-I', `${__dirname}/docx_check.py`, p], { encoding: 'utf8' }));
      const formats = () => pg.locator('.modal .acts .btn').allTextContents(), main = () => pg.locator('.modal .acts .btn.p').textContent();
      // 문제 하나
      await a('openCut').click(); await m('저장').click(); ok((await formats()).join('|') === 'PNG (가장 선명)|JPG (용량 작게)|Word 문서 (.docx)|TXT (글자 인식)|취소' && /PNG/.test(await main()), '문제 저장: 형식 선택 PNG / JPG / Word / TXT'); await shot('1cut');
      let r = await dl('JPG', 'cut.jpg'); const cut0 = (await db('cuts')).sort((x, y) => x.order - y.order)[0], dj = await dim(r.buf); ok(r.blob && r.name === '분수 1단원_문제 1.jpg' && jpg(r.buf) && dj[0] === cut0.w && dj[1] === cut0.h, `문제 JPG: ${r.name} ${dj.join('×')}`);
      await a('openCut').click(); await m('저장').click(); ok(/JPG/.test(await main()), '마지막으로 고른 형식(JPG)을 기억'); r = await dl('PNG', 'cut.png'); ok(r.name === '분수 1단원_문제 1.png' && png(r.buf), '문제 PNG: ' + r.name);
      await a('openCut').click(); await m('저장').click(); r = await dl('Word', 'cut.docx'); let w = docx(r.path); ok(r.name === '분수 1단원_문제 1.docx' && w.zip_ok && w.images === 1 && w.text.includes('1번') && w.text.some(t => t.startsWith('분수 1단원')), `문제 Word: ${r.name}, 그림 ${w.images}개`);
      // 문제 여러 개
      await a('ckAll').click(); await shot('2bar'); await a('saveCuts').click(); await pg.locator('.modal [data-orig]').waitFor(); ok(/Word/.test(await main()), '여러 문제 저장에서도 마지막 형식 기억'); await shot('3multi');
      r = await dl('JPG', 'cuts-jpg.zip'); let zf = await unzip(r.buf); ok(r.name === '분수 1단원.zip' && zf.length === 12 && zf.every(f => /^\d\d_문제 \d+\.jpg$/.test(f[0]) && f[1] === 'jpg'), `문제 12개 JPG → ZIP 하나 (${zf.length}개, ${zf[0][0]})`);
      await a('saveCuts').click(); await pg.locator('.modal [data-orig]').check(); r = await dl('PNG', 'cuts-png.zip'); zf = await unzip(r.buf); ok(zf.length === 24 && zf.filter(f => /^깨끗본\/.*\.png$/.test(f[0]) && f[1] === 'png').length === 12 && zf.filter(f => /^원본\/.*\.jpg$/.test(f[0]) && f[1] === 'jpg').length === 12, 'PNG + 원본 → ZIP 하나에 깨끗본 12 · 원본 12');
      await a('saveCuts').click(); ok(await pg.locator('.modal [data-orig]').isChecked(), '원본 함께 담기 선택도 기억'); await pg.locator('.modal [data-orig]').uncheck(); r = await dl('Word', 'cuts.docx'); w = docx(r.path);
      ok(r.name === '분수 1단원.docx' && w.zip_ok && w.images === 12 && w.media.length === 12 && w.page_mm.join() === '210,297' && w.one_pic_per_para, `Word: A4 ${w.page_mm.join('×')}mm, 그림 ${w.images}개가 각각 한 문단`);
      ok(w.text[0].startsWith('분수 1단원') && /날짜/.test(w.text[0]) && /이름/.test(w.text[0]) && Array.from({ length: 12 }, (_, i) => `${i + 1}번`).every(t => w.text.includes(t)) && w.title === '분수 1단원', 'Word: 한글 제목, 날짜·이름 칸, 문제 번호 1~12번'); ok(w.max_h_mm <= 235 && w.max_w_mm <= 186 && w.num_keeps_next >= 12, `Word: 그림 최대 ${w.max_w_mm}×${w.max_h_mm}mm(쪽 안에 들어감), 번호는 그림과 같은 쪽에 묶임`);
      // 출력 화면
      await a('out').click(); await pg.locator('.pg').first().waitFor(); await pg.waitForTimeout(300); const pages = () => pg.locator('.sheets .pg').count();
      await a('saveOut').click(); ok((await formats()).join('|') === 'PDF|JPG (한 쪽이 한 장)|Word 문서 (.docx)|TXT (글자 인식)|취소', '출력 저장: 형식 선택 PDF / JPG / Word / TXT'); await shot('4out');
      const n2 = await pages(); r = await dl('JPG', 'pages.zip'); if (n2 > 1) { zf = await unzip(r.buf); ok(r.name === '분수 1단원_JPG.zip' && zf.length === n2 && zf.every(f => f[1] === 'jpg'), `출력 JPG: ${n2}쪽 → ZIP 하나에 ${zf.length}장`); } else ok(false, '2쪽 이상이어야 함');
      await a('opt', '[data-k=cols][data-v="1"]').click(); await pg.waitForTimeout(200); const n1 = await pages(); await a('saveOut').click(); ok(/JPG/.test(await main()), '출력 저장도 마지막 형식 기억'); r = await dl('PDF', 'out.pdf'); ok(r.name === '분수 1단원.pdf' && r.buf.subarray(0, 5).toString() === '%PDF-' && (r.buf.toString('latin1').match(/\/Type\s*\/Page[^s]/g) || []).length === n1, `출력 PDF: ${n1}쪽`);
      await pg.locator('[data-title]').fill('2학기 <분수> & 소수'); await pg.waitForTimeout(400); await a('flag', '[data-k=orig]').click(); await a('saveOut').click(); r = await dl('Word', 'out.docx'); w = docx(r.path);
      ok(r.name === '2학기 -분수- & 소수.docx' && w.cols === 1 && w.images === 24 && w.text[0].startsWith('2학기 <분수> & 소수') && w.text.includes('원본') && w.text.includes('12번 원본'), `출력 Word: 1열, 특수문자 제목 "${w.text[0].split('\t')[0]}", 원본 포함 그림 ${w.images}개`);
      await a('flag', '[data-k=orig]').click(); await a('back').click(); await pg.locator('.card.cut').first().waitFor(); await a('ckAll').click(); await a('ck').click(); await a('out').click(); await pg.locator('.pg').first().waitFor(); await pg.waitForTimeout(300);
      await a('saveOut').click(); r = await dl('JPG', 'page.jpg'); const dp = await dim(r.buf); ok(await pages() === 1 && /\.jpg$/.test(r.name) && jpg(r.buf) && dp.join() === '1654,2339', `출력 JPG 한 쪽: ${r.name} ${dp.join('×')} (A4 200dpi)`);
    } else if (CASE === 'ocr') {
      // 글자 인식 → 확인·수정 → TXT 저장 → 다시 열기 → Word에 넣기 → 백업 포함
      const { execFileSync } = require('child_process');
      await start(); await pg.goto(url); await mk('분수 1단원'); await up(['p1.jpg']); await title('사진 1'); await idle(); await tool('crop'); await pg.waitForFunction(() => document.querySelectorAll('.over .tag').length === 6); await put(); await pg.locator('.card.cut').nth(5).waitFor();
      ok(await pg.evaluate(() => !Ocr.loaded), '글자 인식을 쓰기 전에는 엔진을 메모리에 올리지 않음');
      const state = t => pg.waitForFunction(t => (document.querySelector('#ocrState') || { textContent: '' }).textContent.includes(t), t, { timeout: 60000 }), areas = () => pg.locator('.tx textarea'), texts = () => areas().evaluateAll(l => l.map(x => x.value));
      const dl = async (click, f) => { const [d] = await Promise.all([pg.waitForEvent('download'), click()]); const p = `${OUT}/ocr-${f}`; await d.saveAs(p); return { name: d.suggestedFilename(), buf: fs.readFileSync(p), path: p }; };
      await a('ckAll').click(); await a('saveCuts').click(); const t0 = Date.now(); await m('TXT').click(); await pg.locator('.tx').first().waitFor(); await state('인식을 마쳤어요'); const took = Date.now() - t0;
      ok(await pg.getByText('수식과 분수는 틀릴 수 있으니 확인해 주세요').isVisible() && await pg.locator('.tx img').count() === 6, '저장 전에 문제 이미지와 인식 결과를 함께 표시, 수식·분수 안내'); await shot('1review');
      const got = await texts(); console.log(`  인식 ${got.length}개에 ${took}ms (엔진 준비 포함)`); got.forEach((t, i) => console.log(`  [${i + 1}번] ${t.replace(/\n/g, ' / ')}`));
      const hit = ['기약분수', '넓이', '곱했더니', '알맞은', '둘레', '나누'].filter((w, i) => got.some(t => t.replace(/\s/g, '').includes(w))).length; ok(got.every(t => t.length > 5) && hit >= 5, `문제 6개의 한글 문장을 인식 (핵심 낱말 6개 중 ${hit}개)`);
      ok((await db('cuts')).every(c => typeof c.text === 'string' && c.text.length > 5), '인식한 글자를 문제에 저장');
      // 직접 수정 → 자동 저장 → TXT
      const mine = '1. 고친 글자: 2/3 + 1/6 을 계산하시오.\n<b>한글</b> & 수식'; await areas().first().fill(mine); await pg.waitForFunction(m => new Promise(k => { const q = indexedDB.open('problem-scan-cleaner'); q.onsuccess = () => { const r = q.result.transaction('cuts').objectStore('cuts').getAll(); r.onsuccess = () => { q.result.close(); k(r.result.some(c => c.text === m)); }; }; }), mine); ok(true, '고친 글자를 문제에 자동 저장');
      let r = await dl(() => a('saveTxt').click(), 'cuts.txt'); const txt = r.buf.toString('utf8'), u8 = new TextDecoder('utf-8', { fatal: true }).decode(r.buf);
      ok(r.name === '분수 1단원.txt' && r.buf[0] === 0xef && r.buf[1] === 0xbb && r.buf[2] === 0xbf && u8.length > 0, 'TXT: ' + r.name + ', UTF-8(BOM)'); ok([1, 2, 3, 4, 5, 6].every(n => new RegExp(`(^|\\r\\n)${n}번\\r\\n`).test(txt.slice(1))) && txt.includes('1번\r\n1. 고친 글자: 2/3 + 1/6 을 계산하시오.\r\n<b>한글</b> & 수식\r\n\r\n2번'), 'TXT: 문제 번호별로 나뉘고 한글과 고친 글자가 그대로');
      // 다시 열면 저장해 둔 글자를 다시 쓴다
      await a('back').click(); await pg.locator('.card.cut').first().waitFor(); ok(await pg.evaluate(() => !Ocr.loaded), '화면을 나가면 엔진을 메모리에서 내림');
      await a('saveCuts').click(); ok(/TXT/.test(await pg.locator('.modal .acts .btn.p').textContent()) && !await pg.locator('.modal [data-text]').isChecked(), "마지막 형식 TXT 기억, 'Word에 인식한 글자도 넣기'는 기본 꺼짐"); await shot('2formats');
      await m('TXT').click(); await state('저장해 둔 글자를 불러왔어요'); ok((await texts())[0] === mine && await pg.evaluate(() => !Ocr.loaded), '다시 열면 고친 글자를 그대로 다시 쓰고, 다시 인식하지 않음');
      await a('reocr').click(); await state('인식을 마쳤어요'); const again = (await texts())[0]; ok(again !== mine && again === got[0], "'다시 인식'을 누르면 그 문제만 새로 인식"); await areas().first().fill(mine); await pg.waitForTimeout(900); await a('back').click(); await pg.locator('.card.cut').first().waitFor();
      // Word
      const docx = p => JSON.parse(execFileSync(process.env.PY || 'python3', ['-I', `${__dirname}/docx_check.py`, p], { encoding: 'utf8' }));
      await a('saveCuts').click(); r = await dl(() => m('Word').click(), 'plain.docx'); await pg.waitForFunction(() => !document.querySelector('.modal')); let w = docx(r.path); ok(w.images === 6 && !w.text.some(t => t.includes('고친 글자')), 'Word: 옵션을 켜지 않으면 글자를 넣지 않음');
      await a('saveCuts').click(); await pg.locator('.modal [data-text]').check(); r = await dl(() => m('Word').click(), 'text.docx'); await pg.waitForFunction(() => !document.querySelector('.modal')); w = docx(r.path);
      ok(w.images === 6 && w.text.includes('1. 고친 글자: 2/3 + 1/6 을 계산하시오.') && w.text.includes('<b>한글</b> & 수식') && w.text.some(t => t.replace(/\s/g, '').includes(got[2].replace(/\s/g, '').slice(0, 8))), 'Word: 인식한 글자도 넣기 → 그림 아래에 글자');
      // 문제 하나, 출력 화면
      await a('ckAll').click(); await a('openCut').click(); await m('저장').click(); await m('TXT').click(); await state('저장해 둔 글자'); ok(await pg.locator('.tx').count() === 1, '문제 하나만 TXT로'); r = await dl(() => a('saveTxt').click(), 'one.txt'); ok(r.name === '분수 1단원_문제 1.txt', '문제 하나 TXT 이름 ' + r.name); await a('back').click(); await pg.locator('.card.cut').first().waitFor();
      await a('ckAll').click(); await a('out').click(); await pg.locator('.pg').first().waitFor(); await a('saveOut').click(); await m('TXT').click(); await state('저장해 둔 글자'); r = await dl(() => a('saveTxt').click(), 'out.txt'); ok(r.name === '분수 1단원.txt' && r.buf.toString('utf8').includes('6번'), '출력 화면에서 TXT 저장'); await a('back').click(); await pg.locator('.pg').first().waitFor(); ok(true, '글자 확인에서 뒤로 가면 출력 화면으로'); await a('back').click(); await pg.locator('.card.cut').first().waitFor();
      // 백업에 포함
      await a('back').click(); await a('homeMenu').click(); await m('백업하기').click(); await pg.locator('.chk').waitFor(); r = await dl(() => m('백업하기').click(), 'backup.zip'); await pg.waitForFunction(() => /마지막 백업/.test(document.querySelector('.foot').textContent));
      await a('homeMenu').click(); await m('모두 비우기').click(); await pg.locator('.modal h2', { hasText: '모두 비울까요' }).waitFor(); await m('모두 비우기').click(); await pg.locator('.empty').waitFor();
      await pg.setInputFiles('#bk', r.path); await m('불러오기').click(); await pg.locator('.card').first().waitFor(); const back = (await db('cuts')).sort((x, y) => x.order - y.order).map(c => c.text); ok(back[0] === mine && back.slice(1).join('|') === got.slice(1).join('|'), '백업·복원 후에도 인식한 글자와 고친 글자 유지');
      // 문제 크기가 바뀌면 예전 글자는 버린다
      await a('openFolder').click(); await a('tab', '[data-t=photos]').click(); await a('openPhoto').click(); await idle(); await tool('crop'); await pickBox(0); const hb = await pg.locator('.over circle.knob').nth(2).boundingBox(), hx = hb.x + hb.width / 2, hy = hb.y + hb.height / 2; await pg.mouse.move(hx, hy); await pg.mouse.down(); await pg.mouse.move(hx - 20, hy - 20, { steps: 4 }); await pg.mouse.up(); await a('done').click(); await pg.locator('.card.cut').first().waitFor();
      const after = (await db('cuts')).sort((x, y) => x.order - y.order); ok(after.filter(c => typeof c.text !== 'string').length === 1 && after.filter(c => typeof c.text === 'string').length === 5, '박스 크기를 바꾼 문제만 글자를 버리고 다시 인식하게 함');
    } else if (CASE === 'real') {
      await start(); await pg.goto(url); const fs2 = fs.readdirSync(FX).filter(f => /\.jpe?g$/.test(f)); await up(fs2); await title('사진 1'); await idle();
      for (let i = 0; i < fs2.length; i++) {
        if (i) await thumbAt(i); await pg.waitForTimeout(900); if (await a('turn').isVisible()) { await shot(i + 'tip'); await a('turn').click(); await idle(); }
        await shot(i + 'auto'); await tool('erase'); await a('handGo').waitFor(); await pg.waitForTimeout(700); await shot(i + 'hand'); await a('handGo').click(); await shot(i + 'erased'); await tool('crop'); await pg.waitForTimeout(900); await shot(i + 'crop');
      }
    } else {
      await start({ viewport: { width: 1180, height: 820 }, hasTouch: true, deviceScaleFactor: 1 }); await pg.goto(url); await mk('넓은 화면'); const t = Date.now(); await up(['p1.jpg', 'p2.jpg', 'p3.jpg']); await title('사진 1'); console.log('업로드 3장', Date.now() - t, 'ms'); const t1 = Date.now(); await idle(); console.log('첫 사진 열기', Date.now() - t1, 'ms'); await shot('clean');
      ok(await pg.evaluate(() => document.documentElement.hasAttribute('data-wide') && document.querySelector('.panel').getBoundingClientRect().left > 700 && document.querySelector('.tools').getBoundingClientRect().left > 700), 'data-wide, 도구와 옵션이 오른쪽 패널');
      // 두 손가락 확대: 그리던 획은 취소돼야 한다
      await tool('erase'); await kind('e'); const c = await ctx.newCDPSession(pg), b = await pg.locator('.stage').boundingBox(), z0 = await scale(), n0 = await sum(), T = (t, p) => c.send('Input.dispatchTouchEvent', { type: t, touchPoints: p.map((q, i) => ({ x: b.x + q[0], y: b.y + q[1], id: i })) });
      await T('touchStart', [[300, 200]]); await T('touchMove', [[310, 205]]); await T('touchStart', [[310, 205], [420, 300]]); await T('touchMove', [[260, 160], [470, 350]]); await T('touchEnd', []); ok(await scale() > z0 * 1.5 && await sum() === n0, '두 손가락 확대, 지우개 획은 남지 않음'); await shot('erase');
      await tool('crop'); await shot('crop'); await pg.setViewportSize({ width: 844, height: 390 }); await pg.waitForTimeout(200); await shot('landscape');
      await a('back').click(); await pg.locator('.card.photo').nth(2).waitFor(); await shot('folder');
    }
    ok(reqs.every(u => u.startsWith(url) || u.startsWith('blob:') || u.startsWith('data:')), '외부 요청 0건'); ok(!errs.length, '오류·네이티브 대화상자 없음 ' + errs.slice(0, 3).join(' | '));
  } catch (e) { ok(false, String(e).slice(0, 700)); await shot('error').catch(() => {}); console.log(errs.slice(0, 5)); }
  await ctx.close(); srv.close(); fs.rmSync(prof, { recursive: true, force: true }); process.exit(bad ? 1 : 0);
})();
