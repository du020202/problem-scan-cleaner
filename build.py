#!/usr/bin/env python3
"""src/ 를 합쳐 배포용 index.html 하나를 만든다. 필요: pip install fonttools brotli"""
import base64, pathlib, re, subprocess, sys, tempfile
R = pathlib.Path(__file__).resolve().parent; S = R / 'src'
read = lambda n: (S / n).read_text('utf-8')
css, tmpl = read('app.css'), read('index.tmpl.html')
js = '\n'.join(read(n) for n in ('engine.js', 'store.js', 'layout.js', 'pdf.js', 'backup.js', 'docx.js', 'app.js'))
js = re.sub(r"if \(typeof module !== 'undefined'\) module\.exports = \w+;\n", '', js)
assert '</script' not in js
# 화면 문구에 쓰인 글자 + 폴더 이름에 자주 쓰는 글자만 담는다. 그 밖의 글자는 시스템 글꼴로 표시된다
words = '초중고등학교학년학기국어영어수학과학사회역사도덕통합단원평가모의고사시험지문제집오답노트중간기말숙제연습개념유형심화기본응용분수소수곱셈나눗셈덧셈뺄셈도형함수방정식확률통계비례월화수목금토일반가나다라마바사아자차카타파하'
chars = ''.join(sorted(set(re.sub(r'[\x00-\x1f]', '', js + tmpl + words)) | set(map(chr, range(32, 127)))))
with tempfile.TemporaryDirectory() as t:
    (pathlib.Path(t) / 'c.txt').write_text(chars, 'utf-8'); out = pathlib.Path(t) / 'f.woff2'
    subprocess.run([sys.executable, '-m', 'fontTools.subset', str(S / 'font/PretendardVariable.woff2'), f'--text-file={t}/c.txt', '--flavor=woff2', '--layout-features=kern', f'--output-file={out}'], check=True)
    font = base64.b64encode(out.read_bytes()).decode()
face = "/* Pretendard © Kil Hyung-jin, SIL Open Font License 1.1 (글자 일부만 포함) */\n@font-face{font-family:'Pretendard UI';font-weight:45 920;src:url(data:font/woff2;base64,%s) format('woff2')}" % font
html = tmpl.replace('/*FONT*/', face).replace('/*CSS*/', css).replace('/*JS*/', js)
(R / 'index.html').write_text(html, 'utf-8')
print(f'index.html {len(html.encode())/1024:.0f}KB (글꼴 {len(font)/1024:.0f}KB, {len(chars)}자)')
