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
  const SCHEMA = toGeminiSchema(ZST.llm.SCHEMA);

  const headers = (apiKey) => ({ 'content-type': 'application/json', 'x-goog-api-key': apiKey });

  const httpError = async (res) => {
    let detail = '';
    let reason = '';
    try {
      const e = (await res.json()).error || {};
      detail = e.message || '';
      reason = ((e.details || []).find((d) => d.reason) || {}).reason || '';
    } catch { /* noop */ }
    // 잘못된 키는 400(API_KEY_INVALID)으로 온다
    if (res.status === 401 || res.status === 403 || reason === 'API_KEY_INVALID' || /API key/i.test(detail)) return new LlmError('auth', 'API 키가 올바르지 않아요.');
    if (res.status === 404) return new LlmError('model', '모델을 찾지 못했어요.');
    if (res.status === 429) return new LlmError('rate', '요청이 많거나 무료 사용량을 다 썼어요. 잠시 뒤 다시 시도해 주세요.');
    if (res.status >= 500) return new LlmError('server', 'Gemini 서버가 바빠요. 잠시 뒤 다시 시도해 주세요.');
    return new LlmError('request', `요청 오류(${res.status})${detail ? ': ' + detail : ''}`);
  };

  async function call(path, { apiKey, method = 'GET', body }) {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), TIMEOUT_MS);
    try {
      const res = await fetch(`${API}${path}`, { method, headers: headers(apiKey), body: body && JSON.stringify(body), signal: ctl.signal });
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
  async function extract({ apiKey, model, input, manual = false }) {
    const body = {
      systemInstruction: { parts: [{ text: manual ? ZST.llm.SYSTEM_MANUAL : ZST.llm.SYSTEM }] },
      contents: [{ role: 'user', parts: [{ text: ZST.llm.userContent(input) }] }],
      generationConfig: { responseMimeType: 'application/json', responseSchema: SCHEMA, maxOutputTokens: 16000 },
    };
    const r = await call(`${modelPath(model)}:generateContent`, { apiKey, method: 'POST', body });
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
  async function test({ apiKey, model }) {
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

  return { extract, test, listModels, SCHEMA, toGeminiSchema };
})();
