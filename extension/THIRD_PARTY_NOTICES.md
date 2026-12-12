# 제3자 구성 요소 고지

이 확장 프로그램에는 아래 오픈소스 구성 요소가 들어 있습니다. 각 라이선스 원문의 조건에 따라 고지합니다.

## onnxruntime-web 1.31.1 — MIT License
`vendor/ort/` (ort.wasm.min.js, ort-wasm-simd-threaded.mjs, ort-wasm-simd-threaded.wasm)

Copyright (c) Microsoft Corporation

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

## 감정 분류 모델 (들어 있지 않음)
온디바이스 감정 추정(FR-21)은 정확도 기준에 못 미쳐 보류했습니다(판단 기록 D37, D38). 그래서 모델 파일(`models/emotion/`)은 이 확장에 넣지 않았습니다. 감정은 데모 모드에서는 내장 사전으로, Claude 모드에서는 추출과 같은 호출에서 받습니다.

위 onnxruntime-web은 모델을 다시 넣을 때 쓰는 실행기입니다. 모델 파일이 없으면 불러오지 않습니다.

모델을 직접 학습해 `models/emotion/`에 넣을 경우, 실험에 쓴 구성 요소의 라이선스는 다음과 같습니다.

- **기반 모델**: KoELECTRA-Small-v3 (`monologg/koelectra-small-v3-discriminator`), Copyright Jangwon Park, Apache License 2.0. https://www.apache.org/licenses/LICENSE-2.0
- **학습 데이터 1**: KOTE (Korean Online That-gul Emotions), Copyright (c) 2022 Jeon Duyoung, MIT License. 44개 감정 라벨을 플루치크 8종으로 묶어 썼습니다.
- **학습 데이터 2**: `Qwen/Qwen3-4B-Instruct-2507`(Apache License 2.0)로 생성한 한국어 서술체 문장. 생성 방법은 `training/synth_colab.py`에 있습니다.

학습·평가 과정은 저장소의 `training/` 폴더와 `docs/decisions/`의 판단 기록에 있습니다.
