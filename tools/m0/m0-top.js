/*
 * M0 환경 확인 — 바깥 페이지(zeta-ai.io) 컨텍스트에서 실행
 *
 * DevTools 콘솔 컨텍스트가 "top" 인 상태에서 붙여넣는다.
 * - URL에서 채팅방 UUID 위치, iframe 위치·출처, 좌우 빈 공간 폭을 잰다 (FR-05, FR-07 준비)
 * - 왼쪽 아래에 드래그 테스트용 보라색 상자를 띄운다 (FR-06 준비)
 * - 채팅방을 옮길 때 URL·iframe이 어떻게 바뀌는지 5분간 기록한다 (SPA 이동 여부)
 *
 * 결과 JSON에는 UUID 값 자체를 넣지 않는다(위치와 일치 여부만). 외부로 아무것도 보내지 않는다.
 *
 * 명령:
 *   await __m0top.ping()   iframe 쪽 m0-frame.js 와 postMessage 왕복 확인
 *   __m0top.measure()      창 크기를 바꾼 뒤 다시 측정
 *   copy(__m0top.json())   결과 JSON 복사
 *   __m0top.cleanup()      상자와 감시 제거
 */
(() => {
  'use strict';

  const CHAT_FRAME_HOST = 'frame.pingpong.ai';
  const CUSTOM_TYPE = 'application/x-zeta-node';
  const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
  const UUID_G = new RegExp(UUID.source, 'gi');

  if (window.__m0top && typeof window.__m0top.cleanup === 'function') window.__m0top.cleanup();

  const cleanups = [];
  const log = (...a) => console.log('%c[M0 top]', 'color:#0891b2;font-weight:bold', ...a);
  const mask = (s) => String(s).replace(UUID_G, '<uuid>').replace(/\d{4,}/g, 'N');
  const R = { ranAt: new Date().toISOString() };

  const safeURL = (src) => { try { return new URL(src, location.href); } catch { return null; } };
  const uuidsOf = (s) => (String(s).match(UUID_G) || []).map((u) => u.toLowerCase());
  const chatFrame = () => [...document.querySelectorAll('iframe')].find((f) => (safeURL(f.src)?.hostname || '').endsWith(CHAT_FRAME_HOST));

  // ---------- 1. URL·iframe·레이아웃 ----------
  const measure = () => {
    const pageIds = uuidsOf(location.pathname + location.search + location.hash);
    const frames = [...document.querySelectorAll('iframe')].map((f) => {
      const u = safeURL(f.src);
      const r = f.getBoundingClientRect();
      const ids = u ? uuidsOf(u.pathname + u.search + u.hash) : [];
      return {
        origin: u?.origin || null,
        pathPattern: u ? mask(u.pathname) : null,
        queryKeys: u ? [...u.searchParams.keys()] : [],
        uuidCount: ids.length,
        sharesUuidWithPage: ids.some((id) => pageIds.includes(id)),
        rect: { left: Math.round(r.left), top: Math.round(r.top), width: Math.round(r.width), height: Math.round(r.height) },
        gapLeft: Math.round(r.left),
        gapRight: Math.round(innerWidth - r.right),
        visible: r.width > 0 && r.height > 0,
        allow: f.getAttribute('allow'),
        sandbox: f.getAttribute('sandbox'),
      };
    });
    const chat = chatFrame();
    R.page = {
      origin: location.origin,
      hostname: location.hostname,
      pathPattern: mask(location.pathname),
      uuidInPath: UUID.test(location.pathname),
      uuidCountInUrl: pageIds.length,
      queryKeys: [...new URLSearchParams(location.search).keys()],
      hasHash: !!location.hash,
    };
    R.viewport = { width: innerWidth, height: innerHeight, dpr: devicePixelRatio };
    R.iframes = frames;
    R.chatFrameFound = !!chat;
    if (chat) {
      // iframe이 화면 전체 폭이면 실제 빈 공간은 iframe 안쪽에 있다. 그 경우 frame 쪽 결과와 스크린샷으로 판단한다.
      const r = chat.getBoundingClientRect();
      R.layoutNote = r.width >= innerWidth * 0.9
        ? 'iframe이 거의 전체 폭 — 좌우 패널은 iframe 위에 겹쳐 띄워야 할 수 있음(스크린샷 필요)'
        : `iframe 바깥 좌 ${Math.round(r.left)}px / 우 ${Math.round(innerWidth - r.right)}px 빈 공간`;
    }
    log('측정', { page: R.page, viewport: R.viewport, iframes: R.iframes, layoutNote: R.layoutNote });
    if (!chat) console.warn(`[M0 top] ${CHAT_FRAME_HOST} iframe을 찾지 못했다. 채팅방 화면인지 확인할 것.`);
  };

  // ---------- 2. 드래그 원본 ----------
  const box = document.createElement('div');
  box.textContent = 'M0 드래그 → 입력창';
  box.draggable = true;
  Object.assign(box.style, {
    position: 'fixed', left: '16px', bottom: '16px', zIndex: '2147483647',
    padding: '10px 14px', background: '#7c3aed', color: '#fff', borderRadius: '8px',
    font: '600 13px/1.2 system-ui, sans-serif', cursor: 'grab', boxShadow: '0 4px 12px rgba(0,0,0,.3)',
  });
  const payloadText = '(M0 드롭 테스트) 장부를 내민다 ';
  box.addEventListener('dragstart', (e) => {
    e.dataTransfer.effectAllowed = 'copy';
    e.dataTransfer.setData('text/plain', payloadText);
    e.dataTransfer.setData(CUSTOM_TYPE, JSON.stringify({ text: payloadText, nodeId: 'm0-test' }));
    log('dragstart', [...e.dataTransfer.types]);
  });
  box.addEventListener('dragend', (e) => {
    R.dragSource = R.dragSource || [];
    R.dragSource.push({ at: new Date().toISOString(), dropEffect: e.dataTransfer.dropEffect });
    log('dragend — dropEffect:', e.dataTransfer.dropEffect, '(none이면 드롭이 거부된 것)');
  });
  document.body.appendChild(box);
  cleanups.push(() => box.remove());

  // ---------- 3. postMessage 왕복 ----------
  const ping = () => new Promise((resolve) => {
    const f = chatFrame();
    if (!f) { resolve('iframe 없음'); return; }
    const origin = safeURL(f.src).origin;
    const t0 = performance.now();
    const onMsg = (e) => {
      if (e.origin !== origin || !e.data || e.data.__m0 !== 'pong') return;
      window.removeEventListener('message', onMsg);
      clearTimeout(timer);
      R.postMessage = { ok: true, roundTripMs: Math.round(performance.now() - t0) };
      log('pong 수신', R.postMessage);
      resolve(R.postMessage);
    };
    const timer = setTimeout(() => {
      window.removeEventListener('message', onMsg);
      R.postMessage = { ok: false, note: '2초 안에 응답 없음 — iframe 컨텍스트에서 m0-frame.js 를 먼저 실행했는지 확인' };
      log(R.postMessage.note);
      resolve(R.postMessage);
    }, 2000);
    window.addEventListener('message', onMsg);
    f.contentWindow.postMessage({ __m0: 'ping' }, origin);
  });

  // ---------- 4. 채팅방 이동 감시 (SPA 여부) ----------
  R.navigation = [];
  let lastHref = location.href;
  let lastFrame = chatFrame();
  let lastFrameSrc = lastFrame?.src;
  const navTimer = setInterval(() => {
    const f = chatFrame();
    const hrefChanged = location.href !== lastHref;
    const frameReplaced = f !== lastFrame;
    const frameSrcChanged = f?.src !== lastFrameSrc;
    if (hrefChanged || frameReplaced || frameSrcChanged) {
      const e = {
        at: new Date().toISOString(),
        pathPattern: mask(location.pathname),
        hrefChanged,
        roomIdChanged: uuidsOf(lastHref).join() !== uuidsOf(location.href).join(),
        frameElementReplaced: frameReplaced,
        frameSrcChanged,
      };
      R.navigation.push(e);
      log('이동 감지', e);
      lastHref = location.href; lastFrame = f; lastFrameSrc = f?.src;
    }
  }, 500);
  const navStop = setTimeout(() => clearInterval(navTimer), 5 * 60 * 1000);
  cleanups.push(() => { clearInterval(navTimer); clearTimeout(navStop); });

  // ---------- 실행 ----------
  measure();
  window.__m0top = {
    results: R,
    measure,
    ping,
    json: () => JSON.stringify(R, null, 2),
    cleanup: () => { cleanups.splice(0).forEach((f) => f()); log('정리 완료'); },
  };
  log('준비 완료. 왼쪽 아래 보라색 상자가 보이면 정상. 다른 채팅방으로 이동해 보면 5분 동안 이동 방식이 기록된다.');
})();
