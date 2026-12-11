// 확장 내부 메시지 규약. 모든 메시지는 서비스 워커를 거친다(postMessage는 쓰지 않는다).
//   { route: 'frame' | 'top', type, payload }
// frame/hello, extract/run, options/open 은 route 없이 서비스 워커가 직접 처리한다.
ZST.MSG = Object.freeze({
  FRAME_HELLO: 'frame/hello', // iframe → SW: 채팅 iframe이 준비됨
  FRAME_CONNECTED: 'frame/connected', // SW → 바깥: 새 채팅 iframe이 등록됨
  ROOM_CONTEXT: 'room/context', // 바깥 → iframe: 현재 채팅방 ID
  PING: 'ping', // 바깥 → iframe: 연결 확인
  MESSAGE_DONE: 'message/done', // iframe → 바깥: AI 답변 생성 완료 (FR-01)
  EXTRACT_RUN: 'extract/run', // 바깥 → SW: 답변 1개 추출 (FR-02·FR-14)
  OPEN_OPTIONS: 'options/open', // 바깥 → SW: 옵션 화면 열기
});

ZST.toFrame = (type, payload) => chrome.runtime.sendMessage({ route: 'frame', type, payload });
ZST.toTop = (type, payload) => chrome.runtime.sendMessage({ route: 'top', type, payload });
