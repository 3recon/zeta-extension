// M6 퀘스트(v4): FR-25 발행(서로 다른 턴의 기록된 사건 2개 이상, D88), FR-26 진행 판정(데모 낱말·LLM 같은 호출·근거 문장, 손으로 바꾼 값 우선),
// FR-27 중요 고정·상황 다시 알리기, FR-28 클리어 카드(재료 사건들의 감정 흐름, 해결 역, 되돌리기)
import {
  ROOMS, URLS, waitFor, waitConnected, shot, assert,
  chatFrame, readRoom, sendViaUI, apiMock, claudeReply, setSettings, suggestState, memoryState, clickPanel, currentSW,
} from '../harness.mjs';

const CLAUDE = { mode: 'claude', apiKey: 'sk-ant-test-0000', model: 'claude-opus-5-5', consent: true, consentAt: '2026-12-11T00:00:00Z' };
const LEDGER = '장부의 주인을 밝혀라';

async function open(page, roomId = ROOMS.A) {
  await page.goto(URLS.room(roomId));
  await waitConnected(page, roomId);
  await waitFor(async () => ({ ok: !!(await chatFrame(page)?.$('[data-key^="message-MESSAGE-"]')) }), { label: '모의 대화 렌더' });
}

async function seed(page) {
  await waitFor(async () => ({ ok: !!(await memoryState(page))?.seedButton }), { label: '불러오기 버튼' });
  await clickPanel(page, '[data-role="seed"]');
  await waitFor(async () => ({ ok: (await memoryState(page)).stations.length === 7 }), { label: '시연용 사건 7개' });
}

// 보내고 그 답변의 추출·판정이 끝날 때까지 기다린다
async function say(page, ctx, text, roomId = ROOMS.A) {
  const before = (await readRoom(ctx, roomId)).messages.filter((m) => m.role === 'ai').length;
  await sendViaUI(page, text);
  return (await waitFor(async () => {
    const r = await readRoom(ctx, roomId);
    const ais = r.messages.filter((m) => m.role === 'ai');
    const s = await suggestState(page);
    return { ok: ais.length === before + 1 && ais[ais.length - 1].extract && s.extractState !== 'running', value: r };
  }, { label: `추출 완료(${text.slice(0, 12)})`, timeout: 12000 })).value;
}

// 오른쪽 패널의 퀘스트 상태
const questState = (page) => page.evaluate(() => {
  const r = document.getElementById('zst-root').shadowRoot;
  const card = (a) => ({
    id: a.dataset.questId,
    status: a.dataset.status,
    k: a.querySelector('.q-k')?.textContent,
    title: a.querySelector('.q-title')?.textContent,
    desc: a.querySelector('.q-desc')?.textContent ?? null,
    chips: [...a.querySelectorAll('.from button')].map((b) => b.textContent),
    conds: [...a.querySelectorAll('.conds li')].map((li) => ({ text: li.querySelector('.cond-text').textContent, done: li.getAttribute('aria-checked') === 'true', manual: li.dataset.manual === '1' })),
    bar: a.querySelector('.bar i')?.style.width,
    count: a.querySelector('.q-count')?.textContent ?? null,
    starred: a.querySelector('.star')?.getAttribute('aria-pressed') ?? null,
    buttons: [...a.querySelectorAll('.acts button')].map((b) => b.textContent),
  });
  const clear = r.querySelector('[data-role="clear"]');
  return {
    title: r.querySelector('[data-side="right"] .title').textContent,
    count: r.querySelector('[data-role="count"]')?.textContent ?? null,
    pinned: [...r.querySelectorAll('[data-role="quests-pinned"] .quest')].map(card),
    cards: [...r.querySelectorAll('[data-role="quests"] .quest')].map(card),
    later: [...r.querySelectorAll('.later')].map((li) => li.querySelector('.later-title').textContent),
    secs: [...r.querySelectorAll('[data-role="quests"] .sec')].map((x) => x.textContent),
    toast: r.querySelector('[data-role="toast"]').textContent,
    clear: clear.hidden ? null : {
      title: clear.querySelector('h2')?.textContent,
      sub: clear.querySelector('.sub')?.textContent ?? null,
      k: clear.querySelector('.clear-k')?.textContent ?? null,
      hasBadge: !!clear.querySelector('.badge'),
      text: clear.textContent,
      steps: [...clear.querySelectorAll('.jstep')].map((j) => `${j.querySelector('.d').textContent}:${j.querySelector('b').textContent}:${j.querySelector('span').textContent}`),
      from: clear.querySelector('[data-role="clear-from"]')?.textContent ?? null,
      button: clear.querySelector('[data-act="clear-close"]')?.textContent,
    },
  };
});

// 퀘스트의 재료 사건(이름 · 턴). 화면의 '이어진 사건' 칩은 없어졌으므로(D102) 저장된 값을 읽는다.
const matsOf = async (ctx, id, roomId = ROOMS.A) => {
  const r = await readRoom(ctx, roomId);
  const q = r.quests.find((x) => x.id === id);
  return q ? q.materials.map((mid) => { const n = r.nodes.find((x) => x.id === mid); return n ? `${n.name} · ${n.turn}턴` : '?'; }).join() : null;
};

const waitQuest = async (page, pred, label) => (await waitFor(async () => {
  const q = await questState(page);
  return { ok: pred(q), value: q };
}, { label })).value;

const inputValue = (page) => chatFrame(page).evaluate(() => document.querySelector('textarea[name="message"]').value);
// 입력창에 글이 들어올 때까지(회상·퀘스트 문장은 서비스 워커를 거쳐 비동기로 들어간다)
const waitInput = async (page) => (await waitFor(async () => { const v = await inputValue(page); return { ok: !!v, value: v }; }, { label: '입력창에 글 들어옴' })).value;
const cardOf = (q, id) => [...q.pinned, ...q.cards].find((c) => c.id === id) || { conds: [], buttons: [] };
const qsel = (id, inner = '') => `.quest[data-quest-id="${id}"] ${inner}`.trim();

// 불러오기 → 장부 퀘스트 수락까지
async function acceptLedger(page) {
  await seed(page);
  const q = await waitQuest(page, (x) => x.cards.some((c) => c.title === LEDGER), '장부 퀘스트 제안');
  const id = q.cards.find((c) => c.title === LEDGER).id;
  await clickPanel(page, qsel(id, '[data-act="accept"]'));
  await waitQuest(page, (x) => x.cards.some((c) => c.id === id && c.status === 'active'), '수락');
  return id;
}

export default [
  {
    id: 'M6-01', ref: 'FR-25·D88', name: '이어지는 사건(1턴 장부 감추기 + 9턴 외상 부인)에서 오른쪽에 퀘스트가 발행되고, 재료 사건은 저장되고 카드에는 이어진 사건 칩 없이 수락·나중에가 보인다',
    async run({ page, ctx }) {
      await open(page);
      const empty = await questState(page);
      assert(empty.title === '퀘스트' && !empty.cards.length, '오른쪽 패널 이름·빈 상태 이상', empty);
      await seed(page);
      const q = await waitQuest(page, (x) => x.cards.length === 1, '제안 카드');
      const c = q.cards[0];
      assert(c.status === 'offered' && c.title === LEDGER && c.k.includes('이어지는 사건에서 생긴 퀘스트'), '발행 카드 이상', c);
      assert(!c.chips.length && (await matsOf(ctx, c.id)) === '장부 감추기 · 1턴,외상 부인 · 9턴', '재료 사건 저장 이상 또는 이어진 사건 칩이 남음(D102)', { chips: c.chips, mats: await matsOf(ctx, c.id) });
      assert(c.buttons.join() === '나중에,수락', '버튼 이상', c.buttons);
      assert(q.secs.includes('새 퀘스트') && q.count === null, '구역 제목 이상 또는 머리 숫자가 남음(D100)', q);
      await page.waitForTimeout(500);
      await shot(page, 'M6-01-offer');
      return { title: c.title, mats: await matsOf(ctx, c.id) };
    },
  },
  {
    id: 'M6-02', ref: 'FR-25·FR-27', name: '수락하면 진행 카드(조건·진행 막대)가 되고 재료 사건이 퀘스트 중이 된다. 별표를 누르면 맨 위에 고정된다',
    async run({ page, ctx }) {
      await open(page);
      const id = await acceptLedger(page);
      let q = await questState(page);
      const c = q.cards.find((x) => x.id === id);
      assert(c.conds.length === 3 && c.conds.every((x) => !x.done) && c.bar === '0%' && c.count === '0/3', '진행 카드 이상', c);
      assert(c.buttons.join() === '포기,시작 문장 넣기', '진행 카드 버튼 이상', c.buttons);
      assert(q.toast.includes('퀘스트를 시작했어요'), '수락 알림 없음', q.toast);
      const m = await memoryState(page);
      assert(m.stations.find((s) => s.name === '외상 부인').state === '퀘스트 중', '재료 사건 상태가 퀘스트 중이 아님', m.stations);
      await clickPanel(page, qsel(id, '[data-act="star"]'));
      q = await waitQuest(page, (x) => x.pinned.length === 1, '고정');
      assert(q.pinned[0].id === id && q.pinned[0].k.includes('중요 퀘스트') && q.pinned[0].conds.length === 3 && !q.cards.length, '고정 영역 이상', q);
      const top = await page.evaluate(() => {
        const r = document.getElementById('zst-root').shadowRoot;
        const body = r.querySelector('[data-side="right"] .body');
        return [...body.children].find((e) => !e.hidden).dataset.role; // 지난 이야기(FR-29)가 없을 때 맨 위
      });
      assert(top === 'quests-pinned', '고정 영역이 맨 위가 아님', top);
      const room = await readRoom(ctx, ROOMS.A);
      assert(room.quests[0].starred && room.quests[0].status === 'active', '저장 이상', room.quests[0]);
      await page.waitForTimeout(500);
      await shot(page, 'M6-02-pinned');
      return { pinned: q.pinned[0].title };
    },
  },
  {
    id: 'M6-03', ref: 'FR-26·FR-28', name: '데모: 대화가 이어지며 조건이 하나씩 체크되고, 모두 채워지면 클리어 카드(이어진 사건들의 감정 흐름)가 뜬다. 닫으면 타임라인에 해결 역',
    async run({ page, ctx }) {
      await open(page);
      const id = await acceptLedger(page);
      await say(page, ctx, '!사또가 장부를 받아 들고 한참을 들여다본다.');
      let q = await waitQuest(page, (x) => cardOf(x, id).count === '1/3', '조건 1 체크');
      assert(cardOf(q, id).conds[0].done && !cardOf(q, id).conds[1].done && cardOf(q, id).bar === '33%', '조건 1 판정 이상', cardOf(q, id));
      await say(page, ctx, '!서찰과 장부의 글씨가 나란히 놓이자, 획 하나까지 똑같다.|김 진사:…제, 제가 썼습니다. 쌀 열 섬, 갚지 못한 것이 맞습니다.');
      q = await waitQuest(page, (x) => !!x.clear, '클리어 카드');
      assert(q.clear.title === LEDGER, '클리어 제목 이상', q.clear);
      assert(q.clear.sub === null && q.clear.k === '퀘스트 클리어' && !q.clear.hasBadge && !/\d+턴/.test(q.clear.text), '클리어 카드에 턴 표시나 상자 배지가 남음(D101)', q.clear);
      assert(!q.clear.steps.length, '클리어 카드에 감정 흐름이 남음(D102)', q.clear.steps);
      assert(q.clear.from === '장부 감추기 + 외상 부인에서 시작된 이야기예요.' && q.clear.button === '타임라인에서 보기', '클리어 카드 문구 이상', q.clear);
      assert(!cardOf(q, id).id, '클리어한 퀘스트가 진행 목록에 남음', q);
      await page.waitForTimeout(700); // 카드가 떠오르는 애니메이션
      await shot(page, 'M6-03-clear');
      await clickPanel(page, '[data-act="clear-close"]');
      const ev = (await waitFor(async () => {
        const s = await memoryState(page);
        return { ok: s.stations.length === 8, value: s };
      }, { label: '해결 역' })).value;
      const last = ev.stations[ev.stations.length - 1];
      assert(last.name === '김 진사의 자백' && last.state === '해결됨' && last.place === '관아' && last.cur && last.flash, '해결 역 이상', last);
      assert(ev.stations.find((s) => s.name === '외상 부인').state === '해결됨', '재료 사건이 해결됨이 아님');
      const room = await readRoom(ctx, ROOMS.A);
      const quest = room.quests.find((x) => x.id === id);
      assert(quest.status === 'cleared' && quest.finished && quest.clearedTurn === 43, '저장 이상', quest);
      assert((await questState(page)).clear === null, '닫은 뒤에도 카드가 남음');
      await shot(page, 'M6-03-after');
      return { steps: q.clear.steps, station: last.name };
    },
  },
  {
    id: 'M6-04', ref: 'FR-26·US-14', name: '조건을 손으로 체크·해제할 수 있고, 손으로 바꾼 값은 자동 판정이 덮어쓰지 않는다',
    async run({ page, ctx }) {
      await open(page);
      const id = await acceptLedger(page);
      await clickPanel(page, qsel(id, '.conds li[data-cond="0"]'));
      let q = await waitQuest(page, (x) => cardOf(x, id).conds[0].done, '손 체크');
      assert(cardOf(q, id).conds[0].manual && cardOf(q, id).count === '1/3', '손 체크 표시 이상', cardOf(q, id));
      await clickPanel(page, qsel(id, '.conds li[data-cond="0"]'));
      q = await waitQuest(page, (x) => !cardOf(x, id).conds[0].done, '손 해제');
      await say(page, ctx, '!사또가 장부를 펼쳐 한참을 살핀다.');
      q = await questState(page);
      assert(!cardOf(q, id).conds[0].done, '손으로 해제한 조건을 자동 판정이 덮어씀', cardOf(q, id));
      // 손으로 모두 체크하면 클리어
      for (const i of [0, 1, 2]) await clickPanel(page, qsel(id, `.conds li[data-cond="${i}"]`));
      q = await waitQuest(page, (x) => !!x.clear, '손 체크로 클리어');
      return { clear: q.clear.title };
    },
  },
  {
    id: 'M6-05', ref: 'FR-25', name: '나중에는 아래 목록으로 내려가 다시 수락할 수 있고, 거절한 퀘스트는 다시 제안하지 않는다. 재료가 모이면 다음 퀘스트가 제안된다',
    async run({ page, ctx }) {
      await open(page);
      await seed(page);
      let q = await waitQuest(page, (x) => x.cards.length === 1, '제안');
      const id = q.cards[0].id;
      await clickPanel(page, qsel(id, '[data-act="later"]'));
      q = await waitQuest(page, (x) => x.later.length === 1 && !x.cards.length, '나중에');
      assert(q.later[0] === LEDGER && q.secs.includes('나중에 볼 퀘스트'), '나중에 목록 이상', q);
      await clickPanel(page, `.later[data-quest-id="${id}"] [data-act="decline"]`);
      q = await waitQuest(page, (x) => !x.later.length, '거절');
      const r = await say(page, ctx, '!저잣거리는 오늘도 붐빈다. 은장도 이야기를 하는 사람은 없다.');
      q = await questState(page);
      assert(!q.cards.some((c) => c.title === LEDGER), '거절한 퀘스트가 다시 제안됨', q.cards);
      assert(q.cards.some((c) => c.title === '은장도의 주인을 찾아라' && c.status === 'offered'), '다음 퀘스트(은장도) 제안 없음', q.cards);
      assert(r.quests.find((x) => x.title === LEDGER).status === 'declined', '거절 저장 이상');
      return { offers: q.cards.map((c) => c.title) };
    },
  },
  {
    id: 'M6-06', ref: 'FR-27·FR-25', name: '시작 문장 넣기 → 상황 다시 알리기(목표·남은 일·재료 회상)가 입력창에 들어가고, 중요 퀘스트는 2개까지',
    async run({ page, ctx }) {
      await open(page);
      const id = await acceptLedger(page);
      await clickPanel(page, qsel(id, '[data-act="start"]'));
      const v1 = await waitInput(page);
      assert(v1 === '(퀘스트: 장부의 주인을 밝혀라) 김 진사를 불러 장부의 글씨와 그의 서찰을 나란히 대조해 보자고 청한다 ', '시작 문장 이상', v1);
      let q = await waitQuest(page, (x) => x.cards[0].buttons.includes('상황 다시 알리기'), '버튼 바뀜');
      await chatFrame(page).fill('textarea[name="message"]', '');
      await clickPanel(page, qsel(id, '[data-act="situation"]'));
      const v2 = await waitInput(page);
      assert(v2.startsWith('(퀘스트: 장부의 주인을 밝혀라) 남은 일: 사또가 장부를 다시 확인한다, 김 진사의 필체와 장부를 대조한다, 김 진사가 외상을 인정한다.'), '상황 문장 머리 이상', v2);
      assert(v2.includes("(회상: 1턴, 주막) '이, 이건 아무것도 아니에요' — 주모가 두려워하며 장부를 치마폭에 감췄던 일.") && v2.includes('(회상: 9턴, 주막'), '이어진 사건 회상 없음', v2);
      // 두 번째 퀘스트(은장도)를 받아 별표 2개, 그 이상은 막힌다
      await clickPanel(page, qsel(id, '[data-act="star"]'));
      await say(page, ctx, '!은장도 이야기가 저잣거리에 돈다.');
      q = await waitQuest(page, (x) => x.cards.some((c) => c.status === 'offered'), '은장도 제안');
      const knife = q.cards.find((c) => c.status === 'offered').id;
      await clickPanel(page, qsel(knife, '[data-act="accept"]'));
      await waitQuest(page, (x) => x.cards.some((c) => c.id === knife && c.status === 'active'), '은장도 수락');
      await clickPanel(page, qsel(knife, '[data-act="star"]'));
      q = await waitQuest(page, (x) => x.pinned.length === 2, '고정 2개');
      const room = await readRoom(ctx, ROOMS.A);
      assert(room.quests.filter((x) => x.starred).length === 2, '별표 저장 이상');
      return { start: v1.trim(), pinned: q.pinned.map((p) => p.title) };
    },
  },
  {
    id: 'M6-07', ref: 'FR-25·FR-26', name: 'Claude 모드: 같은 호출에서 퀘스트를 제안·판정하고, 열린 퀘스트를 요청에 넣는다',
    async run({ page, ctx }) {
      await setSettings(ctx, CLAUDE);
      const ev = (name, emotion = 'fear') => ({ name, aliases: [], summary: name, place: '주막', people: [], state: 'open', links: [], quote: '장부 귀퉁이에 김 진사의 수결이 보인다.', speaker: '주모', emotion, intensity: 3, reinject: name, importance: 3 });
      let n = 0, qid = null;
      apiMock.handler = (call) => {
        n++;
        const base = { emotions: [{ speaker: '서술', emotion: 'anticipation', intensity: 2 }], nodes: [], quest_progress: [], quest_offers: [] };
        if (n === 1) return claudeReply({ ...base, nodes: [ev('장부 감추기')] });
        if (n === 2) return claudeReply({ ...base, nodes: [ev('외상 부인', 'anger')], quest_offers: [{ title: '장부의 비밀', desc: '장부에 적힌 외상이 누구의 것인지 밝혀요.', conds: ['장부를 사또에게 보인다', '김 진사가 자백한다'], materials: ['장부 감추기', '외상 부인', '없는 기억'], start: '장부를 들고 관아로 간다' }] });
        qid = (call.body.messages[0].content.match(/id: (q-[0-9a-z]+)/) || [])[1] || qid;
        if (n === 3) return claudeReply({ ...base, quest_progress: [{ quest_id: qid, checks: [{ cond: 1, quote: '사또에게 장부를 보인다.' }] }] });
        return claudeReply({ ...base, quest_progress: [{ quest_id: qid, checks: [{ cond: 2, quote: '"김 진사가 자백한다."' }, { cond: 9, quote: '김 진사가 자백한다.' }] }] });
      };
      await open(page);
      await say(page, ctx, '장부를 본다');
      await say(page, ctx, '!장부를 다시 펼친다.');
      let q = await waitQuest(page, (x) => x.cards.length === 1, 'LLM 발행');
      assert(q.cards[0].title === '장부의 비밀' && (await matsOf(ctx, q.cards[0].id)) === '장부 감추기 · 1턴,외상 부인 · 2턴', '발행·재료 이상(없는 기억은 빠져야 함)', q.cards[0]);
      const posts = () => apiMock.calls.filter((c) => c.path === '/v1/messages' && c.method === 'POST');
      assert(posts()[1].body.messages[0].content.includes('# 열린 퀘스트\n(없음)'), '열린 퀘스트 구역 없음');
      const schema = posts()[1].body.output_config.format.schema;
      assert(schema.required.includes('quest_offers') && schema.required.includes('quest_progress'), '스키마에 퀘스트 없음', schema.required);
      assert(schema.properties.quest_progress.items.properties.checks.items.required.join() === 'cond,quote', '진행 판정에 근거 문장(quote) 없음', schema.properties.quest_progress.items);
      assert(/곧 뒤집힐 수 있는 상태/.test(posts()[1].body.system) && /마지막 남은 조건/.test(posts()[1].body.system), '엄격한 판정 규칙이 지시문에 없음');
      assert(/처음 나온 턴이 서로 달라야/.test(posts()[1].body.system) && /지금 답변의 장면만으로 만든 목표는 내지 않는다/.test(posts()[1].body.system), '발행 규칙(서로 다른 턴·지금 장면 금지)이 지시문에 없음');
      await clickPanel(page, qsel(q.cards[0].id, '[data-act="accept"]'));
      await waitQuest(page, (x) => x.cards[0].status === 'active', '수락');
      await say(page, ctx, '!사또에게 장부를 보인다.');
      const content = posts()[2].body.messages[0].content;
      assert(/- id: q-[0-9a-z]+ · 진행 중 · "장부의 비밀" \(재료: 장부 감추기, 외상 부인\)\n  1\. \[ \] 장부를 사또에게 보인다\n  2\. \[ \] 김 진사가 자백한다/.test(content), '열린 퀘스트 요청 형식 이상', content);
      q = await waitQuest(page, (x) => x.cards[0].count === '1/2', '조건 1');
      await say(page, ctx, '!김 진사가 자백한다.');
      q = await waitQuest(page, (x) => !!x.clear, '클리어');
      assert(posts().length === 4, '메시지당 1회 호출이 아님', posts().length);
      const room = await readRoom(ctx, ROOMS.A);
      assert(room.quests[0].conds.map((c) => c.evidence).join('|') === '사또에게 장부를 보인다.|"김 진사가 자백한다."', '근거 문장 저장 이상', room.quests[0].conds);
      return { calls: posts().length, clear: q.clear.title };
    },
  },
  {
    id: 'M6-08', ref: 'FR-25', name: '포기하면 재료 사건이 진행 중으로 돌아가고 퀘스트가 사라진다',
    async run({ page, ctx }) {
      await open(page);
      const id = await acceptLedger(page);
      await clickPanel(page, qsel(id, '[data-act="abandon"]'));
      const q = await waitQuest(page, (x) => !x.cards.length, '포기');
      const m = await memoryState(page);
      const room = await readRoom(ctx, ROOMS.A);
      assert(room.nodes.find((n) => n.name === '외상 부인').state === 'open' && !m.stations.find((s) => s.name === '외상 부인').state, '재료 사건 상태 복구 안 됨(진행 중, 배지 없음이어야 함)');
      assert(room.quests[0].status === 'abandoned', '저장 이상');
      return { left: q.cards.length };
    },
  },
  {
    id: 'M6-09', ref: 'FR-28', name: '닫지 않은 클리어 카드는 새로고침해도 다시 뜬다',
    async run({ page, ctx }) {
      await open(page);
      const id = await acceptLedger(page);
      for (const i of [0, 1, 2]) await clickPanel(page, qsel(id, `.conds li[data-cond="${i}"]`));
      await waitQuest(page, (x) => !!x.clear, '클리어');
      await page.reload();
      await waitConnected(page, ROOMS.A);
      const q = await waitQuest(page, (x) => !!x.clear, '새로고침 뒤 클리어 카드');
      assert(q.clear.title === LEDGER, '다시 뜬 카드 이상', q.clear);
      await clickPanel(page, '[data-act="clear-close"]');
      await waitQuest(page, (x) => !x.clear, '닫힘');
      const room = await readRoom(ctx, ROOMS.A);
      return { finished: room.quests[0].finished };
    },
  },
  {
    id: 'M6-10', ref: 'FR-26', name: 'LLM 진행 판정: 근거 문장이 없거나 답변 원문에 없으면 조건을 체크하지 않는다',
    async run({ page, ctx }) {
      await setSettings(ctx, CLAUDE);
      const ev = (name) => ({ name, aliases: [], summary: name, place: '주막', people: [], state: 'open', links: [], quote: '장부 귀퉁이에 김 진사의 수결이 보인다.', speaker: '주모', emotion: 'fear', intensity: 3, reinject: name, importance: 3 });
      let n = 0, qid = null;
      apiMock.handler = (call) => {
        n++;
        const base = { emotions: [{ speaker: '서술', emotion: 'fear', intensity: 2 }], nodes: [], quest_progress: [], quest_offers: [] };
        if (n === 1) return claudeReply({ ...base, nodes: [ev('장부 도난')] });
        if (n === 2) return claudeReply({ ...base, nodes: [ev('옥상 추격')], quest_offers: [{ title: '장부 도둑을 잡아라', desc: '장부를 훔쳐 달아난 범인을 붙잡아요.', conds: ['범인을 쓰러뜨린다', '범인을 묶는다'], materials: ['장부 도난', '옥상 추격'], start: '범인을 쫓는다' }] });
        qid = (call.body.messages[0].content.match(/id: (q-[0-9a-z]+)/) || [])[1] || qid;
        // 원문에 없는 근거, 근거 없음, 옛 형식(done 번호만) → 모두 체크하지 않아야 한다
        return claudeReply({ ...base, quest_progress: [
          { quest_id: qid, checks: [{ cond: 1, quote: '범인이 완전히 제압되었다.' }, { cond: 2, quote: '' }], done: [1, 2] },
        ] });
      };
      await open(page);
      await say(page, ctx, '장부를 본다');
      await say(page, ctx, '!범인이 옥상으로 달아난다.');
      const q = await waitQuest(page, (x) => x.cards.length === 1, '제안');
      await clickPanel(page, qsel(q.cards[0].id, '[data-act="accept"]'));
      await waitQuest(page, (x) => x.cards[0].status === 'active', '수락');
      await say(page, ctx, '!테이저건에 맞은 범인이 쓰러졌지만 허벅지가 움찔했다.');
      const after = await questState(page);
      const room = await readRoom(ctx, ROOMS.A);
      assert(after.cards[0].count === '0/2' && !after.clear && room.quests[0].status === 'active', '근거 없는 판정으로 조건이 체크됨', { card: after.cards[0], conds: room.quests[0].conds });
      return after.cards[0].count;
    },
  },
  {
    id: 'M6-11', ref: 'FR-28', name: '클리어 카드에 체크된 조건과 근거가 보이고, "아직 안 끝났어요"로 진행 중으로 되돌린다',
    async run({ page, ctx }) {
      await setSettings(ctx, CLAUDE);
      const ev = (name) => ({ name, aliases: [], summary: name, place: '주막', people: [], state: 'open', links: [], quote: '장부 귀퉁이에 김 진사의 수결이 보인다.', speaker: '주모', emotion: 'fear', intensity: 3, reinject: name, importance: 3 });
      let n = 0, qid = null;
      apiMock.handler = (call) => {
        n++;
        const base = { emotions: [{ speaker: '서술', emotion: 'fear', intensity: 2 }], nodes: [], quest_progress: [], quest_offers: [] };
        if (n === 1) return claudeReply({ ...base, nodes: [ev('장부 도난')] });
        if (n === 2) return claudeReply({ ...base, nodes: [ev('옥상 추격')], quest_offers: [{ title: '장부 도둑을 잡아라', desc: '장부를 훔쳐 달아난 범인을 붙잡아요.', conds: ['범인을 쓰러뜨린다', '범인을 묶는다'], materials: ['장부 도난', '옥상 추격'], start: '범인을 쫓는다' }] });
        qid = (call.body.messages[0].content.match(/id: (q-[0-9a-z]+)/) || [])[1] || qid;
        return claudeReply({ ...base, quest_progress: [{ quest_id: qid, checks: [{ cond: 1, quote: '범인이 쓰러졌다.' }, { cond: 2, quote: '손목을 묶었다.' }] }] });
      };
      await open(page);
      await say(page, ctx, '장부를 본다');
      await say(page, ctx, '!범인이 옥상으로 달아난다.');
      let q = await waitQuest(page, (x) => x.cards.length === 1, '제안');
      const id = q.cards[0].id;
      await clickPanel(page, qsel(id, '[data-act="accept"]'));
      await waitQuest(page, (x) => x.cards[0].status === 'active', '수락');
      await say(page, ctx, '!범인이 쓰러졌다. 손목을 묶었다. 그러나 범인의 눈이 번뜩였다.');
      q = await waitQuest(page, (x) => !!x.clear, '클리어 카드');
      const proof = await page.evaluate(() => [...document.getElementById('zst-root').shadowRoot.querySelectorAll('[data-role="clear-proof"] li')].map((li) => li.textContent));
      assert(proof.length === 2 && /범인을 쓰러뜨린다/.test(proof[0]) && /“범인이 쓰러졌다\.”/.test(proof[0]), '클리어 카드에 조건·근거가 없음', proof);
      let room = await readRoom(ctx, ROOMS.A);
      assert(room.quests[0].status === 'cleared' && room.nodes.filter((x) => ['장부 도난', '옥상 추격'].includes(x.name)).every((x) => x.state === 'resolved'), '클리어 처리 이상(재료 사건 해결됨)', room.nodes);
      assert(!q.clear.steps.length, '클리어 카드에 감정 흐름이 남음(D102)', q.clear.steps);
      await page.waitForTimeout(700); // 등장 애니메이션이 끝난 뒤 찍는다
      await shot(page, 'm6-11-clear-proof');

      await clickPanel(page, '[data-act="clear-undo"]');
      q = await waitQuest(page, (x) => !x.clear && x.cards[0] && x.cards[0].status === 'active', '되돌리기');
      room = await readRoom(ctx, ROOMS.A);
      const quest = room.quests[0];
      assert(quest.status === 'active' && quest.clearedTurn == null && quest.conds.every((c) => !c.done && !c.evidence), '퀘스트·조건이 되돌아가지 않음', quest);
      assert(q.cards[0].count === '0/2', '진행 카드 표시 이상', q.cards[0]);
      assert(room.nodes.filter((x) => ['장부 도난', '옥상 추격'].includes(x.name)).every((x) => x.state === 'quest'), '재료 사건이 퀘스트 중으로 돌아가지 않음', room.nodes.map((x) => [x.name, x.state]));
      assert(!room.nodes.some((x) => x.source === 'quest'), '해결 사건 역이 생김');
      assert(/다시 진행 중/.test(q.toast), '되돌리기 안내 없음', q.toast);
      const u = await currentSW(ctx).evaluate(() => chrome.storage.local.get('zst:usage'));
      assert(u['zst:usage'].counts.quest_reopened === 1, '사용 기록에 되돌리기가 안 셈', u['zst:usage'].counts);
      return { proof, after: q.cards[0].count };
    },
  },
  {
    id: 'M6-12', ref: 'FR-25·D88', name: '발행 규칙: 사건 1개만, 같은 턴의 사건끼리(대기 사건 포함), 모두 해결된 사건으로 만든 퀘스트는 버린다',
    async run({ page, ctx }) {
      await setSettings(ctx, CLAUDE);
      const ev = (name, o = {}) => ({ name, aliases: [], summary: name, place: '주막', people: [], state: 'open', links: [], quote: '장부 귀퉁이에 김 진사의 수결이 보인다.', speaker: '주모', emotion: 'fear', intensity: 2, reinject: name, importance: 3, ...o });
      const offer = (title, materials) => ({ title, desc: title, conds: ['하나', '둘'], materials, start: '' });
      let n = 0;
      apiMock.handler = () => {
        n++;
        const base = { emotions: [{ speaker: '서술', emotion: 'fear', intensity: 2 }], nodes: [], quest_progress: [], quest_offers: [] };
        if (n === 1) return claudeReply({ ...base, nodes: [ev('사건 가'), ev('사건 나'), ev('작은 일', { importance: 1 })] });
        if (n === 2) return claudeReply({ ...base, nodes: [ev('사건 다', { state: 'resolved' })], quest_offers: [offer('하나만', ['사건 가'])] });
        if (n === 3) return claudeReply({ ...base, quest_offers: [offer('같은 턴', ['사건 가', '사건 나'])] });
        if (n === 4) return claudeReply({ ...base, quest_offers: [offer('같은 턴 대기', ['사건 가', '작은 일'])] });
        if (n === 5) return claudeReply({ ...base, nodes: [ev('사건 라', { state: 'resolved' })] });
        if (n === 6) return claudeReply({ ...base, quest_offers: [offer('모두 해결', ['사건 다', '사건 라'])] });
        return claudeReply({ ...base, quest_offers: [offer('서로 다른 턴', ['사건 가', '사건 다'])] });
      };
      await open(page);
      for (let i = 1; i <= 6; i++) await say(page, ctx, `!평온한 하루. (${i})`);
      let room = await readRoom(ctx, ROOMS.A);
      assert(room.quests.length === 0, '규칙에 맞지 않는 퀘스트가 발행됨', room.quests.map((x) => x.title));
      await say(page, ctx, '!평온한 하루. (7)');
      const q = await waitQuest(page, (x) => x.cards.length === 1, '규칙에 맞는 발행');
      room = await readRoom(ctx, ROOMS.A);
      assert(room.quests.length === 1 && q.cards[0].title === '서로 다른 턴' && (await matsOf(ctx, q.cards[0].id)) === '사건 가 · 1턴,사건 다 · 2턴', '규칙에 맞는 퀘스트가 발행되지 않음', q.cards);
      return '하나만·같은 턴·같은 턴 대기·모두 해결 → 버림 / 1턴+2턴 → 발행';
    },
  },
  {
    id: 'M6-13', ref: 'P0 시연 흐름', name: '데모(키 없음) 처음부터: 대화 → 사건 자동 기록 → 서로 다른 턴의 사건으로 퀘스트 발행 → 진행 → 클리어 → 타임라인에 해결 역',
    async run({ page, ctx }) {
      await open(page);
      await say(page, ctx, '장부를 집어 든다');
      let m = await memoryState(page);
      assert(m.stations.length === 1 && m.stations[0].name === '장부 감추기' && m.stations[0].fresh, '1턴 자동 기록 이상', m.stations);
      let q = await questState(page);
      assert(!q.cards.length, '사건 하나로 퀘스트가 발행됨', q.cards);
      await say(page, ctx, '!김 진사는 외상 따위 모른다며 잡아뗀다.');
      m = await memoryState(page);
      assert(m.stations.map((x) => x.name).join() === '장부 감추기,외상 부인' && m.stations[1].fresh && !m.stations[0].fresh, '2턴 자동 기록·새로 기록됨 표시 이상', m.stations);
      q = await waitQuest(page, (x) => x.cards.length === 1, '퀘스트 발행');
      assert(q.cards[0].title === LEDGER && (await matsOf(ctx, q.cards[0].id)) === '장부 감추기 · 1턴,외상 부인 · 2턴', '발행 카드 이상', q.cards[0]);
      assert(q.toast.includes('새 퀘스트가 발행'), '발행 알림 없음', q.toast);
      await clickPanel(page, qsel(q.cards[0].id, '[data-act="accept"]'));
      const id = q.cards[0].id;
      await waitQuest(page, (x) => cardOf(x, id).status === 'active', '수락');
      await say(page, ctx, '!사또가 장부를 받아 들고 한참을 들여다본다.');
      await waitQuest(page, (x) => cardOf(x, id).count === '1/3', '조건 1');
      await say(page, ctx, '!서찰과 장부의 글씨를 나란히 대조한다.');
      await waitQuest(page, (x) => cardOf(x, id).count === '2/3', '조건 2');
      await say(page, ctx, '!김 진사가 고개를 떨군다.|김 진사:제가 썼습니다. 외상을 갚지 못한 것이 맞습니다.');
      q = await waitQuest(page, (x) => !!x.clear, '클리어 카드');
      assert(q.clear.sub === null && !q.clear.steps.length, '클리어 카드 이상', q.clear);
      await page.waitForTimeout(700);
      await shot(page, 'M6-13-demo-flow-clear');
      await clickPanel(page, '[data-act="clear-close"]');
      m = (await waitFor(async () => {
        const v = await memoryState(page);
        return { ok: v.stations.some((x) => x.name === '김 진사의 자백' && x.state === '해결됨'), value: v };
      }, { label: '해결 역' })).value;
      assert(m.stations.filter((x) => x.name !== '김 진사의 자백').every((x) => x.state === '해결됨'), '재료 사건이 해결됨이 아님', m.stations.map((x) => [x.name, x.state]));
      const u = await currentSW(ctx).evaluate(() => chrome.storage.local.get('zst:usage'));
      assert(u['zst:usage'].counts.auto_recorded >= 2 && u['zst:usage'].counts.quest_cleared === 1, '사용 기록 이상', u['zst:usage'].counts);
      await shot(page, 'M6-13-demo-flow-after');
      return m.stations.map((x) => `${x.turn} ${x.name}(${x.state})`).join(' → ');
    },
  },
  {
    id: 'M6-14', ref: 'FR-25·D92·D94', name: '쉬운 발행: 지난 턴의 대기 사건 + 이번 답변의 새 사건으로 퀘스트가 발행되고, 재료가 된 대기 사건은 타임라인에 기록된다(지시문은 새 이야기를 여는 방향)',
    async run({ page, ctx }) {
      await setSettings(ctx, CLAUDE);
      const ev = (name, o = {}) => ({ name, aliases: [], summary: name, place: '주막', people: [], state: 'open', links: [], quote: '장부 귀퉁이에 김 진사의 수결이 보인다.', speaker: '주모', emotion: 'fear', intensity: 2, reinject: name, importance: 3, ...o });
      let n = 0;
      apiMock.handler = () => {
        n++;
        const base = { emotions: [{ speaker: '서술', emotion: 'fear', intensity: 2 }], nodes: [], quest_progress: [], quest_offers: [] };
        if (n === 1) return claudeReply({ ...base, nodes: [ev('수상한 소문', { importance: 1 })] });
        return claudeReply({ ...base, nodes: [ev('주막 화재')], quest_offers: [{ title: '불을 낸 자를 찾아라', desc: '소문과 화재가 이어져요.', conds: ['범인을 찾는다', '이유를 듣는다'], materials: ['수상한 소문', '주막 화재'], start: '소문을 낸 사람을 찾아 나선다' }] });
      };
      await open(page);
      await say(page, ctx, '!주막에 수상한 소문이 돈다.');
      let m = await memoryState(page);
      assert(!m.stations.length, '중요도 1 사건이 바로 기록됨', m.stations);
      await say(page, ctx, '!주막에 불이 났다.');
      const q = await waitQuest(page, (x) => x.cards.length === 1, '발행');
      assert(q.cards[0].title === '불을 낸 자를 찾아라' && (await matsOf(ctx, q.cards[0].id)) === '수상한 소문 · 1턴,주막 화재 · 2턴', '발행 이상', q.cards[0]);
      m = await memoryState(page);
      assert(m.stations.map((x) => x.name).join() === '수상한 소문,주막 화재', '재료가 된 대기 사건이 기록되지 않음', m.stations);
      const room = await readRoom(ctx, ROOMS.A);
      assert(room.nodes.find((x) => x.name === '수상한 소문').recordedBy === 'promoted', '기록 방식 이상');
      const sys = apiMock.calls.filter((c) => c.path === '/v1/messages' && c.method === 'POST')[0].body.system;
      assert(/\[대기\] 사건과 이번 답변에서 고른 사건을 모두 쓸 수 있다/.test(sys) && /아끼지 말고/.test(sys) && !/대부분의 답변에서는 빈 배열/.test(sys), '발행 지시문이 완화되지 않음');
      assert(/진행 중인 퀘스트가 있으면 아껴서 낸다/.test(sys) && /# 새 퀘스트/.test(sys), '진행 중일 때 아껴 내는 지시(D95)가 없음');
      assert(/새 이야기를 여는/.test(sys) && /새 요소를 하나 이상 넣는다/.test(sys) && /첫 조건은 지금 장면을 벗어나는 행동/.test(sys) && /지금 장면 안에서 닫히는 목표/.test(sys), '새 이야기를 여는 발행 지시(D94)가 없음');
      return m.stations.map((x) => `${x.turn} ${x.name}`).join(' + ');
    },
  },
  {
    id: 'M6-15', ref: 'FR-28·D93', name: '마지막 조건이 체크되면 모두 체크된 진행 카드를 잠깐 보여 준 뒤 클리어 카드가 뜬다',
    async run({ page }) {
      await open(page);
      const id = await acceptLedger(page);
      for (const i of [0, 1]) await clickPanel(page, qsel(id, `.conds li[data-cond="${i}"]`));
      await waitQuest(page, (x) => cardOf(x, id).count === '2/3', '조건 2개');
      await clickPanel(page, qsel(id, '.conds li[data-cond="2"]'));
      const t0 = Date.now();
      const q = await waitQuest(page, (x) => cardOf(x, id).status === 'finishing', '체크된 카드');
      const c = cardOf(q, id);
      assert(!q.clear && c.count === '3/3' && c.conds.every((x) => x.done) && c.bar === '100%' && c.k.includes('조건을 모두 채웠어요') && !c.buttons.length, '체크된 진행 카드 이상(클리어 카드가 먼저 뜸)', { c, clear: q.clear });
      await shot(page, 'M6-15-finishing');
      const after = await waitQuest(page, (x) => !!x.clear, '클리어 카드');
      const ms = Date.now() - t0;
      assert(ms >= 900, `클리어 카드가 너무 빨리 뜸(${ms}ms)`);
      assert(!cardOf(after, id).id, '클리어 카드가 뜬 뒤에도 진행 카드가 남음', after.cards);
      return `체크 뒤 ${ms}ms에 클리어 카드`;
    },
  },
  {
    id: 'M6-16', ref: 'FR-25·D95', name: '진행 중인 퀘스트가 있으면 마지막 발행 뒤 5턴(진행 중 1개당)은 새 퀘스트를 받지 않고, 지시문에도 쉬라고 알린다',
    async run({ page, ctx }) {
      await setSettings(ctx, CLAUDE);
      const ev = (name) => ({ name, aliases: [], summary: name, place: '주막', people: [], state: 'open', links: [], quote: '장부 귀퉁이에 김 진사의 수결이 보인다.', speaker: '주모', emotion: 'fear', intensity: 2, reinject: name, importance: 3 });
      const base = { emotions: [{ speaker: '서술', emotion: 'fear', intensity: 2 }], nodes: [], quest_progress: [], quest_offers: [] };
      const offerOf = (title, materials) => ({ title, desc: '이어져요.', conds: ['길을 떠난다', '사람을 만난다'], materials, start: '길을 떠난다' });
      let n = 0;
      apiMock.handler = () => {
        n++;
        if (n === 1) return claudeReply({ ...base, nodes: [ev('사건 하나')] });
        if (n === 2) return claudeReply({ ...base, nodes: [ev('사건 둘')], quest_offers: [offerOf('첫 퀘스트', ['사건 하나', '사건 둘'])] });
        // 3턴부터 매번 새 사건 + 새 발행을 낸다(재료: 1턴 사건 + 이번 사건)
        return claudeReply({ ...base, nodes: [ev(`사건 ${n}`)], quest_offers: [offerOf(`퀘스트 ${n}`, ['사건 하나', `사건 ${n}`])] });
      };
      await open(page);
      await say(page, ctx, '!첫째 장면이다.');
      await say(page, ctx, '!둘째 장면이다.');
      let q = await waitQuest(page, (x) => x.cards.length === 1, '첫 발행');
      const id = q.cards[0].id;
      await clickPanel(page, qsel(id, '[data-act="accept"]'));
      await waitQuest(page, (x) => cardOf(x, id).status === 'active', '수락');
      const offeredTitles = async () => (await readRoom(ctx, ROOMS.A)).quests.map((x) => x.title);
      for (const t of [3, 4, 5, 6]) {
        await say(page, ctx, `!${t}번째 장면이다.`);
        const titles = await offeredTitles();
        assert(titles.length === 1, `${t}턴에 쉬는 중인데 새 퀘스트가 발행됨`, titles);
      }
      const posts = () => apiMock.calls.filter((c) => c.path === '/v1/messages' && c.method === 'POST');
      const u3 = JSON.stringify(posts()[2].body.messages);
      assert(/# 새 퀘스트/.test(u3) && /4턴 뒤부터/.test(u3), '3턴 요청에 쉬는 안내가 없음', u3.slice(-300));
      await say(page, ctx, '!일곱째 장면이다.');
      const titles = await offeredTitles();
      assert(titles.length === 2 && titles[1] === '퀘스트 7', '쉬는 턴이 지난 뒤 발행되지 않음', titles);
      assert(!/# 새 퀘스트/.test(JSON.stringify(posts()[6].body.messages)), '쉬는 턴이 지났는데 안내가 남음');
      return `발행 턴: ${(await readRoom(ctx, ROOMS.A)).quests.map((x) => x.offeredTurn).join(', ')}`;
    },
  },
];
