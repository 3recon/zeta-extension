// Claude API 호출 (D23). 확장은 빌드 없이 로드하므로 SDK 대신 POST /v1/messages 를 직접 부른다.
// 서비스 워커(추출)와 옵션 화면(연결 확인)에서만 쓴다. 콘텐츠 스크립트에는 넣지 않는다(키 보호).
ZST.llm = (() => {
  const API = 'https://api.anthropic.com/v1';
  const VERSION = '2026-10-21';
  const TIMEOUT_MS = 90000;
  // 거절 시 서버가 대체 모델로 다시 돌린다. Haiku 5.5는 서버 대체를 지원하지 않는다.
  const FALLBACK_MODELS = ['claude-opus-5-5', 'claude-sonnet-5-5'];

  const SYSTEM = `당신은 장편 롤플레잉 채팅의 "스토리 타임라인" 기록 담당이다.
AI 캐릭터의 답변 1개를 읽고 네 가지를 JSON으로 돌려준다.

1. emotions: 답변에 등장한 화자마다 감정 태그 하나씩.
   - speaker: 대사의 화자 이름. 서술(지문)은 "서술".
   - emotion: joy(기쁨) trust(신뢰) fear(두려움) surprise(놀람) sadness(슬픔) disgust(혐오) anger(분노) anticipation(기대) 중 하나.
   - intensity: 1(약함) 2(뚜렷함) 3(격렬함).
   - 최소 1개. 화자가 없으면 "서술" 하나.

2. nodes: 이야기에서 나중에 다시 꺼낼 만한 기억 0~3개. 종류는 사건(event)과 물품(item) 두 가지뿐이다.
   - 사건: 이야기의 흐름을 바꾸는 일(비밀이 드러남, 약속, 다툼, 도난, 자백 등). 일상적인 동작은 고르지 않는다.
   - 물품: 사건이나 강한 감정과 얽힌 물건만 고른다(예: 살인에 쓰인 단도, 프러포즈 반지). 배경 소품은 고르지 않는다.
   - 장소와 인물은 따로 고르지 않는다. 사건의 place·people 필드에 적는다.
   - "이미 있는 기억" 목록의 것이 이 답변에 다시 나오면 목록과 똑같은 name으로 다시 넣는다(등장 기록이 쌓인다). 새로 생긴 것만 새 name을 짓는다.
   - 고를 것이 없으면 빈 배열.
   - 필드:
     - kind: "event" 또는 "item".
     - name: 짧은 이름. 사건은 2~8자 제목(예: "외상 부인", "장부를 내던진 사또"), 물품은 물건 이름(예: "장부").
     - aliases: 같은 것을 가리키는 다른 이름(예: ["외상 장부"]). 없으면 [].
     - summary: 사건은 무슨 일이 있었는지 한 문장, 물품은 그 물건의 사연 한 줄.
     - place: 그 일이 일어난 장소. 답변에 없으면 "지금 위치"를 쓰고, 그것도 모르면 "".
     - people: 사건에 관련된 인물 이름들. 물품은 [].
     - state: 사건이 아직 이어지면 "open", 이 답변에서 풀렸으면 "resolved". 물품은 "open".
     - links: 이 기억과 얽힌 다른 기억의 name(이미 있는 것 또는 이번에 함께 고른 것). 물품은 얽힌 사건을, 사건은 얽힌 물품을 적는다. 없으면 [].
     - quote: 답변 원문에서 이 기억이 나온 문장 하나를 글자 그대로 복사한다. 물품은 그 물건을 둘러싼 대사가 있으면 그 대사. 고치거나 줄이지 않는다.
     - speaker, emotion, intensity: 이 장면에서 그 기억을 대하는 화자와 그때의 감정.
     - reinject: 나중에 대화에 다시 넣을 짧은 구절. 당시 감정이 드러나게 쓴다. 예: "주모가 두려워하며 감추던 장부", "사또가 격분해 장부를 내던졌던 일".
감정이 강한 장면(intensity 3)의 기억을 먼저 둔다.

3. quest_progress: "열린 퀘스트" 중 진행 중인 것마다, 이 답변에서 새로 이루어진 조건. 이루어진 것이 없으면 그 퀘스트는 빼거나 checks를 []로 둔다.
   - quest_id: 목록에 적힌 id를 그대로.
   - checks: 이번에 이루어진 조건마다 { cond, quote }. 이미 체크된 조건은 다시 넣지 않는다.
     - cond: 조건 번호(1부터).
     - quote: 그 일이 이루어졌음을 보여 주는 답변 원문 문장 하나를 글자 그대로 복사한다. 근거 문장을 댈 수 없으면 체크하지 않는다.
   - 엄격하게 판정한다. 조건이 가리키는 일이 끝까지 이루어지고 결과가 굳었을 때만 체크한다.
     - 체크하지 않는 것: 시도, 계획, 예고, 말로만 하는 약속, 잠깐의 우위, 곧 뒤집힐 수 있는 상태.
       예) 범인을 쓰러뜨렸지만 다시 일어나려 한다 → "범인을 제압한다"는 아직 아니다. 붙잡았지만 놓칠 것 같다 → 아니다.
     - 답변 마지막 장면이 조건과 반대로 흘러가고 있으면(달아나려 함, 효과가 풀려 감, 긴장이 남아 있음) 체크하지 않는다.
     - 퀘스트를 끝내는 마지막 남은 조건은 특히 엄격하게, 결말이 분명할 때만 체크한다. 애매하면 체크하지 않는다.

4. quest_offers: 이야기를 이끌 다음 목표가 분명히 보일 때만 퀘스트 1개를 제안한다. 대부분의 답변에서는 빈 배열이다.
   - 재료(materials)는 "이미 있는 기억" 또는 이번 nodes 중 해결되지 않은 사건과 얽힌 물품의 name 1~3개.
   - "열린 퀘스트"와 같은 재료나 같은 목표면 제안하지 않는다. 열린 퀘스트가 3개면 제안하지 않는다.
   - title: 명령형 짧은 제목(예: "장부의 주인을 밝혀라"). desc: 지금 상황과 목표를 2문장 안으로.
   - conds: 이야기 속에서 일어나면 체크할 구체적인 일 2~4개(예: "김 진사가 외상을 인정한다").
   - start: 사용자가 입력창에 넣어 퀘스트를 시작할 행동 한 문장(1인칭 서술, 예: "김 진사를 불러 장부의 글씨를 대조해 보자고 청한다").`;

  // FR-04: 사용자가 채팅에서 직접 고른 글로 기억 1개를 만든다
  const SYSTEM_MANUAL = `${SYSTEM}

이번에는 사용자가 답변에서 직접 고른 글이 함께 주어진다. 그 글이 가리키는 기억을 정확히 1개 nodes에 넣는다.
짧은 명사(물건 이름)면 물품, 일어난 일을 서술한 글이면 사건으로 본다. 이미 있는 기억과 같으면 같은 name을 쓴다.`;

  const EMO_ENUM = ['joy', 'trust', 'fear', 'surprise', 'sadness', 'disgust', 'anger', 'anticipation'];
  const STR_ARRAY = { type: 'array', items: { type: 'string' } };
  const SCHEMA = {
    type: 'object',
    additionalProperties: false,
    required: ['emotions', 'nodes', 'quest_progress', 'quest_offers'],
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
          required: ['kind', 'name', 'aliases', 'summary', 'place', 'people', 'state', 'links', 'quote', 'speaker', 'emotion', 'intensity', 'reinject'],
          properties: {
            kind: { type: 'string', enum: ['event', 'item'] },
            name: { type: 'string' },
            aliases: STR_ARRAY,
            summary: { type: 'string' },
            place: { type: 'string' },
            people: STR_ARRAY,
            state: { type: 'string', enum: ['open', 'resolved'] },
            links: STR_ARRAY,
            quote: { type: 'string' },
            speaker: { type: 'string' },
            emotion: { type: 'string', enum: EMO_ENUM },
            intensity: { type: 'integer', enum: [1, 2, 3] },
            reinject: { type: 'string' },
          },
        },
      },
      quest_progress: {
        type: 'array',
        items: {
          type: 'object',
          additionalProperties: false,
          required: ['quest_id', 'checks'],
          properties: {
            quest_id: { type: 'string' },
            checks: {
              type: 'array',
              items: {
                type: 'object',
                additionalProperties: false,
                required: ['cond', 'quote'],
                properties: { cond: { type: 'integer' }, quote: { type: 'string' } },
              },
            },
          },
        },
      },
      quest_offers: {
        type: 'array',
        items: {
          type: 'object',
          additionalProperties: false,
          required: ['title', 'desc', 'conds', 'materials', 'start'],
          properties: { title: { type: 'string' }, desc: { type: 'string' }, conds: STR_ARRAY, materials: STR_ARRAY, start: { type: 'string' } },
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

  const MAX_MEMORY_LINES = 60;
  // 이미 있는 기억 요약 (최근 것 위주로 잘라 토큰을 아낀다)
  const memoryLines = (memory) => (memory || []).slice(-MAX_MEMORY_LINES).map((m) => {
    const extra = [
      m.kind === 'event' ? ZST.EVENT_STATE.ko[m.state] || '' : '',
      m.place || '',
      m.aliases && m.aliases.length ? `별칭: ${m.aliases.join(', ')}` : '',
    ].filter(Boolean).join(', ');
    return `- ${ZST.KIND.ko[m.kind]} "${m.name}"${extra ? ` (${extra})` : ''}: ${m.summary || ''}`;
  });

  // 열린 퀘스트 (FR-25·FR-26)
  const questLines = (quests) => (quests || []).map((q) => [
    `- id: ${q.id} · ${q.status === 'active' ? '진행 중' : '제안됨'} · "${q.title}" (재료: ${(q.materials || []).join(', ')})`,
    ...q.conds.map((c, i) => `  ${i + 1}. [${c.done ? 'x' : ' '}] ${c.text}`),
  ].join('\n'));

  const userContent = ({ segments, text, userText, memory, place, selection, quests }) => {
    const lines = (segments && segments.length ? segments : [{ speaker: null, text }])
      .map((s) => `[${s.speaker || ZST.NARRATOR}] ${s.text}`);
    const mem = memoryLines(memory);
    return [
      userText ? `# 직전 사용자 메시지\n${userText}` : '',
      `# AI 답변\n${lines.join('\n')}`,
      selection ? `# 사용자가 고른 글\n${selection}` : '',
      `# 지금 위치\n${place || '(모름)'}`,
      `# 이미 있는 기억\n${mem.length ? mem.join('\n') : '(없음)'}`,
      selection ? '' : `# 열린 퀘스트\n${quests && quests.length ? questLines(quests).join('\n') : '(없음)'}`,
    ].filter(Boolean).join('\n\n');
  };

  // 답변 1개 → { emotions, nodes } (형식 검사는 ZST.extractCore.normalize 에서). manual: FR-04 수동 추가
  async function extract({ apiKey, model, input, manual = false }) {
    const body = {
      model,
      max_tokens: 16000,
      system: manual ? SYSTEM_MANUAL : SYSTEM,
      output_config: { effort: manual ? 'low' : 'medium', format: { type: 'json_schema', schema: SCHEMA } },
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

  return { extract, test, LlmError, SCHEMA, SYSTEM, SYSTEM_MANUAL, userContent };
})();
