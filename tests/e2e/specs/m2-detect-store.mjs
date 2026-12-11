// M2 감지·저장: FR-01(AI 답변 생성이 끝난 뒤 감지), FR-07(채팅방 UUID 키로 저장)
import {
  ROOMS, URLS, panelState, waitFor, waitConnected, shot, assert,
  chatFrame, readRoom, sendViaUI,
} from '../harness.mjs';

const aiOf = (room) => room.messages.filter((m) => m.role === 'ai');

async function open(page, roomId) {
  await page.goto(URLS.room(roomId));
  await waitConnected(page, roomId);
  await waitFor(async () => ({ ok: !!(await chatFrame(page)?.$('[data-key^="message-MESSAGE-"]')) }), { label: '모의 대화 렌더' });
}

async function waitSaved(ctx, roomId, n, label = `저장 ${n}개`) {
  return waitFor(async () => {
    const r = await readRoom(ctx, roomId);
    return { ok: aiOf(r).length === n, value: r };
  }, { label, timeout: 10000 });
}

export default [
  {
    id: 'M2-01', ref: 'FR-01', name: '방을 열 때 이미 있던 답변은 새 메시지로 저장하지 않는다',
    async run({ page, ctx }) {
      await open(page, ROOMS.A);
      await page.waitForTimeout(1500);
      const r = await readRoom(ctx, ROOMS.A);
      assert(r.messages.length === 0, '기존 답변이 저장됨', r.messages);
      const s = await panelState(page);
      assert(/저장한 답변 0개/.test(s.room), '패널 저장 수 표시 이상', s.room);
      return s.room;
    },
  },
  {
    id: 'M2-02', ref: 'FR-01·FR-07', name: '메시지를 보내면 답변 생성이 끝난 뒤 한 번만, 전체 본문으로 저장한다',
    async run({ page, ctx }) {
      await open(page, ROOMS.A);
      await sendViaUI(page, '장부를 집어 든다');
      // 생성 중(전송 버튼 disabled)에는 저장되면 안 된다
      await waitFor(async () => ({ ok: await chatFrame(page).$eval('[data-testid="chat-send-button"]', (b) => b.disabled) }), { label: '생성 시작' });
      await page.waitForTimeout(300);
      const mid = await readRoom(ctx, ROOMS.A);
      assert(mid.messages.length === 0, '생성 중에 저장됨', mid.messages);

      const { value: r } = await waitSaved(ctx, ROOMS.A, 1);
      await page.waitForTimeout(1200); // 중복 저장이 없는지 조금 더 본다
      const after = await readRoom(ctx, ROOMS.A);
      const [ai] = aiOf(after);
      const user = after.messages.find((m) => m.role === 'user');
      assert(aiOf(after).length === 1, '중복 저장', after.messages);
      const shown = await chatFrame(page).$eval('[data-key^="local-reply-"] .swiper-slide-active', (el) => el.innerText.replace(/\s+/g, ' ').trim());
      assert(ai.text === shown, 'AI 본문이 화면의 최종 본문과 다름(중간 본문 저장 의심)', { saved: ai.text, shown });
      assert(/^h-[0-9a-f]{8}$/.test(ai.id) && ai.key === 'local-reply-1', 'AI ID·키 이상', ai);
      assert(user && user.text === '장부를 집어 든다' && user.turn === 1 && ai.turn === 1, '직전 사용자 메시지·턴 이상', user);
      await waitFor(async () => ({ ok: /저장한 답변 1개/.test((await panelState(page)).room) }), { label: '패널 저장 수 1' });
      await shot(page, 'm2-02-saved');
      return `AI ${ai.text.length}자 · ${ai.id} · 사용자 "${user.text}"`;
    },
  },
  {
    id: 'M2-03', ref: 'FR-07', name: '채팅방마다 따로 저장하고, 패널은 현재 방의 수만 보여 준다',
    async run({ page, ctx }) {
      await open(page, ROOMS.A);
      await sendViaUI(page, '장부를 펼친다');
      await waitSaved(ctx, ROOMS.A, 1);
      await page.evaluate(() => window.__spa('/ko/rooms'));
      await page.click('text=방 B');
      await waitConnected(page, ROOMS.B);
      await waitFor(async () => ({ ok: /저장한 답변 0개/.test((await panelState(page)).room) }), { label: '방 B 저장 0' });
      await waitFor(async () => ({ ok: !!(await chatFrame(page)?.$('[data-key^="message-MESSAGE-"]')) }), { label: '방 B 렌더' });
      await sendViaUI(page, '사또에게 장부를 내민다');
      await waitSaved(ctx, ROOMS.B, 1);
      const a = await readRoom(ctx, ROOMS.A);
      const b = await readRoom(ctx, ROOMS.B);
      assert(aiOf(a).length === 1 && aiOf(b).length === 1, '방별 저장 이상', { a: aiOf(a).length, b: aiOf(b).length });
      assert(b.messages.some((m) => m.text === '사또에게 장부를 내민다') && !a.messages.some((m) => m.text === '사또에게 장부를 내민다'), '다른 방에 섞임');
      await waitFor(async () => ({ ok: /채팅방 11111111 · 저장한 답변 1개/.test((await panelState(page)).room) }), { label: '방 B 패널 1' });
      return `A ${aiOf(a).length}개 · B ${aiOf(b).length}개`;
    },
  },
  {
    id: 'M2-04', ref: 'FR-07', name: '새로고침해도 저장이 남고, 서버 키로 바뀐 답변을 다시 저장하지 않는다',
    async run({ page, ctx }) {
      await open(page, ROOMS.A);
      await sendViaUI(page, '장부를 품에 넣는다');
      await waitSaved(ctx, ROOMS.A, 1);
      await page.reload();
      await waitConnected(page, ROOMS.A);
      const keys = await waitFor(async () => {
        const k = await chatFrame(page)?.$$eval('[data-key]', (els) => els.map((e) => e.getAttribute('data-key'))).catch(() => []);
        return { ok: k && k.length > 5, value: k };
      }, { label: '새로고침 후 렌더' });
      assert(!keys.value.some((k) => k.startsWith('local-reply')), '모의 페이지가 서버 키로 다시 그리지 않음(테스트 무효)', keys.value);
      await page.waitForTimeout(1500);
      const r = await readRoom(ctx, ROOMS.A);
      assert(aiOf(r).length === 1, '새로고침 뒤 중복 저장', r.messages.map((m) => m.key));
      await waitFor(async () => ({ ok: /저장한 답변 1개/.test((await panelState(page)).room) }), { label: '패널 저장 수 유지' });
      return `새로고침 뒤 ${aiOf(r).length}개 유지`;
    },
  },
  {
    id: 'M2-05', ref: 'FR-01', name: '답변을 다시 생성하면 새로 추가하지 않고 같은 기록을 바꾼다',
    async run({ page, ctx }) {
      await open(page, ROOMS.A);
      await sendViaUI(page, '주모를 다그친다');
      const { value: first } = await waitSaved(ctx, ROOMS.A, 1);
      await chatFrame(page).evaluate(() => window.__mock.regenerate());
      const { value: r } = await waitFor(async () => {
        const v = await readRoom(ctx, ROOMS.A);
        return { ok: aiOf(v).length === 1 && aiOf(v)[0].text.startsWith('(다시 생성)'), value: v };
      }, { label: '다시 생성 반영', timeout: 10000 });
      const ai = aiOf(r)[0];
      assert(ai.regeneratedAt && ai.turn === aiOf(first)[0].turn, '다시 생성 표시·턴 이상', ai);
      return `턴 ${ai.turn} 유지, 본문 갱신`;
    },
  },
  {
    id: 'M2-06', ref: 'FR-01', name: '연달아 보낸 두 메시지를 순서대로 두 턴으로 저장한다',
    async run({ page, ctx }) {
      await open(page, ROOMS.A);
      await sendViaUI(page, '첫째 행동');
      await waitSaved(ctx, ROOMS.A, 1);
      await sendViaUI(page, '둘째 행동');
      const { value: r } = await waitSaved(ctx, ROOMS.A, 2);
      const ais = aiOf(r);
      assert(ais[0].turn === 1 && ais[1].turn === 2 && ais[0].key === 'local-reply-1' && ais[1].key === 'local-reply-2', '턴 순서 이상', ais.map((m) => [m.turn, m.key]));
      const users = r.messages.filter((m) => m.role === 'user').map((m) => m.text);
      assert(users.join('|') === '첫째 행동|둘째 행동', '사용자 메시지 순서 이상', users);
      return ais.map((m) => `${m.turn}턴 ${m.key}`).join(', ');
    },
  },
  {
    id: 'M2-08', ref: 'FR-01', name: '전송 버튼이 꺼지지 않아도, 스트리밍이 잠시 멈춰도 완료 버튼이 붙기 전에는 저장하지 않는다',
    async run({ page, ctx }) {
      await open(page, ROOMS.A);
      // 실측에서 본문은 덩어리로 들어오며 중간에 멈춘다. 멈춤(600ms)이 확정 대기(300ms)보다 길다
      await chatFrame(page).evaluate(() => { window.__mock.send('장부를 뒤진다', { chunk: 40, interval: 600, sendStaysEnabled: true }); });
      await page.waitForTimeout(1600);
      const mid = await readRoom(ctx, ROOMS.A);
      assert(mid.messages.length === 0, '완료 전 중간 본문이 저장됨', mid.messages.map((m) => m.text.length));
      const { value: r } = await waitSaved(ctx, ROOMS.A, 1);
      await page.waitForTimeout(800);
      const after = await readRoom(ctx, ROOMS.A);
      const shown = await chatFrame(page).$eval('[data-key^="local-reply-"] .swiper-slide-active', (el) => el.innerText.replace(/\s+/g, ' ').trim());
      assert(aiOf(after).length === 1 && aiOf(after)[0].text === shown, '최종 본문 1건이 아님', aiOf(after).map((m) => m.text.length));
      return `최종 ${shown.length}자 1건`;
    },
  },
  {
    id: 'M2-07', ref: 'FR-01', name: '위로 스크롤해 예전 메시지를 불러와도(순번이 바뀌어도) 저장하지 않고, 이후 감지는 정상이다',
    async run({ page, ctx }) {
      await open(page, ROOMS.A);
      await chatFrame(page).evaluate(() => window.__mock.prependOld(6));
      await page.waitForTimeout(1200);
      const r0 = await readRoom(ctx, ROOMS.A);
      assert(r0.messages.length === 0, '예전 메시지가 저장됨', r0.messages.map((m) => m.key));
      await sendViaUI(page, '나루터로 간다');
      const { value: r } = await waitSaved(ctx, ROOMS.A, 1);
      const idx = await chatFrame(page).$eval('[data-key="local-reply-1"]', (el) => el.getAttribute('data-index'));
      return `예전 6개 무시 · 새 답변 저장(data-index ${idx})`;
    },
  },
];
