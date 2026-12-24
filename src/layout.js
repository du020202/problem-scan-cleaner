/* A4 자동 배치. 미리보기·인쇄·PDF가 같은 결과를 쓴다. 단위는 mm.
   cuts: [{w, h, th}] 픽셀 크기와 인쇄 글자 높이(px, 모르면 0). 반환: [{items: [...], line}] */
function layoutPages(cuts, o) {
  const W = 210, H = 297, M = 12, FOOT = 14, GUT = 8, GAP = 6, cols = o.cols === 1 ? 1 : 2, cw = (W - M * 2 - GUT * (cols - 1)) / cols, bottom = H - FOOT;
  const pages = []; let page, col, y, top;
  const add = first => { page = { items: [], line: cols === 2 }; pages.push(page); col = 0; y = top = M + (first || 0); page.top = top; };
  const next = () => { if (++col >= cols) add(); else y = top; };
  const size = (c, extra) => {
    // 글자 높이를 알면 어떤 거리에서 찍었든 글자가 비슷한 크기로 나오게 한다
    const k = (c.th > 0 ? (cols === 1 ? 4 : 3.5) / c.th : .127) * (o.size || 1), max = H - M - FOOT - extra; let w = Math.min(cw, c.w * k), h = w * c.h / c.w;
    if (h > max) { w *= max / h; h = max; } return [w, h];
  };
  let colItems = []; // 지금 채우는 열의 문제들: [이 문제에 속한 항목…]
  // 다 찬 열의 아래쪽 빈 공간은 그 열의 문제들에게 풀이 여백으로 고르게 나눠 준다
  const spread = space => { const n = colItems.length, left = bottom - (y - GAP); if (space && n > 1 && left > 0) colItems.forEach((g, j) => g.forEach(it => { it.y += left * j / n; })); };
  const flow = (t, space) => { colItems = []; cuts.forEach((c, i) => {
    const nh = o.num ? 7 : 0; let [w, h] = size(c, nh); if (y > top && y + nh + Math.min(h, bottom - top - nh) + space * .5 > bottom + .01) { spread(space); next(); colItems = []; }
    // 빈 열에도 안 들어가면(제목이 있는 첫 쪽의 긴 컷) 남은 자리에 맞춰 줄인다
    const room = bottom - y - nh; if (h > room) { w *= room / h; h = room; }
    const x = M + col * (cw + GUT); g = [{ t, i, x, y: y + nh, w, h }]; if (nh) g.unshift({ t: 'num', text: String(i + 1), x, y, w: 14, h: 6 });
    page.items.push(...g); colItems.push(g); y += nh + h + space + GAP;
  }); };
  add(o.title || o.name ? 14 : 0);
  if (o.title) page.items.push({ t: 'title', text: o.title, x: M, y: M, w: o.name ? 104 : 186, h: 8 });
  if (o.name) page.items.push({ t: 'name', text: '날짜          이름', x: 120, y: M + 1, w: 78, h: 7 });
  flow('cut', o.space || 0);
  if (o.orig && cuts.length) { add(11); page.items.push({ t: 'title', text: '원본', x: M, y: M, w: 100, h: 8 }); flow('orig', 0); }
  pages.forEach((p, i) => p.items.push({ t: 'foot', text: `${i + 1} / ${pages.length}`, x: 85, y: H - 10, w: 40, h: 5 }));
  return pages;
}
if (typeof module !== 'undefined') module.exports = layoutPages;
