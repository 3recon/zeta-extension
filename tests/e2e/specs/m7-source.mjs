// M7 원문 이동 (FR-10): 카드 아이콘·툴팁의 '원문 보기' → 그 메시지로 스크롤·강조, DOM에 없으면 위로 불러오며 찾기(진행 표시·취소),
// 이동 뒤 '최신 대화로', 끝내 못 찾거나 실제 메시지가 없으면 저장된 원문 팝업
import {
  ROOMS, URLS, waitFor, waitConnected, shot, assert,
  chatFrame, readRoom, sendViaUI, suggestState, memoryState, clickPanel, currentSW,
} from '../harness.mjs';

async function open(page, roomId = ROOMS.A) {
  await page.goto(URLS.room(roomId));
  await waitConnected(page, roomId);
  await waitFor(async () => ({ ok: !!(await chatFrame(page)?.$('[data-key^="message-MESSAGE-"]')) }), { label: '모의 대화 렌더' });
}

async function say(page, ctx, text, roomId = ROOMS.A) {
  const before = (await readRoom(ctx, roomId)).messages.filter((m) => m.role === 'ai').length;
  await sendViaUI(page, text);
  await waitFor(async () => {
    const r = await readRoom(ctx, roomId);
    const ais = r.messages.filter((m) => m.role === 'ai');
    const s = await suggestState(page);
    return { ok: ais.length === before + 1 && ais[ais.length - 1].extract && s.extractState !== 'running' };
  }, { label: `추출 완료(${text.slice(0, 12)})`, timeout: 12000 });
}

// 긴 방에 '낡은 지도' 기억을 미리 넣는다. 원문은 처음에 그려지지 않는 예전 대화(옛 장면 3)
const OLD_KEY = 'message-MESSAGE-81000000103-old3';
const OLD_TEXT = '옛 장면 3: 뱃사공이 나루터에서 낡은 지도를 펼쳐 보이며 강 건너 마을 이야기를 한다.';
async function plantLong(ctx, sourceId = OLD_KEY) {
  const emo = { speaker: '서술', emotion: 'anticipation', intensity: 2 };
  const node = {
    id: 'n-oldmap', kind: 'item', name: '낡은 지도', aliases: [], summary: '뱃사공이 펼쳐 보인 강 건너 마을 지도', place: '', people: [], state: 'open', links: [],
    quote: '뱃사공이 나루터에서 낡은 지도를 펼쳐 보이며', reinject: '뱃사공이 펼쳐 보이던 낡은 지도', emotion: emo,
    appearances: [{ turn: 2, emotion: emo, place: '나루터', quote: '뱃사공이 나루터에서 낡은 지도를 펼쳐 보이며', sourceId, sourceHash: null, at: '2026-12-13T00:00:00Z' }],
    status: 'confirmed', complete: false, createdAt: '2026-12-13T00:00:00Z', turn: 2, lastTurn: 2, suggestedTurn: 2,
  };
  const rec = { v: 3, roomId: ROOMS.L, turns: 30, messages: [], nodes: [node], quests: [], updatedAt: null };
  await currentSW(ctx).evaluate((v) => chrome.storage.local.set({ [`zst:room:${v.roomId}`]: v }), rec);
}

const srcHighlight = (page) => chatFrame(page).evaluate(() => {
  const hl = CSS.highlights.get('zst-src');
  if (!hl) return null;
  return [...hl].map((r) => ({ text: r.toString(), key: r.startContainer.parentElement?.closest('[data-key]')?.getAttribute('data-key') || r.startContainer.closest?.('[data-key]')?.getAttribute('data-key') }));
});
const frameUi = (page) => chatFrame(page).evaluate(() => {
  const r = document.getElementById('zst-source')?.shadowRoot;
  const l = document.querySelector('[role="log"]');
  return {
    bar: !!r && r.querySelector('.bar').classList.contains('on'),
    count: r ? r.querySelector('.bar .count').textContent : '',
    latest: !!r && r.querySelector('.latest').classList.contains('on'),
    scrollTop: l.scrollTop,
    rendered: document.querySelectorAll('[data-key^="message-MESSAGE-"]').length,
  };
});
const popup = (page) => page.evaluate(() => {
  const box = document.getElementById('zst-root').shadowRoot.querySelector('[data-role="srcpop"]');
  if (box.hidden) return null;
  return {
    name: box.querySelector('.src-name')?.textContent,
    meta: box.querySelector('.src-meta')?.textContent,
    mark: box.querySelector('mark')?.textContent ?? null,
    text: box.querySelector('.src-text')?.textContent,
    why: box.querySelector('.src-why')?.textContent,
  };
});

export default [
  {
    id: 'M7-01', ref: 'FR-10', name: '화면에 있는 메시지: 도감 카드의 원문 보기 → 그 메시지로 스크롤하고 원문 문장을 강조한다',
    async run({ page, ctx }) {
      await open(page);
      await say(page, ctx, '장부를 집어 든다');
      const cand = (await suggestState(page)).items.find((x) => x.name === '장부');
      await clickPanel(page, `.cand[data-node-id="${cand.id}"]`);
      await clickPanel(page, '.tab[data-tab="items"]');
      const btn = await page.evaluate(() => {
        const b = document.getElementById('zst-root').shadowRoot.querySelector('.mem .src-btn');
        return b && { title: b.title, label: b.getAttribute('aria-label') };
      });
      assert(btn && btn.title === '원문 보기', '원문 보기 아이콘·툴팁 없음', btn);
      await clickPanel(page, '.mem .src-btn');
      const hl = (await waitFor(async () => {
        const v = await srcHighlight(page);
        return { ok: !!v && v.length > 0, value: v };
      }, { label: '원문 강조' })).value;
      const room = await readRoom(ctx, ROOMS.A);
      const src = room.nodes.find((n) => n.name === '장부').appearances[0];
      assert(hl[0].text.length >= 4 && src.quote.includes(hl[0].text.slice(0, 10)), '강조한 글이 원문 문장이 아님', { hl, quote: src.quote });
      assert(await popup(page) === null, '찾았는데 팝업이 뜸');
      return { highlighted: hl[0].text };
    },
  },
  {
    id: 'M7-02', ref: 'FR-10', name: '화면에 없는 예전 메시지: 진행 표시와 함께 위로 불러오며 찾아 이동하고, 최신 대화로 버튼으로 돌아온다',
    async run({ page, ctx }) {
      await plantLong(ctx);
      await open(page, ROOMS.L);
      const before = await frameUi(page);
      assert(before.rendered <= 8, '처음부터 예전 대화가 다 그려짐(모의 이상)', before);
      assert(!(await chatFrame(page).$(`[data-key="${OLD_KEY}"]`)), '원문이 처음부터 DOM에 있음');
      await clickPanel(page, '.tab[data-tab="items"]');
      await clickPanel(page, '.mem .src-btn');
      const mid = (await waitFor(async () => {
        const u = await frameUi(page);
        return { ok: u.bar, value: u };
      }, { label: '진행 표시' })).value;
      assert(/메시지 \d+개 살펴봄/.test(mid.count), '진행 표시 문구 이상', mid);
      const hl = (await waitFor(async () => {
        const v = await srcHighlight(page);
        return { ok: !!v && v.length > 0, value: v };
      }, { label: '예전 원문 강조', timeout: 20000 })).value;
      assert(OLD_TEXT.includes(hl[0].text) && hl[0].text.includes('낡은 지도'), '강조 위치 이상', hl);
      const after = await frameUi(page);
      assert(!after.bar && after.latest && after.scrollTop < -100, '이동 뒤 상태 이상(진행 표시 꺼짐·최신 대화로 버튼·위로 스크롤)', after);
      const inView = await chatFrame(page).evaluate((k) => {
        const r = document.querySelector(`[data-key="${k}"]`).getBoundingClientRect();
        return r.top >= 0 && r.bottom <= innerHeight;
      }, OLD_KEY);
      assert(inView, '원문 메시지가 화면 안에 없음');
      await page.waitForTimeout(200);
      await shot(page, 'M7-02-found');
      await chatFrame(page).evaluate(() => document.getElementById('zst-source').shadowRoot.querySelector('[data-act="latest"]').click());
      await waitFor(async () => {
        const u = await frameUi(page);
        return { ok: !u.latest && Math.abs(u.scrollTop) < 5 };
      }, { label: '최신 대화로 돌아옴' });
      return { scanned: mid.count, highlighted: hl[0].text };
    },
  },
  {
    id: 'M7-03', ref: 'FR-10', name: '찾기를 취소하거나 끝내 못 찾으면 저장된 원문을 팝업으로 보여 준다',
    async run({ page, ctx }) {
      await plantLong(ctx, 'message-MESSAGE-99999999999-gone');
      await open(page, ROOMS.L);
      await clickPanel(page, '.tab[data-tab="items"]');
      await clickPanel(page, '.mem .src-btn');
      await waitFor(async () => ({ ok: (await frameUi(page)).bar }), { label: '진행 표시' });
      await chatFrame(page).evaluate(() => document.getElementById('zst-source').shadowRoot.querySelector('[data-act="cancel"]').click());
      const p1 = (await waitFor(async () => {
        const v = await popup(page);
        return { ok: !!v, value: v };
      }, { label: '취소 → 팝업' })).value;
      assert(p1.why.includes('찾기를 멈췄어요') && p1.name === '낡은 지도' && p1.meta === '2턴 · 나루터', '취소 팝업 이상', p1);
      assert(p1.mark === '뱃사공이 나루터에서 낡은 지도를 펼쳐 보이며', '저장된 원문 강조 이상', p1);
      await clickPanel(page, '[data-act="src-ok"]');
      // 끝까지 찾기 → 못 찾음
      await clickPanel(page, '.mem .src-btn');
      const p2 = (await waitFor(async () => {
        const v = await popup(page);
        return { ok: !!v, value: v };
      }, { label: '못 찾음 → 팝업', timeout: 30000 })).value;
      assert(p2.why.includes('원래 대화를 찾지 못해'), '못 찾음 팝업 이상', p2);
      const u = (await waitFor(async () => {
        const x = await frameUi(page);
        return { ok: Math.abs(x.scrollTop) < 5, value: x };
      }, { label: '못 찾으면 최신 대화로 돌아감' })).value;
      assert(u.rendered >= 40 && !u.bar, '예전 대화를 끝까지 불러오지 않음', u);
      await page.waitForTimeout(400);
      await shot(page, 'M7-03-popup');
      return { cancelled: p1.why, notFound: p2.why, rendered: u.rendered };
    },
  },
  {
    id: 'M7-04', ref: 'FR-10·D53', name: '시연용 이야기의 기억은 실제 메시지가 없으므로 바로 저장된 원문 팝업을 띄운다',
    async run({ page }) {
      await open(page);
      await page.evaluate(() => document.getElementById('zst-root').shadowRoot.querySelector('[data-role="seed"]').click());
      await waitFor(async () => ({ ok: (await memoryState(page)).stations.length === 6 }), { label: '불러오기' });
      await clickPanel(page, '.stop .src-btn');
      const p = (await waitFor(async () => {
        const v = await popup(page);
        return { ok: !!v, value: v };
      }, { label: '팝업' })).value;
      assert(p.name === '장부 감추기' && p.meta === '1턴 · 주막' && p.why.includes('시연용 이야기에서 온 기억'), '시연용 팝업 이상', p);
      assert(p.mark && p.mark.includes('이, 이건 아무것도 아니에요'), '저장된 원문 없음', p);
      assert(!(await frameUi(page)).bar, '실제 메시지가 없는데 찾기를 시작함');
      return p;
    },
  },
  {
    id: 'M7-05', ref: 'FR-10·FR-24', name: '채팅 속 밑줄 툴팁의 원문 보기도 같은 이동을 한다',
    async run({ page, ctx }) {
      await open(page);
      await say(page, ctx, '장부를 집어 든다');
      const cand = (await suggestState(page)).items.find((x) => x.name === '장부');
      await clickPanel(page, `.cand[data-node-id="${cand.id}"]`);
      const f = chatFrame(page);
      const m = (await waitFor(async () => {
        const v = await f.evaluate(() => {
          const hl = CSS.highlights.get('zst-mem');
          if (!hl) return [];
          return [...hl].map((r) => { const b = r.getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; });
        });
        return { ok: v.length > 0, value: v };
      }, { label: '밑줄' })).value;
      const fb = await (await f.frameElement()).boundingBox();
      const last = m[m.length - 1];
      await page.mouse.move(fb.x + last.x, fb.y + last.y, { steps: 3 });
      await waitFor(async () => ({ ok: await f.evaluate(() => !!document.getElementById('zst-tip')?.shadowRoot.querySelector('.tip.on [data-act="source"]')) }), { label: '툴팁 원문 보기 버튼' });
      await f.evaluate(() => document.getElementById('zst-tip').shadowRoot.querySelector('[data-act="source"]').click());
      const hl = (await waitFor(async () => {
        const v = await srcHighlight(page);
        return { ok: !!v && v.length > 0, value: v };
      }, { label: '원문 강조' })).value;
      return { highlighted: hl[0].text };
    },
  },
];
