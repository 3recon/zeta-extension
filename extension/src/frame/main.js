// 채팅 iframe(frame.pingpong.ai/v2/index.html) 쪽 진입점.
// M1: 바깥 페이지와 연결만 한다. 메시지 감지(FR-01)와 입력(FR-06)은 이후 마일스톤에서 붙인다.
(() => {
  const { SEL, MSG } = ZST;

  if (window === window.top) return;
  if (location.pathname !== SEL.frame.chatPath) return; // warm.html 등 숨은 iframe 제외
  const parentOrigin = (location.ancestorOrigins && location.ancestorOrigins[0]) || '';
  let parentHost = '';
  try { parentHost = new URL(parentOrigin).hostname; } catch { /* noop */ }
  if (!SEL.hosts.top.test(parentHost)) return; // 제타 밖에 박힌 핑퐁 iframe 제외

  const state = { roomId: null };

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (!msg) return false;
    switch (msg.type) {
      case MSG.ROOM_CONTEXT:
        if (state.roomId !== msg.payload.roomId) ZST.log('채팅방 연결', msg.payload.roomId.slice(0, 8));
        state.roomId = msg.payload.roomId;
        sendResponse({ ok: true });
        return false;
      case MSG.PING:
        sendResponse({
          ok: true,
          payload: {
            roomId: state.roomId,
            inputFound: !!document.querySelector(SEL.frame.input),
            messageCount: document.querySelectorAll(SEL.frame.message).length,
          },
        });
        return false;
      default:
        return false;
    }
  });

  chrome.runtime.sendMessage({ type: MSG.FRAME_HELLO }).catch(() => {});
  ZST.frame = state;
})();
