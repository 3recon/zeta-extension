// M3 추출·감정 태깅: FR-02(노드 추출), FR-14(감정 분류 태깅), 데모 모드, 옵션 화면(API 키·동의)
import {
  ROOMS, URLS, waitFor, waitConnected, shot, assert,
  chatFrame, readRoom, sendViaUI, apiMock, claudeReply, setSettings, suggestState,
} from '../harness.mjs';

const EMO = ['joy', 'trust', 'fear', 'surprise', 'sadness', 'disgust', 'anger', 'anticipation'];
const CLAUDE = { mode: 'claude', apiKey: 'sk-ant-test-0000', model: 'claude-opus-5-5', consent: true, consentAt: '2026-12-11T00:00:00Z' };

async function open(page, roomId = ROOMS.A) {
  await page.goto(URLS.room(roomId));
  await waitConnected(page, roomId);
  await waitFor(async () => ({ ok: !!(await chatFrame(page)?.$('[data-key^="message-MESSAGE-"]')) }), { label: '모의 대화 렌더' });
}

// 추출이 끝날 때까지(done 또는 error)
async function waitExtract(page, state = 'done', label = `추출 ${state}`) {
  return waitFor(async () => {
    const s = await suggestState(page);
    return { ok: s && s.extractState === state, value: s };
  }, { label, timeout: 12000 });
}

const lastAi = (room) => room.messages.filter((m) => m.role === 'ai').pop();

export default [
  {
    id: 'M3-01', ref: 'FR-02·FR-14', name: '데모 모드: 답변이 끝나면 후보 0~3개와 화자별 감정 태그를 만들고, 외부로 보내지 않는다',
    async run({ page, ctx }) {
      await open(page);
      await sendViaUI(page, '장부를 집어 든다');
      const { value: s } = await waitExtract(page);
      const room = await readRoom(ctx, ROOMS.A);
      const ai = lastAi(room);
      const nodes = room.nodes.filter((n) => n.status === 'suggested');
      assert(nodes.length >= 1 && nodes.length <= 3, '후보 수가 0~3 밖이거나 0개', nodes.map((n) => n.name));
      assert(nodes.every((n) => n.kind === 'event' || n.kind === 'item'), 'v3 종류(사건·물품) 밖의 후보', nodes.map((n) => n.kind));
      const book = nodes.find((n) => n.name === '장부');
      assert(book && book.kind === 'item', '장부 후보 없음/종류 이상', nodes);
      const ev = nodes.find((n) => n.kind === 'event');
      assert(ev && ev.name === '장부 감추기' && ev.place === '주막' && ev.state === 'open' && ev.links.includes('장부'), '사건 후보(장부 감추기) 필드 이상', ev);
      for (const n of nodes) {
        assert(ai.text.includes(n.quote) || ai.segments.some((g) => g.text.includes(n.quote)), '원문 일부가 실제 원문에 없음', n);
        assert(n.appearances.length === 1 && n.appearances[0].turn === ai.turn, '등장 기록 이상', n.appearances);
        assert(EMO.includes(n.emotion.emotion) && [1, 2, 3].includes(n.emotion.intensity), '노드 감정 태그 이상', n.emotion);
        assert(n.reinject && n.summary && n.sourceId === ai.id && n.turn === ai.turn && n.source === 'demo', '노드 필드 이상', n);
      }
      assert(book.emotion.emotion === 'fear' && book.emotion.speaker === '주모', '장부 장면 감정(주모·두려움) 이상', book.emotion);
      assert(/주모가 두려워하며 감추던 장부/.test(book.reinject), '회상 구절에 당시 감정이 없음', book.reinject);
      const jumo = (ai.emotions || []).find((e) => e.speaker === '주모');
      assert(jumo && jumo.emotion === 'fear', '답변 감정 태그에 주모(두려움) 없음', ai.emotions);
      assert(ai.segments && ai.segments.some((g) => g.speaker === '주모') && ai.segments.some((g) => g.speaker === null), '서술·대사 블록 분리 이상', ai.segments);
      assert(apiMock.calls.length === 0, '데모 모드에서 외부 API 요청이 나감', apiMock.calls.map((c) => c.url));
      assert(s.count === String(nodes.length) && s.items.length === nodes.length, '패널 개수·목록 불일치', s);
      assert(/데모 모드 · 후보 \d개 찾음/.test(s.extract), '추출 상태 표시 이상', s.extract);
      const it = s.items.find((x) => x.name === '장부');
      assert(it.kind === '물품' && it.emo === '두려움 ' + book.emotion.intensity && it.who === '주모', '패널 항목 표시 이상', it);
      assert(it.border === 'rgb(63, 191, 143)', '감정 색(두려움) 테두리 이상', it.border);
      await shot(page, 'm3-01-demo');
      return s.items.map((x) => `${x.kind}:${x.name}(${x.emo})`).join(', ');
    },
  },
  {
    id: 'M3-02', ref: 'FR-02', name: '같은 이름이 다시 나와도 후보를 중복으로 만들지 않는다',
    async run({ page, ctx }) {
      await open(page);
      await sendViaUI(page, '첫째 행동');
      await waitExtract(page);
      await sendViaUI(page, '둘째 행동');
      await waitFor(async () => {
        const r = await readRoom(ctx, ROOMS.A);
        return { ok: r.messages.filter((m) => m.role === 'ai' && m.extract).length === 2 };
      }, { label: '두 번째 추출 완료', timeout: 12000 });
      const r = await readRoom(ctx, ROOMS.A);
      const names = r.nodes.map((n) => n.name);
      assert(new Set(names).size === names.length, '같은 이름 노드 중복', names);
      const [first, second] = r.messages.filter((m) => m.role === 'ai');
      const firstNames = r.nodes.filter((n) => n.sourceId === first.id).map((n) => n.name);
      const secondNames = r.nodes.filter((n) => n.sourceId === second.id).map((n) => n.name);
      // 두 답변 모두 같은 장면이다. 두 번째 답변은 새 후보를 만들지 않고 같은 기억에 등장 기록을 더한다(FR-08)
      assert(second.extract.status === 'done' && firstNames.includes('장부') && !secondNames.some((n) => firstNames.includes(n)), '두 번째 답변에서 같은 이름 후보가 다시 생김', { firstNames, secondNames });
      const book = r.nodes.find((n) => n.name === '장부');
      assert(book.appearances.map((a) => a.turn).join() === '1,2', '같은 기억에 등장 기록이 쌓이지 않음', book.appearances);
      return `1번째 ${firstNames.join(', ')} · 2번째 새 후보 ${secondNames.join(', ') || '없음'}`;
    },
  },
  {
    id: 'M3-03', ref: 'FR-02·FR-14', name: '답변을 다시 생성하면 그 답변의 제안 후보를 새 결과로 바꾼다',
    async run({ page, ctx }) {
      await open(page);
      await sendViaUI(page, '주모를 다그친다');
      await waitExtract(page);
      const before = await readRoom(ctx, ROOMS.A);
      assert(before.nodes.find((n) => n.name === '장부').emotion.emotion === 'fear', '전제: 처음 장부는 두려움');
      await chatFrame(page).evaluate(() => window.__mock.regenerate());
      const { value: r } = await waitFor(async () => {
        const v = await readRoom(ctx, ROOMS.A);
        const ai = lastAi(v);
        return { ok: ai.text.startsWith('(다시 생성)') && ai.extract && ai.extract.status === 'done', value: v };
      }, { label: '다시 생성 후 추출', timeout: 12000 });
      const ai = lastAi(r);
      const books = r.nodes.filter((n) => n.name === '장부');
      assert(books.length === 1 && books[0].emotion.emotion === 'anger' && books[0].sourceHash === ai.hash, '다시 생성한 답변의 장부(분노)로 바뀌지 않음', books);
      assert(!r.nodes.some((n) => n.sourceHash !== ai.hash), '예전 답변의 제안 후보가 남음', r.nodes.map((n) => [n.name, n.sourceHash]));
      assert((ai.emotions || []).some((e) => e.emotion === 'anger'), '다시 생성한 답변의 감정 태그 이상', ai.emotions);
      return `장부: 두려움 → ${books[0].emotion.emotion} ${books[0].emotion.intensity}`;
    },
  },
  {
    id: 'M3-04', ref: 'FR-02·FR-14', name: 'Claude 모드: 요청 형식(키·버전·JSON 스키마·대체 모델)과 결과 검사(최대 3개·원문 보정·강도순)',
    async run({ page, ctx }) {
      await setSettings(ctx, CLAUDE);
      apiMock.handler = (c) => c.path === '/v1/messages' ? claudeReply({
        emotions: [{ speaker: '주모', emotion: 'fear', intensity: 3 }, { speaker: '서술', emotion: 'rage', intensity: 2 }],
        nodes: [
          { kind: 'item', name: '수결', aliases: [], summary: '김 진사의 서명', place: '', people: [], state: 'open', links: ['장부'], quote: '장부 귀퉁이에 김 진사의 수결이 보인다.', speaker: '서술', emotion: 'surprise', intensity: 1, reinject: '장부에 남은 김 진사의 수결' },
          { kind: 'item', name: '장부', aliases: ['외상 장부'], summary: '외상 장부', place: '주막', people: [], state: 'open', links: ['장부 감추기'], quote: '주모가 장부를 감췄다(원문에 없는 문장)', speaker: '주모', emotion: 'fear', intensity: 3, reinject: '주모가 두려워하며 감추던 장부' },
          { kind: 'event', name: '장부 감추기', aliases: [], summary: '주모가 장부를 치마폭에 감췄다', place: '주막', people: ['주모'], state: 'open', links: ['장부'], quote: '주모가 몸을 벌벌 떨며 장부를 치마폭에 감춘다.', speaker: '주모', emotion: 'fear', intensity: 2, reinject: '주모가 장부를 감췄던 일' },
          { kind: 'person', name: '김 진사', summary: '외상을 진 양반', quote: '장부 귀퉁이에 김 진사의 수결이 보인다.', speaker: '서술', emotion: 'anticipation', intensity: 2, reinject: '외상을 진 김 진사' },
          { kind: 'event', name: '부엌 도주', aliases: [], summary: '주모가 부엌으로 달아났다', place: '', people: [], state: 'open', links: [], quote: '없음', speaker: '서술', emotion: 'fear', intensity: 1, reinject: '부엌' },
          { kind: 'monster', name: '이상한 종류', summary: 'x', quote: 'x', speaker: 'x', emotion: 'fear', intensity: 1, reinject: 'x' },
        ],
      }) : { status: 404, json: {} };
      await open(page);
      await sendViaUI(page, '장부를 보여 달라고 한다');
      const { value: s } = await waitExtract(page);
      const call = apiMock.calls.find((c) => c.path === '/v1/messages' && c.method === 'POST');
      assert(call, 'Messages API 요청 없음', apiMock.calls);
      const h = call.headers;
      assert(h['x-api-key'] === CLAUDE.apiKey && h['anthropic-version'] === '2026-10-21' && h['anthropic-dangerous-direct-browser-access'] === 'true', '요청 헤더 이상', h);
      assert(h['anthropic-beta'] === 'server-side-fallback-2026-07-01' && call.body.fallbacks === 'default', 'Opus 대체 모델 설정 이상', { beta: h['anthropic-beta'], fb: call.body.fallbacks });
      assert(call.body.model === 'claude-opus-5-5' && call.body.output_config.format.type === 'json_schema' && !('temperature' in call.body), '요청 본문 이상', call.body);
      const nodeSchema = call.body.output_config.format.schema.properties.nodes.items;
      assert(nodeSchema.properties.kind.enum.join() === 'event,item' && ['place', 'people', 'state', 'links', 'aliases'].every((k) => nodeSchema.required.includes(k)), 'v3 스키마(사건·물품 필드) 아님', nodeSchema);
      const content = call.body.messages[0].content;
      assert(/\[주모\] "이, 이건/.test(content) && /\[서술\]/.test(content) && /장부를 보여 달라고 한다/.test(content), '요청에 화자 표시·직전 메시지 없음', content);
      assert(/# 이미 있는 기억\n\(없음\)/.test(content) && /# 지금 위치/.test(content), '요청에 이미 있는 기억·지금 위치 없음', content);
      assert(apiMock.calls.filter((c) => c.path === '/v1/messages' && c.method === 'POST').length === 1, '메시지당 호출 1회 위반');

      const r = await readRoom(ctx, ROOMS.A);
      const ai = lastAi(r);
      const nodes = r.nodes;
      assert(nodes.length === 3 && nodes.some((n) => n.name === '장부 감추기' && n.kind === 'event' && n.place === '주막'), '최대 3개 제한 위반 또는 사건 누락', nodes.map((n) => n.name));
      assert(nodes[0].name === '장부' && nodes[0].emotion.intensity === 3, '강도순 정렬 위반', nodes.map((n) => [n.name, n.emotion.intensity]));
      assert(!nodes.some((n) => n.name === '이상한 종류' || n.name === '김 진사'), '잘못된 종류·인물 노드를 걸러내지 못함', nodes.map((n) => n.name));
      assert(nodes.every((n) => ai.text.includes(n.quote) && n.source === 'claude'), '원문 보정 실패', nodes.map((n) => n.quote));
      assert(ai.emotions.length === 1 && ai.emotions[0].speaker === '주모', '잘못된 감정 값을 걸러내지 못함', ai.emotions);
      assert(/^Claude · 후보 3개 찾음$/.test(s.extract), '추출 상태 표시 이상', s.extract);
      return `${nodes.map((n) => n.name).join(', ')} · ${s.extract}`;
    },
  },
  {
    id: 'M3-05', ref: 'FR-02', name: 'Claude 모드 오류(잘못된 키·거절)는 패널에 알리고 데모로 몰래 바꾸지 않는다',
    async run({ page, ctx }) {
      await setSettings(ctx, CLAUDE);
      apiMock.handler = () => ({ status: 401, json: { type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } } });
      await open(page);
      await sendViaUI(page, '첫째 행동');
      const { value: s1 } = await waitExtract(page, 'error');
      assert(/API 키가 올바르지 않아요/.test(s1.extract), '401 안내 이상', s1.extract);
      let r = await readRoom(ctx, ROOMS.A);
      assert(r.nodes.length === 0 && lastAi(r).extract.code === 'auth', '오류인데 후보가 생김(데모로 바뀜 의심)', r.nodes);

      apiMock.handler = () => claudeReply({ emotions: [], nodes: [] }, { stop_reason: 'refusal' });
      await sendViaUI(page, '둘째 행동');
      const { value: s2 } = await waitFor(async () => {
        const v = await suggestState(page);
        return { ok: /거절/.test(v.extract), value: v };
      }, { label: '거절 안내', timeout: 12000 });
      r = await readRoom(ctx, ROOMS.A);
      assert(r.nodes.length === 0 && lastAi(r).extract.code === 'refusal', '거절 처리 이상', lastAi(r).extract);
      return `${s1.extract} / ${s2.extract}`;
    },
  },
  {
    id: 'M3-06', ref: '개인정보', name: '전송 동의가 없으면 Claude 모드여도 대화를 보내지 않는다',
    async run({ page, ctx }) {
      await setSettings(ctx, { ...CLAUDE, consent: false, consentAt: null });
      apiMock.handler = () => claudeReply({ emotions: [], nodes: [] });
      await open(page);
      await sendViaUI(page, '장부를 펼친다');
      const { value: s } = await waitExtract(page, 'error');
      assert(apiMock.calls.length === 0, '동의 없이 API 요청이 나감', apiMock.calls.map((c) => c.url));
      assert(/동의/.test(s.extract), '동의 안내 없음', s.extract);
      return s.extract;
    },
  },
  {
    id: 'M3-07', ref: 'API 키·개인정보', name: '옵션 화면: 기본 데모, 키·동의 없으면 저장 안 됨, 키는 가려 보이고 저장소에만 남는다, 연결 확인',
    async run({ page, ctx, extId }) {
      await page.goto(`chrome-extension://${extId}/options/index.html`);
      await page.waitForSelector('.seg-btn[data-mode="demo"][aria-checked="true"]');
      const tokens = await page.evaluate(() => ({
        bg: getComputedStyle(document.body).backgroundColor,
        font: getComputedStyle(document.body).fontFamily,
        primary: getComputedStyle(document.querySelector('#save')).backgroundColor,
        radius: getComputedStyle(document.querySelector('.card')).borderRadius,
        keyType: document.querySelector('#apiKey').type,
      }));
      assert(tokens.bg === 'rgb(21, 21, 22)' && /Pretendard/.test(tokens.font) && tokens.primary === 'rgb(103, 40, 255)' && tokens.radius === '16px', '제타 디자인 토큰 미사용', tokens);
      assert(tokens.keyType === 'password', 'API 키가 가려지지 않음');

      await page.click('.seg-btn[data-mode="claude"]');
      await page.click('#save');
      await page.waitForSelector('[data-role="save-status"][data-tone="error"]');
      await page.fill('#apiKey', 'sk-ant-test-1234');
      await page.click('#save');
      const noConsent = await page.textContent('[data-role="save-status"]');
      assert(/동의/.test(noConsent), '동의 없이 저장됨', noConsent);
      let st = await ctx.serviceWorkers().at(-1).evaluate(() => chrome.storage.local.get('zst:settings'));
      assert(!st['zst:settings'] || st['zst:settings'].mode !== 'claude', '동의 없이 Claude 모드가 저장됨', st);

      apiMock.handler = (c) => c.path.startsWith('/v1/models/') ? { status: 200, json: { id: 'claude-opus-5-5', display_name: 'Claude Opus 5.5' } } : { status: 404, json: {} };
      await page.click('#test');
      await page.waitForSelector('[data-role="test-status"][data-tone="ok"]');
      const testCall = apiMock.calls.find((c) => c.path === '/v1/models/claude-opus-5-5');
      assert(testCall && testCall.headers['x-api-key'] === 'sk-ant-test-1234', '연결 확인 요청 이상', apiMock.calls);

      await page.check('#consent');
      await page.selectOption('#model', 'claude-haiku-5-5');
      await page.click('#save');
      await page.waitForSelector('[data-role="save-status"][data-tone="ok"]');
      st = (await ctx.serviceWorkers().at(-1).evaluate(() => chrome.storage.local.get('zst:settings')))['zst:settings'];
      assert(st.mode === 'claude' && st.consent === true && st.consentAt && st.apiKey === 'sk-ant-test-1234' && st.model === 'claude-haiku-5-5', '설정 저장 이상', st);
      await shot(page, 'm3-07-options');
      return `${await page.textContent('[data-role="test-status"]')} · 저장 ${st.mode}/${st.model}`;
    },
  },
  {
    id: 'M3-08', ref: 'FR-02', name: 'Haiku 모델은 서버 대체 모델 설정 없이 호출한다',
    async run({ page, ctx }) {
      await setSettings(ctx, { ...CLAUDE, model: 'claude-haiku-5-5' });
      apiMock.handler = () => claudeReply({ emotions: [{ speaker: '주모', emotion: 'fear', intensity: 2 }], nodes: [] }, { model: 'claude-haiku-5-5' });
      await open(page);
      await sendViaUI(page, '장부를 본다');
      await waitExtract(page);
      const call = apiMock.calls.find((c) => c.path === '/v1/messages');
      assert(call.body.model === 'claude-haiku-5-5' && !('fallbacks' in call.body) && !call.headers['anthropic-beta'], 'Haiku 요청에 대체 모델 설정이 붙음', { body: call.body.fallbacks, beta: call.headers['anthropic-beta'] });
      return 'fallbacks 없음';
    },
  },
  {
    id: 'M3-09', ref: '설정', name: '패널의 "설정" 버튼이 옵션 화면을 연다',
    async run({ page, ctx, extId }) {
      await open(page);
      const opened = ctx.waitForEvent('page', { timeout: 8000 });
      await page.evaluate(() => document.getElementById('zst-root').shadowRoot.querySelector('[data-role="options"]').click());
      const p = await opened;
      await p.waitForLoadState();
      assert(p.url() === `chrome-extension://${extId}/options/index.html`, '옵션 화면이 아님', p.url());
      await p.close();
      return p.url().replace(extId, '<id>');
    },
  },
];
