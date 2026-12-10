// 공용 네임스페이스. content script 파일들은 같은 격리 월드에서 순서대로 실행되며 이 전역 하나를 함께 쓴다.
(() => {
  if (globalThis.ZST) return;
  const tag = ['%c[ZST]', 'color:#7c67ff;font-weight:600'];
  globalThis.ZST = {
    version: chrome.runtime.getManifest().version,
    log: (...a) => console.log(...tag, ...a),
    warn: (...a) => console.warn('[ZST]', ...a),
  };
})();
