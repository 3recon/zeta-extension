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

## 확인 못 함 (iframe DOM 접근 필요)

Claude in Chrome의 JS 실행과 접근성 트리는 바깥 페이지에서만 동작하고, 다른 출처 iframe 안은 읽지 못한다.

- data-key가 새로고침 후 유지되는지
- 가상 스크롤(data-index 범위 변화)
- 로딩 표시(message-loading) 클래스와 새 메시지 감지 순서
- 네이티브 setter + input 이벤트 삽입
- 드롭 시 사용자 정의 MIME 타입 수신 여부

추가로 점검한 방(조선시대 RPG)은 메시지가 1개뿐이라 가상 스크롤을 볼 수 없다. 30턴 이상 쌓인 방이 필요하다.
