/* PDF 1.4 작성기. 쪽마다 JPEG 이미지를 mm 좌표에 놓는다.
   jpeg(item) → {bytes, w, h} 를 한 장씩 불러 메모리를 아낀다. tick(n) 이 false 를 주면 중단하고 null 을 돌려준다. */
async function buildPDF(pages, title, jpeg, tick) {
  const parts = [], off = [], enc = s => new TextEncoder().encode(s); let len = 0, n = 0;
  const put = b => { b = typeof b === 'string' ? enc(b) : b; parts.push(b); len += b.length; };
  const obj = (id, head, stream) => { off[id] = len; put(`${id} 0 obj\n${head}\n`); if (stream) { put('stream\n'); put(stream); put('\nendstream\n'); } put('endobj\n'); };
  const pt = v => (v * 72 / 25.4).toFixed(2); let next = 4; const kids = [];
  put('%PDF-1.4\n'); put(new Uint8Array([37, 226, 227, 207, 211, 10]));
  for (const p of pages) {
    const xo = []; let c = p.line ? `0.8 G 0.6 w ${pt(105)} ${pt(14)} m ${pt(105)} ${pt(297 - p.top)} l S\n` : '';
    for (const it of p.items) {
      if (tick && tick(n++) === false) return null;
      const im = await jpeg(it), id = next++; if (!im) continue;
      obj(id, `<</Type/XObject/Subtype/Image/Width ${im.w}/Height ${im.h}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ${im.bytes.length}>>`, im.bytes);
      xo.push(`/I${id} ${id} 0 R`); c += `q ${pt(it.w)} 0 0 ${pt(it.h)} ${pt(it.x)} ${pt(297 - it.y - it.h)} cm /I${id} Do Q\n`;
    }
    const cid = next++, pid = next++, body = enc(c); obj(cid, `<</Length ${body.length}>>`, body);
    obj(pid, `<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${pt(210)} ${pt(297)}]/Contents ${cid} 0 R/Resources<</XObject<<${xo.join('')}>>>>>>`); kids.push(pid);
  }
  obj(1, '<</Type/Catalog/Pages 2 0 R>>'); obj(2, `<</Type/Pages/Count ${kids.length}/Kids[${kids.map(k => k + ' 0 R').join(' ')}]>>`);
  obj(3, `<</Title<FEFF${[...title].flatMap(ch => ch.length > 1 ? [ch.charCodeAt(0), ch.charCodeAt(1)] : [ch.charCodeAt(0)]).map(v => v.toString(16).padStart(4, '0')).join('')}>>>`);
  const x = len; put(`xref\n0 ${next}\n0000000000 65535 f \n`); for (let i = 1; i < next; i++) put(String(off[i]).padStart(10, '0') + ' 00000 n \n');
  put(`trailer\n<</Size ${next}/Root 1 0 R/Info 3 0 R>>\nstartxref\n${x}\n%%EOF\n`); return new Blob(parts, { type: 'application/pdf' });
}
