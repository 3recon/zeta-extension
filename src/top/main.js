// 바깥 페이지(zeta-ai.io) 진입점: 채팅방 감시 → 패널 표시 → 채팅 iframe과 연결.
(() => {
  if (window !== window.top) return;
  const { MSG, panel, room } = ZST;

  const RETRY_MS = 3000;
  const RETRY_MAX = 10;
  let retryTimer = null;
  let retries = 0;
  let seq = 0; // 방이 바뀌면 이전 연결 시도의 결과는 버린다

  const scheduleRetry = () => {
    clearTimeout(retryTimer);
    if (retries >= RETRY_MAX) return;
    retries++;
    retryTimer = setTimeout(() => connect(), RETRY_MS);
  };

  async function connect() {
    const roomId = room.id;
    if (!roomId) return;
    const mySeq = ++seq;
    panel.setStatus('connecting');
    try {
      const ctx = await ZST.toFrame(MSG.ROOM_CONTEXT, { roomId });
      if (mySeq !== seq) return;
      if (!ctx || !ctx.ok) { scheduleRetry(); return; }
      const pong = await ZST.toFrame(MSG.PING);
      if (mySeq !== seq) return;
      if (pong && pong.ok && pong.payload.roomId === roomId) {
        clearTimeout(retryTimer);
        retries = 0;
        panel.setStatus('connected', `메시지 ${pong.payload.messageCount}개 · 입력창 ${pong.payload.inputFound ? '찾음' : '못 찾음'}`);
        ZST.log('채팅 iframe 연결됨', pong.payload);
      } else {
        scheduleRetry();
      }
    } catch (e) {
      // 확장을 다시 로드하면 이 스크립트의 연결이 끊긴다
      clearTimeout(retryTimer);
      panel.setStatus('error', '확장이 다시 로드됐어요. 페이지를 새로고침해 주세요.');
    }
  }

  chrome.runtime.onMessage.addListener((msg) => {
    if (msg && msg.type === MSG.FRAME_CONNECTED) { retries = 0; connect(); }
    return false;
  });

  room.onChange((id) => {
    panel.setRoom(id);
    retries = 0;
    if (id) connect();
    else clearTimeout(retryTimer);
  });

  document.documentElement.dataset.zstVersion = ZST.version; // 자동화 검증용
  panel.mount();
  room.start();
})();
