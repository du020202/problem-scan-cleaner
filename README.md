# 문제 스캔 클리너

시험지·문제집 사진을 브라우저 안에서만 보정하고, 문제별 컷으로 잘라 폴더에 모으는 단일 HTML 앱입니다. 사진은 외부 서버로 전송되지 않습니다.

배포 파일은 `index.html` 하나입니다. 직접 고치지 말고 `src/`를 고친 뒤 다시 빌드하세요.

```bash
pip install fonttools brotli
python3 build.py
```

## 구조
- `src/engine.js`: 모서리 감지, 원근 보정, 정리 필터 (DOM을 쓰지 않아 Worker에서 실행)
- `src/store.js`: IndexedDB 저장소
- `src/app.js`, `src/app.css`, `src/index.tmpl.html`: 화면
- `tests/`: 합성 시험지로 하는 검사 (Playwright 필요)

## 테스트
```bash
node tests/engine.test.js
node tests/fixtures.js /tmp/fx
mkdir -p /tmp/shots
node tests/app.test.js /tmp/fx /tmp/shots flow   # flow | persist | blocked | wide | m2 | m3
```

## 진행 상황
- [x] M1: 폴더, 업로드·촬영, 보정, 지우개, 수동 박스, PNG 저장
- [x] M2: 자동 문제 박스, 손글씨 골라 지우기, 글줄 방향 회전 제안, 컷 선택·이동, ZIP
- [x] M3: A4 자동 배치(1열·2열, 풀이 여백, 원본 포함), 인쇄, PDF 저장
- [ ] M4: 다듬기, 스토어 요건

## 글꼴
Pretendard (SIL Open Font License 1.1). 라이선스 전문은 `src/font/OFL-LICENSE.txt`에 있습니다.
