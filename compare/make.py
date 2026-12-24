#!/usr/bin/env python3
"""디자인 비교용 a.html, b.html 을 만든다: python3 compare/make.py <A 워크트리> <B 워크트리>
원래 앱과 저장 공간이 섞이지 않게 이름을 바꾸고, 용량을 줄이려고 글자 인식 데이터는 뺀다."""
import pathlib, re, sys
H = pathlib.Path(__file__).resolve().parent
for v, d in zip('ab', sys.argv[1:3]):
    t = (pathlib.Path(d) / 'index.html').read_text('utf-8')
    t, n = re.subn(r'<script type="application/octet-stream" id="ocr-[\w-]+">[^<]*</script>\n?', '', t); assert n == 6
    assert t.count("indexedDB.open('problem-scan-cleaner'") == 1 and t.count("'psc-") > 5
    t = t.replace("indexedDB.open('problem-scan-cleaner'", f"indexedDB.open('psc-compare-{v}'").replace("'psc-", f"'pscmp-{v}-")
    t = t.replace('<title>문제 스캔 클리너</title>', f'<meta name="robots" content="noindex"><title>디자인 {v.upper()} · 문제 스캔 클리너</title>')
    (H / f'{v}.html').write_text(t, 'utf-8'); print(v, round(len(t.encode()) / 1024), 'KB')
