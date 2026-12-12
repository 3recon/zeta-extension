// M8 마무리(P1): FR-11 편집·삭제, FR-12 채팅방별 켜기·끄기, FR-19 사용 기록, FR-29 지난 이야기,
// FR-27 좁은 창의 중요 퀘스트 배지, 성능(밑줄 계산 10ms/메시지, 노드 200개)
import {
  ROOMS, URLS, waitFor, waitConnected, shot, assert,
  chatFrame, readRoom, sendViaUI, suggestState, memoryState, clickPanel, currentSW,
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

async function say(page, ctx, text, roomId = ROOMS.A) {
  const before = (await readRoom(ctx, roomId)).messages.filter((m) => m.role === 'ai').length;
  await sendViaUI(page, text);
  return (await waitFor(async () => {
    const r = await readRoom(ctx, roomId);
    const ais = r.messages.filter((m) => m.role === 'ai');
    const s = await suggestState(page);
    return { ok: ais.length === before + 1 && (ais[ais.length - 1].extract || ais[ais.length - 1].skipped) && s.extractState !== 'running', value: r };
  }, { label: `저장(${text.slice(0, 12)})`, timeout: 12000 })).value;
}

const shadow = (page, fn, arg) => page.evaluate(([src, a]) => {
  const r = document.getElementById('zst-root').shadowRoot;
  // eslint-disable-next-line no-new-func
  return new Function('r', 'a', src)(r, a);
}, [fn, arg]);

const usage = async (ctx) => (await currentSW(ctx).evaluate(() => chrome.storage.local.get('zst:usage')))['zst:usage'] || { counts: {} };

export default [
  {
    id: 'M8-01', ref: 'FR-11·US-14', name: '기억 카드를 고치면 손으로 고친 값이 남고, 같은 기억이 다시 나와도 덮어쓰지 않는다',
    async run({ page, ctx }) {
      await open(page);
      await seed(page);
      await clickPanel(page, '.stop .edit-btn'); // 첫 역: 장부 감추기
      await waitFor(async () => ({ ok: await shadow(page, "return r.querySelector('[data-role=\"draft\"]:not([hidden]) [data-act=\"delete\"]') !== null") }), { label: '편집 카드' });
      const form = await shadow(page, `const d = r.querySelector('[data-role="draft"]');
        return { title: d.querySelector('.draft-title').textContent, name: d.querySelector('[data-field="name"]').value, state: !!d.querySelector('[data-field="state"]'), kindSeg: !!d.querySelector('[data-field="kind"]') };`);
      assert(form.title === '기억 고치기' && form.name === '장부 감추기' && form.state && !form.kindSeg, '편집 카드 이상', form);
      await page.waitForTimeout(300);
      await shot(page, 'M8-01-edit');
      await shadow(page, `const d = r.querySelector('[data-role="draft"]');
        const s = d.querySelector('[data-field="summary"]'); s.value = '주모가 장부를 치마폭에 숨겼다(손으로 고침)'; s.dispatchEvent(new Event('input'));
        const p = d.querySelector('[data-field="place"]'); p.value = '주막 부엌'; p.dispatchEvent(new Event('input'));
        d.querySelector('[data-field="state"] [data-value="resolved"]').click();
        d.querySelector('[data-act="save"]').click();`);
      const m = await waitFor(async () => {
        const s = await memoryState(page);
        const st = s.stations.find((x) => x.name === '장부 감추기');
        return { ok: st && st.text.includes('손으로 고침'), value: st };
      }, { label: '고친 값 반영' });
      assert(m.value.place === '주막 부엌' && m.value.state === '해결됨', '장소·상태 반영 이상', m.value);
      const edited = await shadow(page, "return !!r.querySelector('.stop .edited-tag')");
      assert(edited, '손으로 고친 표시 없음');
      // 같은 사건이 다시 나와도 요약·장소는 그대로
      await say(page, ctx, '!주모가 또 장부를 치마폭에 감춘다.');
      const room = await readRoom(ctx, ROOMS.A);
      const n = room.nodes.find((x) => x.name === '장부 감추기');
      assert(n.summary.includes('손으로 고침') && n.place === '주막 부엌' && n.state === 'resolved' && n.edited.summary, '자동 갱신이 손으로 고친 값을 덮어씀', n);
      assert(n.appearances.length >= 2, '다시 등장 기록은 쌓여야 함', n.appearances.length);
      return { summary: n.summary, appearances: n.appearances.length };
    },
  },
  {
    id: 'M8-02', ref: 'FR-11', name: '기억을 지우면 노선도·도감·밑줄에서 사라지고 다시 제안되지 않는다(두 번 눌러 확인)',
    async run({ page, ctx }) {
      await open(page);
      await seed(page);
      await clickPanel(page, '.tab[data-tab="items"]');
      await clickPanel(page, '.mem[data-node-id] .edit-btn'); // 장부
      await waitFor(async () => ({ ok: await shadow(page, "return !!r.querySelector('[data-role=\"draft\"] [data-act=\"delete\"]')") }), { label: '편집 카드' });
      await clickPanel(page, '[data-role="draft"] [data-act="delete"]');
      const ask = await shadow(page, "return r.querySelector('[data-role=\"draft\"] [data-act=\"delete\"]').textContent");
      assert(ask === '정말 지울까요?', '지우기 확인 단계 없음', ask);
      await clickPanel(page, '[data-role="draft"] [data-act="delete"]');
      const m = await waitFor(async () => {
        const s = await memoryState(page);
        return { ok: s.items.length === 2, value: s };
      }, { label: '도감에서 사라짐' });
      assert(!m.value.items.some((x) => x.name === '장부'), '장부가 남음');
      await waitFor(async () => ({ ok: await chatFrame(page).evaluate(() => { const h = CSS.highlights.get('zst-mem'); return !h || ![...h].some((x) => x.toString() === '장부'); }) }), { label: '밑줄 사라짐' });
      await say(page, ctx, '!장부를 손에 쥐고 벌벌 떤다.');
      const s = await suggestState(page);
      assert(!s.items.some((x) => x.name === '장부'), '지운 기억이 다시 제안됨', s.items);
      return { items: m.value.items.map((x) => x.name) };
    },
  },
  {
    id: 'M8-03', ref: 'FR-12', name: '채팅방별로 밑줄·자동 후보·퀘스트 제안·확장 전체를 끄고 켤 수 있다',
    async run({ page, ctx }) {
      await open(page);
      await seed(page);
      await waitFor(async () => ({ ok: await chatFrame(page).evaluate(() => (CSS.highlights.get('zst-mem')?.size || 0) > 0) }), { label: '밑줄' });
      await clickPanel(page, '[data-act="room-settings"]');
      const opts = await shadow(page, "return [...r.querySelectorAll('[data-role=\"room-settings\"] [role=\"switch\"]')].map((b) => b.dataset.key + ':' + b.getAttribute('aria-checked'))");
      assert(opts.join() === 'enabled:true,autoCandidates:true,underline:true,quests:true', '설정 항목 이상', opts);
      await clickPanel(page, '[data-role="room-settings"] [data-key="underline"]');
      await waitFor(async () => ({ ok: await chatFrame(page).evaluate(() => (CSS.highlights.get('zst-mem')?.size || 0) === 0) }), { label: '밑줄 꺼짐' });
      await clickPanel(page, '[data-role="room-settings"] [data-key="autoCandidates"]');
      await clickPanel(page, '[data-role="room-settings"] [data-key="quests"]');
      // 다른 방은 영향 없음
      let room = (await waitFor(async () => {
        const v = await readRoom(ctx, ROOMS.A);
        return { ok: v.settings && v.settings.underline === false && v.settings.autoCandidates === false && v.settings.quests === false, value: v };
      }, { label: '설정 저장' })).value;
      const r = await say(page, ctx, '!은장도를 떨어뜨린 여인이 인파 속으로 사라졌다. 저잣거리가 웅성인다.');
      const s = await suggestState(page);
      assert(!s.items.length, '자동 후보를 껐는데 후보가 뜸', s.items);
      assert(!r.quests.some((q) => q.title === '은장도의 주인을 찾아라'), '퀘스트 제안을 껐는데 제안됨', r.quests.map((q) => q.title));
      // 확장 전체 끄기 → 저장·표시 멈춤, 켜기 버튼
      await clickPanel(page, '[data-role="room-settings"] [data-key="enabled"]');
      const off = await waitFor(async () => ({ ok: await shadow(page, "return !!r.querySelector('[data-role=\"room-off\"]:not([hidden])')") }), { label: '꺼짐 안내' });
      const before = (await readRoom(ctx, ROOMS.A)).messages.length;
      await sendViaUI(page, '!포졸이 지나간다.');
      await page.waitForTimeout(2500);
      room = await readRoom(ctx, ROOMS.A);
      assert(room.messages.length === before, '꺼진 방에서 대화를 저장함', { before, after: room.messages.length });
      await clickPanel(page, '[data-role="room-off"] [data-act="room-on"]');
      await waitFor(async () => ({ ok: await shadow(page, "return r.querySelector('[data-role=\"room-off\"]').hidden") }), { label: '다시 켜짐' });
      await shot(page, 'M8-03-room-settings');
      // 다른 방은 기본값
      const other = await readRoom(ctx, ROOMS.B);
      assert(!other.settings || other.settings.enabled !== false, '다른 방까지 꺼짐');
      return { off: off.ok };
    },
  },
  {
    id: 'M8-04', ref: 'FR-19·US-15', name: '사용 기록이 기기 안에만 쌓이고(원문 없음) 옵션 화면에서 요약·내보내기·지우기가 된다',
    async run({ page, ctx, extId }) {
      await open(page);
      await sendViaUI(page, '장부를 집어 든다');
      await waitFor(async () => ({ ok: (await suggestState(page)).items.length > 0 }), { label: '후보' });
      const cand = (await suggestState(page)).items.find((x) => x.name === '장부');
      await clickPanel(page, `.cand[data-node-id="${cand.id}"]`);
      await clickPanel(page, '.tab[data-tab="items"]');
      await clickPanel(page, '.mem .recall-btn');
      const u = (await waitFor(async () => {
        const v = await usage(ctx);
        return { ok: (v.counts.recall_mix || 0) >= 1 && (v.counts.cand_confirmed || 0) >= 1, value: v };
      }, { label: '사용 기록' })).value;
      assert(u.counts.cand_created >= 2, '후보 생성 수 이상', u.counts);
      const raw = JSON.stringify(u);
      assert(!/장부|주모|치마폭/.test(raw), '사용 기록에 대화·기억 내용이 들어감', raw);
      await page.goto(`chrome-extension://${extId}/options/index.html`);
      const sum = await waitFor(async () => {
        const v = await page.evaluate(() => ({
          rate: document.querySelector('[data-role="usage-rate"]')?.textContent,
          rows: [...document.querySelectorAll('[data-role="usage-rows"] tr')].map((tr) => tr.textContent),
        }));
        return { ok: !!v.rate && v.rows.length > 5, value: v };
      }, { label: '옵션 요약' });
      assert(/후보 확정률 \d+%/.test(sum.value.rate), '확정률 표시 이상', sum.value);
      assert(sum.value.rows.some((r) => r.startsWith('회상 넣기 · 혼합') && r.endsWith('1')), '회상 넣기 행 이상', sum.value.rows);
      const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#usage-export')]);
      assert(/^zeta-story-timeline-usage-\d{8}\.json$/.test(dl.suggestedFilename()), '내보내기 파일 이름 이상', dl.suggestedFilename());
      page.once('dialog', (d) => d.accept());
      await page.click('#usage-reset');
      await waitFor(async () => ({ ok: !(await usage(ctx)).counts.recall_mix }), { label: '지우기' });
      await shot(page, 'M8-04-usage');
      return { rate: sum.value.rate, file: dl.suggestedFilename() };
    },
  },
  {
    id: 'M8-05', ref: 'FR-29', name: '6시간 넘게 지나 다시 들어오면 지난 이야기(최근 사건 3개·지금 위치·중요 퀘스트)를 한 번 보여 준다',
    async run({ page, ctx }) {
      await open(page);
      await seed(page);
      const id = await shadow(page, "return r.querySelector('.quest.offer').dataset.questId");
      await clickPanel(page, `.quest[data-quest-id="${id}"] [data-act="accept"]`);
      await waitFor(async () => ({ ok: await shadow(page, `return !!r.querySelector('.quest.active[data-quest-id="${id}"]')`) }), { label: '수락' });
      await clickPanel(page, `.quest[data-quest-id="${id}"] [data-act="star"]`);
      await waitFor(async () => ({ ok: (await readRoom(ctx, ROOMS.A)).quests.some((q) => q.id === id && q.starred) }), { label: '중요 고정 저장' });
      assert(!(await shadow(page, "return !!r.querySelector('[data-role=\"recap\"]:not([hidden])')")), '방금 들어왔는데 지난 이야기가 뜸');
      // 7시간 전으로 돌린다
      await currentSW(ctx).evaluate((k) => chrome.storage.local.get(k).then((v) => {
        const room = v[k];
        const past = new Date(Date.now() - 7 * 3600 * 1000).toISOString();
        room.lastVisitAt = past; room.updatedAt = past;
        return chrome.storage.local.set({ [k]: room });
      }), `zst:room:${ROOMS.A}`);
      await page.reload();
      await waitConnected(page, ROOMS.A);
      const recap = (await waitFor(async () => {
        const v = await shadow(page, `const c = r.querySelector('[data-role="recap"]');
          if (!c || c.hidden) return null;
          return { title: c.querySelector('.recap-title').textContent, events: [...c.querySelectorAll('.recap-ev')].map((e) => e.textContent), here: c.querySelector('.recap-here')?.textContent, quests: [...c.querySelectorAll('.recap-q')].map((e) => e.textContent), top: c.parentElement.firstElementChild === c };`);
        return { ok: !!v, value: v };
      }, { label: '지난 이야기' })).value;
      assert(recap.title.startsWith('지난 이야기') && recap.events.length === 3, '지난 이야기 이상', recap);
      assert(recap.events[2].includes('김 진사 소환') && recap.here.includes('관아'), '최근 사건·지금 위치 이상', recap);
      assert(recap.quests.length === 1 && recap.quests[0].includes('장부의 주인을 밝혀라') && recap.quests[0].includes('0/3'), '중요 퀘스트 이상', recap.quests);
      assert(recap.top, '오른쪽 패널 맨 위가 아님');
      await page.waitForTimeout(300);
      await shot(page, 'M8-05-recap');
      await clickPanel(page, '[data-role="recap"] [data-act="recap-close"]');
      await page.reload();
      await waitConnected(page, ROOMS.A);
      await page.waitForTimeout(800);
      assert(!(await shadow(page, "return !!r.querySelector('[data-role=\"recap\"]:not([hidden])')")), '지난 이야기가 다시 뜸(한 번만)');
      return recap;
    },
  },
  {
    id: 'M8-06', ref: 'FR-27', name: '패널이 숨겨질 만큼 좁은 창에서도 중요 퀘스트가 가장자리 배지로 남는다',
    async run({ page }) {
      await open(page);
      await seed(page);
      const id = await shadow(page, "return r.querySelector('.quest.offer').dataset.questId");
      await clickPanel(page, `.quest[data-quest-id="${id}"] [data-act="accept"]`);
      await waitFor(async () => ({ ok: await shadow(page, `return !!r.querySelector('.quest.active[data-quest-id="${id}"] [data-act="star"]')`) }), { label: '수락' });
      await clickPanel(page, `.quest[data-quest-id="${id}"] [data-act="star"]`);
      await page.setViewportSize({ width: 700, height: 800 });
      const b = (await waitFor(async () => {
        const v = await shadow(page, `const e = r.querySelector('[data-role="edge"]');
          return e && !e.hidden ? { text: e.textContent, panel: r.querySelector('[data-side="right"]').hidden, rect: e.getBoundingClientRect().toJSON() } : null;`);
        return { ok: !!v, value: v };
      }, { label: '가장자리 배지' })).value;
      assert(b.panel && b.text.includes('장부의 주인을 밝혀라') && b.text.includes('0/3'), '배지 내용 이상', b);
      assert(b.rect.right <= 700 && b.rect.left > 400, '배지가 오른쪽 가장자리에 없음', b.rect);
      await shot(page, 'M8-06-edge');
      await page.setViewportSize({ width: 1280, height: 900 });
      await waitFor(async () => ({ ok: await shadow(page, "return r.querySelector('[data-role=\"edge\"]').hidden") }), { label: '넓히면 배지 숨김' });
      return { badge: b.text };
    },
  },
  {
    id: 'M8-07', ref: '성능', name: '기억 200개에서도 밑줄 계산이 메시지당 10ms 안에 끝난다',
    async run({ page, ctx }) {
      await open(page);
      const emo = { speaker: '서술', emotion: 'anticipation', intensity: 1 };
      const nodes = Array.from({ length: 200 }, (_, i) => ({
        id: `n-perf${i}`, kind: i % 2 ? 'item' : 'event', name: i === 0 ? '장부' : `기억${i}번`, aliases: [`별칭${i}`], summary: `요약 ${i}`, place: '', people: [], state: 'open', links: [],
        quote: '', reinject: `기억 ${i}`, emotion: emo, appearances: [{ turn: 1, emotion: emo, place: '', quote: '', sourceId: `seed-${i}`, sourceHash: null, at: '2026-12-13T00:00:00Z' }],
        status: 'confirmed', complete: false, createdAt: '2026-12-13T00:00:00Z', turn: 1, lastTurn: 1, suggestedTurn: 1,
      }));
      await currentSW(ctx).evaluate((v) => chrome.storage.local.set({ [`zst:room:${v.roomId}`]: v }), { v: 3, roomId: ROOMS.A, turns: 1, messages: [], nodes, quests: [], updatedAt: null });
      await page.reload();
      await waitConnected(page, ROOMS.A);
      const perf = (await waitFor(async () => {
        const v = await chatFrame(page).evaluate(() => ({ ms: Number(document.documentElement.dataset.zstMarkMs || 'NaN'), marks: Number(document.documentElement.dataset.zstMarks || '0'), msgs: Number(document.documentElement.dataset.zstMarkMsgs || '0') }));
        return { ok: v.marks >= 3 && !Number.isNaN(v.ms), value: v };
      }, { label: '밑줄 계산' })).value;
      const per = perf.ms / Math.max(1, perf.msgs);
      assert(per < 10, `메시지당 ${per.toFixed(2)}ms`, perf);
      return { totalMs: perf.ms.toFixed(2), perMessageMs: per.toFixed(2), messages: perf.msgs, nodes: 200 };
    },
  },
];
