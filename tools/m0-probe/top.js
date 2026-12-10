// 바깥 페이지(zeta-ai.io) 격리 월드: 페이지(MAIN 월드)의 명령을 받아 서비스 워커로 넘기고 결과를 돌려준다.
(() => {
  document.documentElement.setAttribute('data-m0-probe', chrome.runtime.getManifest().version);

  window.addEventListener('message', async (e) => {
    if (e.source !== window || !e.data || e.data.__m0probe !== 'cmd') return;
    const { id, cmd, args, target } = e.data;
    let result;
    try {
      result = target === 'ext'
        ? await chrome.runtime.sendMessage({ kind: cmd, args })
        : await chrome.runtime.sendMessage({ kind: 'to-frame', cmd, args });
    } catch (err) {
      result = { error: `확장 연결 끊김(확장을 다시 읽었다면 페이지를 새로고침): ${err.message || err}` };
    }
    window.postMessage({ __m0probe: 'result', id, result }, '*');
  });
})();
