// 바깥 페이지(zeta-ai.io) 진입점: 채팅방 감시 → 패널 표시 → 채팅 iframe과 연결 → 완료된 답변 저장·추출 → 기억 패널.
(() => {
  if (window !== window.top) return;
  const { MSG, panel, room, store } = ZST;
  const usage = (k) => { if (ZST.usage) ZST.usage.bump(k); };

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

  // 패널을 그리고, 확정 기억을 채팅 iframe에도 보낸다(밑줄·툴팁·회상 문장, FR-24)
  let lastView = null;
  let syncKey = '';
  function show(view) {
    if (!view) return;
    lastView = view;
    panel.render(view);
    syncFrame(view);
  }
  function syncFrame(view = lastView, force = false) {
    const roomId = room.id;
    if (!roomId || !view) return;
    const st = view.settings || {};
    const marked = st.enabled !== false && st.underline !== false; // FR-12: 밑줄을 끈 방은 빈 목록을 보낸다
    const nodes = (marked ? [...view.events, ...view.items] : []).map((n) => ({
      id: n.id, kind: n.kind, name: n.name, aliases: n.aliases || [], summary: n.summary, turn: n.turn,
      place: ZST.recall.placeOf(n, view.events),
      journey: (n.appearances || []).map((a) => ({ emotion: a.emotion.emotion, turn: a.turn })),
      recall: panel.recallText(n),
    }));
    const key = JSON.stringify(nodes);
    if (!force && key === syncKey) return;
    syncKey = key;
    ZST.toFrame(MSG.MEMORY_SYNC, { roomId, nodes }).catch(() => { syncKey = ''; });
  }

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
        syncFrame(lastView, true); // iframe은 방에 들어갈 때마다 새로 시작한다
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

  // FR-02·FR-14·FR-08: 저장한 답변 1개를 서비스 워커에서 추출한다. 채팅은 기다리지 않는다.
  async function extract(roomId, r) {
    const ai = r.ai;
    if (roomId === room.id) panel.setExtractState({ state: 'running' });
    let result;
    try {
      result = await chrome.runtime.sendMessage({
        type: MSG.EXTRACT_RUN,
        payload: { text: ai.text, segments: ai.segments || [], userText: r.userText, memory: r.memory, place: r.place, quests: r.quests },
      });
    } catch (e) {
      result = { ok: false, code: 'extension', error: '확장이 다시 로드됐어요. 페이지를 새로고침해 주세요.' };
    }
    result = result || { ok: false, code: 'no-response', error: '추출 응답이 없어요.' };
    const applied = await store.setExtraction(roomId, { aiId: ai.id, hash: ai.hash }, result);
    ZST.log('추출', { ok: result.ok, source: result.source, nodes: result.ok ? result.nodes.map((n) => n.name) : [], merged: applied.merged, error: result.error });
    if (roomId !== room.id) return;
    show(applied.view);
    if (applied.merged && applied.merged.length) panel.pulse(applied.merged);
    if (applied.offered) panel.toast('쌓인 기억에서 새 퀘스트가 생겼어요.');
    else if (applied.cleared && applied.cleared.length) panel.toast('퀘스트의 조건이 모두 채워졌어요!');
    panel.setExtractState(result.ok
      ? { state: 'done', source: result.source, count: result.nodes.length, merged: (applied.merged || []).length }
      : { state: 'error', error: result.error, code: result.code });
  }

  async function onMessageDone(payload) {
    const roomId = payload.roomId || room.id;
    if (!roomId) return { ok: false, error: 'no-room' };
    const r = await store.addExchange(roomId, payload);
    if (r.skipped) return { ok: true, skipped: true, aiCount: r.aiCount }; // FR-12: 꺼진 방
    ZST.log('저장', { room: roomId.slice(0, 8), added: r.added, updated: r.updated, regenerated: payload.regenerated });
    if (roomId === room.id) show(r.view);
    refreshStatus();
    if (r.ai) extract(roomId, r);
    return { ok: true, added: r.added, updated: r.updated, aiCount: r.aiCount };
  }

  // FR-04: 채팅에서 고른 글 → 확인 카드. 초안은 서비스 워커가 채운다(데모: 사전, Claude: 고른 글로 1회 호출).
  async function onSelectionAdd(payload) {
    const roomId = room.id;
    if (!roomId || !payload || !payload.selection) return { ok: false };
    if (lastView && lastView.settings && !lastView.settings.enabled) return { ok: false, off: true };
    const m = payload.message || {};
    const ref = { id: m.id, hash: m.hash };
    panel.openDraft(payload.selection, ref);
    let r;
    try {
      const ctx = await store.context(roomId);
      r = await chrome.runtime.sendMessage({
        type: MSG.EXTRACT_MANUAL,
        payload: { selection: payload.selection, text: m.text || payload.selection, segments: m.segments || [], memory: ctx.memory, place: ctx.place },
      });
    } catch (e) {
      r = { ok: false, error: '확장이 다시 로드됐어요. 페이지를 새로고침해 주세요.' };
    }
    if (roomId !== room.id) return { ok: false };
    if (r && r.ok) panel.fillDraft(r.node);
    else panel.fillDraft(null, (r && r.error) || '응답이 없어요.');
    return { ok: true };
  }

  async function refreshMode() {
    try {
      const r = await chrome.runtime.sendMessage({ type: MSG.SETTINGS_MODE });
      panel.setDemo(!r || !r.ok || !ZST.isLlmSource(r.mode));
      panel.setRecallStyle(r && r.recallStyle);
      if (lastView) show(lastView);
    } catch { panel.setDemo(true); }
  }

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (!msg) return false;
    if (msg.type === MSG.FRAME_CONNECTED) { retries = 0; connect(); return false; }
    if (msg.type === MSG.MESSAGE_DONE) {
      onMessageDone(msg.payload).then(sendResponse, (e) => sendResponse({ ok: false, error: String(e) }));
      return true;
    }
    if (msg.type === MSG.MEMORY_HOVER) { panel.hover(msg.payload.id); usage('tooltip_open'); return false; }
    if (msg.type === MSG.SOURCE_REQUEST) { goSource(msg.payload.id); return false; }
    if (msg.type === MSG.RECALL_USED) {
      if (room.id && msg.payload.ok) { store.noteRecall(room.id, msg.payload.id).catch(() => {}); usage(`recall_${panel.recallStyle()}`); }
      if (!msg.payload.ok) panel.toast('입력창을 찾지 못했어요. 채팅 화면을 한 번 눌러 주세요.', 'error');
      return false;
    }
    if (msg.type === MSG.SELECTION_ADD) {
      onSelectionAdd(msg.payload).then(sendResponse, (e) => sendResponse({ ok: false, error: String(e) }));
      return true;
    }
    return false;
  });

  // 패널 동작 (FR-03 확정·넘기기, FR-04 저장, 시연용 이야기)
  const act = (fn) => async (...args) => {
    const roomId = room.id;
    if (!roomId) return;
    try {
      const out = await fn(roomId, ...args);
      if (roomId === room.id && out) show(out.view || out);
      return out;
    } catch (e) {
      ZST.warn('패널 동작 실패', e);
      return null;
    }
  };
  panel.on('onConfirm', async (id) => {
    await act(store.confirm)(id);
    panel.reveal(id);
  });
  panel.on('onDismiss', act(store.dismiss));
  panel.on('onSeed', act(store.seedDemo));
  panel.on('onDraftSave', async (node, ref) => {
    const out = await act(store.addManual)(node, ref);
    if (!out) return;
    panel.closeDraft();
    panel.reveal(out.id);
  });

  // FR-06: 카드의 '회상 넣기' → 입력창 커서 위치에 넣기
  panel.on('onRecall', async (id, text) => {
    const roomId = room.id;
    let r;
    try { r = await ZST.toFrame(MSG.RECALL_INSERT, { text }); } catch { r = null; }
    if (r && r.ok) {
      panel.toast('회상 문장을 입력창에 넣었어요. 이어서 지금의 행동을 써 보세요.');
      if (roomId) store.noteRecall(roomId, id).catch(() => {});
      usage(`recall_${panel.recallStyle()}`);
    } else {
      panel.toast('입력창을 찾지 못했어요. 채팅 화면을 한 번 눌러 주세요.', 'error');
    }
  });

  // FR-25~FR-28 퀘스트
  const insertText = async (text, ok) => {
    let r;
    try { r = await ZST.toFrame(MSG.RECALL_INSERT, { text }); } catch { r = null; }
    if (r && r.ok) { panel.toast(ok); return true; }
    panel.toast('입력창을 찾지 못했어요. 채팅 화면을 한 번 눌러 주세요.', 'error');
    return false;
  };
  const questAct = (fn, okText) => async (...args) => {
    const out = await act(fn)(...args);
    if (!out) return out;
    if (!out.ok && out.error) panel.toast(out.error, 'error');
    else if (out.ok && okText) panel.toast(okText);
    return out;
  };
  panel.on('onQuestAccept', questAct(store.acceptQuest, '퀘스트를 시작했어요. 별표를 누르면 맨 위에 고정돼요.'));
  panel.on('onQuestLater', questAct(store.laterQuest));
  panel.on('onQuestDecline', questAct(store.declineQuest));
  panel.on('onQuestAbandon', questAct(store.abandonQuest));
  panel.on('onQuestStar', questAct(store.starQuest));
  panel.on('onCondToggle', questAct(store.toggleCond));
  panel.on('onQuestText', async (id, kind) => {
    const text = panel.questText(id, kind);
    if (!text) return;
    const ok = await insertText(text, kind === 'start' ? '퀘스트 시작 문장을 넣었어요. 이어서 보내 보세요.' : '퀘스트 상황을 입력창에 넣었어요.');
    if (ok && kind === 'start') await act(store.markQuestStart)(id);
  });
  panel.on('onClearUndo', async (id) => {
    const out = await act(store.reopenQuest)(id);
    if (out && out.ok) panel.toast('퀘스트를 다시 진행 중으로 돌렸어요. 이야기가 이어지면 조건을 다시 살펴요.');
  });
  panel.on('onClearClose', async (id) => {
    const out = await act(store.finishQuest)(id);
    if (out && out.ok) panel.reveal(out.itemId || out.eventId);
  });

  // FR-10 원문 보기: 실제 메시지가 있으면 iframe에서 찾아 이동, 없거나 못 찾으면 저장된 원문 팝업
  let sourceBusy = false;
  async function goSource(nodeId) {
    const roomId = room.id;
    if (!roomId || sourceBusy) return;
    const info = await store.sourceOf(roomId, nodeId);
    if (!info) return;
    if (!info.target) { panel.openSource(info); usage('source_popup'); return; }
    sourceBusy = true;
    let r;
    try { r = await ZST.toFrame(MSG.SOURCE_GO, info.target); } catch { r = null; } finally { sourceBusy = false; }
    if (roomId !== room.id) return;
    if (r && r.ok) { panel.toast('원래 대화로 이동했어요. 아래 버튼으로 최신 대화로 돌아올 수 있어요.'); usage('source_found'); }
    else { panel.openSource({ ...info, reason: r && r.reason }); usage('source_popup'); }
  }
  panel.on('onSource', goSource);

  // FR-11 고치기·지우기
  panel.on('onEditSave', async (id, patch) => {
    const out = await act(store.editNode)(id, patch);
    if (!out) return;
    if (!out.ok) { panel.toast(out.error || '고치지 못했어요.', 'error'); return; }
    panel.closeDraft();
    panel.reveal(id);
    panel.toast('기억을 고쳤어요. 고친 칸은 자동으로 바뀌지 않아요.');
  });
  panel.on('onDelete', async (id) => {
    const out = await act(store.deleteNode)(id);
    if (!out || !out.ok) return;
    panel.closeDraft();
    panel.toast('기억을 지웠어요. 다시 제안하지 않아요.');
  });

  // FR-12 채팅방별 켜기·끄기
  panel.on('onRoomSetting', async (key, value) => {
    const out = await act(store.setRoomSetting)(key, value);
    if (out && out.ok && key === 'enabled') panel.toast(value ? '이 채팅방에서 다시 켰어요.' : '이 채팅방에서 껐어요. 대화를 저장하지 않아요.');
  });

  room.onChange(async (id) => {
    panel.setRoom(id);
    retries = 0;
    if (!id) { clearTimeout(retryTimer); return; }
    connect();
    try {
      lastView = null;
      syncKey = '';
      const v = await store.visit(id); // FR-29: 6시간 넘게 지나 다시 들어오면 지난 이야기
      if (id !== room.id) return;
      show(v.view);
      panel.setRecap(v.recap);
      panel.setExtractState(null);
    } catch { /* noop */ }
  });

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes['zst:settings']) refreshMode();
  });
  refreshMode();

  panel.onOpenOptions(() => chrome.runtime.sendMessage({ type: MSG.OPEN_OPTIONS }).catch(() => {}));

  document.documentElement.dataset.zstVersion = ZST.version; // 자동화 검증용
  panel.mount();
  room.start();
})();
