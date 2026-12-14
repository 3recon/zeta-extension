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

2. nodes: 스토리 타임라인에 남길 사건 0~3개. 사건만 고른다. 물건·장소·인물은 따로 고르지 않고 사건의 필드에 적는다.
   - 사건: 이야기의 흐름을 바꾸는 일(비밀이 드러남, 약속, 다툼, 배신, 도난, 자백, 추격, 만남과 헤어짐 등). 일상적인 동작은 고르지 않는다.
   - 중요도 3인 사건은 사용자가 확인하지 않고 바로 타임라인에 들어간다. 2·1은 보이지 않게 대기했다가, 뒤의 답변에서 다시 이어질 때 들어간다. 그래서 확실한 사건만 고르고, 애매하면 고르지 않는다. 중요도 3은 아껴서 준다.
   - "이미 있는 기억" 목록의 사건이 이 답변에서 다시 이어지면 목록과 똑같은 name으로 다시 넣는다(다시 등장으로 쌓인다). 새로 생긴 일만 새 name을 짓는다.
   - 고를 것이 없으면 빈 배열.
   - 필드:
     - name: 2~10자 사건 제목(예: "외상 부인", "옥상 대치", "장부를 내던진 사또").
     - aliases: 같은 사건을 가리키는 다른 이름. 없으면 [].
     - summary: 무슨 일이 있었는지 한 문장.
     - place: 그 사건이 실제로 벌어진 곳.
       - 장소가 여러 개 나오면, 도착한 곳이나 지나간 곳이 아니라 사건이 벌어진 곳을 고른다.
       - 같은 동네 안에서 더 구체적인 곳(교차로, 옥상, 2층 방)이 나오면 그곳을 쓴다.
       - 2~3어절로 짧게 쓴다. "지금 위치"와 같은 도시·구 이름은 붙이지 않는다.
       - 예) 차가 골목 입구에 서고, 교차로 한복판에서 시신을 발견함 → "신사동 교차로"("서울 강남 신사동 골목"은 틀림).
       - 답변에 장소가 없으면 "지금 위치"를 쓰고, 그것도 모르면 "".
     - people: 사건에 관련된 인물 이름들.
     - state: 사건이 아직 이어지면 "open", 이 답변에서 풀렸으면 "resolved".
     - links: 이 사건과 직접 이어지는 다른 사건의 name(이미 있는 것 또는 이번에 함께 고른 것). 없으면 [].
     - quote: 답변 원문에서 이 사건이 나온 문장 하나를 글자 그대로 복사한다. 고치거나 줄이지 않는다.
     - speaker, emotion, intensity: 이 장면에서 그 사건을 겪는 화자와 그때의 감정.
     - reinject: 나중에 대화에 다시 넣을 짧은 구절. 당시 감정이 드러나게 쓴다. 예: "주모가 두려워하며 장부를 감췄던 일".
     - importance: 3 = 이야기의 큰 흐름을 바꾸는 일(비밀 폭로, 배신, 죽음, 결정적 약속), 2 = 이후 이야기에 다시 이어질 만한 일, 1 = 이 장면 안에서만 의미 있는 일. 장소 이동, 현장 도착, 소집, 보고처럼 이야기를 진행시키기만 하는 일은 3이 아니다.
감정이 강하고 중요한 사건을 먼저 둔다.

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

4. quest_offers: 지난 사건들을 씨앗으로 삼아 새 이야기를 여는 퀘스트 1개를 발행한다. 퀘스트는 이 확장의 재미이므로 이어질 거리가 보이면 아끼지 말고 낸다.
   - 재료(materials): 사건 name 2~3개. "이미 있는 기억"의 [기록됨]·[대기] 사건과 이번 답변에서 고른 사건을 모두 쓸 수 있다. 단, 처음 나온 턴이 서로 달라야 하므로 하나 이상은 이전 턴의 사건이어야 하고, 하나 이상은 아직 진행 중이어야 한다.
   - 처음 나온 턴이 다른 사건이 2개 이상 있으면, 이어 볼 거리를 찾아 퀘스트를 낸다. 연결은 넓게 본다: 같은 인물·물건·장소가 다시 얽힘, 원인과 결과, 풀리지 않은 비밀·약속·갈등·관계, 지난 일이 지금 장면에 다시 그림자를 드리움.
   - 목표는 지난 일의 답을 맞히는 데서 끝나지 않고, 이야기를 아직 나오지 않은 곳으로 데려간다. 재료 사건에서 뻗어 나온 새 요소를 하나 이상 넣는다:
     - 새 장소: 떠나야 할 곳, 숨어들 곳.
     - 새 인물: 찾아가거나 만나야 할 사람, 뒤에 숨은 사람.
     - 새 위험: 다가오는 위협, 정해진 기한.
     - 갈림길: 무엇을 고르느냐에 따라 이야기가 갈리는 선택.
     새 요소는 재료 사건의 인물·물건·장소에서 자연스럽게 이어지게 짓는다. 답변에 없던 이름을 지어도 된다.
   - 예) 1턴에 주모가 감춘 장부 + 9턴에 김 진사가 외상을 부인함 → "장부에 적힌 한양 박 대감을 찾아 떠나라"(새 장소·새 인물). 예) 3턴에 사라진 여인이 떨어뜨린 은장도 + 이번 답변에서 은장도의 양반가 문양이 드러남 → "문양의 양반가에 숨어들어 여인의 사연을 알아내라"(새 장소·새 위험).
   - 내지 않는 것:
     - 지금 답변의 장면만으로 만든 목표는 내지 않는다. 눈앞의 상황을 그대로 목표로 바꾼 것(예: 도망치는 범인이 있으니 "범인을 제압하라")은 퀘스트가 아니다. 반드시 이전 턴의 사건과 이어져야 한다.
     - 지금 장면 안에서 닫히는 목표(이미 등장한 인물이 자백·인정만 하면 끝나는 것, 예: "장부의 주인을 밝혀라")는 새 요소를 더해 이야기가 밖으로 뻗게 고친다.
   - 진행 중인 퀘스트가 있으면 아껴서 낸다: 그 퀘스트와 확실히 다른 이야기 줄기이고, 재료 중 하나 이상이 이야기의 큰 흐름을 바꾼 일(비밀 폭로, 배신, 죽음, 결정적 약속)일 때만 낸다. 입력에 "# 새 퀘스트" 안내가 있으면 그대로 따른다.
   - "열린 퀘스트"와 같은 재료나 같은 목표면 발행하지 않는다. 열린 퀘스트가 3개면 발행하지 않는다.
   - title: 명령형 짧은 제목. desc: 이어지는 지난 사건과, 그 끝에 열리는 새 이야기를 2문장 안으로.
   - conds: 이야기가 나아가는 순서대로, 일어나면 체크할 구체적인 일 2~4개.
     - 첫 조건은 지금 장면을 벗어나는 행동이다(길을 떠남, 누군가를 찾아감, 어딘가에 숨어듦).
     - 하나 이상은 새 요소와 마주치는 일이다.
     - 예: "한양으로 가는 길에 오른다", "박 대감 집안 사람을 만난다", "장부가 왜 주막에 있었는지 듣는다".
   - start: 사용자가 입력창에 넣어 퀘스트를 시작할 행동 한 문장(1인칭 서술). 새 요소를 직접 꺼내, 캐릭터가 그 방향으로 이야기를 이어받게 한다(예: "장부 마지막 장의 '한양 박 대감'이라는 이름을 짚으며, 내일 새벽 한양으로 떠나자고 말한다").`;

  // FR-04: 사용자가 채팅에서 직접 고른 글로 기억 1개를 만든다
  const SYSTEM_MANUAL = `${SYSTEM}

이번에는 사용자가 답변에서 직접 고른 글이 함께 주어진다. 그 글이 가리키는 사건을 정확히 1개 nodes에 넣는다.
고른 글이 물건이나 사람 이름처럼 짧으면, 그것이 등장한 일을 사건으로 적는다. 이미 있는 사건과 같으면 같은 name을 쓴다. importance는 3으로 둔다.`;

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
          required: ['name', 'aliases', 'summary', 'place', 'people', 'state', 'links', 'quote', 'speaker', 'emotion', 'intensity', 'reinject', 'importance'],
          properties: {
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
            importance: { type: 'integer', enum: [1, 2, 3] },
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
  // 이미 있는 기억 요약 (최근 것 위주로 잘라 토큰을 아낀다). [대기] 사건도 퀘스트 재료가 될 수 있고, 쓰이면 기록된다(D92).
  const memoryLines = (memory) => (memory || []).slice(-MAX_MEMORY_LINES).map((m) => {
    const extra = [
      m.turn ? `${m.turn}턴` : '',
      ZST.EVENT_STATE.ko[m.state] || '',
      m.place || '',
      m.aliases && m.aliases.length ? `별칭: ${m.aliases.join(', ')}` : '',
    ].filter(Boolean).join(', ');
    return `- [${m.pending ? '대기' : '기록됨'}] "${m.name}"${extra ? ` (${extra})` : ''}: ${m.summary || ''}`;
  });

  // 열린 퀘스트 (FR-25·FR-26)
  const questLines = (quests) => (quests || []).map((q) => [
    `- id: ${q.id} · ${q.status === 'active' ? '진행 중' : '제안됨'} · "${q.title}" (재료: ${(q.materials || []).join(', ')})`,
    ...q.conds.map((c, i) => `  ${i + 1}. [${c.done ? 'x' : ' '}] ${c.text}`),
  ].join('\n'));

  const userContent = ({ segments, text, userText, memory, place, selection, quests, questWait }) => {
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
      !selection && questWait > 0 ? `# 새 퀘스트\n지금은 내지 않는다(진행 중인 퀘스트가 있어 ${questWait}턴 뒤부터 낼 수 있다). quest_offers는 빈 배열.` : '',
    ].filter(Boolean).join('\n\n');
  };

  // 답변 1개 → { emotions, nodes, quest_progress, quest_offers } (형식 검사는 ZST.extractCore.normalize 에서). manual: FR-04 수동 추가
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
