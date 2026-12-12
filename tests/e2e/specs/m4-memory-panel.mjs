// M4 기억 패널: FR-02 필드 변경(사건·물품), FR-03 후보 제안, FR-04 수동 추가, FR-08 같은 기억 합치기,
// FR-22 사건 노선도, FR-23 물품 도감, 시연용 이야기 불러오기(D53)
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
  return waitMemory(page, (m) => m.stations.length === 6, '시연용 사건 6개');
}

export default [
  {
    id: 'M4-01', ref: 'FR-03·FR-22·FR-23', name: '후보는 흐릿한 점선 카드로 뜨고, 누르면 확정되어 노선도 첫 역과 도감 카드가 생긴다',
    async run({ page, ctx }) {
      await open(page);
      const empty = await memoryState(page);
      assert(empty.emptyTitle === '아직 사건이 없어요' && empty.eventsN === '0', '빈 노선도 안내 이상', empty);
      await say(page, ctx, '장부를 집어 든다');
      const s = await suggestState(page);
      const names = s.items.map((x) => x.name);
      assert(names.includes('장부 감추기') && names.includes('장부'), '사건·물품 후보가 없음', s.items);
      const ev = s.items.find((x) => x.name === '장부 감추기');
      assert(ev.kind === '사건' && ev.borderStyle === 'dashed' && ev.opacity < 0.8, '후보가 흐릿한 점선 카드가 아님', ev);
      assert(ev.expire === '5턴 뒤 사라져요', '남은 턴 표시 이상', ev.expire);
      await shot(page, 'm4-01-candidates');

      await clickPanel(page, `.cand[data-node-id="${ev.id}"]`);
      let m = await waitMemory(page, (x) => x.stations.length === 1, '노선도 첫 역');
      const st = m.stations[0];
      assert(st.place === '주막' && st.name === '장부 감추기' && st.cur && st.here === '지금 위치' && st.state === '진행 중', '첫 역 표시 이상', st);
      assert(st.emo === '두려움' && st.border === 'rgb(63, 191, 143)', '역 카드 감정 색 이상', st);
      assert(m.turn === '1턴' && m.eventsN === '1', '머리 턴·탭 개수 이상', m);

      const book = (await suggestState(page)).items.find((x) => x.name === '장부');
      await clickPanel(page, `.cand[data-node-id="${book.id}"]`);
      m = await waitMemory(page, (x) => x.items.length === 1 && x.tab === 'items', '도감 카드(탭 전환)');
      const it = m.items[0];
      assert(it.name === '장부' && it.journey.join() === '두려움 1턴' && it.links.includes('장부 감추기'), '도감 카드 이상', it);
      assert(/이야기가 이어지면 새 물품이 등록돼요/.test(m.locked), '잠긴 칸 없음', m.locked);
      const r = await readRoom(ctx, ROOMS.A);
      assert(nodeOf(r, '장부').status === 'confirmed' && nodeOf(r, '장부 감추기').status === 'confirmed', '확정 상태 저장 안 됨', r.nodes.map((n) => [n.name, n.status]));
      assert((await suggestState(page)).items.every((x) => x.id !== book.id), '확정한 후보가 오른쪽에 남음');
      await shot(page, 'm4-01-confirmed');
      return `역 ${st.place}(${st.turn}) · 도감 ${it.name} ${it.journey.join()}`;
    },
  },
  {
    id: 'M4-02', ref: 'FR-03', name: '×로 넘긴 후보는 사라지고, 같은 이름이 다시 나와도 다시 제안하지 않는다',
    async run({ page, ctx }) {
      await open(page);
      await say(page, ctx, '장부를 집어 든다');
      const seal = (await suggestState(page)).items.find((x) => x.name === '수결');
      assert(seal, '전제: 수결 후보', (await suggestState(page)).items);
      await clickPanel(page, `.cand[data-node-id="${seal.id}"] [data-role="dismiss"]`);
      await waitFor(async () => ({ ok: !(await suggestState(page)).items.some((x) => x.name === '수결') }), { label: '수결 후보 사라짐' });
      await say(page, ctx, '다시 장부를 본다');
      const s = await suggestState(page);
      const r = await readRoom(ctx, ROOMS.A);
      assert(!s.items.some((x) => x.name === '수결') && nodeOf(r, '수결').status === 'dismissed', '넘긴 후보가 다시 제안됨', s.items);
      return `남은 후보 ${s.items.map((x) => x.name).join(', ')}`;
    },
  },
  {
    id: 'M4-03', ref: 'FR-03', name: '5턴 동안 그대로 둔 후보는 사라지고, 나중에 다시 나오면 다시 제안된다',
    async run({ page, ctx }) {
      await open(page);
      await say(page, ctx, '장부를 집어 든다');
      for (let i = 1; i <= 4; i++) await say(page, ctx, QUIET(i));
      const s4 = await suggestState(page);
      const ev = s4.items.find((x) => x.name === '장부 감추기');
      assert(ev && ev.expire === '다음 턴에 사라져요', '5턴째 남은 턴 표시 이상', s4.items);
      await say(page, ctx, QUIET(5));
      const s5 = await suggestState(page);
      let r = await readRoom(ctx, ROOMS.A);
      assert(s5.items.length === 0 && nodeOf(r, '장부').status === 'expired', '6턴째에 후보가 사라지지 않음', { items: s5.items, st: nodeOf(r, '장부').status });
      r = await say(page, ctx, '!주모가 겁에 질려 장부를 끌어안는다.');
      const s6 = await suggestState(page);
      const book = nodeOf(r, '장부');
      assert(s6.items.some((x) => x.name === '장부') && book.status === 'suggested' && book.suggestedTurn === 7 && book.appearances.length === 2, '다시 나온 후보가 다시 제안되지 않음', book);
      return `1턴 후보 → 6턴 사라짐 → 7턴 다시 제안(등장 ${book.appearances.length}회)`;
    },
  },
  {
    id: 'M4-04', ref: 'FR-08·FR-23', name: '확정된 물품이 다시 나오면 새 후보 대신 등장 기록이 쌓이고 감정 여정이 이어진다',
    async run({ page, ctx }) {
      await open(page);
      await say(page, ctx, '장부를 집어 든다');
      const book = (await suggestState(page)).items.find((x) => x.name === '장부');
      await clickPanel(page, `.cand[data-node-id="${book.id}"]`);
      await waitMemory(page, (m) => m.items.length === 1, '장부 확정');
      const r = await say(page, ctx, '!관아 마당. 사또가 장부를 보더니 격분해 바닥에 내던진다.');
      const books = r.nodes.filter((n) => n.name === '장부');
      assert(books.length === 1 && books[0].status === 'confirmed', '같은 물품이 둘로 나뉨', books);
      assert(books[0].appearances.map((a) => `${a.emotion.emotion}@${a.turn}`).join() === 'fear@1,anger@2', '등장 기록(감정 여정) 이상', books[0].appearances);
      const s = await suggestState(page);
      assert(!s.items.some((x) => x.name === '장부') && s.items.some((x) => x.name === '장부를 내던진 사또'), '후보 목록 이상', s.items);
      assert(/다시 등장 1개/.test(s.extract), '다시 등장 표시 없음', s.extract);
      const m = await waitMemory(page, (x) => x.items[0] && x.items[0].journey.length === 2, '도감 감정 여정 2단계');
      assert(m.items[0].journey.join(' → ') === '두려움 1턴 → 분노 2턴', '도감 여정 표시 이상', m.items[0].journey);
      await shot(page, 'm4-04-journey');
      return `${m.items[0].journey.join(' → ')} · ${s.extract}`;
    },
  },
  {
    id: 'M4-05', ref: 'FR-08·FR-02', name: 'Claude 모드: 이미 있는 기억을 요청에 넣고, 별칭으로 돌아온 같은 기억은 합친다',
    async run({ page, ctx }) {
      await setSettings(ctx, CLAUDE);
      const book = { kind: 'item', name: '장부', aliases: ['외상 장부'], summary: '외상 장부', place: '주막', people: [], state: 'open', links: [], quote: '장부 귀퉁이에 김 진사의 수결이 보인다.', speaker: '주모', emotion: 'fear', intensity: 3, reinject: '주모가 두려워하며 감추던 장부' };
      let n = 0;
      apiMock.handler = () => {
        n++;
        if (n === 1) return claudeReply({ emotions: [{ speaker: '주모', emotion: 'fear', intensity: 3 }], nodes: [book] });
        return claudeReply({
          emotions: [{ speaker: '사또', emotion: 'anger', intensity: 3 }],
          nodes: [{ ...book, name: '외상 장부', aliases: [], summary: '사또가 내던진 외상 장부', speaker: '사또', emotion: 'anger', quote: '사또가 장부를 내던진다.' }],
        });
      };
      await open(page);
      await say(page, ctx, '장부를 본다');
      const id = (await suggestState(page)).items.find((x) => x.name === '장부').id;
      await clickPanel(page, `.cand[data-node-id="${id}"]`);
      const r = await say(page, ctx, '!사또가 장부를 내던진다.');
      const calls = apiMock.calls.filter((c) => c.path === '/v1/messages' && c.method === 'POST');
      const content = calls[1].body.messages[0].content;
      assert(/# 이미 있는 기억\n- 물품 "장부" \(.*별칭: 외상 장부.*\): 외상 장부/.test(content), '두 번째 요청에 이미 있는 기억이 없음', content);
      assert(/같은 name으로 다시 넣는다/.test(calls[1].body.system), '같은 이름으로 돌려 달라는 지시 없음');
      const books = r.nodes.filter((x) => x.kind === 'item');
      assert(books.length === 1 && books[0].name === '장부' && books[0].appearances.length === 2 && books[0].summary === '사또가 내던진 외상 장부', '별칭으로 합치지 못함', books);
      return `요청 ${calls.length}회 · 장부 등장 ${books[0].appearances.length}회`;
    },
  },
  {
    id: 'M4-06', ref: 'FR-22·D53', name: '노선도: 시연용 이야기를 불러오면 장소를 따라 역이 이어지고, 장소 이어받기·지금 위치·진행 중만이 동작한다',
    async run({ page, ctx }) {
      await open(page);
      const m = await seed(page);
      const places = m.stations.map((s) => `${s.place}${s.inherited ? '(이어받음)' : ''}`);
      assert(places.join() === '주막,주막,주막(이어받음),저잣거리,관아,관아(이어받음)', '역 장소·이어받기 이상', places);
      assert(m.stations.map((s) => s.turn).join() === '1턴,6턴,9턴,18턴,34턴,41턴', '역 턴 이상', m.stations.map((s) => s.turn));
      assert(m.stations.filter((s) => s.cur).length === 1 && m.stations[5].cur && m.stations[5].here === '지금 위치', '지금 위치 강조 이상', m.stations.map((s) => s.cur));
      assert(m.stations[1].state === '해결됨' && m.stations[0].items.join() === '장부', '상태·물품 칩 이상', m.stations.slice(0, 2));
      assert(m.turn === '41턴' && m.itemsN === '3' && m.tabOnBg === 'rgb(103, 40, 255)', '머리·탭 표시 이상', m);
      await shot(page, 'm4-06-line');

      await clickPanel(page, '[data-role="open-only"]');
      const f = await waitMemory(page, (x) => x.openOnly === 'true', '진행 중만 켜짐');
      assert(f.stations.length === 5 && !f.stations.some((s) => s.state === '해결됨'), '진행 중만 거르기 이상', f.stations.map((s) => s.state));
      await clickPanel(page, '[data-role="open-only"]');

      await clickPanel(page, `.stop[data-node-id="${m.stations[0].id}"] .itemchip`);
      const it = await waitMemory(page, (x) => x.tab === 'items' && x.items.some((i) => i.name === '장부' && i.flash), '물품 칩 → 도감 장부 강조');
      const room = await readRoom(ctx, ROOMS.A);
      assert(room.turns === 41 && room.nodes.every((n) => n.status === 'confirmed'), '불러온 기억 저장 이상', { turns: room.turns });
      return `${places.join(' → ')} · 물품 칩 → ${it.items.find((i) => i.flash).name}`;
    },
  },
  {
    id: 'M4-07', ref: 'FR-23', name: '도감: 사연·대표 대사·감정 여정·얽힌 사건이 보이고, 얽힌 사건을 누르면 노선도의 그 역으로 간다',
    async run({ page }) {
      await open(page);
      await seed(page);
      await clickPanel(page, '.tab[data-tab="items"]');
      const m = await waitMemory(page, (x) => x.tab === 'items' && x.items.length === 3, '도감 3개');
      const book = m.items.find((i) => i.name === '장부');
      assert(/쌀 열 섬 외상/.test(book.story) && /이, 이건 아무것도 아니에요/.test(book.quote), '사연·대표 대사 이상', book);
      assert(book.journey.join(' → ') === '두려움 1턴 → 분노 34턴', '감정 여정 이상', book.journey);
      assert(['장부 감추기', '외상 부인', '장부를 내던진 사또'].every((n) => book.links.includes(n)), '얽힌 사건 이상', book.links);
      assert(m.items.map((i) => i.name).join() === '장부,옥가락지,은장도', '도감 순서(처음 나온 순) 이상', m.items.map((i) => i.name));
      await shot(page, 'm4-07-dex');
      await clickPanel(page, `.mem[data-node-id="${book.id}"] .evchip:last-child`);
      const e = await waitMemory(page, (x) => x.tab === 'events' && x.stations.some((s) => s.flash), '얽힌 사건 → 역 강조');
      return `장부 ${book.journey.join(' → ')} · 얽힌 사건 → ${e.stations.find((s) => s.flash).name}`;
    },
  },
  {
    id: 'M4-08', ref: 'FR-04', name: '채팅에서 글을 고르면 기억하기 버튼이 뜨고, 채워진 확인 카드를 고쳐 저장하면 확정 기억이 된다',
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
      await waitMemory(page, (x) => x.draft === 'ready', '확인 카드 채워짐');
      const draft = await page.evaluate(() => {
        const r = document.getElementById('zst-root').shadowRoot;
        const v = (sel) => r.querySelector(sel).value;
        return { kind: r.querySelector('[data-field="kind"] [aria-checked="true"]').dataset.value, name: v('[data-field="name"]'), summary: v('[data-field="summary"]'), emotion: v('[data-field="emotion"]') };
      });
      assert(draft.kind === 'event' && draft.name && /겁에 질려/.test(draft.summary) && draft.emotion === 'fear', '초안이 채워지지 않음', draft);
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
      assert(node.status === 'confirmed' && node.manual && node.turn === 1 && node.place === '주막' && node.emotion.intensity === 3 && node.emotion.emotion === 'fear', '수동 기억 저장값 이상', node);
      assert(st.place === '주막' && st.flash, '노선도 반영·강조 이상', st);
      assert(apiMock.calls.length === 0, '데모 모드에서 외부 요청', apiMock.calls);
      return `고른 글 "${picked.slice(0, 16)}…" → 사건 ${node.name}(${node.turn}턴, ${node.place})`;
    },
  },
  {
    id: 'M4-09', ref: 'FR-04·개인정보', name: 'Claude 모드 수동 추가는 버튼을 눌렀을 때 고른 글로 1회만 호출하고, 실패하면 직접 적을 수 있게 둔다',
    async run({ page, ctx }) {
      await setSettings(ctx, CLAUDE);
      apiMock.handler = (c) => (/사용자가 고른 글/.test(c.body.messages[0].content)
        ? claudeReply({ emotions: [], nodes: [{ kind: 'item', name: '수결', aliases: [], summary: '장부 귀퉁이의 김 진사 서명', place: '', people: [], state: 'open', links: ['장부'], quote: '장부 귀퉁이에 김 진사의 수결이 보인다.', speaker: '서술', emotion: 'surprise', intensity: 2, reinject: '장부에 남은 수결' }] })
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
      assert(calls.length === 1 && /사용자가 고른 글\n수결/.test(calls[0].body.messages[0].content) && calls[0].body.output_config.effort === 'low', '수동 추가 요청 형식 이상', calls.map((c) => c.body.messages[0].content));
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
    id: 'M4-10', ref: 'FR-02', name: 'M3 형식으로 저장된 방을 열면 사물은 물품으로 바꾸고 장소·인물 후보는 버린다',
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
      const s = await waitFor(async () => {
        const v = await suggestState(page);
        return { ok: v && v.items.length === 1, value: v };
      }, { label: '변환된 후보' });
      const it = s.value.items[0];
      assert(it.name === '장부' && it.kind === '물품', '사물 → 물품 변환 이상', s.value.items);
      return `${s.value.items.map((x) => `${x.kind}:${x.name}`).join(', ')} (인물·장소 버림)`;
    },
  },
  {
    id: 'M4-11', ref: '시연·FR-08·FR-22·FR-23', name: '데모 흐름: 불러오기 → 관아에서 김 진사가 자백 → 새 역이 지금 위치가 되고 장부 여정이 3단계로 이어진다',
    async run({ page, ctx }) {
      await open(page);
      await seed(page);
      const r = await say(page, ctx, '!관아 마당에 횃불이 켜진다.|김 진사:장부의 외상은 제 것이옵니다. 모두 자백하겠습니다.');
      const s = await suggestState(page);
      const cand = s.items.find((x) => x.name === '김 진사의 자백');
      assert(cand && cand.kind === '사건', '자백 사건 후보 없음', s.items);
      const book = nodeOf(r, '장부');
      assert(book.appearances.map((a) => `${a.emotion.emotion}@${a.turn}`).join() === 'fear@1,anger@34,joy@42', '장부 감정 여정 3단계 아님', book.appearances);
      await clickPanel(page, `.cand[data-node-id="${cand.id}"]`);
      const m = await waitMemory(page, (x) => x.stations.length === 7, '자백 역 추가');
      const last = m.stations[6];
      assert(last.name === '김 진사의 자백' && last.place === '관아' && last.cur && last.turn === '42턴' && !m.stations[5].cur, '새 역이 지금 위치가 아님', m.stations.slice(-2));
      await clickPanel(page, '.tab[data-tab="items"]');
      const d = await waitMemory(page, (x) => x.tab === 'items', '도감');
      const j = d.items.find((i) => i.name === '장부').journey.join(' → ');
      assert(j === '두려움 1턴 → 분노 34턴 → 기쁨 42턴', '도감 여정 표시 이상', j);
      await shot(page, 'm4-11-demo-flow');
      return `지금 위치 ${last.place}(${last.turn}) · 장부 ${j}`;
    },
  },
  {
    id: 'M4-12', ref: '디자인·표현', name: '기억 패널이 제타 토큰을 쓰고, 약점을 드러내는 문구가 없다',
    async run({ page }) {
      await open(page);
      await seed(page);
      const v = await page.evaluate(() => {
        const r = document.getElementById('zst-root').shadowRoot;
        const cs = (sel) => getComputedStyle(r.querySelector(sel));
        return {
          ev: { bg: cs('.ev').backgroundColor, font: cs('.ev-text').fontFamily },
          tab: { radius: cs('.tab').borderRadius },
          title: r.querySelector('[data-side=right] .title').textContent,
          text: r.textContent,
        };
      });
      assert(v.ev.bg === 'rgb(21, 21, 22)' && /Pretendard/.test(v.ev.font) && v.tab.radius === '9999px', '디자인 토큰 미사용', v);
      assert(v.title === '이야기 잇기', '오른쪽 패널 제목 이상', v.title);
      assert(!/잊었|잊은|바로잡/.test(v.text), '약점을 드러내는 표현이 있음', v.text.match(/.{0,10}(잊었|잊은|바로잡).{0,10}/));
      return '토큰·표현 확인';
    },
  },
];
