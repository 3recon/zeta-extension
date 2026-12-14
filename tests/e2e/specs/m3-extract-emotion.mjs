// M3 추출·감정 태깅: FR-02(사건 추출·중요도), FR-03(자동 기록), FR-14(감정 분류 태깅), 데모 모드, 옵션 화면(API 키·동의)
import {
  ROOMS, URLS, waitFor, waitConnected, shot, assert,
  chatFrame, readRoom, sendViaUI, apiMock, claudeReply, setSettings, suggestState, memoryState,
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
    id: 'M3-01', ref: 'FR-02·FR-03·FR-14', name: '데모 모드: 답변이 끝나면 이야기를 바꾼 사건이 감정과 함께 타임라인에 바로 기록되고, 외부로 보내지 않는다',
    async run({ page, ctx }) {
      await open(page);
      await sendViaUI(page, '장부를 집어 든다');
      const { value: s } = await waitExtract(page);
      const room = await readRoom(ctx, ROOMS.A);
      const ai = lastAi(room);
      assert(room.nodes.length >= 1 && room.nodes.length <= 3, '사건 수가 1~3 밖', room.nodes.map((n) => n.name));
      assert(room.nodes.every((n) => n.kind === 'event'), '사건 밖의 종류가 생김(v4는 사건만)', room.nodes.map((n) => n.kind));
      const ev = room.nodes.find((n) => n.name === '장부 감추기');
      assert(ev && ev.status === 'confirmed' && ev.recordedBy === 'auto' && ev.importance === 3, '사건이 타임라인에 바로 기록되지 않음', ev);
      assert(ev.place === '주막' && ev.state === 'open' && ev.people.includes('주모'), '사건 필드 이상', ev);
      assert(ai.text.includes(ev.quote) || ai.segments.some((g) => g.text.includes(ev.quote)), '원문 일부가 실제 원문에 없음', ev.quote);
      assert(ev.appearances.length === 1 && ev.appearances[0].turn === ai.turn && ev.recordedTurn === ai.turn, '등장 기록 이상', ev.appearances);
      assert(EMO.includes(ev.emotion.emotion) && [1, 2, 3].includes(ev.emotion.intensity) && ev.emotion.speaker === '주모' && ev.emotion.emotion === 'fear', '사건 감정 태그 이상', ev.emotion);
      assert(ev.reinject && ev.summary && ev.sourceId === ai.id && ev.source === 'demo', '사건 필드 이상', ev);
      const jumo = (ai.emotions || []).find((e) => e.speaker === '주모');
      assert(jumo && jumo.emotion === 'fear', '답변 감정 태그에 주모(두려움) 없음', ai.emotions);
      assert(ai.segments && ai.segments.some((g) => g.speaker === '주모') && ai.segments.some((g) => g.speaker === null), '서술·대사 블록 분리 이상', ai.segments);
      assert(apiMock.calls.length === 0, '데모 모드에서 외부 API 요청이 나감', apiMock.calls.map((c) => c.url));
      assert(s.extract === '데모 모드 · 새로 기록 1개', '추출 상태 표시 이상', s.extract);
      const m = await memoryState(page);
      const st = m.stations.find((x) => x.name === '장부 감추기');
      assert(st && st.fresh === 'New' && st.border !== 'rgb(63, 191, 143)' && st.borderW === '1px' && m.draftInLeft, '타임라인의 New 강조 이상(왼쪽 감정 색 띠는 없어야 함, D99)', st);
      await shot(page, 'm3-01-demo');
      return `${room.nodes.map((n) => `${n.name}(중요도 ${n.importance}, ${n.emotion.emotion})`).join(', ')} · ${s.extract}`;
    },
  },
  {
    id: 'M3-02', ref: 'FR-02·FR-08', name: '같은 사건이 다시 나오면 새로 기록하지 않고 다시 등장으로 쌓는다',
    async run({ page, ctx }) {
      await open(page);
      await sendViaUI(page, '첫째 행동');
      await waitExtract(page);
      await sendViaUI(page, '둘째 행동');
      const { value: s } = await waitFor(async () => {
        const r = await readRoom(ctx, ROOMS.A);
        const v = await suggestState(page);
        return { ok: r.messages.filter((m) => m.role === 'ai' && m.extract).length === 2 && v.extractState === 'done', value: v };
      }, { label: '두 번째 추출 완료', timeout: 12000 });
      const r = await readRoom(ctx, ROOMS.A);
      const names = r.nodes.map((n) => n.name);
      assert(new Set(names).size === names.length, '같은 이름 사건 중복', names);
      const ev = r.nodes.find((n) => n.name === '장부 감추기');
      assert(ev.appearances.map((a) => a.turn).join() === '1,2' && ev.recordedTurn === 1, '같은 사건에 다시 등장이 쌓이지 않음', ev.appearances);
      assert(s.extract === '데모 모드 · 다시 등장 1개', '다시 등장 표시 이상', s.extract);
      const m = await memoryState(page);
      assert(m.stations.length === 1 && m.stations[0].turn === '1턴 · 2턴 다시 등장' && !m.stations[0].fresh, '역 표시(다시 등장) 이상', m.stations);
      return `${ev.name} 등장 ${ev.appearances.map((a) => `${a.turn}턴`).join(', ')} · ${s.extract}`;
    },
  },
  {
    id: 'M3-03', ref: 'FR-02·FR-14', name: '답변을 다시 생성하면 그 답변에서만 나온 자동 기록을 지우고 새 결과로 바꾼다',
    async run({ page, ctx }) {
      await open(page);
      await sendViaUI(page, '주모를 다그친다');
      await waitExtract(page);
      const before = await readRoom(ctx, ROOMS.A);
      assert(before.nodes.some((n) => n.name === '장부 감추기' && n.status === 'confirmed'), '전제: 장부 감추기 기록');
      await chatFrame(page).evaluate(() => window.__mock.regenerate());
      const { value: r } = await waitFor(async () => {
        const v = await readRoom(ctx, ROOMS.A);
        const ai = lastAi(v);
        return { ok: ai.text.startsWith('(다시 생성)') && ai.extract && ai.extract.status === 'done', value: v };
      }, { label: '다시 생성 후 추출', timeout: 12000 });
      const ai = lastAi(r);
      assert(!r.nodes.some((n) => n.sourceHash !== ai.hash), '예전 답변에서만 나온 자동 기록이 남음', r.nodes.map((n) => [n.name, n.sourceHash]));
      assert((ai.emotions || []).some((e) => e.emotion === 'anger'), '다시 생성한 답변의 감정 태그 이상', ai.emotions);
      const m = await waitFor(async () => { const v = await memoryState(page); return { ok: v.stations.length === 0, value: v }; }, { label: '타임라인에서 빠짐' });
      return `다시 생성 → 기록 ${r.nodes.length}개 · 감정 ${ai.emotions.map((e) => e.emotion).join(',')} · 역 ${m.value.stations.length}개`;
    },
  },
  {
    id: 'M3-04', ref: 'FR-02·FR-03·FR-14', name: 'Claude 모드: 요청 형식(키·버전·JSON 스키마·중요도·대체 모델)과 결과 검사(사건만·최대 3개·원문 보정·중요도순·중요도 3만 바로 기록, 2·1은 대기열)',
    async run({ page, ctx }) {
      await setSettings(ctx, CLAUDE);
      const ev = (o) => ({ aliases: [], place: '', people: [], state: 'open', links: [], speaker: '서술', emotion: 'fear', intensity: 1, reinject: o.name, summary: o.name, importance: 2, ...o });
      apiMock.handler = (c) => c.path === '/v1/messages' ? claudeReply({
        emotions: [{ speaker: '주모', emotion: 'fear', intensity: 3 }, { speaker: '서술', emotion: 'rage', intensity: 2 }],
        nodes: [
          ev({ name: '수결 발견', summary: '장부에서 김 진사의 수결을 보았다', quote: '장부 귀퉁이에 김 진사의 수결이 보인다.', emotion: 'surprise', importance: 1 }),
          { kind: 'item', name: '장부', aliases: [], summary: '외상 장부', quote: '장부', speaker: '주모', emotion: 'fear', intensity: 3, reinject: '장부', importance: 3 },
          ev({ name: '장부 감추기', summary: '주모가 장부를 치마폭에 감췄다', place: '주막', people: ['주모'], quote: '주모가 장부를 감췄다(원문에 없는 문장)', speaker: '주모', intensity: 2, importance: 3 }),
          { kind: 'person', name: '김 진사', summary: '외상을 진 양반', quote: 'x', speaker: '서술', emotion: 'anticipation', intensity: 2, reinject: 'x' },
          ev({ name: '부엌 도주', quote: '없음', intensity: 3, importance: 2 }),
          ev({ name: '네 번째 사건', quote: '없음', importance: 1 }),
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
      assert(!nodeSchema.properties.kind && nodeSchema.properties.importance.enum.join() === '1,2,3' && ['place', 'people', 'state', 'links', 'aliases', 'importance'].every((k) => nodeSchema.required.includes(k)), 'v4 스키마(사건만·중요도) 아님', nodeSchema);
      assert(/사건만 고른다/.test(call.body.system) && /importance: 3 = /.test(call.body.system) && /바로 타임라인에 들어간다/.test(call.body.system), '지시문에 사건만·중요도·자동 기록 설명 없음');
      assert(/도착한 곳이나 지나간 곳이 아니라 사건이 벌어진 곳을 고른다/.test(call.body.system) && /2~3어절로 짧게/.test(call.body.system) && /현장 도착, 소집, 보고처럼 이야기를 진행시키기만 하는 일은 3이 아니다/.test(call.body.system), '장소 규칙(D98)·중요도 3 기준(D97)이 지시문에 없음');
      const content = call.body.messages[0].content;
      assert(/\[주모\] "이, 이건/.test(content) && /\[서술\]/.test(content) && /장부를 보여 달라고 한다/.test(content), '요청에 화자 표시·직전 메시지 없음', content);
      assert(/# 이미 있는 기억\n\(없음\)/.test(content) && /# 지금 위치/.test(content), '요청에 이미 있는 기억·지금 위치 없음', content);
      assert(apiMock.calls.filter((c) => c.path === '/v1/messages' && c.method === 'POST').length === 1, '메시지당 호출 1회 위반');

      const r = await readRoom(ctx, ROOMS.A);
      const ai = lastAi(r);
      const names = r.nodes.map((n) => `${n.name}:${n.status}`);
      assert(names.join() === '장부 감추기:confirmed,부엌 도주:suggested,수결 발견:suggested', '중요도순 3개·자동 기록·대기열 이상', names);
      assert(!r.nodes.some((n) => ['장부', '김 진사', '네 번째 사건'].includes(n.name)), '물품·인물·넷째 사건을 걸러내지 못함', names);
      assert(r.nodes.every((n) => ai.text.includes(n.quote) && n.source === 'claude' && n.kind === 'event'), '원문 보정 실패', r.nodes.map((n) => n.quote));
      assert(ai.emotions.length === 1 && ai.emotions[0].speaker === '주모', '잘못된 감정 값을 걸러내지 못함', ai.emotions);
      assert(s.extract === 'Claude · 새로 기록 1개' && s.queued === 2, '추출 상태·대기열 수 이상', s);
      const m = await memoryState(page);
      assert(m.stations.length === 1 && !m.stations.some((x) => ['수결 발견', '부엌 도주'].includes(x.name)), '대기열 사건이 타임라인에 보임', m.stations.map((x) => x.name));
      return `${names.join(', ')} · ${s.extract}`;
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
      assert(r.nodes.length === 0 && lastAi(r).extract.code === 'auth', '오류인데 사건이 기록됨(데모로 바뀜 의심)', r.nodes);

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
