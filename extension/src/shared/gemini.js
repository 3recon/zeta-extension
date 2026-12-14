// Gemini API 호출 (D82). Claude(llm.js)와 같은 지시문·같은 JSON 형식으로 받아, 뒤 단계(검사·저장)는 그대로 쓴다.
// 서비스 워커(추출)와 옵션 화면(연결 확인)에서만 쓴다. 콘텐츠 스크립트에는 넣지 않는다(키 보호).
// llm.js 다음에 불러야 한다(SYSTEM·SCHEMA·userContent·LlmError를 함께 쓴다).
ZST.gemini = (() => {
  const API = 'https://generativelanguage.googleapis.com/v1beta';
  const TIMEOUT_MS = 90000;
  const { LlmError } = ZST.llm;

  // Gemini의 responseSchema는 OpenAPI 부분집합이다: additionalProperties가 없고, enum은 문자열에만 쓴다.
  // 정수 enum(강도 1~3)은 정수로만 두고, 범위는 extractCore.normalize가 맞춘다.
  function toGeminiSchema(s) {
    if (Array.isArray(s)) return s.map(toGeminiSchema);
    if (!s || typeof s !== 'object') return s;
    const out = {};
    for (const [k, v] of Object.entries(s)) {
      if (k === 'additionalProperties') continue;
      if (k === 'enum' && s.type !== 'string') continue;
      out[k] = k === 'properties' ? Object.fromEntries(Object.entries(v).map(([pk, pv]) => [pk, toGeminiSchema(pv)])) : toGeminiSchema(v);
    }
    if (out.type === 'object' && out.properties && !out.propertyOrdering) out.propertyOrdering = Object.keys(out.properties);
    return out;
  }
  // 작은 모델(Flash-Lite)은 JSON을 쓰다 같은 항목을 끝없이 되풀이해 길이 한도에 걸리곤 한다(D105).
  // Gemini는 목록 개수(maxItems)는 지키고 글자 수(maxLength)는 무시하므로, 모든 목록에 최대 개수를 건다.
  // 개수는 뒤 단계(extractCore·quests)가 실제로 쓰는 만큼보다 조금 넉넉하게.
  const MAX_ITEMS = {
    emotions: 8, nodes: 4, 'nodes.aliases': 3, 'nodes.people': 6, 'nodes.links': 3,
    quest_progress: 3, 'quest_progress.checks': 4, quest_offers: 2, 'quest_offers.conds': 4, 'quest_offers.materials': 3,
  };
  function withMaxItems(s, path = '') {
    if (!s || typeof s !== 'object') return s;
    if (s.type === 'array') {
      const out = { ...s, items: withMaxItems(s.items, path) };
      if (MAX_ITEMS[path]) out.maxItems = String(MAX_ITEMS[path]);
      return out;
    }
    if (s.type === 'object' && s.properties) {
      return { ...s, properties: Object.fromEntries(Object.entries(s.properties).map(([k, v]) => [k, withMaxItems(v, path ? `${path}.${k}` : k)])) };
    }
    return s;
  }
  const SCHEMA = withMaxItems(toGeminiSchema(ZST.llm.SCHEMA));
  // 정상 응답은 1~2천 토큰이면 충분하다. 되풀이에 빠져도 오래 기다리지 않고 바로 다시 시도하도록 한도를 낮게 둔다.
  const MAX_OUTPUT = 8192;
  // 잘림·형식 깨짐은 같은 모델로 바로 한 번 더 시도한다(D105).
  // 과부하(500대)·사용량 초과(429)는 그 모델만의 문제인 경우가 많아, 바로 다른 Gemini 모델로 넘어간다(D107).
  // Flash ↔ Flash-Lite는 서버·사용량 한도가 따로라 둘이 함께 막히는 일이 드물다.
  // 500대는 그래도 막히면 잠깐 기다렸다가 두 모델을 한 번씩 더 시도한다(기본 → 대체 → 1.5초 뒤 기본 → 4초 뒤 대체).
  // 429는 기다려도 잘 풀리지 않아 대체 모델 한 번만 시도한다. 그래도 안 되면 그때 오류로 알린다.
  const FALLBACK_MODEL = (model) => (/lite/i.test(String(model)) ? 'gemini-flash-latest' : 'gemini-flash-lite-latest');
  const SWITCH_WAIT_MS = { server: [0, 1500, 4000], rate: [0] };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  const headers = (apiKey) => ({ 'content-type': 'application/json', 'x-goog-api-key': apiKey });

  const httpError = async (res) => {
    let detail = '';
    let reason = '';
    let gstatus = '';
    try {
      const e = (await res.json()).error || {};
      detail = e.message || '';
      gstatus = e.status || '';
      reason = ((e.details || []).find((d) => d.reason) || {}).reason || '';
    } catch { /* noop */ }
    // 원인을 알 수 있게 Google이 준 상태·메시지를 서비스 워커 콘솔에 남긴다(키는 남기지 않는다)
    console.warn('[ZST] Gemini HTTP', res.status, gstatus, detail);
    // 제작자 서버(D109)가 직접 돌려주는 오류. 다른 모델로 넘어가도 풀리지 않으므로 다시 시도하지 않는 코드로 바꾼다
    if (gstatus === 'BAD_CODE') return new LlmError('auth', '접속 코드가 올바르지 않아요.');
    if (gstatus === 'DAILY_LIMIT') return new LlmError('quota', detail || '오늘 쓸 수 있는 횟수를 다 썼어요.');
    if (gstatus === 'SERVER_KEY' || gstatus === 'NOT_CONFIGURED') return new LlmError('relay', detail || '제작자 서버 설정에 문제가 있어요.');
    if (gstatus === 'MODEL_NOT_ALLOWED') return new LlmError('model', detail || '이 서버에서 쓸 수 없는 모델이에요.');
    // 잘못된 키는 400(API_KEY_INVALID)으로 온다
    if (res.status === 401 || res.status === 403 || reason === 'API_KEY_INVALID' || /API key/i.test(detail)) return new LlmError('auth', 'API 키가 올바르지 않아요.');
    if (res.status === 404) return new LlmError('model', '모델을 찾지 못했어요.');
    if (res.status === 429) return new LlmError('rate', '요청이 많거나 무료 사용량을 다 썼어요. 잠시 뒤 다시 시도해 주세요.');
    // 500대는 종류를 같이 보여 준다: 503 UNAVAILABLE(모델 과부하), 504 DEADLINE_EXCEEDED(처리 시간 초과), 500 INTERNAL(서버 내부 오류)
    if (res.status >= 500) {
      const err = new LlmError('server', `Gemini 서버가 바빠요(${res.status}${gstatus ? ' ' + gstatus : ''}). 잠시 뒤 다시 시도해 주세요.`);
      err.status = res.status;
      err.detail = detail;
      return err;
    }
    return new LlmError('request', `요청 오류(${res.status})${detail ? ': ' + detail : ''}`);
  };

  // 요청 보낼 곳: 내 키면 Google로 바로, 제작자 서버면 그 서버로(키 대신 접속 코드, D109).
  // 서버 쪽 주소는 둘뿐이다: 글 만들기(/api/generate)와 연결 확인(/api/status).
  function target(path, { apiKey, relay, method, body }) {
    if (!relay) return { url: `${API}${path}`, init: { method, headers: headers(apiKey), body: body && JSON.stringify(body) } };
    const base = String(relay.url || '').trim().replace(/\/+$/, '');
    if (!/^https:\/\//.test(base)) throw new LlmError('auth', '제작자 서버 주소를 https://로 시작하게 넣어 주세요.');
    const h = { 'content-type': 'application/json', 'x-relay-code': relay.code || '' };
    const m = path.match(/^\/models\/([^:/]+):generateContent$/);
    if (m) return { url: `${base}/api/generate`, init: { method: 'POST', headers: h, body: JSON.stringify({ model: decodeURIComponent(m[1]), body }) } };
    return { url: `${base}/api/status`, init: { method: 'GET', headers: h } };
  }

  async function call(path, { apiKey, relay, method = 'GET', body }) {
    const { url, init } = target(path, { apiKey, relay, method, body });
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), TIMEOUT_MS);
    try {
      const res = await fetch(url, { ...init, signal: ctl.signal });
      if (!res.ok) throw await httpError(res);
      return await res.json();
    } catch (e) {
      if (e instanceof LlmError) throw e;
      if (e.name === 'AbortError') throw new LlmError('timeout', '응답이 너무 늦어요.');
      throw new LlmError('network', '연결에 실패했어요.');
    } finally {
      clearTimeout(t);
    }
  }

  const modelPath = (model) => `/models/${encodeURIComponent(String(model).replace(/^models\//, ''))}`;
  // 안전 필터에 걸린 경우. 필터를 끄지 않고(검열 우회 금지) 거절로 알린다.
  const BLOCKED = new Set(['SAFETY', 'PROHIBITED_CONTENT', 'BLOCKLIST', 'SPII', 'RECITATION', 'IMAGE_SAFETY']);

  // 답변 1개 → { emotions, nodes, quest_progress, quest_offers } (형식 검사는 ZST.extractCore.normalize 에서)
  async function extract(args) {
    const models = [args.model, FALLBACK_MODEL(args.model)];
    let turn = 0; // 지금까지 모델을 바꾼 횟수(짝수면 기본, 홀수면 대체 모델)
    let fixed = false; // 잘림·형식 깨짐 재시도를 썼는지
    for (;;) {
      const model = models[turn % 2];
      try {
        const r = await extractOnce({ ...args, model });
        return turn % 2 ? { ...r, fallbackFrom: args.model } : r;
      } catch (e) {
        if (!(e instanceof LlmError)) throw e;
        if ((e.code === 'truncated' || e.code === 'format') && !fixed) { fixed = true; continue; }
        const waits = SWITCH_WAIT_MS[e.code];
        if (!waits || turn >= waits.length) {
          if (waits && turn > 0) e.message = e.message.replace(/ 잠시 뒤 다시 시도해 주세요\.$/, '') + ` 대체 모델(${models[1]})도 같았어요. 잠시 뒤 다시 시도해 주세요.`;
          throw e;
        }
        console.warn('[ZST] Gemini', model, e.code, '→', models[(turn + 1) % 2]);
        if (waits[turn]) await sleep(waits[turn]);
        turn += 1;
      }
    }
  }

  async function extractOnce({ apiKey, relay, model, input, manual = false }) {
    const body = {
      systemInstruction: { parts: [{ text: manual ? ZST.llm.SYSTEM_MANUAL : ZST.llm.SYSTEM }] },
      contents: [{ role: 'user', parts: [{ text: ZST.llm.userContent(input) }] }],
      generationConfig: { responseMimeType: 'application/json', responseSchema: SCHEMA, maxOutputTokens: MAX_OUTPUT },
    };
    const r = await call(`${modelPath(model)}:generateContent`, { apiKey, relay, method: 'POST', body });
    if (r.promptFeedback && r.promptFeedback.blockReason) throw new LlmError('refusal', '이 답변은 Gemini가 분석을 거절했어요.');
    const c = (r.candidates || [])[0];
    if (!c) throw new LlmError('format', '응답에 결과가 없어요.');
    if (BLOCKED.has(c.finishReason)) throw new LlmError('refusal', '이 답변은 Gemini가 분석을 거절했어요.');
    if (c.finishReason === 'MAX_TOKENS') throw new LlmError('truncated', '응답이 잘렸어요.');
    const text = ((c.content && c.content.parts) || []).filter((p) => typeof p.text === 'string' && !p.thought).map((p) => p.text).join('');
    if (!text) throw new LlmError('format', '응답에 결과가 없어요.');
    try {
      return { ...JSON.parse(text), model: r.modelVersion || model };
    } catch {
      throw new LlmError('format', '응답 형식이 올바르지 않아요.');
    }
  }

  // 연결 확인: 모델 정보 조회(토큰 비용 없음)로 키와 모델을 확인한다
  async function test({ apiKey, relay, model }) {
    if (relay) {
      // 제작자 서버: 접속 코드 확인 + 쓸 수 있는 모델·오늘 남은 횟수(토큰 비용 없음)
      const s = await call('/status', { relay });
      const left = s.remaining == null ? '' : ` · 오늘 남은 횟수 ${s.remaining}번`;
      return { ok: true, model, name: `제작자 서버${left}`, models: s.models || [], remaining: s.remaining };
    }
    const r = await call(modelPath(model), { apiKey });
    return { ok: true, model: String(r.name || model).replace(/^models\//, ''), name: r.displayName || model };
  }

  // 이 키로 쓸 수 있는 글 생성 모델 목록(연결 확인 뒤 선택 칸을 채운다)
  async function listModels({ apiKey }) {
    const r = await call('/models?pageSize=200', { apiKey });
    return (r.models || [])
      .filter((m) => /^models\/gemini-/.test(m.name || '') && (m.supportedGenerationMethods || []).includes('generateContent'))
      .filter((m) => !/(image|tts|audio|live|embedding|robotics|computer-use)/i.test(m.name))
      .map((m) => ({ id: m.name.replace(/^models\//, ''), label: m.displayName || m.name.replace(/^models\//, '') }));
  }

  return { extract, test, listModels, SCHEMA, toGeminiSchema, MAX_OUTPUT, FALLBACK_MODEL };
})();
