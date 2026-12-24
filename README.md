# 문제 스캔 클리너

시험지·문제집 사진을 브라우저 안에서만 보정하고, 문제별로 잘라 폴더에 모으는 단일 HTML 앱입니다. 사진은 외부 서버로 전송되지 않습니다.

배포 파일은 `index.html` 하나입니다. 직접 고치지 말고 `src/`를 고친 뒤 다시 빌드하세요.

```bash
pip install fonttools brotli
python3 build.py
```

## 구조
- `src/engine.js`: 모서리 감지, 원근 보정, 정리 필터 (DOM을 쓰지 않아 Worker에서 실행)
- `src/store.js`: IndexedDB 저장소
- `src/backup.js`: 백업 파일(무압축 ZIP) 읽기·쓰기와 형식 검사
- `src/docx.js`: Word 문서(.docx) 만들기
- `src/ocr.js`: 글자 인식. 엔진과 언어 데이터는 `vendor/ocr/`에 있고 빌드할 때 `index.html` 안에 들어갑니다
- `src/app.js`, `src/app.css`, `src/index.tmpl.html`: 화면
- `tests/`: 합성 시험지로 하는 검사 (Playwright 필요)

## 테스트
```bash
node tests/engine.test.js
node tests/fixtures.js /tmp/fx
mkdir -p /tmp/shots
node tests/app.test.js /tmp/fx /tmp/shots flow   # flow | persist | blocked | wide | m2 | m3 | ui | backup | save | ocr
```

`save` 묶음은 저장한 .docx를 `python-docx`로 열어 봅니다(`pip install python-docx`, 다른 파이썬을 쓰려면 `PY=경로`).

## 진행 상황
- [x] M1: 폴더, 업로드·촬영, 보정, 지우개, 수동 박스, PNG 저장
- [x] M2: 자동 문제 박스, 손글씨 골라 지우기, 글줄 방향 회전 제안, 문제 선택·이동, ZIP
- [x] M3: A4 자동 배치(1열·2열, 풀이 여백, 원본 포함), 인쇄, PDF 저장
- [x] 편집 화면 개편: 홈에서 바로 올리기, 도구 한 줄, 모든 도구에 실행 취소
- [x] 백업과 복원: `문제스캔_백업_날짜.zip` 하나로 내보내고, 기존 자료에 추가로 불러오기
- [x] JPG·Word 저장: 저장 버튼 하나에서 형식 선택(PNG / JPG / Word, 출력 화면은 PDF / JPG / Word)
- [x] 글자 인식과 TXT 저장: 한국어·영어 OCR을 기기 안에서 실행, 확인·수정 화면, Word에 글자 넣기 옵션
- [x] 네모로 자르기(기본)와 세밀 조정, 영역 잡기 → 문제별 수정, 지운 자리에 글자 넣기
- [x] 올리자마자 자동 정리: 처음 여는 사진은 글줄 바로 세우기, 손글씨 지우기, 문제 찾기까지 해 둔 모습으로 열리고, 단계마다 실행 취소로 되돌릴 수 있음

## 글자 인식
- Tesseract(WebAssembly)와 한국어·영어 데이터를 `index.html`에 넣어 두고, 기능을 쓸 때만 풀어서 Worker에 올립니다. 화면을 나가면 내립니다.
- 실행 중에 아무것도 내려받지 않습니다. CSP는 `connect-src 'none'` 그대로이고, WebAssembly 실행을 위한 `'wasm-unsafe-eval'`만 더했습니다.
- 한국어+영어, 한국어만으로 두 번 읽어 줄 단위로 합치고, 신뢰도가 낮은 줄(그림·낙서)은 버립니다.
- 측정(데스크톱 Chromium): `index.html` 8.84MB, 엔진 준비 약 0.2초, 문제당 0.4~1초, 합성 문제의 글자 오류율 5.7%. 수식·분수·그림 속 글자는 잘 틀립니다.

## 백업 파일 형식 (버전 1)
- `manifest.json`: `app`, `format`, 만든 날짜, 폴더·사진·문제 레코드(보정값, 지우개 기록, 넣은 글자, 박스, 순서 포함)
- `blobs/p<사진 id>`: 원본 사진, `blobs/c<문제 id>`: 문제 깨끗본, `blobs/o<문제 id>`: 문제 원본
- 불러올 때 모든 id를 새로 만들고, 값은 정해진 타입·범위만 받아들입니다. 모든 이미지를 먼저 쓴 뒤 레코드를 한 번에 쓰므로 실패하면 기존 상태 그대로입니다.

## 글꼴
Pretendard (SIL Open Font License 1.1). 라이선스 전문은 `src/font/OFL-LICENSE.txt`에 있습니다.
