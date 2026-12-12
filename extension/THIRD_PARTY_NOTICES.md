# 제3자 구성 요소 고지

이 확장 프로그램에는 아래 오픈소스 구성 요소와, 이를 이용해 학습한 모델이 들어 있습니다. 각 라이선스 원문의 조건에 따라 고지합니다.

## onnxruntime-web 1.31.1 — MIT License
`vendor/ort/` (ort.wasm.min.js, ort-wasm-simd-threaded.mjs, ort-wasm-simd-threaded.wasm)

Copyright (c) Microsoft Corporation

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

## 감정 분류 모델 `models/emotion/`
이 확장을 위해 미세조정한 모델입니다. 원래 구성 요소와 라이선스는 다음과 같습니다.

- **기반 모델**: KoELECTRA-Small-v3 (`monologg/koelectra-small-v3-discriminator`), Copyright Jangwon Park, Apache License 2.0. 미세조정(분류 층 추가, 학습, int8 양자화)으로 변경했습니다. 사전 파일 `vocab.txt`는 원본 그대로입니다. 라이선스 원문: https://www.apache.org/licenses/LICENSE-2.0
- **학습 데이터 1**: KOTE (Korean Online That-gul Emotions), Copyright (c) 2022 Jeon Duyoung, MIT License. 원문은 `models/emotion/LICENSE-KOTE.txt`에 있습니다. 44개 감정 라벨을 플루치크 8종으로 묶어 썼습니다.
- **학습 데이터 2**: `Qwen/Qwen3-4B-Instruct-2507`(Apache License 2.0)로 생성한 한국어 서술체 문장. 생성 방법은 `training/synth_colab.py`에 있습니다.

학습·평가 과정은 저장소의 `training/` 폴더와 `docs/decisions/`의 판단 기록에 있습니다.
