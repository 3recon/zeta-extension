# M0 환경 확인 결과

2026-12-11 · Claude in Chrome으로 사용자 크롬(로그인 상태)에서 직접 점검. 창 크기 893×932.

## 확인됨

| 항목 | 결과 | 설계 영향 |
| --- | --- | --- |
| 채팅방 URL | `https://zeta-ai.io/ko/rooms/<uuid>` | 채팅방 키(FR-07)는 바깥 페이지 URL의 UUID로 잡는다 |
| 채팅 iframe | `https://frame.pingpong.ai/v2/index.html`, 쿼리 없음, `sandbox="allow-scripts allow-same-origin"` | **iframe 주소에 채팅방 ID가 없다** → iframe 쪽은 방 ID를 바깥 스크립트에게서 받아야 한다 |
| 다른 pingpong iframe | `frame.pingpong.ai/v2/warm.html` (크기 0, 숨김) | `all_frames` 스크립트가 여기에도 들어간다 → 경로가 `/v2/index.html`일 때만 동작하게 막는다 |
| iframe 단독 열기 | 본문 85바이트, 스크립트 없음 | 내용은 부모가 채워 넣는 구조. iframe만 따로 띄워 개발할 수 없다 |
| 레이아웃 | iframe 폭 **480px 고정**, 가운데 정렬, 높이 = 창 높이. 893px 창에서 좌 207px / 우 206px 빈 공간. 헤더(뒤로가기·제목·메뉴)는 바깥 페이지 DOM | 좌우 패널은 iframe 바깥 빈 공간에 둔다. 빈 공간 = (창 폭 − 480) / 2 |
| 바깥 페이지 내비게이션 | SPA. 목록으로 나가면 iframe이 DOM에서 제거되고, 방에 들어가면 **새 iframe 요소**가 생긴다 | 바깥 스크립트는 URL 변화를 감시하고, iframe 스크립트는 방에 들어갈 때마다 새로 시작한다 → 연결 핸드셰이크를 매번 다시 한다 |
| 비주얼노벨 방 | `/ko/vn/rooms/<uuid>` (zeta-labs 경유) | 범위 밖. 바깥 스크립트는 `/rooms/<uuid>` 경로에서만 패널을 띄운다 |
| 바깥 → iframe 입력창 드래그·드롭 | **동작함.** 바깥 페이지의 `draggable` 요소에서 `text/plain`을 실어 입력창에 놓으니 글이 들어갔고 전송 버튼이 활성 상태로 바뀜(React가 값을 인식) | FR-06 드롭 방식 채택 가능. 다만 자동화 드래그라 `dragend`가 기록되지 않았고, 사용자 정의 MIME 타입이 iframe에서 읽히는지는 미확인 |
| 바깥에서 엿본 postMessage | 대기 중 0건 | 제타↔핑퐁 통신은 MessageChannel 등 다른 경로로 보임. 우리 통신은 확장 메시징으로 따로 만든다 |

## iframe 안 실측 (점검용 확장 `tools/m0-probe`, 2026-12-11)

본문은 읽지 않고 구조·길이·해시만 수집했다. 테스트 메시지 2건은 사용자 허락을 받고 조선시대 RPG 방에서 보냈다.

| 항목 | 결과 | 설계 영향 |
| --- | --- | --- |
| 메시지 요소 | `div.absolute.top-0.left-0[data-index][data-key]`, 스크롤 영역 `[role=log][aria-label="Chat messages"]`(column-reverse, scrollTop 0 = 맨 아래) | 셀렉터 확정 |
| 키 | 서버 `message-MESSAGE-<13자리>-<4자>`, 안내문 `first-guide`, 보낸 직후 `pending-user-message`(약 15초 뒤 서버 키), 새 답변 `local-reply-N` | 새로고침 뒤 서버 키 12/12 유지, `local-reply-*` 2/2 서버 키로 바뀜 → ID = 서버 키, 없으면 본문 해시 |
| `data-index` | 불러온 목록 기준. 긴 방에서 예전 페이지를 불러오자 최신 메시지가 31 → 71 | ID·턴 번호로 쓰지 않는다 |
| 가상 스크롤 | 72개 방에서 DOM에는 15~29개. 위로 가면 아래 메시지가 빠지고, 맨 위에서 예전 페이지를 더 불러옴 | 본문을 반드시 함께 저장 |
| 로딩 표시 | `message-loading` 없음. `animate-loading-dot-plate`는 완료 뒤에도 남음 | 요구사항 가정 수정 |
| 완료 신호 | 생성 중: 답변 안 버튼 0개 + 전송 버튼 `disabled`. 완료 순간: Report·Edit·Regenerate with a request·Regenerate answers 버튼 + 전송 버튼 활성 | FR-01 완료 판정 기준 |
| 화자 | AI = `.swiper`(보이는 답 `.swiper-slide-active`), 사용자 = `.ml-auto` 안 `.chat` | 다시 생성한 답은 슬라이드로 붙는다 |
| 입력 | `textarea[name="message"]`(maxlength 5000), 전송 `[data-testid="chat-send-button"]` | M5에서 사용 |

## 아직 확인 못 함

- 드롭 시 사용자 정의 MIME 타입 수신 여부, 네이티브 setter 삽입 (M5에서 확인)
