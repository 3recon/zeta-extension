// 바깥 페이지(zeta-ai.io) 진입점: 채팅방 감시 → 패널 표시 → 채팅 iframe과 연결 → 완료된 답변 저장.
(() => {
  if (window !== window.top) return;
  const { MSG, panel, room, store } = ZST;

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

  const describe = (p) => `메시지 ${p.messageCount}개 · 입력창 ${p.inputFound ? '찾음' : '못 찾음'} · 이번에 감지 ${p.detected || 0}개`;

  // 상태 칩 설명만 새로 고친다 (iframe 내용은 연결 뒤에 그려지므로)
  async function refreshStatus() {
    try {
      const pong = await ZST.toFrame(MSG.PING);
      if (pong && pong.ok && pong.payload.roomId === room.id) panel.setStatus('connected', describe(pong.payload));
    } catch { /* noop */ }
  }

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
        panel.setStatus('connected', describe(pong.payload));
        ZST.log('채팅 iframe 연결됨', pong.payload);
        setTimeout(refreshStatus, 2500);
      } else {
        scheduleRetry();
      }
    } catch (e) {
      // 확장을 다시 로드하면 이 스크립트의 연결이 끊긴다
      clearTimeout(retryTimer);
      panel.setStatus('error', '확장이 다시 로드됐어요. 페이지를 새로고침해 주세요.');
    }
  }

  // FR-02·FR-14: 저장한 답변 1개를 서비스 워커에서 추출한다. 채팅은 기다리지 않는다.
  async function extract(roomId, r) {
    const ai = r.ai;
    if (roomId === room.id) panel.setExtractState({ state: 'running' });
    let result;
    try {
      result = await chrome.runtime.sendMessage({
        type: MSG.EXTRACT_RUN,
        payload: { text: ai.text, segments: ai.segments || [], userText: r.userText, existingNames: r.existingNames },
      });
    } catch (e) {
      result = { ok: false, code: 'extension', error: '확장이 다시 로드됐어요. 페이지를 새로고침해 주세요.' };
    }
    result = result || { ok: false, code: 'no-response', error: '추출 응답이 없어요.' };
    const applied = await store.setExtraction(roomId, { aiId: ai.id, hash: ai.hash }, result);
    ZST.log('추출', { ok: result.ok, source: result.source, nodes: result.ok ? result.nodes.length : 0, error: result.error });
    if (roomId !== room.id) return;
    panel.setSuggestions(applied.nodes);
    panel.setExtractState(result.ok
      ? { state: 'done', source: result.source, count: result.nodes.length }
      : { state: 'error', error: result.error, code: result.code });
  }

  async function onMessageDone(payload) {
    const roomId = payload.roomId || room.id;
    if (!roomId) return { ok: false, error: 'no-room' };
    const r = await store.addExchange(roomId, payload);
    ZST.log('저장', { room: roomId.slice(0, 8), added: r.added, updated: r.updated, regenerated: payload.regenerated });
    if (roomId === room.id) panel.setSaved(r.aiCount);
    refreshStatus();
    if (r.ai) extract(roomId, r);
    return { ok: true, added: r.added, updated: r.updated, aiCount: r.aiCount };
  }

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (!msg) return false;
    if (msg.type === MSG.FRAME_CONNECTED) { retries = 0; connect(); return false; }
    if (msg.type === MSG.MESSAGE_DONE) {
      onMessageDone(msg.payload).then(sendResponse, (e) => sendResponse({ ok: false, error: String(e) }));
      return true;
    }
    return false;
  });

  room.onChange(async (id) => {
    panel.setRoom(id);
    retries = 0;
    if (!id) { clearTimeout(retryTimer); return; }
    connect();
    try {
      panel.setSaved(await store.aiCount(id));
      panel.setSuggestions(await store.suggestions(id));
      panel.setExtractState(null);
    } catch { /* noop */ }
  });

  panel.onOpenOptions(() => chrome.runtime.sendMessage({ type: MSG.OPEN_OPTIONS }).catch(() => {}));

  document.documentElement.dataset.zstVersion = ZST.version; // 자동화 검증용
  panel.mount();
  room.start();
})();
