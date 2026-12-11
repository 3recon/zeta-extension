// M1 뼈대: 설치, 좌우 패널, 채팅 iframe 연결, 채팅방 감시(SPA), 디자인 토큰
import { ROOMS, URLS, panelState, waitFor, waitConnected, shot, assert, currentSW } from '../harness.mjs';

const near = (a, b, tol = 1.5) => Math.abs(a - b) <= tol;

export default [
  {
    id: 'M1-01', ref: '배포·실행', name: '압축해제 로드로 설치되고 서비스 워커가 뜬다',
    async run({ sw }) {
      const m = await sw.evaluate(() => chrome.runtime.getManifest());
      assert(m.manifest_version === 3, 'Manifest V3가 아님', m.manifest_version);
      return `v${m.version}, MV${m.manifest_version}`;
    },
  },
  {
    id: 'M1-02', ref: 'FR-05', name: '채팅방에 들어가면 채팅 열 좌우에 패널이 뜬다',
    async run({ page }) {
      await page.goto(URLS.room(ROOMS.A));
      const { value: s } = await waitFor(async () => {
        const v = await panelState(page);
        return { ok: v.mounted && !v.left.hidden && !v.right.hidden, value: v };
      }, { label: '패널 표시' });
      assert(s.left.right <= s.chat.left - 11, '왼쪽 패널이 채팅 열과 겹침', s);
      assert(s.right.left >= s.chat.right + 11, '오른쪽 패널이 채팅 열과 겹침', s);
      assert(s.left.left >= 11 && s.right.right <= s.viewport - 11, '패널이 창 밖으로 나감', s);
      assert(s.left.width <= 320 && near(s.left.width, s.right.width), '패널 폭 이상', s);
      await shot(page, 'm1-02-room-panels');
      return `폭 ${s.left.width}px, 채팅 열 ${s.chat.left}~${s.chat.right}`;
    },
  },
  {
    id: 'M1-03', ref: '구조', name: '채팅 iframe과 연결되고 iframe이 같은 방 ID·입력창을 안다 (warm.html 무시)',
    async run({ page }) {
      await page.goto(URLS.room(ROOMS.A));
      await waitConnected(page, ROOMS.A);
      // warm.html(300ms 뒤 생성)이 frame/hello를 보내면 연결 대상이 바뀌어 '입력창 못 찾음'이 된다
      await page.waitForTimeout(1200);
      await waitConnected(page, ROOMS.A, { timeout: 2000 });
      // iframe 내용은 연결 뒤에 그려지므로 상태 설명이 실제 메시지 수(안내문 제외 4개)로 갱신되는지 본다
      const s = await waitFor(async () => {
        const v = await panelState(page);
        return { ok: /메시지 4개/.test(v.statusTitle) && /입력창 찾음/.test(v.statusTitle), value: v };
      }, { label: '메시지 4개 · 입력창 찾음' });
      return s.value.statusTitle;
    },
  },
  {
    id: 'M1-04', ref: 'FR-07', name: '패널 아래에 현재 채팅방 ID가 표시된다',
    async run({ page }) {
      await page.goto(URLS.room(ROOMS.A));
      const { value: s } = await waitConnected(page, ROOMS.A);
      assert(s.room.startsWith(`채팅방 ${ROOMS.A.slice(0, 8)}`), '방 ID 표시 이상', s.room);
      return s.room;
    },
  },
  {
    id: 'M1-05', ref: 'FR-05', name: '목록으로 나가면(SPA) 패널이 숨겨진다',
    async run({ page }) {
      await page.goto(URLS.room(ROOMS.A));
      await waitConnected(page, ROOMS.A);
      await page.evaluate(() => window.__spa('/ko/rooms'));
      const { value: s } = await waitFor(async () => {
        const v = await panelState(page);
        return { ok: v.left.hidden && v.right.hidden, value: v };
      }, { label: '패널 숨김' });
      await shot(page, 'm1-05-list-hidden');
      return `chat iframe ${s.chat ? '있음' : '없음'}, 패널 숨김`;
    },
  },
  {
    id: 'M1-06', ref: 'FR-07', name: '다른 방으로 옮기면 새 iframe과 다시 연결되고 방 ID가 바뀐다',
    async run({ page }) {
      await page.goto(URLS.room(ROOMS.A));
      await waitConnected(page, ROOMS.A);
      await page.evaluate(() => window.__spa('/ko/rooms'));
      await page.click('text=방 B');
      const { value: s } = await waitConnected(page, ROOMS.B);
      await shot(page, 'm1-06-room-b');
      return s.room;
    },
  },
  {
    id: 'M1-07', ref: '범위', name: '비주얼노벨 방에서는 패널이 뜨지 않는다',
    async run({ page }) {
      await page.goto(URLS.vnRoom(ROOMS.A));
      await page.waitForTimeout(1500);
      const s = await panelState(page);
      assert(!s.mounted || (s.left.hidden && s.right.hidden), 'VN 방에 패널이 뜸', s);
      return '숨김';
    },
  },
  {
    id: 'M1-08', ref: 'FR-05', name: '창이 좁으면 숨기고, 넓으면 최대 320px로 편다',
    async run({ page }) {
      await page.goto(URLS.room(ROOMS.A));
      await waitConnected(page, ROOMS.A);
      await page.setViewportSize({ width: 800, height: 900 }); // 빈 공간 160 - 24 < 160
      const narrow = await waitFor(async () => {
        const v = await panelState(page);
        return { ok: v.left.hidden && v.right.hidden, value: v };
      }, { label: '좁은 창 숨김' });
      await shot(page, 'm1-08-narrow');
      await page.setViewportSize({ width: 1600, height: 900 });
      const wide = await waitFor(async () => {
        const v = await panelState(page);
        return { ok: !v.left.hidden && near(v.left.width, 320), value: v };
      }, { label: '넓은 창 320px' });
      await shot(page, 'm1-08-wide');
      await page.setViewportSize({ width: 1280, height: 900 });
      return `800px 숨김, 1600px 폭 ${wide.value.left.width}px`;
    },
  },
  {
    id: 'M1-09', ref: '구조', name: '새로고침 후에도 다시 연결된다',
    async run({ page }) {
      await page.goto(URLS.room(ROOMS.A));
      await waitConnected(page, ROOMS.A);
      await page.reload();
      const { value: s } = await waitConnected(page, ROOMS.A);
      return s.statusText;
    },
  },
  {
    id: 'M1-10', ref: '구조', name: '서비스 워커가 잠들었다 깨도 연결이 유지된다',
    async run({ page, ctx }) {
      await page.goto(URLS.room(ROOMS.A));
      await waitConnected(page, ROOMS.A);
      const cdp = await ctx.newCDPSession(page);
      const { targetInfos } = await cdp.send('Target.getTargets');
      const target = targetInfos.find((t) => t.type === 'service_worker' && t.url.startsWith('chrome-extension://'));
      if (!target) return { skip: '확장 서비스 워커 타깃을 찾지 못함' };
      await currentSW(ctx).evaluate(() => { self.__zstMarker = 'before-stop'; });
      const closed = await cdp.send('Target.closeTarget', { targetId: target.targetId }).catch((e) => ({ error: e.message }));
      if (closed.error) return { skip: `서비스 워커 중지 불가: ${closed.error}` };
      await page.waitForTimeout(500);
      // 방을 옮기면 SW가 다시 깨어나 storage.session의 frameId로 중계해야 한다
      await page.evaluate((id) => window.__spa(`/ko/rooms/${id}`), ROOMS.B);
      const { value: s } = await waitConnected(page, ROOMS.B, { timeout: 10000 });
      const marker = await currentSW(ctx).evaluate(() => self.__zstMarker ?? null).catch((e) => `err:${e.message}`);
      assert(marker === null, '서비스 워커가 재시작되지 않았음(테스트 무효)', { marker, workers: ctx.serviceWorkers().length });
      return `SW 재시작 후 ${s.room}`;
    },
  },
  {
    id: 'M1-11', ref: '구조', name: '제타 밖에 박힌 핑퐁 iframe에서는 동작하지 않는다',
    async run({ ctx }) {
      const keys = async () => Object.keys(await currentSW(ctx).evaluate(() => chrome.storage.session.get(null))).length;
      const before = await keys();
      const p = await ctx.newPage();
      await p.goto(URLS.otherSite);
      await p.waitForTimeout(1500);
      const after = await keys();
      await p.close();
      assert(after === before, '제타 밖 iframe이 frame/hello를 보냄', { before, after });
      return `session 키 ${before} → ${after}`;
    },
  },
  {
    id: 'M1-12', ref: '디자인', name: '패널이 제타 디자인 토큰을 쓴다',
    async run({ page }) {
      await page.goto(URLS.room(ROOMS.A));
      const { value: s } = await waitConnected(page, ROOMS.A);
      assert(s.left.bg === 'rgb(33, 33, 34)', '패널 배경 #212122 아님', s.left.bg);
      assert(s.left.radius === '16px', '패널 반경 16px 아님', s.left.radius);
      assert(/Pretendard/.test(s.left.font), 'Pretendard 글꼴 아님', s.left.font);
      assert(s.titleStyle.size === '15px' && s.titleStyle.weight === '600', '제목 15px/600 아님', s.titleStyle);
      assert(s.chipStyle.radius === '9999px' && s.chipStyle.size === '12px', '칩 스타일 이상', s.chipStyle);
      return 'surface #212122 · r16 · Pretendard · 15/600 · pill';
    },
  },
  {
    id: 'M1-13', ref: '디자인', name: '제타 페이지 CSS가 패널을 깨뜨리지 못한다 (Shadow DOM 격리)',
    async run({ page }) {
      await page.goto(URLS.room(ROOMS.A));
      await waitConnected(page, ROOMS.A);
      await page.addStyleTag({ content: 'aside, .panel, .title { display: none !important; color: red !important; } * { font-family: serif !important; }' });
      await page.waitForTimeout(300);
      const s = await panelState(page);
      assert(!s.left.hidden && !s.right.hidden, '페이지 CSS로 패널이 숨겨짐', s);
      assert(/Pretendard/.test(s.left.font), '페이지 CSS가 글꼴을 덮어씀', s.left.font);
      return '격리됨';
    },
  },
];
