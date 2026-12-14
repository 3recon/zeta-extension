// M4 스토리 타임라인(v4): FR-03 자동 기록(중요도·대기열), FR-04 직접 기억하기, FR-07 v3 기록 이전, FR-08 같은 사건 합치기,
// FR-22 사건 노선도, 시연용 이야기 불러오기(D53·D90), 두 패널 구조(D86)
// 모의 핑퐁 페이지에서 사용자 글을 '!'로 시작하면 그 글이 AI 답변이 된다('|' 블록, '화자:' 대사).
import {
  ROOMS, URLS, waitFor, waitConnected, shot, assert,
  chatFrame, readRoom, sendViaUI, apiMock, claudeReply, setSettings, suggestState, memoryState, clickPanel, currentSW,
} from '../harness.mjs';

const CLAUDE = { mode: 'claude', apiKey: 'sk-ant-test-0000', model: 'claude-opus-5-5', consent: true, consentAt: '2026-12-11T00:00:00Z' };
// 같은 본문은 같은 메시지로 보므로(해시) 매번 다르게 쓴다
const QUIET = (i) => `!평온한 하루가 지나간다. (${i})`;

async function open(page, roomId = ROOMS.A) {
  await page.goto(URLS.room(roomId));
  await waitConnected(page, roomId);
  await waitFor(async () => ({ ok: !!(await chatFrame(page)?.$('[data-key^="message-MESSAGE-"]')) }), { label: '모의 대화 렌더' });
}

// 보내고, 그 답변의 추출이 저장되고 패널에 반영될 때까지 기다린다
async function say(page, ctx, text, roomId = ROOMS.A) {
  const before = (await readRoom(ctx, roomId)).messages.filter((m) => m.role === 'ai').length;
  await sendViaUI(page, text);
  const { value } = await waitFor(async () => {
    const r = await readRoom(ctx, roomId);
    const ais = r.messages.filter((m) => m.role === 'ai');
    const s = await suggestState(page);
    return { ok: ais.length === before + 1 && ais[ais.length - 1].extract && s.extractState !== 'running', value: r };
  }, { label: `추출 완료(${text.slice(0, 12)})`, timeout: 12000 });
  return value;
}

const nodeOf = (room, name) => room.nodes.find((n) => n.name === name);

async function waitMemory(page, pred, label) {
  return (await waitFor(async () => {
    const m = await memoryState(page);
    return { ok: !!m && pred(m), value: m };
  }, { label })).value;
}

// 시연용 이야기 불러오기
async function seed(page) {
  await waitMemory(page, (m) => m.seedButton, '불러오기 버튼');
  await clickPanel(page, '[data-role="seed"]');
  return waitMemory(page, (m) => m.stations.length === 7, '시연용 사건 7개');
}

export default [
  {
    id: 'M4-01', ref: 'FR-03·FR-22·D86', name: '왼쪽은 탭 없는 스토리 타임라인: 답변이 끝나면 사건이 알아서 역으로 기록되고, 다음 답변이 오면 새로 기록됨 표시가 사라진다',
    async run({ page, ctx }) {
      await open(page);
      const empty = await memoryState(page);
      assert(empty.tabs === 0 && empty.emptyTitle === '아직 기록된 사건이 없어요' && /알아서 기록돼요/.test(empty.emptyDesc) && empty.eventsN === '0', '빈 타임라인 안내 이상', empty);
      assert(/아직 퀘스트가 없어요/.test(empty.rightText) && !/후보|물품/.test(empty.rightText), '오른쪽 퀘스트 패널 빈 상태 이상', empty.rightText);
      await say(page, ctx, '장부를 집어 든다');
      let m = await waitMemory(page, (x) => x.stations.length === 1, '첫 역');
      const st = m.stations[0];
      assert(st.place === '주막' && st.name === '장부 감추기' && st.cur && st.here === '현재 위치' && !st.state && st.fresh === 'New', '첫 역 표시 이상(진행 중 배지는 없어야 함)', st);
      assert(!st.emo && st.borderW === '1px' && st.border !== 'rgb(63, 191, 143)', '역 카드에 감정 태그나 왼쪽 감정 색 띠가 남음(D96, D99)', st);
      assert(m.turn === '1턴' && m.eventsN === '1', '머리 턴·개수 이상', m);
      await shot(page, 'm4-01-recorded');
      await say(page, ctx, QUIET(1));
      m = await waitMemory(page, (x) => x.stations.length === 1 && !x.stations[0].fresh, '새로 기록됨 표시 사라짐');
      const s = await suggestState(page);
      assert(s.extract === '데모 모드 · 이번 답변에는 새로 기록할 사건이 없어요', '빈 답변 상태 줄 이상', s.extract);
      return `역 ${st.place}(${st.turn}) ${st.name} · 다음 답변: ${s.extract}`;
    },
  },
  {
    id: 'M4-02', ref: 'FR-03', name: '중요도 1 사건은 보이지 않는 대기열에 두었다가, 10턴 안에 다시 나오면 기록하고 아니면 버린다',
    async run({ page, ctx }) {
      await open(page);
      let r = await say(page, ctx, '!마을에 습격 소식이 돈다. 지난밤 도난 사건도 있었다고 한다.');
      assert(['습격', '도난'].every((n) => nodeOf(r, n) && nodeOf(r, n).status === 'suggested' && nodeOf(r, n).importance === 1), '중요도 1 사건이 대기열에 없음', r.nodes.map((n) => [n.name, n.status, n.importance]));
      let s = await suggestState(page);
      let m = await memoryState(page);
      assert(s.queued === 2 && m.stations.length === 0, '대기열 사건이 화면에 보임', { queued: s.queued, st: m.stations });
      await say(page, ctx, QUIET(1));
      r = await say(page, ctx, '!관아 앞에 습격의 흔적이 남아 있다.');
      const raid = nodeOf(r, '습격');
      assert(raid.status === 'confirmed' && raid.recordedBy === 'promoted' && raid.appearances.length === 2, '다시 나온 대기 사건이 기록되지 않음', raid);
      m = await waitMemory(page, (x) => x.stations.length === 1, '다시 등장으로 기록된 역');
      assert(m.stations[0].name === '습격' && m.stations[0].fresh === 'New' && m.stations[0].turn === '1턴 · 3턴 다시 등장', '다시 등장으로 기록된 역 표시 이상', m.stations[0]);
      for (let i = 2; i <= 8; i++) r = await say(page, ctx, QUIET(i));
      assert(nodeOf(r, '도난').status === 'suggested', '10턴 전에 버림', nodeOf(r, '도난'));
      r = await say(page, ctx, QUIET(9));
      assert(r.turns === 11 && nodeOf(r, '도난').status === 'expired', '10턴이 지나도 대기열에서 버리지 않음', { turns: r.turns, st: nodeOf(r, '도난').status });
      s = await suggestState(page);
      assert(s.queued === 0, '대기열 수 이상', s.queued);
      const u = (await currentSW(ctx).evaluate(() => chrome.storage.local.get('zst:usage')))['zst:usage'].counts;
      assert(u.queued === 2 && u.queue_promoted === 1 && u.queue_dropped === 1, '대기열 사용 기록 이상', u);
      return '습격·도난 대기 → 3턴 습격 다시 등장으로 기록 → 11턴 도난 버림';
    },
  },
  {
    id: 'M4-05', ref: 'FR-08·FR-02', name: 'Claude 모드: 기록된 사건과 대기 사건을 턴과 함께 요청에 넣고, 별칭으로 돌아온 같은 사건은 합친다',
    async run({ page, ctx }) {
      await setSettings(ctx, CLAUDE);
      const ev = { name: '장부 감추기', aliases: ['장부 숨기기'], summary: '주모가 장부를 감췄다', place: '주막', people: ['주모'], state: 'open', links: [], quote: '장부 귀퉁이에 김 진사의 수결이 보인다.', speaker: '주모', emotion: 'fear', intensity: 3, reinject: '주모가 두려워하며 장부를 감췄던 일', importance: 3 };
      const small = { ...ev, name: '부엌 소동', aliases: [], summary: '부엌에서 그릇이 깨졌다', importance: 1 };
      let n = 0;
      apiMock.handler = () => {
        n++;
        if (n === 1) return claudeReply({ emotions: [{ speaker: '주모', emotion: 'fear', intensity: 3 }], nodes: [ev, small] });
        return claudeReply({
          emotions: [{ speaker: '사또', emotion: 'anger', intensity: 3 }],
          nodes: [{ ...ev, name: '장부 숨기기', aliases: [], summary: '주모가 숨긴 장부가 드러났다', speaker: '사또', emotion: 'anger', quote: '사또가 장부를 내던진다.' }],
        });
      };
      await open(page);
      await say(page, ctx, '장부를 본다');
      const r = await say(page, ctx, '!사또가 장부를 내던진다.');
      const calls = apiMock.calls.filter((c) => c.path === '/v1/messages' && c.method === 'POST');
      const content = calls[1].body.messages[0].content;
      assert(/# 이미 있는 기억\n/.test(content) && /- \[기록됨\] "장부 감추기" \(1턴, 진행 중, 주막, 별칭: 장부 숨기기\): 주모가 장부를 감췄다/.test(content), '두 번째 요청에 기록된 사건이 없음', content);
      assert(/- \[대기\] "부엌 소동" \(1턴/.test(content), '두 번째 요청에 대기 사건이 없음', content);
      assert(/같은 name으로 다시 넣는다/.test(calls[1].body.system) && /처음 나온 턴이 서로 달라야 하므로 하나 이상은 이전 턴의 사건/.test(calls[1].body.system), '같은 이름으로 돌려 달라는 지시·재료 규칙 없음');
      const evs = r.nodes.filter((x) => x.name === '장부 감추기');
      assert(evs.length === 1 && evs[0].appearances.length === 2 && evs[0].summary === '주모가 숨긴 장부가 드러났다' && r.nodes.length === 2, '별칭으로 합치지 못함', r.nodes);
      return `요청 ${calls.length}회 · 장부 감추기 등장 ${evs[0].appearances.length}회`;
    },
  },
  {
    id: 'M4-06', ref: 'FR-22·D53·D90·D97', name: '타임라인: 시연용 이야기를 불러오면 장소를 따라 역 7개가 이어지고, 같은 장소는 한 역으로 묶이고, 지금 위치만 펼쳐지며(누르면 펼침), 거르기 줄·진행 중 배지는 없다',
    async run({ page, ctx }) {
      await open(page);
      const m = await seed(page);
      const places = m.stations.map((s) => `${s.place}${s.inherited ? '(이어받음)' : ''}`);
      assert(places.join() === '주막,주막,주막(이어받음),저잣거리,저잣거리(이어받음),관아,관아(이어받음)', '역 장소·이어받기 이상', places);
      assert(m.stations.map((s) => s.turn).join() === '1턴,6턴,9턴,18턴,27턴,34턴,41턴', '역 턴 이상', m.stations.map((s) => s.turn));
      assert(m.stations.filter((s) => s.cur).length === 1 && m.stations[6].cur && m.stations[6].here === '현재 위치', '현재 위치 강조 이상', m.stations.map((s) => s.cur));
      assert(m.stations[1].state === '해결됨' && !m.stations.some((s) => s.fresh), '상태·새로 기록됨 표시 이상(불러온 사건에는 붙지 않음)', m.stations.slice(0, 2));
      assert(m.turn === '41턴' && m.eventsN === '7', '머리 표시 이상', m);
      await shot(page, 'm4-06-line');
      assert(m.groups.join() === '주막:3,저잣거리:2,관아:2' && m.stations[6].grpTurn === '34~41턴', '같은 장소 사건이 한 역으로 묶이지 않음(D97)', { groups: m.groups, t: m.stations[6].grpTurn });
      assert(m.stations.filter((s) => s.open).length === 1 && m.stations[6].open, '현재 위치만 펼쳐져야 함(D97)', m.stations.map((s) => s.open));
      const lines = await page.evaluate(() => [...document.getElementById('zst-root').shadowRoot.querySelectorAll('.grp')].map((g) => getComputedStyle(g, '::before').content !== 'none'));
      assert(lines.join() === 'true,true,false', '역 사이 선 이상: 마지막 역 아래로 선이 뻗음(D103)', lines);
      await clickPanel(page, `.stop[data-node-id="${m.stations[0].id}"] .ev`);
      const opened = await waitMemory(page, (x) => x.stations[0].open, '누르면 펼침');
      assert(opened.stations.filter((s) => s.open).length === 2, '펼친 카드 수 이상', opened.stations.map((s) => s.open));
      await clickPanel(page, `.stop[data-node-id="${m.stations[0].id}"] .ev`);
      await waitMemory(page, (x) => !x.stations[0].open, '다시 누르면 접힘');
      assert(m.openOnly === null && !(await page.evaluate(() => document.getElementById('zst-root').shadowRoot.querySelector('.filter'))), '거르기 줄(장소를 따라 이어진 사건·진행 중만)이 남음');
      assert(m.stations.every((s) => s.state !== '진행 중' && !s.emo && !s.dots && !s.badges && s.borderW === '1px'), '상태 배지·감정 태그·상태 점·왼쪽 색 띠가 남음(D99, D100)', m.stations.map((s) => [s.state, s.emo]));
      const room = await readRoom(ctx, ROOMS.A);
      assert(room.turns === 41 && room.nodes.every((n) => n.status === 'confirmed' && n.kind === 'event' && n.recordedBy === 'seed'), '불러온 사건 저장 이상', { turns: room.turns });
      return places.join(' → ');
    },
  },
  {
    id: 'M4-07', ref: 'FR-07·D85', name: 'v3로 저장된 방을 열면 기록된 사건은 타임라인에, 후보는 대기열로 읽고, 물품은 숨기며(데이터는 남김) 방 설정을 이어받는다',
    async run({ page, ctx }) {
      const app = (turn, emotion = 'fear') => ({ turn, emotion: { speaker: '주모', emotion, intensity: 2 }, place: '주막', quote: '주모가 장부를 감춘다.', sourceId: `h-${turn}`, sourceHash: `aaaa000${turn}`, at: '2026-12-12T00:00:00Z' });
      const node = (o) => ({ aliases: [], links: [], people: [], place: '', state: 'open', complete: false, summary: o.name, quote: '주모가 장부를 감춘다.', reinject: o.name, emotion: { speaker: '주모', emotion: 'fear', intensity: 2 }, source: 'demo', createdAt: '2026-12-12T00:00:00Z', ...o });
      const v3 = {
        v: 3, roomId: ROOMS.A, turns: 3, updatedAt: '2026-12-12T00:00:00Z', quests: [],
        settings: { enabled: true, autoCandidates: false, underline: true, quests: true },
        messages: [{ id: 'h-1', key: 'local-reply-1', role: 'ai', hash: 'aaaa0001', text: '주모가 장부를 감춘다.', turn: 1 }],
        nodes: [
          node({ id: 'n-e1', kind: 'event', name: '장부 감추기', place: '주막', status: 'confirmed', appearances: [app(1)], turn: 1, lastTurn: 1, suggestedTurn: 1 }),
          node({ id: 'n-i1', kind: 'item', name: '장부', status: 'confirmed', appearances: [app(1)], turn: 1, lastTurn: 1, suggestedTurn: 1 }),
          node({ id: 'n-e2', kind: 'event', name: '외상 부인', status: 'suggested', appearances: [app(2, 'anger')], turn: 2, lastTurn: 2, suggestedTurn: 2 }),
          node({ id: 'n-i2', kind: 'item', name: '은장도', status: 'suggested', appearances: [app(3)], turn: 3, lastTurn: 3, suggestedTurn: 3 }),
        ],
      };
      await currentSW(ctx).evaluate((v) => chrome.storage.local.set({ [`zst:room:${v.roomId}`]: v }), v3);
      await open(page);
      const m = await waitMemory(page, (x) => x.stations.length === 1, 'v3 사건 1개');
      const s = await suggestState(page);
      assert(m.stations[0].name === '장부 감추기' && s.queued === 1 && !/장부\b|은장도/.test(m.leftText.replace('장부 감추기', '')), '이전 결과 이상', { st: m.stations, queued: s.queued });
      await clickPanel(page, '[data-act="room-settings"]');
      const auto = await page.evaluate(() => document.getElementById('zst-root').shadowRoot.querySelector('.rs-row[data-key="autoRecord"]').getAttribute('aria-checked'));
      assert(auto === 'false', 'v3 자동 후보 끔 설정을 자동 기록 끔으로 이어받지 않음', auto);
      const r = await readRoom(ctx, ROOMS.A);
      assert(r.nodes.filter((n) => n.kind === 'item').length === 2, '물품 데이터가 지워짐', r.nodes.map((n) => n.kind));
      return `사건 ${m.stations.map((x) => x.name).join()} · 대기 ${s.queued}개 · 물품 2개는 숨김 · 자동 기록 꺼짐`;
    },
  },
  {
    id: 'M4-08', ref: 'FR-04', name: '채팅에서 글을 고르면 기억하기 버튼이 뜨고, 왼쪽에 뜬 확인 카드를 고쳐 저장하면 타임라인에 기록된다',
    async run({ page, ctx }) {
      await open(page);
      await say(page, ctx, '장부를 집어 든다');
      const f = chatFrame(page);
      // 마지막 AI 답변의 대사 블록에서 한 문장을 고른다
      const picked = await f.evaluate(() => {
        const el = [...document.querySelectorAll('[data-key][data-index]')].filter((x) => x.querySelector('.swiper')).pop();
        const p = [...el.querySelectorAll('.whitespace-pre-wrap p')].pop();
        const t = document.createTreeWalker(p, NodeFilter.SHOW_TEXT).nextNode();
        const s = t.textContent.indexOf('주모가 겁에');
        const range = document.createRange();
        range.setStart(t, s);
        range.setEnd(t, t.textContent.length);
        getSelection().removeAllRanges();
        getSelection().addRange(range);
        document.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
        return getSelection().toString();
      });
      const btn = await waitFor(async () => {
        const v = await f.evaluate(() => {
          const host = document.getElementById('zst-select');
          const b = host && host.shadowRoot.querySelector('[data-role="remember"]');
          return b && { on: b.classList.contains('on'), text: b.textContent.trim(), parent: host.parentNode === document.documentElement, inChat: !!document.getElementById('list').querySelector('#zst-select') };
        });
        return { ok: v && v.on, value: v };
      }, { label: '기억하기 버튼' });
      assert(btn.value.text === '기억하기' && btn.value.parent && !btn.value.inChat, '버튼 위치(제타 채팅 DOM 밖) 이상', btn.value);
      await f.click('#zst-select >> [data-role="remember"]');
      const dm = await waitMemory(page, (x) => x.draft === 'ready', '확인 카드 채워짐');
      assert(dm.draftInLeft, '확인 카드가 왼쪽 패널에 없음');
      const draft = await page.evaluate(() => {
        const r = document.getElementById('zst-root').shadowRoot;
        const v = (sel) => r.querySelector(sel).value;
        const box = r.querySelector('[data-role="draft"]');
        return { kindSeg: !!r.querySelector('[data-field="kind"]'), title: box.querySelector('.draft-title').textContent, visible: box.getBoundingClientRect().height > 0, name: v('[data-field="name"]'), summary: v('[data-field="summary"]'), emotion: v('[data-field="emotion"]') };
      });
      assert(!draft.kindSeg && draft.title === '직접 기억하기' && draft.visible && draft.name && /겁에 질려/.test(draft.summary) && draft.emotion === 'fear', '초안이 채워지지 않음(또는 종류 선택이 남음)', draft);
      await shot(page, 'm4-08-draft');
      await page.evaluate(() => {
        const r = document.getElementById('zst-root').shadowRoot;
        const set = (sel, val) => { const el = r.querySelector(sel); el.value = val; el.dispatchEvent(new Event('input', { bubbles: true })); };
        set('[data-field="name"]', '주모의 침묵');
        set('[data-field="place"]', '주막');
        r.querySelector('[data-field="intensity"] [data-value="3"]').click();
      });
      await clickPanel(page, '[data-act="save"]');
      const m = await waitMemory(page, (x) => x.draft === '' && x.stations.some((s) => s.name === '주모의 침묵'), '수동 기억 저장');
      const st = m.stations.find((s) => s.name === '주모의 침묵');
      const r = await readRoom(ctx, ROOMS.A);
      const node = nodeOf(r, '주모의 침묵');
      assert(node.status === 'confirmed' && node.kind === 'event' && node.manual && node.recordedBy === 'manual' && node.turn === 1 && node.place === '주막' && node.emotion.intensity === 3 && node.emotion.emotion === 'fear', '직접 기억 저장값 이상', node);
      assert(st.place === '주막' && st.flash, '타임라인 반영·강조 이상', st);
      assert(apiMock.calls.length === 0, '데모 모드에서 외부 요청', apiMock.calls);
      return `고른 글 "${picked.slice(0, 16)}…" → 사건 ${node.name}(${node.turn}턴, ${node.place})`;
    },
  },
  {
    id: 'M4-09', ref: 'FR-04·개인정보', name: 'Claude 모드 직접 기억하기는 버튼을 눌렀을 때 고른 글로 1회만 호출하고, 실패하면 직접 적을 수 있게 둔다',
    async run({ page, ctx }) {
      await setSettings(ctx, CLAUDE);
      apiMock.handler = (c) => (/사용자가 고른 글/.test(c.body.messages[0].content)
        ? claudeReply({ emotions: [], nodes: [{ name: '수결', aliases: [], summary: '장부 귀퉁이에서 김 진사의 서명이 드러났다', place: '', people: [], state: 'open', links: [], quote: '장부 귀퉁이에 김 진사의 수결이 보인다.', speaker: '서술', emotion: 'surprise', intensity: 2, reinject: '장부에 남은 수결을 보았던 일', importance: 1 }] })
        : claudeReply({ emotions: [{ speaker: '서술', emotion: 'fear', intensity: 1 }], nodes: [] }));
      await open(page);
      await say(page, ctx, '장부를 본다');
      const before = apiMock.calls.length;
      // 바깥 페이지에 고른 글 신호를 직접 보낸다(서비스 워커 중계 경로는 M4-08에서 확인)
      await chatFrame(page).evaluate(() => {
        const el = [...document.querySelectorAll('[data-key][data-index]')].filter((x) => x.querySelector('.swiper')).pop();
        const t = document.createTreeWalker(el.querySelector('.whitespace-pre-wrap p'), NodeFilter.SHOW_TEXT).nextNode();
        const s = t.textContent.indexOf('수결');
        const range = document.createRange();
        range.setStart(t, s);
        range.setEnd(t, s + 2);
        getSelection().removeAllRanges();
        getSelection().addRange(range);
        document.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
      });
      await waitFor(async () => ({ ok: await chatFrame(page).evaluate(() => !!document.getElementById('zst-select')?.shadowRoot.querySelector('.on')) }), { label: '기억하기 버튼' });
      await chatFrame(page).click('#zst-select >> [data-role="remember"]');
      await waitMemory(page, (x) => x.draft === 'ready', '확인 카드');
      const calls = apiMock.calls.slice(before).filter((c) => c.path === '/v1/messages');
      assert(calls.length === 1 && /사용자가 고른 글\n수결/.test(calls[0].body.messages[0].content) && calls[0].body.output_config.effort === 'low' && /사건을 정확히 1개/.test(calls[0].body.system), '직접 기억하기 요청 형식 이상', calls.map((c) => c.body.messages[0].content));
      const name = await page.evaluate(() => document.getElementById('zst-root').shadowRoot.querySelector('[data-field="name"]').value);
      assert(name === '수결', 'Claude 결과로 초안이 채워지지 않음', name);
      await clickPanel(page, '[data-act="cancel"]');

      apiMock.handler = () => ({ status: 401, json: { type: 'error', error: { message: 'bad key' } } });
      await chatFrame(page).evaluate(() => {
        const el = [...document.querySelectorAll('[data-key][data-index]')].filter((x) => x.querySelector('.swiper')).pop();
        const t = document.createTreeWalker(el.querySelector('.whitespace-pre-wrap p'), NodeFilter.SHOW_TEXT).nextNode();
        const range = document.createRange();
        range.setStart(t, 0);
        range.setEnd(t, 10);
        getSelection().removeAllRanges();
        getSelection().addRange(range);
        document.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
      });
      await waitFor(async () => ({ ok: await chatFrame(page).evaluate(() => !!document.getElementById('zst-select')?.shadowRoot.querySelector('.on')) }), { label: '기억하기 버튼(2)' });
      await chatFrame(page).click('#zst-select >> [data-role="remember"]');
      await waitMemory(page, (x) => x.draft === 'ready', '실패해도 확인 카드');
      const err = await page.evaluate(() => document.getElementById('zst-root').shadowRoot.querySelector('[data-role="draft-error"]').textContent);
      assert(/API 키가 올바르지 않아요/.test(err), '실패 안내 없음', err);
      return `호출 1회 → ${name} · 실패 시 "${err}"`;
    },
  },
  {
    id: 'M4-10', ref: 'FR-07', name: 'M3 형식으로 저장된 방을 열면 사물(물품)은 숨기고 장소·인물 후보는 버리며, 화면에 오류 없이 빈 타임라인이 뜬다',
    async run({ page, ctx }) {
      const old = {
        roomId: ROOMS.A, turns: 1, updatedAt: null,
        messages: [{ id: 'h-1', key: 'local-reply-1', role: 'ai', hash: 'aaaa0001', text: '주모가 장부를 감춘다.', turn: 1 }],
        nodes: [
          { id: 'n-a', kind: 'object', name: '장부', summary: '외상 장부', quote: '주모가 장부를 감춘다.', emotion: { speaker: '주모', emotion: 'fear', intensity: 2 }, reinject: '주모가 두려워하며 다루던 장부', turn: 1, sourceId: 'h-1', sourceHash: 'aaaa0001', status: 'suggested', source: 'demo' },
          { id: 'n-b', kind: 'person', name: '주모', summary: '주막 주인', quote: '주모가 장부를 감춘다.', emotion: { speaker: '주모', emotion: 'fear', intensity: 2 }, reinject: '두려움에 떨던 주모', turn: 1, sourceId: 'h-1', sourceHash: 'aaaa0001', status: 'suggested', source: 'demo' },
          { id: 'n-c', kind: 'place', name: '주막', summary: '주막', quote: '주모가 장부를 감춘다.', emotion: { speaker: '서술', emotion: 'fear', intensity: 1 }, reinject: '주막', turn: 1, sourceId: 'h-1', sourceHash: 'aaaa0001', status: 'suggested', source: 'demo' },
        ],
      };
      await currentSW(ctx).evaluate((v) => chrome.storage.local.set({ [`zst:room:${v.roomId}`]: v }), old);
      await open(page);
      const m = await waitMemory(page, (x) => x.emptyTitle === '아직 기록된 사건이 없어요', '빈 타임라인');
      await say(page, ctx, '장부를 집어 든다');
      const r = await readRoom(ctx, ROOMS.A);
      assert(r.nodes.map((n) => `${n.kind}:${n.name}`).sort().join() === 'event:장부 감추기,item:장부', '변환 결과 이상', r.nodes.map((n) => [n.kind, n.name]));
      return `${m.emptyTitle} → 새 답변 뒤 ${r.nodes.map((n) => `${n.kind}:${n.name}`).join(', ')}`;
    },
  },
  {
    id: 'M4-11', ref: '시연·FR-03·FR-08·FR-22', name: '데모 흐름: 불러오기 → 관아에서 김 진사가 자백 → 누르지 않아도 새 역이 기록되어 지금 위치가 된다',
    async run({ page, ctx }) {
      await open(page);
      await seed(page);
      const r = await say(page, ctx, '!관아 마당에 횃불이 켜진다.|김 진사:장부의 외상은 제 것이옵니다. 모두 자백하겠습니다.');
      const conf = nodeOf(r, '김 진사의 자백');
      assert(conf && conf.status === 'confirmed' && conf.recordedBy === 'auto' && conf.turn === 42, '자백 사건이 자동 기록되지 않음', conf);
      const m = await waitMemory(page, (x) => x.stations.length === 8, '자백 역 추가');
      const last = m.stations[7];
      assert(last.name === '김 진사의 자백' && last.place === '관아' && last.cur && last.turn === '42턴' && last.fresh === 'New' && !m.stations[6].cur, '새 역이 지금 위치가 아님', m.stations.slice(-2));
      const s = await suggestState(page);
      assert(/새로 기록 1개/.test(s.extract), '상태 줄 이상', s.extract);
      await shot(page, 'm4-11-demo-flow');
      return `지금 위치 ${last.place}(${last.turn}) ${last.name} · ${s.extract}`;
    },
  },
  {
    id: 'M4-12', ref: '디자인·표현·D86', name: '두 패널이 제타 토큰을 쓰고(왼쪽 스토리 타임라인·오른쪽 퀘스트), 약점·옛 개념 문구가 없다',
    async run({ page }) {
      await open(page);
      await seed(page);
      const v = await page.evaluate(() => {
        const r = document.getElementById('zst-root').shadowRoot;
        const cs = (sel) => getComputedStyle(r.querySelector(sel));
        return {
          ev: { bg: cs('.ev').backgroundColor, font: cs('.ev-text').fontFamily },
          chip: { radius: cs('.chip').borderRadius },
          left: r.querySelector('[data-side=left] .t-long').textContent,
          title: r.querySelector('[data-side=right] .title').textContent,
          text: r.textContent,
        };
      });
      assert(v.ev.bg === 'rgb(21, 21, 22)' && /Pretendard/.test(v.ev.font) && v.chip.radius === '9999px', '디자인 토큰 미사용', v);
      assert(v.left === '스토리 타임라인' && v.title === '퀘스트', '패널 제목 이상', [v.left, v.title]);
      assert(!/잊었|잊은|바로잡/.test(v.text), '약점을 드러내는 표현이 있음', v.text.match(/.{0,10}(잊었|잊은|바로잡).{0,10}/));
      assert(!/후보|물품|도감|밑줄|이야기 잇기/.test(v.text), '옛 개념 문구가 남음', v.text.match(/.{0,10}(후보|물품|도감|밑줄|이야기 잇기).{0,10}/));
      await shot(page, 'm4-12-panels');
      return '토큰·표현 확인';
    },
  },
  {
    id: 'M4-13', ref: '디자인·D100·D104·D108', name: '패널 머리 아래 선이 제타 제목 줄(클릭 통과 상자 안의 header)의 아래 선과 맞고, 펼친 카드의 긴 제목은 잘리지 않으며, 아래 상태 줄과 머리의 연결 표시는 문제가 있을 때만 보인다',
    async run({ page }) {
      await open(page);
      const box = () => page.evaluate(() => {
        const r = document.getElementById('zst-root').shadowRoot;
        const p = r.querySelector('[data-side="left"]').getBoundingClientRect();
        const h = r.querySelector('[data-side="left"] .head').getBoundingClientRect();
        const q = r.querySelector('[data-side="right"] .head').getBoundingClientRect();
        return { top: Math.round(p.top), headBottom: Math.round(h.bottom), rightHeadBottom: Math.round(q.bottom), mark: document.documentElement.dataset.zstHeader || '' };
      });
      const before = await box();
      assert(before.top === 12 && before.mark === '', '제목 줄이 없을 때 기본 위치 이상', before);
      // 실제 제타(2026-12-14 실측)처럼: 클릭을 통과시키는 상자(pointer-events: none) 안에 높이 52px <header>와 아래 테두리
      await page.evaluate(() => {
        const wrap = document.createElement('div');
        wrap.style.cssText = 'pointer-events:none;position:fixed;top:0;left:50%;transform:translateX(-50%);width:480px;z-index:30';
        wrap.innerHTML = '<header style="height:52px;display:flex;align-items:center;gap:8px;border-bottom:1px solid rgba(255,255,255,.05);background:#151516;box-sizing:border-box"><button style="pointer-events:auto">뒤로</button><span>언리밋 경찰 RPG</span></header>';
        document.body.appendChild(wrap);
      });
      const after = (await waitFor(async () => { const b = await box(); return { ok: b.mark === '0,52', value: b }; }, { label: '제목 줄에 맞춤' })).value;
      assert(after.top === 0 && after.headBottom === 52 && after.rightHeadBottom === 52, '패널 머리 아래 선이 제목 줄 아래 선(52px)에 맞지 않음', after);

      // 긴 제목: 펼친 카드(지금 위치)는 줄바꿈해 다 보인다
      const long = '강남 신사동 현장 출동과 세 구의 시신 발견';
      await sendViaUI(page, `!${long}|주모: "이, 이건 아무것도 아니에요" 하며 장부를 치마폭에 감춘다.`);
      await waitMemory(page, (x) => x.stations.length >= 1, '기록');
      const cut = await page.evaluate(() => {
        const el = document.getElementById('zst-root').shadowRoot.querySelector('.stop.open .ev-name');
        el.textContent = '강남 신사동 현장 출동과 교차로 한복판의 세 구의 시신 발견'; // 실제로 잘렸던 길이의 제목
        const cs = getComputedStyle(el);
        return { ellipsis: cs.textOverflow === 'ellipsis' && cs.whiteSpace === 'nowrap', overflow: el.scrollWidth > el.clientWidth + 1 };
      });
      assert(!cut.ellipsis && !cut.overflow, '펼친 카드 제목이 잘림', cut);
      const single = await page.evaluate(() => [...document.getElementById('zst-root').shadowRoot.querySelectorAll('.grp')].map((g) => getComputedStyle(g, '::before').content !== 'none'));
      assert(single.join() === 'false', '역이 하나뿐인데 아래로 선이 뻗음(D103)', single);
      const foot = await page.evaluate(() => {
        const r = document.getElementById('zst-root').shadowRoot;
        const ex = r.querySelector('[data-role="extract"]');
        return { extractShown: getComputedStyle(ex).display !== 'none', state: ex.dataset.state, roomShown: !r.querySelector('[data-role="room"]').hidden };
      });
      assert(!foot.extractShown && foot.state === 'done' && !foot.roomShown, '평소에도 아래 상태 줄이 보임', foot);
      // 머리의 연결 표시: 연결됐을 때는 숨기고, 새로고침이 필요할 때만 보인다(D108)
      const chipShown = () => page.evaluate(() => {
        const c = document.getElementById('zst-root').shadowRoot.querySelector('[data-role="status"]');
        return { state: c.dataset.state, shown: getComputedStyle(c).display !== 'none', text: c.textContent.trim() };
      });
      const ok = await chipShown();
      assert(ok.state === 'connected' && !ok.shown, "연결됐는데 '연결됨' 표시가 보임", ok);
      await page.evaluate(() => { document.getElementById('zst-root').shadowRoot.querySelector('[data-role="status"]').dataset.state = 'error'; });
      const bad = await chipShown();
      assert(bad.shown, '새로고침이 필요한 상태인데 표시가 안 보임', bad);
      await page.evaluate(() => { document.getElementById('zst-root').shadowRoot.querySelector('[data-role="status"]').dataset.state = 'connected'; });
      await shot(page, 'm4-13-header');
      return `패널 위 ${after.top}px · 머리 아래 ${after.headBottom}px`;
    },
  },
];
