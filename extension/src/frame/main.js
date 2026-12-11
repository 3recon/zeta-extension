// 채팅 iframe(frame.pingpong.ai/v2/index.html) 쪽 진입점.
// M1: 바깥 페이지와 연결. M2: AI 답변 완료 감지(FR-01) → 바깥 페이지로 전달(저장은 바깥, FR-07).
(() => {
  const { SEL, MSG } = ZST;

  if (window === window.top) return;
  if (location.pathname !== SEL.frame.chatPath) return; // warm.html 등 숨은 iframe 제외
  const parentOrigin = (location.ancestorOrigins && location.ancestorOrigins[0]) || '';
  let parentHost = '';
  try { parentHost = new URL(parentOrigin).hostname; } catch { /* noop */ }
  if (!SEL.hosts.top.test(parentHost)) return; // 제타 밖에 박힌 핑퐁 iframe 제외

  const state = { roomId: null, detected: 0 };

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
            messageCount: ZST.msgs.all().length,
            detected: state.detected,
          },
        });
        return false;
      default:
        return false;
    }
  });

  // 바깥 페이지가 아직 준비되지 않았을 수 있어 몇 번 다시 보낸다
  const sendDone = async (payload, attempt = 0) => {
    try {
      const r = await ZST.toTop(MSG.MESSAGE_DONE, payload);
      if (r && r.ok) return;
    } catch { /* 확장 재로드 등 */ }
    if (attempt < 5) setTimeout(() => sendDone(payload, attempt + 1), 1000 * (attempt + 1));
  };

  ZST.detector.start((payload) => {
    state.detected++;
    ZST.log('AI 답변 완료', { key: payload.ai.key, len: payload.ai.text.length, regenerated: payload.regenerated });
    sendDone({ ...payload, roomId: state.roomId });
  });

  chrome.runtime.sendMessage({ type: MSG.FRAME_HELLO }).catch(() => {});
  ZST.frame = state;
})();
