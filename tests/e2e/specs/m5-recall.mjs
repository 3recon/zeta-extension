// M5 회상(v4): FR-15 회상 문장(혼합·요약·원문), FR-06 회상 넣기(타임라인 카드의 버튼·끌어 놓기, 네이티브 setter + input 이벤트)
// 채팅 속 밑줄과 사연 툴팁(FR-24)은 v4에서 뺐다(D87).
import {
  ROOMS, URLS, waitFor, waitConnected, shot, assert,
  chatFrame, readRoom, setSettings, memoryState, clickPanel,
} from '../harness.mjs';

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

const inputValue = (page) => chatFrame(page).evaluate(() => document.querySelector('textarea[name="message"]').value);

export default [
  {
    id: 'M5-04', ref: 'FR-06', name: '타임라인 카드의 채팅에 넣기는 입력창의 마지막 커서 위치에 띄어 써서 넣고(네이티브 setter·input 이벤트), 알림을 띄우고 사용 기록을 남긴다',
    async run({ page, ctx }) {
      await open(page);
      await seed(page);
      const f = chatFrame(page);
      await f.evaluate(() => {
        window.__inputs = 0;
        document.querySelector('textarea[name="message"]').addEventListener('input', () => { window.__inputs++; });
      });
      await f.fill('textarea[name="message"]', '장부를 꺼내며 묻는다');
      await f.evaluate(() => { const ta = document.querySelector('textarea[name="message"]'); ta.focus(); ta.setSelectionRange(7, 7); ta.blur(); });
      await clickPanel(page, '.stop[data-node-id] .recall-btn'); // 첫 역: 장부 감추기
      // 회상 문장은 서비스 워커를 거쳐 비동기로 들어간다
      const v = (await waitFor(async () => { const x = await inputValue(page); return { ok: x !== '장부를 꺼내며 묻는다', value: x }; }, { label: '회상 문장 들어옴' })).value;
      assert(v.startsWith("장부를 꺼내며 (회상: 1턴, 주막) '이, 이건 아무것도 아니에요' — 주모가 두려워하며 장부를 치마폭에 감췄던 일. "), '커서 위치·띄어쓰기 이상', v);
      assert(v.endsWith('일. 묻는다'), '뒷부분이 사라지거나 공백이 겹침', v);
      const toast = await page.evaluate(() => {
        const el = document.getElementById('zst-root').shadowRoot.querySelector('[data-role="toast"]');
        return { on: el.classList.contains('on'), text: el.textContent };
      });
      assert(toast.on && toast.text.includes('회상 문장을 입력창에 넣었어요'), '알림 없음', toast);
      assert((await f.evaluate(() => window.__inputs)) >= 2, 'input 이벤트가 나지 않음(React가 값을 모름)');
      const room = await waitFor(async () => {
        const r = await readRoom(ctx, ROOMS.A);
        return { ok: (r.nodes.find((n) => n.name === '장부 감추기') || {}).recalls === 1, value: r };
      }, { label: '회상 사용 기록' });
      await shot(page, 'M5-04-panel-recall');
      return { value: v, recalls: room.value.nodes.find((n) => n.name === '장부 감추기').recalls };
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
      const first = '.stop[data-node-id] .recall-btn'; // 첫 역: 장부 감추기(대사)
      const narr = await recallOf('.grp:nth-child(2) .stop:nth-child(1) .recall-btn'); // 저잣거리 역의 첫 사건: 18턴 사라진 여인(서술)
      const q = await recallOf(first);
      assert(q === '(회상: 1턴, 주막 · 주모의 두려움) 주모: "이, 이건 아무것도 아니에요" ', '원문 방식 이상', q);
      assert(narr === '(회상: 18턴, 저잣거리 · 놀람) *여인은 돌아보지도 않고 인파 속으로 사라졌다.* ', '서술 원문 표기 이상', narr);
      await setSettings(ctx, { mode: 'demo', recallStyle: 'summary' });
      await waitFor(async () => ({ ok: (await recallOf(first)).startsWith('(회상: 1턴, 주막) 주모가 두려워하며 장부를 치마폭에 감췄던 일.') }), { label: '요약 방식 반영' });
      const s = await inputValue(page);
      return { quote: q, narration: narr, summary: s };
    },
  },
  {
    id: 'M5-06', ref: 'FR-06', name: '타임라인 카드를 끌면 회상 문장이 실린다(입력창 드롭은 M0 실측으로 확인)',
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
    id: 'M5-07', ref: 'D87·채팅 DOM', name: '채팅 속 밑줄·사연 툴팁을 더는 그리지 않고, 제타 채팅 DOM에 아무것도 끼우지 않는다',
    async run({ page }) {
      await open(page);
      await seed(page);
      const f = chatFrame(page);
      const v = await f.evaluate(() => ({
        hl: typeof CSS !== 'undefined' && CSS.highlights ? [...CSS.highlights.keys()] : [],
        tip: !!document.getElementById('zst-tip'),
        inChat: document.getElementById('list').querySelectorAll('[id^="zst"], [class*="zst"]').length,
      }));
      assert(!v.hl.includes('zst-mem') && !v.tip && v.inChat === 0, '밑줄·툴팁이 남아 있거나 채팅 DOM에 요소가 끼워짐', v);
      return `하이라이트 ${v.hl.length}개 · 툴팁 없음 · 채팅 DOM 그대로`;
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
