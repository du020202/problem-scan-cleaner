/* 실제 Word 문서(.docx, OOXML)를 만든다. A4, 제목, 날짜·이름 칸, 문제 번호, 문제 이미지, 풀이 여백.
   문제 이미지는 문단 안의 그림 하나라 두 쪽에 걸쳐 잘리지 않고, 번호는 그림과 같은 쪽에 붙는다. 길이 단위는 mm. */
const Docx = (() => {
  const X = s => String(s).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/g, '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const tw = mm => Math.round(mm * 56.693), emu = mm => Math.round(mm * 36000), FONT = '맑은 고딕';
  const NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"';
  const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  const run = (t, o = {}) => `<w:r><w:rPr>${o.b ? '<w:b/>' : ''}${o.color ? `<w:color w:val="${o.color}"/>` : ''}${o.sz ? `<w:sz w:val="${o.sz * 2}"/><w:szCs w:val="${o.sz * 2}"/>` : ''}</w:rPr><w:t xml:space="preserve">${X(t)}</w:t></w:r>`;
  const para = (inner, ppr = '') => `<w:p>${ppr ? `<w:pPr>${ppr}</w:pPr>` : ''}${inner}</w:p>`;
  const sect = (cols, last) => `<w:sectPr><w:footerReference w:type="default" r:id="rIdFoot"/>${last ? '<w:type w:val="continuous"/>' : ''}<w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="${tw(12)}" w:right="${tw(12)}" w:bottom="${tw(14)}" w:left="${tw(12)}" w:header="0" w:footer="${tw(5)}" w:gutter="0"/><w:cols w:num="${cols}" w:space="${tw(8)}"/></w:sectPr>`;
  const pic = (n, w, h, name) => `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${emu(w)}" cy="${emu(h)}"/><wp:docPr id="${n}" name="${X(name)}" descr="${X(name)}"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="${n}" name="${X(name)}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="rId${n}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${emu(w)}" cy="${emu(h)}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
  /* o: {title, name, cols, space, date}
     items: [{num, w, h, blob, text?}] 문제. origs: 같은 모양의 원본(없으면 빈 배열). blob은 PNG 또는 JPEG */
  async function build(o, items, origs, Zip, tick) {
    const cols = o.cols === 1 ? 1 : 2, media = [], body = []; let n = 0;
    const block = (it, label, space) => {
      const ext = it.blob.type === 'image/jpeg' ? 'jpeg' : 'png'; n++; media.push([`word/media/image${n}.${ext}`, it.blob, n]);
      body.push(para(run(label, { b: 1, sz: 11 }), '<w:keepNext/><w:keepLines/><w:spacing w:before="0" w:after="40"/>'));
      const lines = it.text ? it.text.split(/\r?\n/).map(s => s.trimEnd()).filter((s, i, a) => s || (i && a[i - 1])) : [];
      body.push(para(pic(n, it.w, it.h, label), `${lines.length ? '<w:keepNext/>' : ''}<w:keepLines/><w:spacing w:before="0" w:after="${lines.length ? tw(2) : tw(space + 5)}"/>`));
      lines.forEach((s, i) => body.push(para(run(s, { sz: 10 }), `<w:spacing w:before="0" w:after="${i === lines.length - 1 ? tw(space + 5) : 0}"/>`)));
    };
    // 머리: 제목과 날짜·이름 칸은 한 단으로, 그 아래 문제는 1단 또는 2단
    if (o.title || o.name) {
      body.push(para((o.title ? run(o.title, { b: 1, sz: 16 }) : '') + (o.name ? `<w:r><w:tab/></w:r>${run('날짜 ', { sz: 10 })}${run(o.date || '____________', { sz: 10 })}${run('   이름 ____________', { sz: 10 })}` : ''), `<w:tabs><w:tab w:val="right" w:pos="${tw(186)}"/></w:tabs><w:spacing w:before="0" w:after="${tw(4)}"/>`));
      body.push(para('', `<w:spacing w:before="0" w:after="0" w:line="20" w:lineRule="exact"/>${sect(1, false)}`));
    }
    items.forEach(it => block(it, `${it.num}번`, o.space || 0));
    if (origs.length) { body.push(para(run('원본', { b: 1, sz: 14 }), `<w:keepNext/><w:pageBreakBefore/><w:spacing w:before="0" w:after="${tw(3)}"/>`)); origs.forEach(it => block(it, `${it.num}번 원본`, 0)); }
    const doc = `${HEAD}<w:document ${NS}><w:body>${body.join('')}${sect(cols, !!(o.title || o.name))}</w:body></w:document>`;
    const styles = `${HEAD}<w:styles ${NS}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="${FONT}" w:hAnsi="${FONT}" w:eastAsia="${FONT}" w:cs="${FONT}"/><w:sz w:val="20"/><w:szCs w:val="20"/><w:lang w:val="ko-KR" w:eastAsia="ko-KR"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:before="0" w:after="0"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="a"><w:name w:val="Normal"/></w:style></w:styles>`;
    const field = (code, v) => `<w:fldSimple w:instr=" ${code} "><w:r><w:rPr><w:color w:val="777777"/><w:sz w:val="16"/></w:rPr><w:t>${v}</w:t></w:r></w:fldSimple>`;
    const foot = `${HEAD}<w:ftr ${NS}><w:p><w:pPr><w:jc w:val="center"/></w:pPr>${field('PAGE', 1)}${run(' / ', { color: '777777', sz: 8 })}${field('NUMPAGES', 1)}</w:p></w:ftr>`;
    const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', P = 'http://schemas.openxmlformats.org/package/2006/relationships';
    const rels = `${HEAD}<Relationships xmlns="${P}"><Relationship Id="rIdStyles" Type="${R}/styles" Target="styles.xml"/><Relationship Id="rIdFoot" Type="${R}/footer" Target="footer1.xml"/>${media.map(([f, , i]) => `<Relationship Id="rId${i}" Type="${R}/image" Target="${f.slice(5)}"/>`).join('')}</Relationships>`;
    const core = `${HEAD}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${X(o.title || '')}</dc:title></cp:coreProperties>`;
    const W = 'application/vnd.openxmlformats-officedocument.wordprocessingml', types = `${HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="jpeg" ContentType="image/jpeg"/><Override PartName="/word/document.xml" ContentType="${W}.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="${W}.styles+xml"/><Override PartName="/word/footer1.xml" ContentType="${W}.footer+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>`;
    const z = Zip.writer(), text = s => new Blob([s]);
    await z.add('[Content_Types].xml', text(types));
    await z.add('_rels/.rels', text(`${HEAD}<Relationships xmlns="${P}"><Relationship Id="rId1" Type="${R}/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`));
    await z.add('docProps/core.xml', text(core)); await z.add('word/document.xml', text(doc)); await z.add('word/styles.xml', text(styles)); await z.add('word/footer1.xml', text(foot)); await z.add('word/_rels/document.xml.rels', text(rels));
    for (let i = 0; i < media.length; i++) { if (tick && tick(i, media.length) === false) return null; await z.add(media[i][0], media[i][1]); }
    return z.end(`${W}.document`);
  }
  return { build };
})();
if (typeof module !== 'undefined') module.exports = Docx;
