---
name: zst-e2e
description: 제타 스토리 타임라인 확장의 전 기능 E2E 테스트를 돌리고 결과를 보고한다. 확장을 넣은 별도 Chromium과 모의 제타·핑퐁 페이지를 쓰므로 사용자 크롬·제타 계정을 건드리지 않는다. "테스트 돌려", "전 기능 테스트", "동작 확인", 마일스톤 완료 확인, 커밋 전 회귀 확인에 쓴다. 새 기능(FR)을 만들면 이 스킬의 규칙대로 테스트 케이스도 추가한다.
---

# 제타 스토리 타임라인 E2E 테스트

## 무엇을 하나

- `extension/` 폴더를 `--load-extension`으로 넣은 Playwright Chromium(임시 프로필)을 띄운다.
- `zeta-ai.io`, `frame.pingpong.ai`, `example.com` 요청을 `tests/e2e/fixtures/`의 모의 페이지로 가로채고, 나머지 네트워크는 전부 막는다. 확장 자체 파일(`chrome-extension://`)은 통과시킨다.
- Claude API(`api.anthropic.com`)는 서비스 워커 요청까지 가로챈다(`PW_EXPERIMENTAL_SERVICE_WORKER_NETWORK_EVENTS=1`, run.mjs가 설정). 케이스에서 `apiMock.handler`로 응답을 정하고 `apiMock.calls`로 요청을 검사한다. 핸들러가 없으면 막는다. 실제 API는 부르지 않는다.
- 테스트마다 확장 저장소와 모의 대화 기록을 비운다(`resetState`). 설정이 필요하면 `setSettings(ctx, {...})`.
- `tests/e2e/specs/*.mjs`의 케이스를 파일 이름 순서대로 돌린다. 결과는 `tests/e2e/artifacts/`(`report.md`, 스크린샷, 실패 화면)에 남긴다.

## 실행

```bash
# 처음 한 번 (브라우저는 프로젝트 node_modules 안에 설치: %LOCALAPPDATA% 설치본은 이 환경에서 실행이 막힘)
npm install
PLAYWRIGHT_BROWSERS_PATH=0 npx playwright install chromium

# 전체
npm run test:e2e
# 일부
node tests/e2e/run.mjs M1-03 M1-06
# 창을 띄워서 보기
HEADED=1 node tests/e2e/run.mjs
```

종료 코드가 0이 아니면 실패가 있다. 실패한 케이스는 `artifacts/FAIL-<ID>.png`와 콘솔의 상세 JSON을 먼저 본다.

## 보고 방식

1. `artifacts/report.md`의 표(ID · 근거 FR · 결과 · 메모)를 그대로 요약한다. PASS/FAIL/SKIP 수를 먼저 말한다.
2. FAIL은 원인을 찾아 고친 뒤 다시 돌린다. 테스트를 고쳐서 통과시키는 것은 테스트가 틀렸을 때만 한다. 그럴 때는 그 이유를 보고에 적는다.
3. 주요 화면 스크린샷(`m1-02-room-panels.png` 등)은 사용자에게 보여 준다.
4. 모의 페이지 기준이라는 한계를 적는다. 실제 제타 DOM과 다를 수 있는 셀렉터(`extension/src/shared/selectors.js`의 "추정값")가 있으면 함께 말한다.

## 테스트 추가 규칙 (마일스톤마다)

- 마일스톤마다 `specs/m<N>-<이름>.mjs`를 하나 만든다. `export default [{ id, ref, name, run }]` 형식을 따른다.
  - `id`: `M<N>-<두 자리>` · `ref`: 요구사항 ID(FR-xx, US-xx) 또는 비기능 구분 · `name`: 사용자가 보는 동작으로 쓴다.
  - `run({ ctx, sw, page })`: 실패하면 `assert`로 던진다. 반환한 문자열은 메모에 남는다. `{ skip: '이유' }`를 반환하면 SKIP이 된다.
- `docs/requirement-v4.md`의 인수 조건을 케이스로 옮긴다. P0 FR마다 최소 1개, 시연 흐름(대화 → 자동 기록 → 퀘스트 발행 → 진행 → 클리어)은 하나로 이어지는 시나리오 1개를 둔다(마일스톤마다 그때까지 된 부분까지).
- 새 케이스를 넣었으면, 일부러 기능을 망가뜨려 그 케이스가 실제로 실패하는지 한 번 확인한다. 확인한 뒤 되돌린다.
- 모의 핑퐁 페이지에서 사용자 글을 `!`로 시작하면 그 글이 AI 답변이 된다(`|` 블록 구분, `화자:` 대사 블록). 장면별 케이스에 쓴다. 같은 본문은 같은 메시지로 저장되므로 매번 다르게 쓴다.
- 모의 페이지는 실측과 맞춘다. 근거는 `docs/m0-results.md`와 m0-probe 결과다. 실측이 바뀌면 fixture와 `selectors.js`를 함께 고친다.
- UI 케이스는 디자인 토큰(`extension/src/top/theme.js`)도 검사한다. 사용자에게 보이는 UI는 제타 디자인 시스템을 따라야 한다.
- 데모 모드(키 없음)로 P0 흐름이 끝까지 도는지는 항상 검사한다. LLM 케이스는 `apiMock`으로 요청 형식(헤더·모델·JSON 스키마)과 응답 처리(검사·오류·거절)를 본다.

## 실제 제타에서 보조 확인 (선택)

사용자가 자기 크롬에 `extension/`을 압축해제 로드해 둔 경우에만 한다.
- Claude in Chrome으로 채팅방을 연다. 바깥 페이지에서 `document.documentElement.dataset.zstStatus === 'connected'`와 `#zst-root` 패널을 확인한다.
- 실제 제타에서는 메시지를 보내지 않는다(사용자 계정 사용량). 입력창에 넣은 테스트 문장은 반드시 지운다.
- 로드돼 있지 않으면(`dataset.zstVersion` 없음) 이 단계는 건너뛰고 그렇다고 보고한다.
