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

    case 'reload':
      // 압축해제 확장을 디스크에서 다시 읽는다. 이후 페이지를 새로고침해야 새 content script가 들어간다.
      sendResponse({ ok: true });
      setTimeout(() => chrome.runtime.reload(), 200);
      return false;

    default:
      return false;
  }
});
