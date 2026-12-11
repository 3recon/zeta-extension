// 확장 내부 메시지 규약. 모든 메시지는 서비스 워커를 거친다(postMessage는 쓰지 않는다).
//   { route: 'frame' | 'top', type, payload }
// frame/hello 만 route 없이 iframe → 서비스 워커로 간다.
ZST.MSG = Object.freeze({
  FRAME_HELLO: 'frame/hello', // iframe → SW: 채팅 iframe이 준비됨
  FRAME_CONNECTED: 'frame/connected', // SW → 바깥: 새 채팅 iframe이 등록됨
  ROOM_CONTEXT: 'room/context', // 바깥 → iframe: 현재 채팅방 ID
  PING: 'ping', // 바깥 → iframe: 연결 확인
  MESSAGE_DONE: 'message/done', // iframe → 바깥: AI 답변 생성 완료 (FR-01)
});

ZST.toFrame = (type, payload) => chrome.runtime.sendMessage({ route: 'frame', type, payload });
ZST.toTop = (type, payload) => chrome.runtime.sendMessage({ route: 'top', type, payload });
