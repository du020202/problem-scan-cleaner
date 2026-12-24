#!/usr/bin/env python3
"""src/ 를 합쳐 배포용 index.html 하나를 만든다. 필요: pip install fonttools brotli"""
import base64, gzip, pathlib, re, subprocess, sys, tempfile
R = pathlib.Path(__file__).resolve().parent; S = R / 'src'
read = lambda n: (S / n).read_text('utf-8')
css, tmpl = read('app.css'), read('index.tmpl.html')
js = '\n'.join(read(n) for n in ('engine.js', 'store.js', 'layout.js', 'pdf.js', 'backup.js', 'docx.js', 'ocr.js', 'app.js'))
js = re.sub(r"if \(typeof module !== 'undefined'\) module\.exports = \w+;\n", '', js)
assert '</script' not in js
# 화면 문구에 쓰인 글자 + 폴더 이름에 자주 쓰는 글자만 담는다. 그 밖의 글자는 시스템 글꼴로 표시된다
words = '초중고등학교학년학기국어영어수학과학사회역사도덕통합단원평가모의고사시험지문제집오답노트중간기말숙제연습개념유형심화기본응용분수소수곱셈나눗셈덧셈뺄셈도형함수방정식확률통계비례월화수목금토일반가나다라마바사아자차카타파하'
chars = ''.join(sorted(set(re.sub(r'[\x00-\x1f]', '', js + tmpl + words)) | set(map(chr, range(32, 127)))))
def sub(src):
    with tempfile.TemporaryDirectory() as t:
        (pathlib.Path(t) / 'c.txt').write_text(chars, 'utf-8'); out = pathlib.Path(t) / 'f.woff2'
        subprocess.run([sys.executable, '-m', 'fontTools.subset', str(S / 'font' / src), f'--text-file={t}/c.txt', '--flavor=woff2', '--layout-features=kern', f'--output-file={out}'], check=True)
        return base64.b64encode(out.read_bytes()).decode()
fonts = [(w, sub(f'IBMPlexSansKR-{n}.woff2')) for w, n in ((400, 'Regular'), (500, 'Medium'), (600, 'SemiBold'), (700, 'Bold'))]; font = ''.join(f for _, f in fonts)
face = '/* IBM Plex Sans KR © IBM Corp., SIL Open Font License 1.1 (글자 일부만 포함) */\n' + '\n'.join("@font-face{font-family:'Plex UI';font-weight:%d;src:url(data:font/woff2;base64,%s) format('woff2')}" % x for x in fonts)
# 글자 인식 엔진과 언어 데이터: 실행되지 않는 데이터 블록(base64, gzip)으로 넣는다. 쓸 때만 풀린다
V = R / 'vendor/ocr'; gz = lambda p: gzip.compress(p.read_bytes(), 9, mtime=0)
parts = {'js-simd': gz(V / 'tesseract-core-simd-lstm.js'), 'wasm-simd': gz(V / 'tesseract-core-simd-lstm.wasm'), 'js-plain': gz(V / 'tesseract-core-lstm.js'), 'wasm-plain': gz(V / 'tesseract-core-lstm.wasm'),
         'kor': (V / 'kor.traineddata.gz').read_bytes(), 'eng': (V / 'eng.traineddata.gz').read_bytes()}
ocr = '<!-- Tesseract OCR (Apache-2.0): tesseract.js-core 6.1.2, 언어 데이터 kor · eng. 출처는 vendor/ocr/README.md -->\n' + '\n'.join(f'<script type="application/octet-stream" id="ocr-{k}">{base64.b64encode(v).decode()}</script>' for k, v in parts.items())
html = tmpl.replace('/*FONT*/', face).replace('/*CSS*/', css).replace('<!--OCR-->', ocr).replace('/*JS*/', js)
(R / 'index.html').write_text(html, 'utf-8')
print(f'index.html {len(html.encode())/1048576:.2f}MB (글자 인식 {len(ocr)/1048576:.2f}MB, 글꼴 {len(font)/1024:.0f}KB, {len(chars)}자)')
