// Gemini 지원(D82): Claude와 같은 지시문·JSON 형식으로 한 번 불러 기억·감정·퀘스트를 받는다.
// 요청 형식(키 헤더·스키마 변환), 결과 검사, 퀘스트 제안·판정, 오류·거절·동의, 설정 화면(방식별 키·모델 목록)을 본다.
import {
  ROOMS, URLS, waitFor, waitConnected, shot, assert,
  chatFrame, readRoom, sendViaUI, apiMock, geminiReply, setSettings, suggestState, clickPanel, currentSW,
} from '../harness.mjs';

const GEMINI = {
  mode: 'gemini', apiKey: '', model: 'claude-opus-5-5', geminiKey: 'AIza-test-0000', geminiModel: 'gemini-flash-latest',
  consent: true, consentFor: 'gemini', consentAt: '2026-12-13T00:00:00Z',
};
const GEN_PATH = '/v1beta/models/gemini-flash-latest:generateContent';
const ALT_PATH = '/v1beta/models/gemini-flash-lite-latest:generateContent';

async function open(page, roomId = ROOMS.A) {
  await page.goto(URLS.room(roomId));
  await waitConnected(page, roomId);
  await waitFor(async () => ({ ok: !!(await chatFrame(page)?.$('[data-key^="message-MESSAGE-"]')) }), { label: '모의 대화 렌더' });
}

async function waitExtract(page, state = 'done') {
  return waitFor(async () => {
    const s = await suggestState(page);
    return { ok: s && s.extractState === state, value: s };
  }, { label: `추출 ${state}`, timeout: 12000 });
}

// 보내고 그 답변의 추출·판정이 끝날 때까지
async function say(page, ctx, text) {
  const before = (await readRoom(ctx, ROOMS.A)).messages.filter((m) => m.role === 'ai').length;
  await sendViaUI(page, text);
  return (await waitFor(async () => {
    const r = await readRoom(ctx, ROOMS.A);
    const ais = r.messages.filter((m) => m.role === 'ai');
    const s = await suggestState(page);
    return { ok: ais.length === before + 1 && ais[ais.length - 1].extract && s.extractState !== 'running', value: r };
  }, { label: `추출 완료(${text.slice(0, 12)})`, timeout: 12000 })).value;
}

const questState = (page) => page.evaluate(() => {
  const r = document.getElementById('zst-root').shadowRoot;
  const clear = r.querySelector('[data-role="clear"]');
  return {
    cards: [...r.querySelectorAll('[data-role="quests"] .quest')].map((a) => ({
      id: a.dataset.questId, status: a.dataset.status, title: a.querySelector('.q-title')?.textContent, count: a.querySelector('.q-count')?.textContent ?? null,
    })),
    clear: clear.hidden ? null : { title: clear.querySelector('h2')?.textContent },
  };
});
const waitQuest = async (page, pred, label) => (await waitFor(async () => {
  const q = await questState(page);
  return { ok: pred(q), value: q };
}, { label })).value;

const posts = () => apiMock.calls.filter((c) => c.path === GEN_PATH && c.method === 'POST');

// 스키마 안 어디에도 additionalProperties나 정수 enum이 없어야 한다(Gemini responseSchema는 OpenAPI 부분집합)
function badSchemaKeys(s, at = '$', out = []) {
  if (!s || typeof s !== 'object') return out;
  if ('additionalProperties' in s) out.push(`${at}.additionalProperties`);
  if (s.enum && s.type !== 'string') out.push(`${at}.enum(${s.type})`);
  for (const [k, v] of Object.entries(s)) if (v && typeof v === 'object') badSchemaKeys(v, `${at}.${k}`, out);
  return out;
}

export default [
  {
    id: 'M9-01', ref: 'FR-02·FR-14', name: 'Gemini 모드: 요청 형식(키는 헤더로·JSON 스키마 변환·지시문)과 결과 검사(생각 글 무시·사건만·원문 보정·중요도순·자동 기록)',
    async run({ page, ctx }) {
      await setSettings(ctx, GEMINI);
      apiMock.handler = (c) => c.path === GEN_PATH ? geminiReply({
        emotions: [{ speaker: '주모', emotion: 'fear', intensity: 3 }, { speaker: '서술', emotion: 'rage', intensity: 2 }],
        nodes: [
          { name: '수결 발견', aliases: [], summary: '장부에서 김 진사의 수결이 보였다', place: '', people: [], state: 'open', links: [], quote: '장부 귀퉁이에 김 진사의 수결이 보인다.', speaker: '서술', emotion: 'surprise', intensity: 1, reinject: '장부에 남은 김 진사의 수결', importance: 1 },
          { name: '장부 감추기', aliases: [], summary: '주모가 장부를 감췄다', place: '주막', people: ['주모'], state: 'open', links: [], quote: '원문에 없는 문장', speaker: '주모', emotion: 'fear', intensity: 5, reinject: '주모가 두려워하며 감추던 장부', importance: 3 },
          { kind: 'item', name: '장부', summary: 'x', quote: 'x', speaker: '서술', emotion: 'fear', intensity: 1, reinject: 'x', importance: 3 },
          { kind: 'person', name: '김 진사', summary: 'x', quote: 'x', speaker: '서술', emotion: 'fear', intensity: 1, reinject: 'x' },
        ],
        quest_progress: [], quest_offers: [],
      }, { thought: true }) : { status: 404, json: {} };
      await open(page);
      await sendViaUI(page, '장부를 보여 달라고 한다');
      const { value: s } = await waitExtract(page);

      assert(posts().length === 1, '메시지당 호출 1회 위반', apiMock.calls.map((c) => c.url));
      assert(!apiMock.calls.some((c) => c.host === 'api.anthropic.com'), 'Gemini 모드인데 Claude로 요청이 나감');
      const call = posts()[0];
      assert(call.host === 'generativelanguage.googleapis.com' && call.headers['x-goog-api-key'] === GEMINI.geminiKey, '키 헤더 이상', call.headers);
      assert(!/key=/.test(call.search), 'API 키가 주소(쿼리)에 들어감', call.search);
      const g = call.body.generationConfig;
      assert(g.responseMimeType === 'application/json' && g.responseSchema && g.maxOutputTokens > 0, 'JSON 응답 설정 이상', g);
      const bad = badSchemaKeys(g.responseSchema);
      assert(!bad.length, 'Gemini가 받지 않는 스키마 키가 남음', bad);
      const node = g.responseSchema.properties.nodes.items;
      assert(!node.properties.kind && node.properties.importance.type === 'integer' && node.required.includes('importance') && node.properties.intensity.type === 'integer' && node.required.includes('quote'), '스키마 변환 이상(사건만·중요도)', node);
      assert(g.responseSchema.required.join() === 'emotions,nodes,quest_progress,quest_offers', '퀘스트 필드 누락', g.responseSchema.required);
      assert(/스토리 타임라인/.test(call.body.systemInstruction.parts[0].text), '지시문이 Claude와 다름');
      const text = call.body.contents[0].parts[0].text;
      assert(call.body.contents[0].role === 'user' && /\[주모\]/.test(text) && /장부를 보여 달라고 한다/.test(text) && /# 열린 퀘스트/.test(text), '요청 본문 이상', text);

      const r = await readRoom(ctx, ROOMS.A);
      const ai = r.messages.filter((m) => m.role === 'ai').pop();
      assert(r.nodes.length === 2 && r.nodes.every((n) => n.kind === 'event' && n.source === 'gemini' && ai.text.includes(n.quote)), '결과 검사(물품·인물 제외·원문 보정·출처) 이상', r.nodes.map((n) => [n.name, n.kind, n.source, n.quote]));
      assert(r.nodes[0].name === '장부 감추기' && r.nodes[0].emotion.intensity === 3 && r.nodes[0].status === 'confirmed', '강도 보정·중요도순·자동 기록 이상', r.nodes.map((n) => [n.name, n.emotion.intensity, n.status]));
      assert(r.nodes[1].name === '수결 발견' && r.nodes[1].status === 'suggested', '중요도 1 사건이 대기열에 가지 않음', r.nodes[1]);
      assert(ai.emotions.length === 1 && ai.emotions[0].emotion === 'fear', '잘못된 감정 값을 걸러내지 못함', ai.emotions);
      assert(s.extract === 'Gemini · 새로 기록 1개' && s.queued === 1, '추출 상태 표시 이상', s);
      return `${r.nodes.map((n) => n.name).join(', ')} · ${s.extract}`;
    },
  },
  {
    id: 'M9-02', ref: 'FR-25·FR-26·FR-28', name: 'Gemini 모드: 같은 호출에서 퀘스트를 발행(서로 다른 턴의 사건 2개)·판정해 클리어까지 간다',
    async run({ page, ctx }) {
      await setSettings(ctx, GEMINI);
      const ev = (name) => ({ name, aliases: [], summary: name, place: '주막', people: [], state: 'open', links: [], quote: '장부 귀퉁이에 김 진사의 수결이 보인다.', speaker: '주모', emotion: 'fear', intensity: 3, reinject: name, importance: 2 });
      let n = 0, qid = null;
      apiMock.handler = (call) => {
        n++;
        const base = { emotions: [{ speaker: '서술', emotion: 'anticipation', intensity: 2 }], nodes: [], quest_progress: [], quest_offers: [] };
        if (n === 1) return geminiReply({ ...base, nodes: [ev('장부 감추기')] });
        if (n === 2) return geminiReply({ ...base, nodes: [ev('외상 부인')], quest_offers: [{ title: '장부의 비밀', desc: '장부의 외상이 누구 것인지 밝혀요.', conds: ['장부를 사또에게 보인다', '김 진사가 자백한다'], materials: ['장부 감추기', '외상 부인'], start: '장부를 들고 관아로 간다' }] });
        qid = (call.body.contents[0].parts[0].text.match(/id: (q-[0-9a-z]+)/) || [])[1] || qid;
        return geminiReply({ ...base, quest_progress: [{ quest_id: qid, checks: [n === 3 ? { cond: 1, quote: '사또에게 장부를 보인다.' } : { cond: 2, quote: '김 진사가 자백한다.' }] }] });
      };
      await open(page);
      await say(page, ctx, '장부를 본다');
      await say(page, ctx, '!장부를 다시 펼친다.');
      let q = await waitQuest(page, (x) => x.cards.length === 1, 'Gemini 발행');
      assert(q.cards[0].title === '장부의 비밀', '발행 이상', q.cards[0]);
      await clickPanel(page, `.quest[data-quest-id="${q.cards[0].id}"] [data-act="accept"]`);
      await waitQuest(page, (x) => x.cards[0] && x.cards[0].status === 'active', '수락');
      await say(page, ctx, '!사또에게 장부를 보인다.');
      assert(/진행 중 · "장부의 비밀"/.test(posts()[2].body.contents[0].parts[0].text), '열린 퀘스트가 요청에 없음');
      await waitQuest(page, (x) => x.cards[0] && x.cards[0].count === '1/2', '조건 1');
      await say(page, ctx, '!김 진사가 자백한다.');
      q = await waitQuest(page, (x) => !!x.clear, '클리어');
      const room = await readRoom(ctx, ROOMS.A);
      assert(posts().length === 4, '메시지당 1회 호출이 아님', posts().length);
      assert(room.quests[0].source === 'gemini' && room.quests[0].materials.length === 2, '퀘스트 출처·재료 이상', room.quests[0]);
      return { calls: posts().length, clear: q.clear.title };
    },
  },
  {
    id: 'M9-03', ref: 'FR-02', name: 'Gemini 오류(잘못된 키·안전 필터·요청 차단)는 패널에 알리고 데모로 몰래 바꾸지 않는다',
    async run({ page, ctx }) {
      await setSettings(ctx, GEMINI);
      apiMock.handler = () => ({ status: 400, json: { error: { code: 400, message: 'API key not valid. Please pass a valid API key.', status: 'INVALID_ARGUMENT', details: [{ reason: 'API_KEY_INVALID' }] } } });
      await open(page);
      await sendViaUI(page, '첫째 행동');
      const { value: s1 } = await waitExtract(page, 'error');
      assert(/API 키가 올바르지 않아요/.test(s1.extract), '잘못된 키 안내 이상', s1.extract);
      assert((await readRoom(ctx, ROOMS.A)).nodes.length === 0, '오류인데 후보가 생김(데모로 바뀜 의심)');

      const notes = [s1.extract];
      const base = (await readRoom(ctx, ROOMS.A)).messages.filter((m) => m.role === 'ai').length;
      for (const [i, extra] of [[2, { finishReason: 'SAFETY' }], [3, { noCandidates: true, blockReason: 'PROHIBITED_CONTENT' }]]) {
        apiMock.handler = () => geminiReply({ emotions: [], nodes: [] }, extra);
        await sendViaUI(page, `${i}번째 행동`);
        const { value } = await waitFor(async () => {
          const r = await readRoom(ctx, ROOMS.A);
          const ai = r.messages.filter((m) => m.role === 'ai');
          const last = ai[base + i - 2];
          return { ok: ai.length === base + i - 1 && last && last.extract && last.extract.code === 'refusal', value: last && last.extract };
        }, { label: `거절 ${i}`, timeout: 12000 });
        notes.push(value.message || value.code);
      }
      assert((await readRoom(ctx, ROOMS.A)).nodes.length === 0, '거절인데 후보가 생김');
      return notes.join(' / ');
    },
  },
  {
    id: 'M9-04', ref: '개인정보', name: 'Claude에만 동의했다면 Gemini 모드여도 대화를 보내지 않는다',
    async run({ page, ctx }) {
      await setSettings(ctx, { ...GEMINI, consentFor: 'claude' });
      apiMock.handler = () => geminiReply({ emotions: [], nodes: [] });
      await open(page);
      await sendViaUI(page, '장부를 펼친다');
      const { value: s } = await waitExtract(page, 'error');
      assert(apiMock.calls.length === 0, '동의 없이 API 요청이 나감', apiMock.calls.map((c) => c.url));
      assert(/Gemini/.test(s.extract) && /동의/.test(s.extract), '동의 안내 이상', s.extract);
      return s.extract;
    },
  },
  {
    id: 'M9-05', ref: 'API 키·개인정보', name: '설정 화면: Gemini 키·동의(Google로 전송 안내)·연결 확인 뒤 모델 목록, 방식별 키는 따로 남는다',
    async run({ page, ctx, extId }) {
      await setSettings(ctx, { mode: 'claude', apiKey: 'sk-ant-keep', model: 'claude-opus-5-5', consent: true, consentAt: '2026-12-11T00:00:00Z' });
      await page.goto(`chrome-extension://${extId}/options/index.html`);
      await page.waitForSelector('.seg-btn[data-mode="claude"][aria-checked="true"]');
      assert(await page.inputValue('#apiKey') === 'sk-ant-keep' && await page.isChecked('#consent'), '예전 Claude 설정(동의 포함)을 못 읽음');

      await page.click('.seg-btn[data-mode="gemini"]');
      const ui = await page.evaluate(() => ({
        title: document.querySelector('#llm-title').textContent,
        placeholder: document.querySelector('#apiKey').placeholder,
        key: document.querySelector('#apiKey').value,
        type: document.querySelector('#apiKey').type,
        consent: document.querySelector('#consent').checked,
        consentText: document.querySelector('[data-role="consent-text"]').textContent,
        where: document.querySelector('[data-role="key-where"]').textContent,
        models: [...document.querySelectorAll('#model option')].map((o) => o.value),
      }));
      assert(ui.title === 'Gemini API' && /AIza/.test(ui.placeholder) && ui.key === '' && ui.type === 'password', 'Gemini 칸 이상', ui);
      assert(!ui.consent && /Google/.test(ui.consentText) && !/Anthropic/.test(ui.consentText), 'Claude 동의가 Gemini로 넘어가거나 전송 안내 이상', ui);
      assert(/aistudio\.google\.com/.test(ui.where) && ui.models[0] === 'gemini-flash-latest', '키 안내·기본 모델 이상', ui);

      await page.fill('#apiKey', 'AIza-test-1234');
      await page.click('#save');
      assert(/동의/.test(await page.textContent('[data-role="save-status"]')), '동의 없이 저장됨');

      apiMock.handler = (c) => {
        if (c.path === '/v1beta/models/gemini-flash-latest') return { status: 200, json: { name: 'models/gemini-flash-latest', displayName: 'Gemini Flash Latest' } };
        if (c.path === '/v1beta/models') return { status: 200, json: { models: [
          { name: 'models/gemini-9-pro', displayName: 'Gemini 9 Pro', supportedGenerationMethods: ['generateContent', 'countTokens'] },
          { name: 'models/gemini-embedding-001', displayName: 'Gemini Embedding', supportedGenerationMethods: ['embedContent'] },
          { name: 'models/gemini-9-flash-image', displayName: 'Gemini 9 Flash Image', supportedGenerationMethods: ['generateContent'] },
          { name: 'models/gemma-9', displayName: 'Gemma 9', supportedGenerationMethods: ['generateContent'] },
        ] } };
        return { status: 404, json: {} };
      };
      await page.click('#test');
      await page.waitForSelector('[data-role="test-status"][data-tone="ok"]');
      const testCall = apiMock.calls.find((c) => c.path === '/v1beta/models/gemini-flash-latest');
      assert(testCall && testCall.headers['x-goog-api-key'] === 'AIza-test-1234' && !/key=/.test(testCall.search), '연결 확인 요청 이상', apiMock.calls);
      const models = await page.$$eval('#model option', (os) => os.map((o) => o.value));
      assert(models.includes('gemini-9-pro') && !models.some((m) => /embedding|image|gemma/.test(m)) && models[0] === 'gemini-flash-latest', '모델 목록 채우기 이상', models);

      await page.selectOption('#model', 'gemini-9-pro');
      await page.check('#consent');
      await page.click('#save');
      await page.waitForSelector('[data-role="save-status"][data-tone="ok"]');
      const st = (await currentSW(ctx).evaluate(() => chrome.storage.local.get('zst:settings')))['zst:settings'];
      assert(st.mode === 'gemini' && st.geminiKey === 'AIza-test-1234' && st.geminiModel === 'gemini-9-pro' && st.consentFor === 'gemini' && st.consent === true, 'Gemini 설정 저장 이상', st);
      assert(st.apiKey === 'sk-ant-keep' && st.model === 'claude-opus-5-5', 'Claude 키가 지워짐', st);
      const saved = await page.textContent('[data-role="save-status"]');
      await shot(page, 'm9-05-options-gemini');

      await page.click('.seg-btn[data-mode="claude"]');
      assert(await page.inputValue('#apiKey') === 'sk-ant-keep' && !(await page.isChecked('#consent')), 'Claude로 돌아갔을 때 키·동의 상태 이상');
      return `${saved} · ${st.geminiModel}`;
    },
  },
  {
    id: 'M9-06', ref: 'FR-02·D105·D106·D107', name: 'Gemini 응답이 잘리거나 깨지면 한 번 더, 과부하(503)·사용량 초과(429)면 바로 다른 Gemini 모델로 넘어가고, 다 막히면 상태 코드와 함께 알린다',
    async run({ page, ctx }) {
      await setSettings(ctx, GEMINI);
      const ok = { emotions: [{ speaker: '나레이션', emotion: 'fear', intensity: 2 }], nodes: [] };
      let n = 0;
      // 1회째: 같은 내용을 되풀이하다 길이 한도에서 잘림 → 2회째 정상
      apiMock.handler = (c) => (c.path === GEN_PATH ? (++n === 1 ? geminiReply('{"emotions":[{"speaker":"나레이션","emotion":"fear","intensity":2},{"speaker":"나레이션","emotion":"fear"', { finishReason: 'MAX_TOKENS' }) : geminiReply(ok)) : null);
      await open(page);
      await sendViaUI(page, '장부를 펼친다');
      await waitExtract(page, 'done');
      const calls = apiMock.calls.filter((c) => c.path === GEN_PATH);
      assert(calls.length === 2, '잘린 뒤 다시 요청하지 않음', calls.length);
      const body = calls[0].body;
      const sc = body.generationConfig.responseSchema;
      const limits = [sc.properties.nodes.maxItems, sc.properties.emotions.maxItems, sc.properties.nodes.items.properties.aliases.maxItems, sc.properties.quest_offers.maxItems, sc.properties.quest_offers.items.properties.conds.maxItems].join(',');
      assert(limits === '4,8,3,2,4', '목록 최대 개수 이상', limits);
      assert(body.generationConfig.maxOutputTokens === 8192, '출력 한도 이상', body.generationConfig.maxOutputTokens);

      // 두 번 다 깨지면 그때 오류로 알린다(데모로 몰래 바꾸지 않음)
      n = 0;
      apiMock.handler = (c) => (c.path === GEN_PATH ? (++n, geminiReply('{"emotions":[', { finishReason: 'MAX_TOKENS' })) : null);
      await sendViaUI(page, '장부를 덮는다');
      const { value: s } = await waitExtract(page, 'error');
      assert(n === 2 && /잘렸어요/.test(s.extract), '두 번 실패 뒤 안내 이상', { n, extract: s.extract });

      // 과부하(503)는 바로 다른 Gemini 모델로 넘어간다: Flash 503 → 기다리지 않고 Flash-Lite → 성공
      const busy = { status: 503, json: { error: { code: 503, message: 'The model is overloaded. Please try again later.', status: 'UNAVAILABLE' } } };
      const quota = { status: 429, json: { error: { code: 429, message: 'Resource has been exhausted (e.g. check quota).', status: 'RESOURCE_EXHAUSTED' } } };
      const gen = () => apiMock.calls.filter((c) => c.method === 'POST' && /:generateContent$/.test(c.path));
      const lastAi = async () => (await readRoom(ctx, ROOMS.A)).messages.filter((m) => m.role === 'ai').at(-1).extract;
      let from = gen().length;
      apiMock.handler = (c) => (c.path === GEN_PATH ? busy : c.path === ALT_PATH ? geminiReply(ok, { model: 'gemini-lite-test-001' }) : null);
      await say(page, ctx, '장부를 다시 연다');
      const sw503 = gen().slice(from);
      assert(sw503.map((c) => c.path).join(' > ') === `${GEN_PATH} > ${ALT_PATH}`, '503 뒤 대체 모델로 넘어가지 않음', sw503.map((c) => c.path));
      const gap = sw503[1].at - sw503[0].at;
      assert(gap < 1200, '대체 모델로 바로 넘어가지 않고 기다림', gap);
      const e1 = await lastAi();
      assert(e1.model === 'gemini-lite-test-001' && e1.fallbackFrom === 'gemini-flash-latest', '대체 모델 기록 이상', e1);

      // 사용량 초과(429)도 대체 모델로 넘어간다. 대체도 429면 두 번만 시도하고 알린다
      from = gen().length;
      apiMock.handler = (c) => (c.path === GEN_PATH ? quota : c.path === ALT_PATH ? geminiReply(ok, { model: 'gemini-lite-test-001' }) : null);
      await say(page, ctx, '장부를 접는다');
      assert(gen().length - from === 2, '429 뒤 대체 모델 1회 이상', gen().length - from);
      from = gen().length;
      apiMock.handler = (c) => (/:generateContent$/.test(c.path) ? quota : null);
      await sendViaUI(page, '장부를 묶는다');
      const { value: s429 } = await waitExtract(page, 'error');
      assert(gen().length - from === 2 && /대체 모델\(gemini-flash-lite-latest\)도 같았어요/.test(s429.extract), '429 두 번 실패 안내 이상', { n: gen().length - from, extract: s429.extract });

      // 둘 다 계속 503이면 기본 → 대체 → (1.5초) 기본 → (4초) 대체, 4번 시도한 뒤 상태 코드와 함께 알린다
      from = gen().length;
      apiMock.handler = (c) => (/:generateContent$/.test(c.path) ? busy : null);
      await sendViaUI(page, '장부를 태운다');
      const { value: s2 } = await waitFor(async () => {
        const v = await suggestState(page);
        return { ok: v && v.extractState === 'error' && /503/.test(v.extract || ''), value: v };
      }, { label: '503 오류 안내', timeout: 15000 });
      const seq = gen().slice(from).map((c) => (c.path === GEN_PATH ? '기본' : '대체')).join('>');
      assert(seq === '기본>대체>기본>대체' && /서버가 바빠요\(503 UNAVAILABLE\)\. 대체 모델\(gemini-flash-lite-latest\)도 같았어요/.test(s2.extract), '503 반복 시 순서·안내 이상', { seq, extract: s2.extract });

      // Flash-Lite를 고른 사람은 Flash로 넘어간다
      await setSettings(ctx, { ...GEMINI, geminiModel: 'gemini-flash-lite-latest' });
      from = gen().length;
      apiMock.handler = (c) => (c.path === ALT_PATH ? busy : c.path === GEN_PATH ? geminiReply(ok) : null);
      await say(page, ctx, '장부를 찾는다');
      const lite = gen().slice(from).map((c) => c.path).join(' > ');
      assert(lite === `${ALT_PATH} > ${GEN_PATH}`, 'Flash-Lite의 대체 모델 이상', lite);
      return `잘림→재시도 · 목록 ${limits} · 한도 8192 · 503→대체 ${gap}ms(${e1.model}) · 429→대체 · 503×4(${seq}): ${s2.extract}`;
    },
  },
  {
    id: 'M9-07', ref: 'FR-02·개인정보·D109', name: '제작자 서버 모드: 키 대신 접속 코드로 중계 서버에 보내고, 과부하면 다른 모델로 넘어가며, 코드 오류·하루 한도는 그대로 알린다',
    async run({ page, ctx }) {
      // 동의는 받지 않는다(D111): 동의 기록이 없어도 보낸다
      const RELAY = { ...GEMINI, mode: 'relay', geminiKey: '', relayUrl: 'https://zst-relay.test/', relayCode: 'code-1234', relayModel: 'gemini-flash-latest', consent: false, consentFor: null };
      const ok = { emotions: [{ speaker: '나레이션', emotion: 'fear', intensity: 2 }], nodes: [] };
      const relayCalls = () => apiMock.calls.filter((c) => c.host === 'zst-relay.test' && c.method === 'POST');
      const err = (status, code, message) => ({ status, json: { error: { code: status, status: code, message } } });

      await setSettings(ctx, RELAY);
      await open(page);
      apiMock.handler = (c) => (c.path === '/api/generate' ? geminiReply(ok, { model: 'gemini-relay-test-001' }) : null);
      await say(page, ctx, '장부를 펼친다');
      const c1 = relayCalls()[0];
      assert(c1 && c1.path === '/api/generate' && c1.headers['x-relay-code'] === 'code-1234' && !c1.headers['x-goog-api-key'], '중계 요청 주소·헤더 이상', c1 && { path: c1.path, headers: c1.headers });
      assert(c1.body.model === 'gemini-flash-latest' && c1.body.body.generationConfig.responseSchema && c1.body.body.systemInstruction, '중계 요청 본문 이상', c1.body && Object.keys(c1.body));
      assert(!apiMock.calls.some((c) => c.host === 'generativelanguage.googleapis.com'), '제작자 서버 모드인데 Google로 바로 보냄');
      const e1 = (await readRoom(ctx, ROOMS.A)).messages.filter((m) => m.role === 'ai').at(-1).extract;
      assert(e1.status === 'done' && e1.source === 'gemini' && e1.model === 'gemini-relay-test-001', '결과 기록 이상', e1);

      // 서버를 거쳐 온 503 → 다른 모델로 바로 다시
      let from = relayCalls().length;
      apiMock.handler = (c) => (c.path === '/api/generate' ? (c.body.model === 'gemini-flash-latest' ? err(503, 'UNAVAILABLE', 'The model is overloaded.') : geminiReply(ok)) : null);
      await say(page, ctx, '장부를 넘긴다');
      const seq = relayCalls().slice(from).map((c) => c.body.model).join('>');
      assert(seq === 'gemini-flash-latest>gemini-flash-lite-latest', '중계 서버 503 뒤 대체 모델 이상', seq);

      // 접속 코드가 틀리면 한 번만 보내고 알린다
      from = relayCalls().length;
      apiMock.handler = (c) => (c.path === '/api/generate' ? err(401, 'BAD_CODE', '접속 코드가 올바르지 않아요.') : null);
      await sendViaUI(page, '장부를 덮는다');
      const { value: s1 } = await waitExtract(page, 'error');
      assert(relayCalls().length - from === 1 && /접속 코드가 올바르지 않아요/.test(s1.extract), '코드 오류 처리 이상', { n: relayCalls().length - from, extract: s1.extract });

      // 하루 한도: 다른 모델로 넘어가도 같은 한도라 다시 보내지 않는다
      from = relayCalls().length;
      apiMock.handler = (c) => (c.path === '/api/generate' ? err(429, 'DAILY_LIMIT', '오늘 쓸 수 있는 횟수를 다 썼어요. 내일 다시 쓰거나 내 API 키를 넣어 주세요.') : null);
      await sendViaUI(page, '장부를 묻는다');
      const { value: s2 } = await waitFor(async () => {
        const v = await suggestState(page);
        return { ok: v && v.extractState === 'error' && /오늘 쓸 수 있는 횟수/.test(v.extract || ''), value: v };
      }, { label: '하루 한도 안내' });
      assert(relayCalls().length - from === 1, '하루 한도인데 다시 보냄', relayCalls().length - from);
      return `중계 1회 성공 · 503→${seq} · 코드 오류: ${s1.extract} · 한도: ${s2.extract}`;
    },
  },
  {
    id: 'M9-08', ref: '설정·D109·D111', name: '설정 화면: 제작자 서버는 동의 칸 없이 서버 주소·접속 코드(선택)를 받고, 연결 확인으로 남은 횟수와 쓸 수 있는 모델을 보여 주며, 코드 없이도 저장된다',
    async run({ page, ctx, extId }) {
      await setSettings(ctx, { mode: 'gemini', geminiKey: 'AIza-keep', geminiModel: 'gemini-flash-latest', consent: true, consentFor: 'gemini', consentAt: '2026-12-13T00:00:00Z' });
      await page.goto(`chrome-extension://${extId}/options/index.html`);
      await page.waitForSelector('.seg-btn[data-mode="gemini"][aria-checked="true"]');
      await page.click('.seg-btn[data-mode="relay"]');
      const ui = await page.evaluate(() => ({
        title: document.querySelector('#llm-title').textContent,
        label: document.querySelector('[data-role="key-label"]').textContent,
        urlShown: !document.querySelector('[data-role="relay-url-field"]').hidden,
        key: document.querySelector('#apiKey').value,
        type: document.querySelector('#apiKey').type,
        consent: document.querySelector('#consent').checked,
        consentText: document.querySelector('[data-role="consent-text"]').textContent,
        hint: document.querySelector('[data-role="mode-hint"]').textContent,
      }));
      assert(ui.title === '제작자 서버' && ui.label === '접속 코드 (선택)' && ui.urlShown && ui.key === '' && ui.type === 'password', '제작자 서버 칸 이상', ui);
      assert(await page.isHidden('.consent'), '제작자 서버인데 동의 칸이 보임');
      assert(/키 없이/.test(ui.hint) && /한도/.test(ui.hint), '방식 설명 이상', ui.hint);

      const prefilled = await page.inputValue('#relayUrl');
      assert(prefilled === 'https://zeta-extension-relay.vercel.app', '배포한 제작자 서버 주소가 미리 채워지지 않음', prefilled);
      await page.fill('#relayUrl', 'https://zst-relay.test');
      await page.fill('#apiKey', 'code-9999');
      apiMock.handler = (c) => (c.path === '/api/status' ? { status: 200, json: { ok: true, models: ['gemini-flash-lite-latest'], limit: 500, remaining: 42 } } : null);
      await page.click('#test');
      await page.waitForSelector('[data-role="test-status"][data-tone="ok"]');
      const tested = await page.textContent('[data-role="test-status"]');
      const sc = apiMock.calls.find((c) => c.path === '/api/status');
      assert(sc && sc.method === 'GET' && sc.headers['x-relay-code'] === 'code-9999', '연결 확인 요청 이상', sc && sc.headers);
      assert(/오늘 남은 횟수 42번/.test(tested), '남은 횟수 안내 이상', tested);
      const models = await page.$$eval('#model option', (os) => os.map((o) => o.value));
      assert(models.join() === 'gemini-flash-lite-latest', '서버가 허용한 모델로 채우지 않음', models);

      await page.click('#save');
      await page.click('#save');
      await page.waitForSelector('[data-role="save-status"][data-tone="ok"]');
      const st = (await currentSW(ctx).evaluate(() => chrome.storage.local.get('zst:settings')))['zst:settings'];
      assert(st.mode === 'relay' && st.relayUrl === 'https://zst-relay.test' && st.relayCode === 'code-9999' && st.relayModel === 'gemini-flash-lite-latest', '제작자 서버 설정 저장 이상', st);
      assert(st.geminiKey === 'AIza-keep', 'Gemini 키가 지워짐', st);
      const saved = await page.textContent('[data-role="save-status"]');
      const seg = await page.evaluate(() => { const g = document.querySelector('.seg'); const b = [...g.querySelectorAll('.seg-btn')].map((x) => x.getBoundingClientRect()); return { oneRow: b.every((r) => Math.abs(r.top - b[0].top) < 2), fits: g.getBoundingClientRect().right <= g.closest('.card').getBoundingClientRect().right }; });
      assert(seg.oneRow && seg.fits, '방식 버튼 4개가 한 줄에 들어가지 않음', seg);
      await page.evaluate(() => window.scrollTo(0, 0));
      await shot(page, 'm9-08-options-relay');

      await page.click('.seg-btn[data-mode="gemini"]');
      const back = await page.evaluate(() => ({ key: document.querySelector('#apiKey').value, label: document.querySelector('[data-role="key-label"]').textContent, urlShown: !document.querySelector('[data-role="relay-url-field"]').hidden }));
      assert(back.key === 'AIza-keep' && back.label === 'API 키' && !back.urlShown, 'Gemini로 돌아갔을 때 칸 이상(코드가 키 칸에 남는 등)', back);
      return `${tested} · ${saved}`;
    },
  },
  {
    id: 'M9-09', ref: 'FR-02·D111', name: '설치 직후(설정 없음): 제작자 서버로 켜져 있어 동의·코드 없이 AI 답변을 바로 기록하고, 설정 화면도 제작자 서버를 보여 준다',
    async run({ page, ctx, extId }) {
      await currentSW(ctx).evaluate(() => chrome.storage.local.remove('zst:settings'));
      const ok = { emotions: [{ speaker: '나레이션', emotion: 'surprise', intensity: 2 }], nodes: [] };
      apiMock.handler = (c) => (c.host === 'zeta-extension-relay.vercel.app' && c.path === '/api/generate' ? geminiReply(ok, { model: 'gemini-relay-live-001' }) : null);
      await open(page);
      const demoBadge = await page.evaluate(() => document.querySelector('#zst-root').shadowRoot.querySelector('[data-role="demo"]:not([hidden])') != null);
      await say(page, ctx, '처음 써 본다');
      const c = apiMock.calls.find((x) => x.host === 'zeta-extension-relay.vercel.app');
      assert(c && c.method === 'POST' && c.path === '/api/generate' && !c.headers['x-goog-api-key'] && c.body.model === 'gemini-flash-lite-latest', '설치 직후 제작자 서버로 보내지 않음', c && { path: c.path, model: c.body && c.body.model });
      const e = (await readRoom(ctx, ROOMS.A)).messages.filter((m) => m.role === 'ai').at(-1).extract;
      assert(e.status === 'done' && e.source === 'gemini' && e.model === 'gemini-relay-live-001', '설치 직후 기록 이상', e);

      await page.goto(`chrome-extension://${extId}/options/index.html`);
      await page.waitForSelector('.seg-btn[data-mode="relay"][aria-checked="true"]');
      const ui = await page.evaluate(() => ({ url: document.querySelector('#relayUrl').value, consentHidden: document.querySelector('.consent').hidden, model: document.querySelector('#model').value }));
      assert(ui.url === 'https://zeta-extension-relay.vercel.app' && ui.consentHidden && ui.model === 'gemini-flash-lite-latest', '설정 화면 첫 상태 이상', ui);
      return `데모 표시 ${demoBadge ? '있음' : '없음'} · ${c.path} · ${e.model}`;
    },
  },
];
