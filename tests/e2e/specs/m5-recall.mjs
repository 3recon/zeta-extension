// M5 밑줄·회상: FR-24 채팅 속 밑줄과 사연(CSS Custom Highlight API + Shadow DOM 툴팁),
// FR-15 회상 문장(혼합·요약·원문), FR-06 회상 넣기(버튼·끌어 놓기, 네이티브 setter + input 이벤트)
import {
  ROOMS, URLS, waitFor, waitConnected, shot, assert,
  chatFrame, readRoom, sendViaUI, setSettings, memoryState, clickPanel,
} from '../harness.mjs';

async function open(page, roomId = ROOMS.A) {
  await page.goto(URLS.room(roomId));
  await waitConnected(page, roomId);
  await waitFor(async () => ({ ok: !!(await chatFrame(page)?.$('[data-key^="message-MESSAGE-"]')) }), { label: '모의 대화 렌더' });
}

async function seed(page) {
  await waitFor(async () => ({ ok: !!(await memoryState(page))?.seedButton }), { label: '불러오기 버튼' });
  await clickPanel(page, '[data-role="seed"]');
  await waitFor(async () => ({ ok: (await memoryState(page)).stations.length === 6 }), { label: '시연용 사건 6개' });
}

// 채팅 iframe 안의 밑줄(Highlight) 목록: 글자와 화면 위치
const marks = (page) => chatFrame(page).evaluate(() => {
  const hl = CSS.highlights.get('zst-mem');
  if (!hl) return [];
  return [...hl].map((r) => {
    const b = r.getBoundingClientRect();
    const msg = r.startContainer.parentElement.closest('[data-key]');
    return { text: r.toString(), key: msg && msg.getAttribute('data-key'), x: b.x + b.width / 2, y: b.y + b.height / 2, w: b.width };
  });
});

const waitMarks = async (page, pred, label) => (await waitFor(async () => {
  const m = await marks(page);
  return { ok: pred(m), value: m };
}, { label })).value;

// 툴팁 상태 (iframe 문서 최상위의 Shadow DOM)
const tipState = (page) => chatFrame(page).evaluate(() => {
  const r = document.getElementById('zst-tip')?.shadowRoot;
  const tip = r && r.querySelector('.tip');
  if (!tip) return null;
  return {
    on: tip.classList.contains('on'),
    kind: tip.querySelector('.kind')?.textContent,
    name: tip.querySelector('.name')?.textContent,
    first: tip.querySelector('.first')?.textContent,
    sum: tip.querySelector('.sum')?.textContent,
    journey: [...tip.querySelectorAll('.emo')].map((e) => e.textContent),
    buttons: [...tip.querySelectorAll('button')].map((b) => b.textContent),
    text: tip.textContent,
    bg: getComputedStyle(tip).backgroundColor,
    parent: document.getElementById('zst-tip').parentElement === document.documentElement,
  };
});

async function hoverMark(page, m) {
  const fb = await (await chatFrame(page).frameElement()).boundingBox();
  await page.mouse.move(fb.x + m.x, fb.y + m.y, { steps: 3 });
}

const inputValue = (page) => chatFrame(page).evaluate(() => document.querySelector('textarea[name="message"]').value);
// 입력창에 글이 들어올 때까지(회상·퀘스트 문장은 서비스 워커를 거쳐 비동기로 들어간다)
const waitInput = async (page) => (await waitFor(async () => { const v = await inputValue(page); return { ok: !!v, value: v }; }, { label: '입력창에 글 들어옴' })).value;

export default [
  {
    id: 'M5-01', ref: 'FR-24', name: '확정한 기억의 이름이 AI 답변 속에서 밑줄로 칠해지고, 제타 채팅 DOM은 그대로다',
    async run({ page }) {
      await open(page);
      const f = chatFrame(page);
      const before = await f.evaluate(() => document.querySelector('[role="log"]').innerHTML);
      assert((await marks(page)).length === 0, '기억이 없는데 밑줄이 있음');
      await seed(page);
      const m = await waitMarks(page, (x) => x.length >= 3, '장부 밑줄 3개');
      assert(m.every((x) => x.text === '장부'), '장부 외 글자에 밑줄', m);
      assert(m.every((x) => x.key && x.key.startsWith('message-MESSAGE-')), 'AI 답변 밖에 밑줄', m);
      const users = await f.evaluate(() => [...document.querySelectorAll('.ml-auto .chat')].map((e) => e.textContent).join(' '));
      assert(users.includes('장부') && m.length === 3, '사용자 메시지(장부 포함)에도 밑줄이 칠해짐', { users, m });
      const after = await f.evaluate(() => document.querySelector('[role="log"]').innerHTML);
      assert(before === after, '채팅 DOM이 바뀜(요소를 끼우거나 글을 바꿈)');
      const style = await f.evaluate(() => [...document.adoptedStyleSheets].some((s) => [...s.cssRules].some((r) => r.cssText.includes('::highlight(zst-mem)'))));
      assert(style, '밑줄 스타일이 없음');
      await shot(page, 'M5-01-underline');
      return { marks: m.length, unchanged: true };
    },
  },
  {
    id: 'M5-02', ref: 'FR-24·US-04', name: '밑줄에 커서를 올리면 사연 툴팁(첫 등장·장소·감정 여정)이 뜨고, 패널은 물품 탭으로 옮겨 그 카드를 강조한다',
    async run({ page }) {
      await open(page);
      await seed(page);
      assert((await memoryState(page)).tab === 'events', '처음 탭이 사건이 아님');
      const m = await waitMarks(page, (x) => x.length >= 3, '밑줄');
      await hoverMark(page, m[0]);
      const t = (await waitFor(async () => {
        const s = await tipState(page);
        return { ok: !!s && s.on, value: s };
      }, { label: '툴팁' })).value;
      assert(t.kind === '물품' && t.name === '장부', '툴팁 이름 이상', t);
      assert(t.first === '첫 등장 1턴 · 주막', '첫 등장 표시 이상', t);
      assert(t.journey.join('>') === '두려움>분노', '감정 여정 이상', t);
      assert(t.buttons.includes('회상 넣기'), '회상 넣기 버튼 없음', t);
      assert(t.parent, '툴팁이 문서 최상위가 아님');
      assert(t.bg === 'rgb(33, 33, 34)', '툴팁 배경이 제타 토큰이 아님', t.bg);
      assert(!/잊었|잊은|바로잡/.test(t.text), '금지 문구', t.text);
      const hot = await waitFor(async () => ({
        ok: await page.evaluate(() => !!document.getElementById('zst-root').shadowRoot.querySelector('.mem.hot .nm')?.textContent.includes('장부')),
      }), { label: '패널 카드 강조' });
      await shot(page, 'M5-02-tooltip');
      // 커서를 채팅 밖(바깥 페이지)으로 치우면 사라진다
      await page.mouse.move(5, 5, { steps: 4 });
      await waitFor(async () => ({ ok: !(await tipState(page)).on }), { label: '툴팁 닫힘' });
      return { tip: t.first, journey: t.journey, hot: hot.ok };
    },
  },
  {
    id: 'M5-03', ref: 'FR-06·FR-15', name: '툴팁의 회상 넣기를 누르면 혼합 회상 문장이 입력창에 들어가고 input 이벤트가 난다',
    async run({ page, ctx }) {
      await open(page);
      await seed(page);
      const f = chatFrame(page);
      await f.evaluate(() => {
        window.__inputs = 0;
        document.querySelector('textarea[name="message"]').addEventListener('input', () => { window.__inputs++; });
      });
      const m = await waitMarks(page, (x) => x.length >= 3, '밑줄');
      await hoverMark(page, m[0]);
      await waitFor(async () => ({ ok: !!(await tipState(page))?.on }), { label: '툴팁' });
      await f.evaluate(() => document.getElementById('zst-tip').shadowRoot.querySelector('[data-act="recall"]').click());
      const v = await waitInput(page);
      assert(v.startsWith("(회상: 1턴, 주막) '이, 이건 아무것도 아니에요' — 주모가 두려워하며 감추던 장부."), '혼합 회상 문장 이상', v);
      assert((await f.evaluate(() => window.__inputs)) >= 1, 'input 이벤트가 나지 않음(React가 값을 모름)');
      assert(await f.evaluate(() => document.activeElement === document.querySelector('textarea[name="message"]')), '입력창에 커서가 없음');
      const room = await waitFor(async () => {
        const r = await readRoom(ctx, ROOMS.A);
        return { ok: (r.nodes.find((n) => n.name === '장부') || {}).recalls === 1, value: r };
      }, { label: '사용 기록' });
      return { value: v, recalls: room.value.nodes.find((n) => n.name === '장부').recalls };
    },
  },
  {
    id: 'M5-04', ref: 'FR-06', name: '패널 카드의 회상 넣기는 입력창의 마지막 커서 위치에 띄어 써서 넣고, 알림을 띄운다',
    async run({ page }) {
      await open(page);
      await seed(page);
      const f = chatFrame(page);
      await f.fill('textarea[name="message"]', '장부를 꺼내며 묻는다');
      await f.evaluate(() => { const ta = document.querySelector('textarea[name="message"]'); ta.focus(); ta.setSelectionRange(7, 7); ta.blur(); });
      await clickPanel(page, '.stop[data-node-id] .recall-btn'); // 첫 역: 장부 감추기
      // 회상 문장은 서비스 워커를 거쳐 비동기로 들어간다
      const v = (await waitFor(async () => { const x = await inputValue(page); return { ok: x !== '장부를 꺼내며 묻는다', value: x }; }, { label: '회상 문장 들어옴' })).value;
      assert(v.startsWith("장부를 꺼내며 (회상: 1턴, 주막 · 주모의 두려움) '이, 이건 아무것도 아니에요' — 주모가 장부를 황급히 치마폭에 감췄던 일. "), '커서 위치·띄어쓰기 이상', v);
      assert(v.endsWith(' 묻는다'), '뒷부분이 사라짐', v);
      const toast = await page.evaluate(() => {
        const el = document.getElementById('zst-root').shadowRoot.querySelector('[data-role="toast"]');
        return { on: el.classList.contains('on'), text: el.textContent };
      });
      assert(toast.on && toast.text.includes('회상 문장을 입력창에 넣었어요'), '알림 없음', toast);
      await shot(page, 'M5-04-panel-recall');
      return { value: v };
    },
  },
  {
    id: 'M5-05', ref: 'FR-15', name: '설정의 회상 문장 방식(요약·원문)에 따라 문장이 바뀌고, 서술은 *별표*로 감싼다',
    async run({ page, ctx }) {
      await setSettings(ctx, { mode: 'demo', recallStyle: 'quote' });
      await open(page);
      await seed(page);
      const f = chatFrame(page);
      const recallOf = async (sel) => {
        await f.fill('textarea[name="message"]', '');
        await clickPanel(page, sel);
        // 회상 문장은 서비스 워커를 거쳐 비동기로 들어간다: 값이 들어올 때까지 기다린다
        return (await waitFor(async () => { const v = await inputValue(page); return { ok: !!v, value: v }; }, { label: '회상 문장 들어옴' })).value;
      };
      const item = '.mem[data-node-id] .recall-btn'; // 첫 물품: 장부
      const narr = await recallOf('.stop:nth-child(4) .recall-btn'); // 18턴 사라진 여인(서술)
      await clickPanel(page, '.tab[data-tab="items"]');
      const q = await recallOf(item);
      assert(q === '(회상: 1턴, 주막 · 주모의 두려움) 주모: "이, 이건 아무것도 아니에요" ', '원문 방식 이상', q);
      assert(narr === '(회상: 18턴, 저잣거리 · 놀람) *여인은 돌아보지도 않고 인파 속으로 사라졌다.* ', '서술 원문 표기 이상', narr);
      await setSettings(ctx, { mode: 'demo', recallStyle: 'summary' });
      await waitFor(async () => ({ ok: (await recallOf(item)).startsWith('(회상: 1턴, 주막) 주모가 두려워하며 감추던 장부.') }), { label: '요약 방식 반영' });
      const s = await inputValue(page);
      return { quote: q, narration: narr, summary: s };
    },
  },
  {
    id: 'M5-06', ref: 'FR-06', name: '패널 카드를 끌면 회상 문장이 실린다(입력창 드롭은 M0 실측으로 확인)',
    async run({ page }) {
      await open(page);
      await seed(page);
      const r = await page.evaluate(() => {
        const card = document.getElementById('zst-root').shadowRoot.querySelector('.stop .ev');
        const dt = new DataTransfer();
        card.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: dt }));
        return { draggable: card.getAttribute('draggable'), text: dt.getData('text/plain'), dragging: card.classList.contains('dragging') };
      });
      assert(r.draggable === 'true' && r.text.startsWith('(회상: 1턴, 주막'), '끌기 내용 이상', r);
      assert(r.dragging, '끄는 중 표시 없음', r);
      return r;
    },
  },
  {
    id: 'M5-07', ref: 'FR-24', name: '새 답변에도 밑줄이 붙고, 조사는 허용하되 다른 낱말의 일부(장부상)는 칠하지 않는다',
    async run({ page, ctx }) {
      await open(page);
      await seed(page);
      await waitMarks(page, (x) => x.length >= 3, '처음 밑줄');
      await sendViaUI(page, '!장부상으로는 문제가 없다. 주모가 장부를 덮고, 옥가락지는 서랍에 넣는다.');
      const m = await waitMarks(page, (x) => x.some((k) => k.text === '옥가락지'), '새 답변 밑줄');
      const last = m.filter((k) => k.key === m[m.length - 1].key).map((k) => k.text);
      assert(last.join(',') === '장부,옥가락지', '새 답변 밑줄 이상(장부상 제외, 장부를·옥가락지는 포함)', last);
      await waitFor(async () => ({ ok: (await readRoom(ctx, ROOMS.A)).messages.filter((x) => x.role === 'ai').length >= 1 }), { label: '저장' });
      return { last };
    },
  },
  {
    id: 'M5-08', ref: 'FR-15', name: '옵션 화면에서 회상 문장 방식을 고르면 미리보기가 바뀌고 저장된다',
    async run({ page, ctx, extId }) {
      await page.goto(`chrome-extension://${extId}/options/index.html`);
      const preview = () => page.textContent('[data-role="recall-preview"]');
      await waitFor(async () => ({ ok: (await preview()).includes("'이, 이건 아무것도 아니에요' —") }), { label: '혼합 미리보기' });
      await page.click('[data-recall="quote"]');
      const q = await preview();
      assert(q.includes('주모: "이, 이건 아무것도 아니에요"'), '원문 미리보기 이상', q);
      await page.click('#save');
      const s = await waitFor(async () => {
        const v = await page.evaluate(() => chrome.storage.local.get('zst:settings'));
        return { ok: v['zst:settings'] && v['zst:settings'].recallStyle === 'quote', value: v['zst:settings'] };
      }, { label: '저장' });
      await shot(page, 'M5-08-options');
      return { preview: q, saved: s.value.recallStyle };
    },
  },
];
