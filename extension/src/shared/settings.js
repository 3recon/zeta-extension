// 사용자 설정 (D24). chrome.storage.local 의 zst:settings 에만 저장한다. API 키는 코드에 넣지 않는다.
ZST.settings = (() => {
  const KEY = 'zst:settings';
  const MODELS = Object.freeze([
    { id: 'claude-opus-5-5', label: 'Claude Opus 5.5 (기본, 가장 정확)' },
    { id: 'claude-sonnet-5-5', label: 'Claude Sonnet 5.5 (빠름)' },
    { id: 'claude-haiku-5-5', label: 'Claude Haiku 5.5 (가장 빠르고 저렴)' },
  ]);
  const DEFAULTS = Object.freeze({ mode: 'demo', apiKey: '', model: MODELS[0].id, consent: false, consentAt: null, recallStyle: 'mix' });

  async function get() {
    const v = await chrome.storage.local.get(KEY);
    return { ...DEFAULTS, ...(v[KEY] || {}) };
  }

  async function set(patch) {
    const next = { ...(await get()), ...patch };
    await chrome.storage.local.set({ [KEY]: next });
    return next;
  }

  return { KEY, MODELS, DEFAULTS, get, set };
})();
