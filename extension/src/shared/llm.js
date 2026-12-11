// Claude API 호출 (D23). 확장은 빌드 없이 로드하므로 SDK 대신 POST /v1/messages 를 직접 부른다.
// 서비스 워커(추출)와 옵션 화면(연결 확인)에서만 쓴다. 콘텐츠 스크립트에는 넣지 않는다(키 보호).
ZST.llm = (() => {
  const API = 'https://api.anthropic.com/v1';
  const VERSION = '2026-10-21';
  const TIMEOUT_MS = 90000;
  // 거절 시 서버가 대체 모델로 다시 돌린다. Haiku 5.5는 서버 대체를 지원하지 않는다.
  const FALLBACK_MODELS = ['claude-opus-5-5', 'claude-sonnet-5-5'];

  const SYSTEM = `당신은 장편 롤플레잉 채팅의 "스토리 타임라인" 기록 담당이다.
AI 캐릭터의 답변 1개를 읽고 두 가지를 JSON으로 돌려준다.

1. emotions: 답변에 등장한 화자마다 감정 태그 하나씩.
   - speaker: 대사의 화자 이름. 서술(지문)은 "서술".
   - emotion: joy(기쁨) trust(신뢰) fear(두려움) surprise(놀람) sadness(슬픔) disgust(혐오) anger(분노) anticipation(기대) 중 하나.
   - intensity: 1(약함) 2(뚜렷함) 3(격렬함).
   - 최소 1개. 화자가 없으면 "서술" 하나.

2. nodes: 이야기에서 나중에 다시 쓰일 법한 사물·장소·인물·사건 후보. 0~3개.
   - 단서, 증거, 약속, 비밀, 중요한 인물·장소처럼 뒤에서 다시 꺼낼 가치가 있는 것만 고른다. 배경 소품이나 한 번 스치는 것은 고르지 않는다. 고를 것이 없으면 빈 배열.
   - "이미 있는 노드" 목록에 있는 이름은 다시 고르지 않는다.
   - kind: object(사물) place(장소) person(인물) event(사건).
   - name: 짧은 이름 (예: "장부", "김 진사").
   - summary: 이 노드가 이야기에서 무엇인지 한 문장.
   - quote: 답변 원문에서 이 노드가 나온 문장 하나를 글자 그대로 복사한다. 고치거나 줄이지 않는다.
   - speaker, emotion, intensity: 이 노드가 나온 장면에서 그 노드를 대하는 화자와 그때의 감정.
   - reinject: 나중에 대화에 다시 넣을 한 문장. 당시 감정이 드러나게 쓴다. 예: "사또가 격분하며 내던졌던 장부", "주모가 두려워하며 감추던 장부".
감정이 강한 장면(intensity 3)의 후보를 먼저 둔다.`;

  const EMO_ENUM = ['joy', 'trust', 'fear', 'surprise', 'sadness', 'disgust', 'anger', 'anticipation'];
  const SCHEMA = {
    type: 'object',
    additionalProperties: false,
    required: ['emotions', 'nodes'],
    properties: {
      emotions: {
        type: 'array',
        items: {
          type: 'object',
          additionalProperties: false,
          required: ['speaker', 'emotion', 'intensity'],
          properties: {
            speaker: { type: 'string' },
            emotion: { type: 'string', enum: EMO_ENUM },
            intensity: { type: 'integer', enum: [1, 2, 3] },
          },
        },
      },
      nodes: {
        type: 'array',
        items: {
          type: 'object',
          additionalProperties: false,
          required: ['kind', 'name', 'summary', 'quote', 'speaker', 'emotion', 'intensity', 'reinject'],
          properties: {
            kind: { type: 'string', enum: ['object', 'place', 'person', 'event'] },
            name: { type: 'string' },
            summary: { type: 'string' },
            quote: { type: 'string' },
            speaker: { type: 'string' },
            emotion: { type: 'string', enum: EMO_ENUM },
            intensity: { type: 'integer', enum: [1, 2, 3] },
            reinject: { type: 'string' },
          },
        },
      },
    },
  };

  class LlmError extends Error {
    constructor(code, message) { super(message); this.code = code; }
  }

  const headers = (apiKey, model) => {
    const h = {
      'content-type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': VERSION,
      'anthropic-dangerous-direct-browser-access': 'true', // 브라우저(확장)에서 사용자 본인 키로 호출
    };
    if (model && FALLBACK_MODELS.includes(model)) h['anthropic-beta'] = 'server-side-fallback-2026-07-01';
    return h;
  };

  const httpError = async (res) => {
    let detail = '';
    try { detail = (await res.json()).error?.message || ''; } catch { /* noop */ }
    if (res.status === 401 || res.status === 403) return new LlmError('auth', 'API 키가 올바르지 않아요.');
    if (res.status === 404) return new LlmError('model', '모델을 찾지 못했어요.');
    if (res.status === 429) return new LlmError('rate', '요청이 많아요. 잠시 뒤 다시 시도해 주세요.');
    if (res.status === 529 || res.status >= 500) return new LlmError('server', 'Claude 서버가 바빠요. 잠시 뒤 다시 시도해 주세요.');
    return new LlmError('request', `요청 오류(${res.status})${detail ? ': ' + detail : ''}`);
  };

  async function call(path, { apiKey, model, method = 'GET', body }) {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), TIMEOUT_MS);
    try {
      const res = await fetch(`${API}${path}`, { method, headers: headers(apiKey, model), body: body && JSON.stringify(body), signal: ctl.signal });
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

  const userContent = ({ segments, text, userText, existingNames }) => {
    const lines = (segments && segments.length ? segments : [{ speaker: null, text }])
      .map((s) => `[${s.speaker || ZST.NARRATOR}] ${s.text}`);
    return [
      userText ? `# 직전 사용자 메시지\n${userText}` : '',
      `# AI 답변\n${lines.join('\n')}`,
      `# 이미 있는 노드\n${existingNames && existingNames.length ? existingNames.join(', ') : '(없음)'}`,
    ].filter(Boolean).join('\n\n');
  };

  // 답변 1개 → { emotions, nodes } (형식 검사는 ZST.extractCore.normalize 에서)
  async function extract({ apiKey, model, input }) {
    const body = {
      model,
      max_tokens: 16000,
      system: SYSTEM,
      output_config: { effort: 'medium', format: { type: 'json_schema', schema: SCHEMA } },
      messages: [{ role: 'user', content: userContent(input) }],
    };
    if (FALLBACK_MODELS.includes(model)) body.fallbacks = 'default';
    const r = await call('/messages', { apiKey, model, method: 'POST', body });
    if (r.stop_reason === 'refusal') throw new LlmError('refusal', '이 답변은 Claude가 분석을 거절했어요.');
    if (r.stop_reason === 'max_tokens') throw new LlmError('truncated', '응답이 잘렸어요.');
    const textBlock = (r.content || []).find((b) => b.type === 'text');
    if (!textBlock) throw new LlmError('format', '응답에 결과가 없어요.');
    try {
      return { ...JSON.parse(textBlock.text), model: r.model };
    } catch {
      throw new LlmError('format', '응답 형식이 올바르지 않아요.');
    }
  }

  // 연결 확인: 모델 정보 조회(토큰 비용 없음)로 키와 모델을 확인한다
  async function test({ apiKey, model }) {
    const r = await call(`/models/${encodeURIComponent(model)}`, { apiKey });
    return { ok: true, model: r.id || model, name: r.display_name || model };
  }

  return { extract, test, LlmError, SCHEMA, SYSTEM, userContent };
})();
