// 서비스 워커: 바깥 페이지(top.js)의 명령을 같은 탭의 채팅 iframe(frame.js)으로 중계한다.
// frameId 없이 탭 전체로 보내면, 명령 리스너는 채팅 iframe에만 있으므로 그쪽이 응답한다.

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  const tabId = sender.tab && sender.tab.id;
  switch (msg && msg.kind) {
    case 'frame-ready':
      chrome.storage.session.set({ [`frame:${tabId}`]: { frameId: sender.frameId, at: new Date().toISOString() } });
      return false;

    case 'to-frame':
      chrome.tabs
        .sendMessage(tabId, { kind: 'cmd', cmd: msg.cmd, args: msg.args })
        .then((r) => sendResponse(r === undefined ? { error: 'no-response' } : r))
        .catch((e) => sendResponse({ error: `iframe 응답 없음: ${e.message || e}` }));
      return true;

    case 'status':
      chrome.storage.session.get(`frame:${tabId}`).then((v) =>
        sendResponse({ version: chrome.runtime.getManifest().version, lastFrameReady: v[`frame:${tabId}`] || null }),
      );
      return true;

    case 'reloadMain':
      // 본 확장(압축해제 로드본)을 껐다 켜서 디스크의 최신 코드를 다시 읽게 한다. 이후 페이지 새로고침 필요.
      chrome.management.getAll().then(async (list) => {
        const main = list.find((x) => x.installType === 'development' && x.id !== chrome.runtime.id && /스토리 타임라인/.test(x.name));
        if (!main) { sendResponse({ error: '본 확장(제타 스토리 타임라인)을 찾지 못함' }); return; }
        await chrome.management.setEnabled(main.id, false);
        await chrome.management.setEnabled(main.id, true);
        sendResponse({ ok: true, id: main.id, version: main.version });
      }).catch((e) => sendResponse({ error: String(e.message || e) }));
      return true;

    case 'listExt':
      // 압축해제 로드된 확장의 이름·버전·사용 여부 (어느 사본이 로드됐는지 확인용)
      chrome.management.getAll().then((list) => sendResponse({
        ok: true,
        list: list.filter((x) => x.installType === 'development').map((x) => ({ name: x.name, version: x.version, enabled: x.enabled, self: x.id === chrome.runtime.id })),
      })).catch((e) => sendResponse({ error: String(e.message || e) }));
      return true;

    case 'reload':
      // 압축해제 확장을 디스크에서 다시 읽는다. 이후 페이지를 새로고침해야 새 content script가 들어간다.
      sendResponse({ ok: true });
      setTimeout(() => chrome.runtime.reload(), 200);
      return false;

    default:
      return false;
  }
});
