// 사용자 설정 (D24). chrome.storage.local 의 zst:settings 에만 저장한다. API 키는 코드에 넣지 않는다.
ZST.settings = (() => {
  const KEY = 'zst:settings';
  const MODELS = Object.freeze([
    { id: 'claude-opus-5-5', label: 'Claude Opus 5.5 (기본, 가장 정확)' },
    { id: 'claude-sonnet-5-5', label: 'Claude Sonnet 5.5 (빠름)' },
    { id: 'claude-haiku-5-5', label: 'Claude Haiku 5.5 (가장 빠르고 저렴)' },
  ]);
  // Gemini(D82): 이름이 바뀌어도 최신 모델을 가리키는 별칭을 기본으로 둔다. 연결 확인 뒤 이 키로 쓸 수 있는 모델로 다시 채운다.
  const GEMINI_MODELS = Object.freeze([
    { id: 'gemini-flash-latest', label: 'Gemini Flash 최신 (빠름)' },
    { id: 'gemini-flash-lite-latest', label: 'Gemini Flash-Lite 최신 (가장 빠르고 저렴)' },
  ]);
  // 제작자 서버(D109): 면접·체험용으로 제작자가 Vercel에 띄운 Gemini 중계 서버. 접속 코드는 레포에 넣지 않는다(지원서 등으로 전달).
  // 옵션 화면에 미리 채워지는 주소. 주소는 공개돼도 되고, 접속 코드 없이는 쓸 수 없다.
  const RELAY_URL = 'https://zeta-extension-relay.vercel.app';
  // 제작자 서버의 기본 모델(D114): Flash는 과부하가 잦고 답 없이 1분 가까이 기다리게 할 때가 있어 Flash-Lite를 먼저 쓴다. Flash는 대체 모델로 남는다.
  const RELAY_MODEL = 'gemini-flash-lite-latest';
  // apiKey·model은 Claude용(예전 설정과 호환), geminiKey·geminiModel은 Gemini용. 둘을 따로 둬서 방식을 바꿔도 키가 남는다.
  // consentFor: 대화 전송에 동의한 곳('claude' | 'gemini'). 예전 설정(값 없음)은 Claude 동의로 본다.
  // 설치하자마자 제작자 서버로 실제 대화를 기록한다(D111). 면접관이 아무 설정 없이 바로 쓰게 한다.
  const DEFAULTS = Object.freeze({
    mode: 'relay', apiKey: '', model: MODELS[0].id, geminiKey: '', geminiModel: GEMINI_MODELS[0].id,
    relayUrl: RELAY_URL, relayCode: '', relayModel: RELAY_MODEL,
    consent: false, consentAt: null, consentFor: null, recallStyle: 'mix',
  });
  const PROVIDERS = Object.freeze({
    claude: { name: 'Claude', company: 'Anthropic' },
    gemini: { name: 'Gemini', company: 'Google' },
    relay: { name: '제작자 서버', company: '제작자의 중계 서버(Vercel)를 거쳐 Google' },
  });

  // 지금 방식의 LLM 설정. 데모면 null
  const llmOf = (s) => {
    if (s.mode === 'claude') return { provider: 'claude', apiKey: s.apiKey, model: s.model };
    if (s.mode === 'gemini') return { provider: 'gemini', apiKey: s.geminiKey, model: s.geminiModel };
    // 제작자 서버는 Gemini를 대신 부르므로 같은 클라이언트·결과 형식을 쓴다. 동의는 따로 받는다(consentKey).
    if (s.mode === 'relay') return { provider: 'gemini', consentKey: 'relay', relay: { url: s.relayUrl || RELAY_URL, code: s.relayCode }, model: s.relayModel };
    return null;
  };
  // 제작자 서버는 동의 없이 바로 쓴다(D111). 내 키로 쓰는 Claude·Gemini는 지금처럼 동의를 받는다.
  const consentedTo = (s, provider) => provider === 'relay' || (!!s.consent && (s.consentFor || 'claude') === provider);

  async function get() {
    const v = await chrome.storage.local.get(KEY);
    return { ...DEFAULTS, ...(v[KEY] || {}) };
  }

  async function set(patch) {
    const next = { ...(await get()), ...patch };
    await chrome.storage.local.set({ [KEY]: next });
    return next;
  }

  return { KEY, MODELS, GEMINI_MODELS, RELAY_URL, RELAY_MODEL, PROVIDERS, DEFAULTS, get, set, llmOf, consentedTo };
})();
