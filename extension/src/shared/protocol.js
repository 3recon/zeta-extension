// 확장 내부 메시지 규약. 모든 메시지는 서비스 워커를 거친다(postMessage는 쓰지 않는다).
//   { route: 'frame' | 'top', type, payload }
// frame/hello, extract/run, extract/manual, settings/mode, options/open 은 route 없이 서비스 워커가 직접 처리한다.
ZST.MSG = Object.freeze({
  FRAME_HELLO: 'frame/hello', // iframe → SW: 채팅 iframe이 준비됨
  FRAME_CONNECTED: 'frame/connected', // SW → 바깥: 새 채팅 iframe이 등록됨
  ROOM_CONTEXT: 'room/context', // 바깥 → iframe: 현재 채팅방 ID
  PING: 'ping', // 바깥 → iframe: 연결 확인
  MESSAGE_DONE: 'message/done', // iframe → 바깥: AI 답변 생성 완료 (FR-01)
  EXTRACT_RUN: 'extract/run', // 바깥 → SW: 답변 1개 추출 (FR-02·FR-14)
  EXTRACT_MANUAL: 'extract/manual', // 바깥 → SW: 사용자가 고른 글로 기억 초안 만들기 (FR-04)
  SELECTION_ADD: 'selection/add', // iframe → 바깥: 채팅에서 고른 글을 기억하기 (FR-04)
  MEMORY_SYNC: 'memory/sync', // 바깥 → iframe: 확정 기억(밑줄·툴팁·회상 문장용, FR-24)
  MEMORY_HOVER: 'memory/hover', // iframe → 바깥: 밑줄에 커서가 올라감 → 패널 카드 강조 (US-04)
  RECALL_INSERT: 'recall/insert', // 바깥 → iframe: 회상 문장을 입력창 커서 위치에 넣기 (FR-06)
  RECALL_USED: 'recall/used', // iframe → 바깥: 툴팁에서 회상 넣기를 함 (FR-19 사용 기록)
  SOURCE_GO: 'source/go', // 바깥 → iframe: 원문 메시지로 이동 (FR-10)
  SOURCE_REQUEST: 'source/request', // iframe → 바깥: 툴팁의 '원문 보기' (바깥이 SOURCE_GO로 다시 보낸다)
  SETTINGS_MODE: 'settings/mode', // 바깥 → SW: 추출 방식·회상 문장 방식만 묻기 (API 키는 콘텐츠 스크립트로 넘기지 않는다)
  OPEN_OPTIONS: 'options/open', // 바깥 → SW: 옵션 화면 열기
});

// LLM으로 추출한 결과의 source 값(D82). 데모·온디바이스·수동과 구분한다.
ZST.LLM_SOURCES = Object.freeze(['claude', 'gemini']);
ZST.isLlmSource = (s) => ZST.LLM_SOURCES.includes(s);

ZST.toFrame = (type, payload) => chrome.runtime.sendMessage({ route: 'frame', type, payload });
ZST.toTop = (type, payload) => chrome.runtime.sendMessage({ route: 'top', type, payload });
