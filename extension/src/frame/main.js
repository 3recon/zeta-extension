// 채팅 iframe(frame.pingpong.ai/v2/index.html) 쪽 진입점.
// M1: 바깥 페이지와 연결. M2: AI 답변 완료 감지(FR-01) → 바깥 페이지로 전달(저장은 바깥, FR-07). M4: 고른 글 기억하기(FR-04).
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
      case MSG.MEMORY_SYNC:
        if (ZST.marks && (!msg.payload.roomId || msg.payload.roomId === state.roomId)) ZST.marks.setNodes(msg.payload.nodes);
        sendResponse({ ok: true, supported: !!(ZST.marks && ZST.marks.supported), marks: ZST.marks ? ZST.marks.stats.marks : 0 });
        return false;
      case MSG.RECALL_INSERT:
        sendResponse(ZST.marks ? ZST.marks.insert(msg.payload.text) : { ok: false, error: 'no-marks' });
        return false;
      case MSG.SOURCE_GO:
        if (!ZST.source) { sendResponse({ ok: false, reason: 'no-source' }); return false; }
        ZST.source.go(msg.payload).then(sendResponse, () => sendResponse({ ok: false, reason: 'error' }));
        return true;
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

  // 연결 신호를 먼저 보낸다: 감지기에 문제가 있어도 패널 연결은 유지된다
  chrome.runtime.sendMessage({ type: MSG.FRAME_HELLO }).catch(() => {});
  ZST.frame = state;

  // FR-24·FR-06: 밑줄·툴팁·회상 넣기
  if (ZST.marks) {
    ZST.marks.start({
      onHover: (id) => ZST.toTop(MSG.MEMORY_HOVER, { id }).catch(() => {}),
      onRecall: (id, ok) => ZST.toTop(MSG.RECALL_USED, { id, ok, from: 'tooltip' }).catch(() => {}),
      onSource: ZST.source ? (id) => ZST.toTop(MSG.SOURCE_REQUEST, { id }).catch(() => {}) : null,
    });
  }
  if (ZST.source) ZST.source.start(); // FR-10

  // FR-04: 고른 글을 바깥 패널의 확인 카드로 보낸다
  if (ZST.selectAdd) ZST.selectAdd.start((payload) => ZST.toTop(MSG.SELECTION_ADD, payload).catch(() => {}));

  if (!ZST.detector) {
    // 확장을 다시 로드하지 않고 껐다 켜면 옛 manifest의 파일 목록으로 새 파일이 섞여 들어올 수 있다
    ZST.warn('감지기가 로드되지 않았어요. chrome://extensions에서 확장을 새로고침해 주세요.');
    return;
  }
  ZST.detector.start((payload) => {
    state.detected++;
    ZST.log('AI 답변 완료', { key: payload.ai.key, len: payload.ai.text.length, regenerated: payload.regenerated });
    sendDone({ ...payload, roomId: state.roomId });
  });
})();
