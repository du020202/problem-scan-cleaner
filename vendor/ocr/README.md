# 글자 인식(OCR) 구성 요소

앱이 실행 중에 내려받지 않도록 `build.py`가 `index.html` 안에 넣습니다.

| 파일 | 출처 | 라이선스 |
| --- | --- | --- |
| `tesseract-core-simd-lstm.{js,wasm}`, `tesseract-core-lstm.{js,wasm}` | npm `tesseract.js-core` 6.1.2 (Tesseract OCR을 WebAssembly로 빌드한 것) | Apache-2.0 (`LICENSE-tesseract.js-core.txt`) |
| `kor.traineddata.gz`, `eng.traineddata.gz` | npm `@tesseract.js-data/kor`, `@tesseract.js-data/eng` 의 `4.0.0_best_int` (Tesseract 언어 데이터) | Apache-2.0 |

`simd` 판은 SIMD를 지원하는 브라우저에서, 다른 판은 그 밖의 브라우저에서 씁니다.
