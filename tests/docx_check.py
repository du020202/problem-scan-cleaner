"""저장한 .docx 를 검사한다: ZIP 무결성, XML 문법, python-docx 로 열기. 결과를 JSON 한 줄로 낸다."""
import json, sys, zipfile
from xml.dom import minidom
from docx import Document

path = sys.argv[1]
z = zipfile.ZipFile(path)
bad = z.testzip()
names = z.namelist()
for n in names:
    if n.endswith('.xml') or n.endswith('.rels'):
        minidom.parseString(z.read(n))
xml = z.read('word/document.xml').decode('utf-8')
d = Document(path)
sec = d.sections[-1]
W = '{http://schemas.openxmlformats.org/wordprocessingml/2006/main}'
cols = sec._sectPr.find(W + 'cols')
pics = [p for p in d.paragraphs if p._p.xpath('.//pic:pic')]
print(json.dumps({
    'zip_ok': bad is None,
    'media': sorted(n for n in names if n.startswith('word/media/')),
    'text': [p.text for p in d.paragraphs if p.text.strip()],
    'images': len(d.inline_shapes),
    'max_h_mm': round(max((s.height.mm for s in d.inline_shapes), default=0), 1),
    'max_w_mm': round(max((s.width.mm for s in d.inline_shapes), default=0), 1),
    'page_mm': [round(sec.page_width.mm), round(sec.page_height.mm)],
    'cols': int(cols.get(W + 'num')) if cols is not None else 1,
    'one_pic_per_para': all(len(p._p.xpath('.//pic:pic')) == 1 for p in pics),
    'num_keeps_next': xml.count('<w:keepNext/>'),
    'title': d.core_properties.title,
}, ensure_ascii=False))
