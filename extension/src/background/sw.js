// 서비스 워커: 같은 탭의 바깥 페이지(frameId 0)와 채팅 iframe 사이 메시지를 중계한다.
// content script끼리는 직접 메시지를 주고받을 수 없어서 여기서 frameId를 지정해 넘긴다.
importScripts(
  '/src/shared/ns.js', '/src/shared/util.js', '/src/shared/protocol.js', '/src/shared/emotions.js',
  '/src/shared/settings.js', '/src/shared/llm.js', '/src/shared/gemini.js', '/src/demo/lexicon.js', '/src/background/demo.js', '/src/background/extract.js',
  '/src/background/emotion-model.js',
);

const frameKey = (tabId) => `chatFrame:${tabId}`;

async function relayToFrame(tabId, msg) {
  const stored = await chrome.storage.session.get(frameKey(tabId));
  const frameId = stored[frameKey(tabId)];
  if (frameId == null) return { ok: false, error: 'no-frame' };
  try {
    const r = await chrome.tabs.sendMessage(tabId, msg, { frameId });
    return r ?? { ok: false, error: 'no-response' };
  } catch (e) {
    // 방을 옮겨 iframe이 사라졌으면 여기로 온다. 새 iframe의 hello를 기다린다.
    return { ok: false, error: 'frame-gone' };
  }
}

async function relayToTop(tabId, msg) {
  try {
    const r = await chrome.tabs.sendMessage(tabId, msg, { frameId: 0 });
    return r ?? { ok: true };
  } catch (e) {
    return { ok: false, error: 'top-not-ready' };
  }
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || !msg.type) return false;

  // FR-02·FR-14: 추출 (API 키는 서비스 워커 밖으로 나가지 않는다)
  if (msg.type === ZST.MSG.EXTRACT_RUN) {
    ZST.extractCore.run(msg.payload).then(
      (r) => sendResponse({ ok: true, ...r }),
      (e) => sendResponse({ ok: false, code: e.code || 'unknown', error: e.message || String(e) }),
    );
    return true;
  }
  if (msg.type === ZST.MSG.EXTRACT_MANUAL) {
    ZST.extractCore.runManual(msg.payload).then(
      (r) => sendResponse({ ok: true, ...r }),
      (e) => sendResponse({ ok: false, code: e.code || 'unknown', error: e.message || String(e) }),
    );
    return true;
  }
  if (msg.type === ZST.MSG.SETTINGS_MODE) {
    ZST.settings.get().then((s) => sendResponse({ ok: true, mode: s.mode, recallStyle: s.recallStyle }), () => sendResponse({ ok: false }));
    return true;
  }
  if (msg.type === ZST.MSG.OPEN_OPTIONS) {
    chrome.runtime.openOptionsPage().then(() => sendResponse({ ok: true }), () => sendResponse({ ok: false }));
    return true;
  }

  const tabId = sender.tab && sender.tab.id;
  if (tabId == null) return false;

  if (msg.type === ZST.MSG.FRAME_HELLO) {
    chrome.storage.session
      .set({ [frameKey(tabId)]: sender.frameId })
      .then(() => relayToTop(tabId, { type: ZST.MSG.FRAME_CONNECTED, payload: { frameId: sender.frameId } }))
      .then(() => sendResponse({ ok: true }));
    // 채팅방에 들어오면 감정 모델을 미리 띄워 첫 답변에서 로딩 시간이 생기지 않게 한다
    ZST.settings.get().then((s) => { if (!ZST.settings.llmOf(s)) ZST.emotionModel.warm(); });
    return true;
  }

  if (msg.route === 'frame') {
    relayToFrame(tabId, msg).then(sendResponse);
    return true;
  }

  if (msg.route === 'top') {
    relayToTop(tabId, msg).then(sendResponse);
    return true;
  }

  return false;
});

chrome.tabs.onRemoved.addListener((tabId) => {
  chrome.storage.session.remove(frameKey(tabId));
});
