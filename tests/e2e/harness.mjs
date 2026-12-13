// E2E 테스트 공용 도구: 확장을 넣은 Chromium 실행, 모의 제타·핑퐁 라우팅, 패널 상태 읽기.
// 사용자 크롬·계정과 분리된 임시 프로필에서 돈다. 외부 네트워크 요청은 전부 막는다.
import { chromium } from 'playwright';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(here, '../..');
export const EXT = path.join(ROOT, 'extension');
export const ARTIFACTS = path.join(here, 'artifacts');
const FIX = path.join(here, 'fixtures');

export const ROOMS = {
  A: 'a7c7e89c-6b5c-4329-9d86-8953622d70e4',
  B: '11111111-2222-4333-8444-555555555555',
  L: 'c0ffee00-1111-4222-8333-444444444444', // 긴 방: 예전 대화를 위로 스크롤해 불러온다 (M7)
};
export const URLS = {
  list: 'https://zeta-ai.io/ko/rooms',
  room: (id) => `https://zeta-ai.io/ko/rooms/${id}`,
  vnRoom: (id) => `https://zeta-ai.io/ko/vn/rooms/${id}`,
  otherSite: 'https://example.com/embed',
};

const fixture = (name) => fs.readFileSync(path.join(FIX, name), 'utf8');

// Claude API 모의 (M3). 서비스 워커의 요청도 가로챈다(run.mjs가 PW_EXPERIMENTAL_SERVICE_WORKER_NETWORK_EVENTS=1 설정).
//   apiMock.handler = ({ url, method, headers, body }) => ({ status, json })   없으면 요청을 막는다
//   apiMock.calls   = 받은 요청 기록
export const apiMock = { handler: null, calls: [] };

// Messages API 응답 모양
export const claudeReply = (obj, extra = {}) => ({
  status: 200,
  json: {
    id: 'msg_test', type: 'message', role: 'assistant', model: extra.model || 'claude-opus-5-5',
    content: [{ type: 'text', text: JSON.stringify(obj) }],
    stop_reason: extra.stop_reason || 'end_turn', usage: { input_tokens: 10, output_tokens: 10 },
  },
});

// Gemini generateContent 응답 모양 (D82)
export const geminiReply = (obj, extra = {}) => ({
  status: 200,
  json: {
    candidates: extra.noCandidates ? [] : [{
      content: { role: 'model', parts: [...(extra.thought ? [{ text: '생각 중', thought: true }] : []), { text: typeof obj === 'string' ? obj : JSON.stringify(obj) }] },
      finishReason: extra.finishReason || 'STOP',
    }],
    ...(extra.blockReason ? { promptFeedback: { blockReason: extra.blockReason } } : {}),
    modelVersion: extra.model || 'gemini-flash-latest',
    usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 10 },
  },
});

const API_HOSTS = new Set(['api.anthropic.com', 'generativelanguage.googleapis.com']);

async function route(ctx) {
  await ctx.route('**/*', (r) => {
    const u = new URL(r.request().url());
    if (u.protocol === 'chrome-extension:') return r.continue(); // 확장 자체 파일(옵션 화면 등)
    const html = (body) => r.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body });
    if (u.hostname === 'zeta-ai.io') return html(fixture('zeta.html'));
    if (u.hostname === 'frame.pingpong.ai' && u.pathname === '/v2/index.html') return html(fixture('pingpong-index.html'));
    if (u.hostname === 'frame.pingpong.ai' && u.pathname === '/v2/warm.html') return html(fixture('pingpong-warm.html'));
    if (u.hostname === 'example.com') return html(fixture('other-site.html'));
    if (API_HOSTS.has(u.hostname)) {
      const req = r.request();
      let body = null;
      try { body = req.postDataJSON(); } catch { body = req.postData(); }
      const call = { url: u.href, host: u.hostname, path: u.pathname, search: u.search, method: req.method(), headers: req.headers(), body };
      apiMock.calls.push(call);
      if (req.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET, POST' } });
      if (!apiMock.handler) return r.abort();
      const res = apiMock.handler(call);
      return r.fulfill({ status: res.status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(res.json ?? {}) });
    }
    return r.abort(); // 그 밖의 네트워크는 차단
  });
}

export async function launch({ headless = true } = {}) {
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zst-e2e-'));
  const ctx = await chromium.launchPersistentContext(userDataDir, {
    channel: 'chromium',
    headless,
    viewport: { width: 1280, height: 900 },
    args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`],
  });
  await route(ctx);
  let [sw] = ctx.serviceWorkers();
  if (!sw) sw = await ctx.waitForEvent('serviceworker', { timeout: 10000 });
  const extId = new URL(sw.url()).host;
  const close = async () => {
    await ctx.close();
    fs.rmSync(userDataDir, { recursive: true, force: true });
  };
  return { ctx, sw, extId, close };
}

// 현재 서비스 워커 (중지 후 다시 깨어나면 새 객체가 된다)
export function currentSW(ctx) {
  const list = ctx.serviceWorkers();
  return list[list.length - 1];
}

// 바깥 페이지에서 패널 상태를 읽는다 (Shadow DOM은 open)
export function panelState(page) {
  return page.evaluate(() => {
    const host = document.getElementById('zst-root');
    const chatFrame = document.querySelector('iframe.chat');
    const fr = chatFrame && chatFrame.getBoundingClientRect();
    const base = {
      version: document.documentElement.dataset.zstVersion || null,
      status: document.documentElement.dataset.zstStatus || null,
      chat: fr ? { left: fr.left, right: fr.right } : null,
      viewport: innerWidth,
    };
    if (!host) return { ...base, mounted: false };
    const r = host.shadowRoot;
    const box = (el) => {
      const b = el.getBoundingClientRect();
      const s = getComputedStyle(el);
      return {
        hidden: el.hidden || s.display === 'none', left: b.left, right: b.right, width: b.width,
        bg: s.backgroundColor, radius: s.borderRadius, font: s.fontFamily,
      };
    };
    const title = r.querySelector('[data-side=left] .title');
    const chip = r.querySelector('[data-role=status]');
    const cs = getComputedStyle(chip);
    return {
      ...base,
      mounted: true,
      statusTitle: chip.title,
      statusText: chip.textContent.trim(),
      room: r.querySelector('[data-role=room]').textContent,
      left: box(r.querySelector('[data-side=left]')),
      right: box(r.querySelector('[data-side=right]')),
      titleStyle: { size: getComputedStyle(title).fontSize, weight: getComputedStyle(title).fontWeight },
      chipStyle: { radius: cs.borderRadius, bg: cs.backgroundColor, size: cs.fontSize },
    };
  });
}

export async function waitFor(fn, { timeout = 8000, interval = 100, label = '조건' } = {}) {
  const t0 = Date.now();
  let last;
  while (Date.now() - t0 < timeout) {
    last = await fn();
    if (last && last.ok) return last;
    await new Promise((r) => setTimeout(r, interval));
  }
  const err = new Error(`${label}: ${timeout}ms 안에 충족되지 않음`);
  err.last = last && last.value;
  throw err;
}

// 연결됨 + 기대한 방 ID + 입력창 찾음까지 기다린다
export async function waitConnected(page, roomId, opts = {}) {
  return waitFor(async () => {
    const s = await panelState(page);
    const ok = s.status === 'connected' && s.room.includes(roomId.slice(0, 8)) && /입력창 찾음/.test(s.statusTitle || '');
    return { ok, value: s };
  }, { label: `연결됨(${roomId.slice(0, 8)})`, ...opts });
}

// 테스트 사이 상태 초기화: 확장 저장소 + 모의 핑퐁 대화 기록
export async function resetState(ctx) {
  apiMock.handler = null;
  apiMock.calls.length = 0;
  await currentSW(ctx).evaluate(() => chrome.storage.local.clear());
  const p = await ctx.newPage();
  await p.goto('https://frame.pingpong.ai/v2/warm.html');
  await p.evaluate(() => localStorage.clear());
  await p.close();
}

export const chatFrame = (page) => page.frames().find((f) => f.url().includes('frame.pingpong.ai/v2/index.html'));

export async function readRoom(ctx, roomId) {
  const k = `zst:room:${roomId}`;
  const v = await currentSW(ctx).evaluate((key) => chrome.storage.local.get(key), k);
  return v[k] || { messages: [], turns: 0 };
}

// 채팅 iframe에서 실제 UI로 보내기: 입력창에 쓰고 전송 버튼 클릭
export async function sendViaUI(page, text) {
  const f = chatFrame(page);
  await f.fill('textarea[name="message"]', text);
  await f.click('[data-testid="chat-send-button"]');
}

export async function setSettings(ctx, settings) {
  await currentSW(ctx).evaluate((v) => chrome.storage.local.set({ 'zst:settings': v }), settings);
}

// 오른쪽 패널의 제안 목록과 추출 상태
export function suggestState(page) {
  return page.evaluate(() => {
    const r = document.getElementById('zst-root')?.shadowRoot;
    if (!r) return null;
    return {
      count: r.querySelector('[data-role="count"]')?.textContent,
      extract: r.querySelector('[data-role="extract"]')?.textContent,
      extractState: r.querySelector('[data-role="extract"]')?.dataset.state,
      items: [...r.querySelectorAll('[data-role="suggest-list"] .cand')].map((li) => ({
        id: li.dataset.nodeId,
        kind: li.querySelector('.kind')?.textContent,
        name: li.querySelector('.name')?.textContent,
        emo: li.querySelector('.emo-label')?.textContent,
        who: li.querySelector('.emo-who')?.textContent,
        border: getComputedStyle(li).borderLeftColor,
        borderStyle: getComputedStyle(li).borderTopStyle,
        opacity: Number(getComputedStyle(li).opacity),
        expire: li.querySelector('.expire')?.textContent,
        summary: li.querySelector('.summary')?.textContent,
      })),
    };
  });
}

// 왼쪽 패널(사건 노선도·물품 도감)과 기억하기 카드 상태 (M4)
export function memoryState(page) {
  return page.evaluate(() => {
    const r = document.getElementById('zst-root')?.shadowRoot;
    if (!r) return null;
    const txt = (el, sel) => el.querySelector(sel)?.textContent ?? null;
    const body = r.querySelector('[data-role="left-body"]');
    return {
      tab: body.dataset.tab,
      tabOn: r.querySelector('.tab.on')?.dataset.tab,
      tabOnBg: r.querySelector('.tab.on') && getComputedStyle(r.querySelector('.tab.on')).backgroundColor,
      eventsN: txt(r, '[data-role="events-n"]'),
      itemsN: txt(r, '[data-role="items-n"]'),
      turn: r.querySelector('[data-role="turn"]').hidden ? null : txt(r, '[data-role="turn"]'),
      openOnly: r.querySelector('[data-role="open-only"]')?.getAttribute('aria-pressed') ?? null,
      seedButton: !!r.querySelector('[data-role="seed"]'),
      stations: [...r.querySelectorAll('.stop')].map((li) => ({
        id: li.dataset.nodeId,
        name: txt(li, '.ev-name'),
        text: txt(li, '.ev-text'),
        place: txt(li, '.place-name'),
        inherited: li.querySelector('.place-name').classList.contains('inherited'),
        turn: txt(li, '.place .turn'),
        cur: li.classList.contains('cur'),
        here: txt(li, '.here'),
        state: txt(li, '.st'),
        emo: txt(li, '.emo-chip'),
        border: getComputedStyle(li.querySelector('.ev')).borderLeftColor,
        items: [...li.querySelectorAll('.itemchip')].map((c) => c.textContent),
        flash: li.classList.contains('flash'),
      })),
      items: [...r.querySelectorAll('.mem:not(.locked)')].map((a) => ({
        id: a.dataset.nodeId,
        name: txt(a, '.nm'),
        story: txt(a, '.ctx'),
        quote: txt(a, '.quote'),
        journey: [...a.querySelectorAll('.step')].map((st) => `${st.querySelector('.emo-chip').textContent} ${st.querySelector('.step-turn').textContent}`),
        complete: !!a.querySelector('.complete-tag'),
        links: [...a.querySelectorAll('.evchip')].map((c) => c.textContent),
        flash: a.classList.contains('flash'),
      })),
      locked: txt(r, '.mem.locked'),
      emptyTitle: txt(body, '.empty-title'),
      draft: document.documentElement.dataset.zstDraft || '',
      leftText: body.textContent,
    };
  });
}

// 패널 Shadow DOM 안의 요소를 누른다 (selector는 shadowRoot 기준)
export async function clickPanel(page, selector) {
  const ok = await page.evaluate((sel) => {
    const el = document.getElementById('zst-root')?.shadowRoot?.querySelector(sel);
    if (!el) return false;
    el.click();
    return true;
  }, selector);
  if (!ok) throw new Error(`패널에서 ${selector}를 찾지 못함`);
}

export async function shot(page, name) {
  fs.mkdirSync(ARTIFACTS, { recursive: true });
  const file = path.join(ARTIFACTS, `${name}.png`);
  await page.screenshot({ path: file });
  return file;
}

export function assert(cond, msg, detail) {
  if (!cond) {
    const e = new Error(msg);
    e.detail = detail;
    throw e;
  }
}
