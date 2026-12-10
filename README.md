# 제타 스토리 타임라인

제타(zeta-ai.io) 대화에 나온 사물·장소·인물·사건을 감정 태그가 붙은 노드로 모으는 크롬 확장 프로그램입니다.
노드는 채팅 옆 타임라인에 시간순으로 쌓이고, 필요할 때 대화에 다시 넣어 AI가 잊은 맥락을 되살립니다.

> 현재 단계: **M1 뼈대** — 채팅방 화면 좌우에 빈 패널이 뜨고, 채팅 iframe과 연결됩니다.

## 설치 (3단계)

1. 이 폴더를 받습니다(zip이면 압축을 풉니다).
2. 크롬에서 `chrome://extensions`를 열고 오른쪽 위 **개발자 모드**를 켭니다.
3. **압축해제된 확장 프로그램 로드**를 누르고 이 저장소의 **`extension` 폴더**를 고릅니다.

이미 열어 둔 제타 탭이 있으면 새로고침합니다.

## 시연 순서

### M1 (현재)

1. [zeta-ai.io](https://zeta-ai.io)에 로그인하고 **대화** 탭에서 채팅방 하나를 엽니다.
2. 채팅 화면 왼쪽에 **타임라인**, 오른쪽에 **제안 노드** 패널이 뜹니다.
3. 왼쪽 패널 머리글의 상태가 **연결됨**(초록 점)으로 바뀌면 채팅 iframe과 통신이 된 것입니다. 상태 칩에 마우스를 올리면 감지한 메시지 수가 보입니다.
4. 목록으로 나가면 패널이 사라지고, 다른 채팅방에 들어가면 다시 **연결됨**이 됩니다. 아래 칸에 채팅방 ID 앞 8자리가 바뀌는 것을 볼 수 있습니다.
5. 창 폭을 줄여 채팅 열 옆 공간이 좁아지면 패널이 숨겨집니다.

전체 P0 흐름(감지 → 제안 → 확정 → 타임라인 → 재주입)은 이후 마일스톤에서 추가됩니다.

## 구조

```
extension/                   로드할 확장 폴더 (Manifest V3, 빌드 없음)
  manifest.json
  src/shared/                공용: 네임스페이스, 제타 셀렉터(한 파일), 메시지 규약
  src/background/sw.js       서비스 워커: 바깥 페이지 ↔ 채팅 iframe 메시지 중계
  src/top/                   zeta-ai.io: 채팅방 감시, 타임라인·제안 패널, 디자인 토큰
  src/frame/                 frame.pingpong.ai 채팅 iframe: 메시지 감지·입력 (M2~)
tests/e2e/                   자동 테스트 (모의 제타 페이지 + 확장을 넣은 Chromium)
docs/                        요구사항, M0 점검 결과, 판단 기록
tools/m0-probe/              개발용 점검 확장 (제출물 아님)
```

## 자동 테스트

사용자 크롬·제타 계정과 분리된 Chromium에 확장을 넣고, 제타·핑퐁 화면을 흉내 낸 모의 페이지로 전 기능을 검사합니다.

```bash
npm install
PLAYWRIGHT_BROWSERS_PATH=0 npx playwright install chromium   # 처음 한 번
npm run test:e2e                                             # 결과: tests/e2e/artifacts/report.md
```

- 채팅 UI는 다른 도메인(`frame.pingpong.ai`)의 iframe 안에 있어서, content script를 바깥과 iframe에 하나씩 두고 서비스 워커가 메시지를 중계합니다. 페이지 스크립트가 엿볼 수 있는 `postMessage`는 쓰지 않습니다.
- 패널 UI는 제타 화면에서 측정한 디자인 토큰(`src/top/theme.js`)만 씁니다.
- 설계 판단은 `docs/decisions/`에 시간순으로 남깁니다.
