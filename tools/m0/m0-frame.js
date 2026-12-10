/*
 * M0 환경 확인 — 채팅 iframe(frame.pingpong.ai) 컨텍스트에서 실행
 *
 * DevTools 콘솔 왼쪽 위 컨텍스트 드롭다운에서 "top" 대신 frame.pingpong.ai 를 고른 뒤 붙여넣는다.
 * 붙여넣으면 inspect()가 자동으로 돌고, 메시지 키 스냅샷을 sessionStorage에 남긴다.
 * 새로고침 후 다시 붙여넣으면 이전 스냅샷과 비교해 data-key 유지 여부를 알려 준다.
 *
 * 결과 JSON에는 대화 원문이 들어가지 않는다(길이와 해시만). 외부로 아무것도 보내지 않는다.
 *
 * 명령:
 *   await __m0.scrollTest()        가상 스크롤 확인 (위로 자동 스크롤 후 원위치)
 *   __m0.watchNext()               다음 메시지 감지 순서 기록 (실행 후 채팅을 한 번 보낸다)
 *   __m0.dropTest()                드롭 테스트(브라우저 기본 동작) — 바깥 페이지의 보라색 상자를 입력창에 끌어 놓는다
 *   __m0.dropTest({mode:'manual'}) 드롭 테스트(확장이 직접 삽입하는 방식)
 *   __m0.insertTest()              네이티브 setter + input 이벤트로 입력창에 글자 넣기
 *   copy(__m0.json())              결과 JSON을 클립보드로 복사
 */
(() => {
  'use strict';

  // 추정 셀렉터. M0 결과를 보고 확정한 뒤 확장의 selectors.js 한 곳으로 옮긴다.
  const SEL = {
    message: '[data-key]',
    indexed: '[data-index]',
    loading: '[class*="message-loading"]',
    loadingLoose: '[class*="loading" i], [aria-busy="true"]',
    input: 'textarea, [contenteditable="true"], [contenteditable=""]',
  };
  const SNAP_KEY = '__m0_snapshot';
  const RESULT_KEY = '__m0_results';
  const CUSTOM_TYPE = 'application/x-zeta-node';

  if (window.__m0 && typeof window.__m0.cleanup === 'function') window.__m0.cleanup();

  const cleanups = [];
  const log = (...a) => console.log('%c[M0 frame]', 'color:#7c3aed;font-weight:bold', ...a);
  const warn = (...a) => console.warn('[M0 frame]', ...a);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  const loadJSON = (k) => { try { return JSON.parse(sessionStorage.getItem(k)); } catch { return null; } };
  const saveJSON = (k, v) => { try { sessionStorage.setItem(k, JSON.stringify(v)); } catch (e) { warn('sessionStorage 저장 실패', e); } };

  const prevRun = loadJSON(RESULT_KEY);
  if (prevRun) delete prevRun.previousRun;
  const R = { ranAt: new Date().toISOString(), origin: location.origin, previousRun: prevRun || undefined };
  const persist = () => saveJSON(RESULT_KEY, { ...R, previousRun: undefined });

  // ---------- 유틸 ----------
  const fnv = (s) => {
    let h = 0x811c9dc5;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
    return (h >>> 0).toString(16).padStart(8, '0');
  };
  const textOf = (el) => (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim();
  const hashOf = (el) => fnv(textOf(el).slice(0, 300));
  const pattern = (s) => String(s)
    .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, '<uuid>')
    .replace(/[0-9a-f]{16,}/gi, '<hex>')
    .replace(/\d+/g, 'N');
  const describe = (el) => el && el.nodeType === 1 ? {
    tag: el.tagName.toLowerCase(),
    id: el.id || undefined,
    classes: [...el.classList].slice(0, 8),
    attrs: [...el.attributes].map((a) => a.name).filter((n) => !['class', 'id', 'style'].includes(n)).slice(0, 15),
  } : null;
  const cssPath = (el) => {
    const parts = [];
    let e = el;
    while (e && e.nodeType === 1 && parts.length < 6) {
      let p = e.tagName.toLowerCase();
      if (e.id) { parts.unshift(`${p}#${e.id}`); break; }
      const c = [...e.classList].slice(0, 2);
      if (c.length) p += '.' + c.join('.');
      parts.unshift(p);
      e = e.parentElement;
    }
    return parts.join(' > ');
  };
  const messages = () => [...document.querySelectorAll(SEL.message)];
  const keyOf = (el) => el.getAttribute('data-key');
  const idxOf = (el) => {
    const host = el.matches(SEL.indexed) ? el : (el.closest(SEL.indexed) || el.querySelector(SEL.indexed));
    const v = host && host.getAttribute('data-index');
    return v == null ? null : Number(v);
  };
  const latest = () => {
    const ms = messages();
    if (!ms.length) return null;
    const withIdx = ms.filter((m) => idxOf(m) != null);
    return withIdx.length ? withIdx.reduce((a, b) => (idxOf(b) > idxOf(a) ? b : a)) : ms[ms.length - 1];
  };
  const range = (ms) => {
    const ix = ms.map(idxOf).filter((n) => n != null);
    return { domCount: ms.length, minIndex: ix.length ? Math.min(...ix) : null, maxIndex: ix.length ? Math.max(...ix) : null };
  };
  const findInput = () => {
    const all = [...document.querySelectorAll(SEL.input)].filter((e) => e.offsetParent !== null);
    return all.find((e) => e.tagName === 'TEXTAREA') || all[0] || null;
  };
  const valueOf = (el) => (!el ? '' : el.tagName === 'TEXTAREA' || el.tagName === 'INPUT' ? el.value : el.innerText);
  const reactKeys = (el) => (el ? Object.keys(el).filter((k) => k.startsWith('__react')).map((k) => k.replace(/\$.*/, '$…')) : []);
  const findSendButton = (input) => {
    let e = input;
    for (let i = 0; i < 4 && e; i++) {
      e = e.parentElement;
      const btns = e ? [...e.querySelectorAll('button')] : [];
      if (btns.length) return btns.find((b) => b.type === 'submit') || btns[btns.length - 1];
    }
    return null;
  };
  const findScroller = () => {
    let e = messages()[0] || document.querySelector(SEL.indexed);
    while (e && e !== document.documentElement) {
      const s = getComputedStyle(e);
      if (/(auto|scroll|overlay)/.test(s.overflowY) && e.scrollHeight > e.clientHeight + 10) return e;
      e = e.parentElement;
    }
    return document.scrollingElement;
  };
  const setNativeValue = (el, v) => {
    const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, v);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  };
  const insertAtCaret = (el, text) => {
    if (el.tagName === 'TEXTAREA' || el.tagName === 'INPUT') {
      const v = el.value;
      const s = el.selectionStart ?? v.length;
      const e = el.selectionEnd ?? s;
      setNativeValue(el, v.slice(0, s) + text + v.slice(e));
      el.setSelectionRange(s + text.length, s + text.length);
      return 'native-setter';
    }
    el.focus();
    document.execCommand('insertText', false, text);
    return 'execCommand';
  };

  // ---------- 1. 구조 점검 ----------
  const inspect = () => {
    const ms = messages();
    const keys = ms.map(keyOf);
    const prefixes = {};
    keys.forEach((k) => { const p = pattern(k); prefixes[p] = (prefixes[p] || 0) + 1; });
    const input = findInput();
    const sc = findScroller();
    const loadingStrict = document.querySelector(SEL.loading);
    const loadingLoose = [...document.querySelectorAll(SEL.loadingLoose)].slice(0, 5).map(describe);
    const sameElement = ms.length ? ms.filter((m) => m.hasAttribute('data-index')).length : 0;

    R.structure = {
      url: { origin: location.origin, pathPattern: pattern(location.pathname), ancestorOrigins: [...(location.ancestorOrigins || [])] },
      isTopWindow: window.top === window,
      messageCount: ms.length,
      indexedCount: document.querySelectorAll(SEL.indexed).length,
      dataKeyAndIndexOnSameElement: `${sameElement}/${ms.length}`,
      ...range(ms),
      keyPatterns: prefixes,
      sampleKeys: keys.slice(0, 3).concat(keys.slice(-3)),
      firstMessage: describe(ms[0]),
      lastMessage: describe(ms[ms.length - 1]),
      messagePath: ms[0] ? cssPath(ms[0]) : null,
      messageTextLengths: ms.slice(-5).map((m) => textOf(m).length),
      loading: { strictSelector: SEL.loading, strictPresentNow: !!loadingStrict, looseCandidates: loadingLoose },
      scroller: { path: cssPath(sc), flexDirection: getComputedStyle(sc).flexDirection, scrollTop: Math.round(sc.scrollTop), scrollHeight: sc.scrollHeight, clientHeight: sc.clientHeight },
      input: input ? {
        ...describe(input),
        path: cssPath(input),
        maxLength: input.maxLength > 0 ? input.maxLength : null,
        placeholderLen: (input.getAttribute('placeholder') || '').length,
        reactKeys: reactKeys(input),
        sendButton: describe(findSendButton(input)),
      } : null,
    };
    log('구조', R.structure);
    if (!ms.length) warn(`"${SEL.message}" 에 맞는 요소가 없다. 콘솔 컨텍스트가 frame.pingpong.ai 인지 확인할 것.`);
    if (!input) warn('입력창을 찾지 못했다.');
  };

  // ---------- 2. data-key 유지 여부 (새로고침 전후 비교) ----------
  const snapshot = () => ({
    at: new Date().toISOString(),
    items: messages().map((m) => ({ key: keyOf(m), index: idxOf(m), hash: hashOf(m), len: textOf(m).length })),
  });
  const compareKeys = () => {
    const prev = loadJSON(SNAP_KEY);
    const cur = snapshot();
    if (!prev) {
      saveJSON(SNAP_KEY, cur);
      R.keyStability = { status: 'snapshot-saved', count: cur.items.length, note: '새로고침(F5) 후 이 스크립트를 다시 실행하면 비교한다.' };
      log('키 스냅샷 저장', cur.items.length, '개. 다른 테스트를 마친 뒤 새로고침하고 다시 실행할 것.');
      return;
    }
    const byHash = new Map();
    prev.items.forEach((it) => { if (!byHash.has(it.hash)) byHash.set(it.hash, it); });
    let matched = 0, sameKey = 0, sameIndex = 0;
    const changed = [];
    cur.items.forEach((it) => {
      const p = byHash.get(it.hash);
      if (!p || it.len < 5) return;
      matched++;
      if (p.key === it.key) sameKey++; else if (changed.length < 5) changed.push({ before: p.key, after: it.key });
      if (p.index === it.index) sameIndex++;
    });
    R.keyStability = {
      status: 'compared',
      snapshotAt: prev.at,
      prevCount: prev.items.length,
      curCount: cur.items.length,
      matchedByText: matched,
      sameKey,
      sameIndex,
      changedExamples: changed,
      verdict: matched === 0 ? '같은 메시지를 찾지 못함 — 같은 채팅방에서 맨 아래 상태로 다시 실행할 것'
        : sameKey === matched ? 'data-key 유지됨' : `data-key 바뀜 (${matched - sameKey}/${matched})`,
    };
    log('키 비교', R.keyStability);
    saveJSON(SNAP_KEY, cur);
  };

  // ---------- 3. 가상 스크롤 ----------
  const scrollTest = async ({ steps = 20, waitMs = 900 } = {}) => {
    const sc = findScroller();
    const reverse = /column-reverse/.test(getComputedStyle(sc).flexDirection);
    const seen = new Map();
    const take = () => {
      const ms = messages();
      ms.forEach((m) => seen.set(keyOf(m), idxOf(m)));
      return { ...range(ms), keys: new Set(ms.map(keyOf)), scrollTop: Math.round(sc.scrollTop), scrollHeight: sc.scrollHeight };
    };
    const first = take();
    const strip = ({ keys, ...rest }) => rest;
    const trace = [{ step: 0, ...strip(first) }];
    log('위로 스크롤 시작…');
    let still = 0;
    for (let i = 1; i <= steps && still < 3; i++) {
      const before = sc.scrollTop, beforeSeen = seen.size;
      sc.scrollBy({ top: -sc.clientHeight * 0.9 });
      await sleep(waitMs);
      const s = take();
      trace.push({ step: i, ...strip(s), newKeysSoFar: seen.size - first.keys.size });
      still = Math.abs(sc.scrollTop - before) < 2 && seen.size === beforeSeen ? still + 1 : 0;
    }
    const top = take();
    const goneFromDom = [...first.keys].filter((k) => !top.keys.has(k)).length;
    const minIndexSeen = Math.min(...[...seen.values()].filter((n) => n != null));

    log('원래 위치(맨 아래)로 복귀…');
    for (let i = 0; i < 3; i++) { sc.scrollTop = reverse ? 0 : sc.scrollHeight; await sleep(waitMs); }
    const back = take();

    R.scroll = {
      scrollerPath: cssPath(sc),
      reverse,
      initial: strip(first),
      atTop: strip(top),
      afterReturn: strip(back),
      reachedTop: still >= 3,
      stepsRun: trace.length - 1,
      totalKeysSeen: seen.size,
      minIndexSeen: Number.isFinite(minIndexSeen) ? minIndexSeen : null,
      initialMessagesRemovedAtTop: `${goneFromDom}/${first.keys.size}`,
      trace,
      verdict: goneFromDom > 0 ? '가상 스크롤 확정 (위로 가면 아래쪽 메시지가 DOM에서 빠진다)'
        : seen.size > first.keys.size ? '지연 로딩만 확인 (DOM에 계속 쌓인다)'
        : '변화 없음 — 수동으로 위로 스크롤해 보고 알려 줄 것',
    };
    persist();
    log('스크롤 결과', R.scroll);
    return R.scroll.verdict;
  };

  // ---------- 4. 새 메시지 감지 순서 (FR-01 준비) ----------
  let stopWatch = null;
  const watchNext = ({ timeoutMs = 180000 } = {}) => {
    if (stopWatch) stopWatch();
    const t0 = performance.now();
    const events = [];
    const ev = (type, extra = {}) => {
      if (events.length >= 60) return;
      const e = { t: Math.round(performance.now() - t0), type, ...extra };
      events.push(e);
      log('감지', e);
    };
    let loadingOn = !!document.querySelector(SEL.loading);
    let present = new Set(messages().map(keyOf));
    const lastInfo = () => { const m = latest(); return m ? { key: keyOf(m), index: idxOf(m), len: textOf(m).length } : null; };

    const mo = new MutationObserver((muts) => {
      for (const m of muts) {
        if (m.type === 'attributes' && m.attributeName === 'data-key' && m.oldValue !== m.target.getAttribute('data-key')) {
          ev('key-changed-in-place', { from: m.oldValue, to: m.target.getAttribute('data-key') });
        }
      }
      const on = !!document.querySelector(SEL.loading);
      if (on !== loadingOn) {
        loadingOn = on;
        ev(on ? 'loading-appeared' : 'loading-gone', { loadingEl: on ? describe(document.querySelector(SEL.loading)) : undefined, latest: lastInfo() });
        if (!on) setTimeout(() => ev('2s-after-loading-gone', { latest: lastInfo() }), 2000);
      }
      const now = new Set(messages().map(keyOf));
      now.forEach((k) => { if (!present.has(k)) { const el = messages().find((x) => keyOf(x) === k); ev('message-added', { key: k, keyPattern: pattern(k), index: el && idxOf(el), len: el && textOf(el).length, el: describe(el) }); } });
      present.forEach((k) => { if (!now.has(k)) ev('message-removed', { key: k }); });
      present = now;
    });
    mo.observe(document.body, { childList: true, subtree: true, attributes: true, attributeOldValue: true, attributeFilter: ['data-key', 'class', 'aria-busy'] });
    const timer = setTimeout(() => stopWatch && stopWatch(), timeoutMs);
    stopWatch = () => {
      mo.disconnect();
      clearTimeout(timer);
      stopWatch = null;
      R.newMessage = { loadingSelector: SEL.loading, events };
      persist();
      log('감지 기록 종료', events.length, '개 이벤트');
    };
    cleanups.push(() => stopWatch && stopWatch());
    log(`감지 시작. 지금 채팅을 하나 보내고 AI 답이 끝날 때까지 기다린 뒤 __m0.stopWatch() (또는 ${timeoutMs / 1000}초 후 자동 종료).`);
  };

  // ---------- 5. 드래그·드롭 (FR-06 준비) ----------
  let dropCleanup = null;
  const dropTest = ({ mode = 'native' } = {}) => {
    if (dropCleanup) dropCleanup();
    const input = findInput();
    if (!input) { warn('입력창 없음'); return; }
    const seen = { dragenter: false, dragover: false };
    const on = (type, h) => { document.addEventListener(type, h, true); return () => document.removeEventListener(type, h, true); };
    const offs = [
      on('dragenter', (e) => {
        if (seen.dragenter) return;
        seen.dragenter = true;
        log('dragenter', { types: [...(e.dataTransfer?.types || [])], effectAllowed: e.dataTransfer?.effectAllowed, onInput: input.contains(e.target) });
      }),
      on('dragover', (e) => {
        if (!seen.dragover) { seen.dragover = true; log('dragover 수신'); }
        if (mode === 'manual' && input.contains(e.target)) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; }
      }),
      on('drop', (e) => {
        const dt = e.dataTransfer;
        const before = valueOf(input);
        const info = {
          mode,
          target: describe(e.target),
          onInput: input.contains(e.target),
          types: [...(dt?.types || [])],
          textPlainLen: (dt?.getData('text/plain') || '').length,
          textPlainHasMarker: (dt?.getData('text/plain') || '').includes('M0'),
          customTypeReadable: !!(dt?.getData(CUSTOM_TYPE)),
          caretBefore: input.selectionStart ?? null,
        };
        if (mode === 'manual' && info.onInput) {
          e.preventDefault();
          let payload = '';
          try { payload = JSON.parse(dt.getData(CUSTOM_TYPE) || '{}').text || ''; } catch { /* noop */ }
          info.insertMethod = insertAtCaret(input, payload || dt.getData('text/plain'));
        }
        setTimeout(() => {
          const after = valueOf(input);
          info.valueChanged = after !== before;
          info.markerInInput = after.includes('M0');
          info.stillThereAfter800ms = null;
          setTimeout(() => {
            info.stillThereAfter800ms = valueOf(input).includes('M0');
            R.drop = R.drop || {};
            R.drop[mode] = info;
            persist();
            log(`드롭 결과(${mode})`, info, '— 확인 후 입력창의 테스트 문장을 지울 것');
          }, 500);
        }, 300);
      }),
    ];
    dropCleanup = () => { offs.forEach((f) => f()); dropCleanup = null; };
    cleanups.push(() => dropCleanup && dropCleanup());
    log(`드롭 테스트(${mode}) 준비. 바깥 페이지 왼쪽 아래 보라색 상자를 입력창에 끌어다 놓을 것. (바깥 컨텍스트에서 m0-top.js 를 먼저 실행해야 상자가 보인다)`);
  };

  // ---------- 6. 입력창 삽입 (FR-06 대체 버튼 준비) ----------
  const insertTest = async (text = '(M0 입력 테스트) ') => {
    const input = findInput();
    if (!input) { warn('입력창 없음'); return; }
    const btn = findSendButton(input);
    const before = valueOf(input);
    const btnBefore = btn ? btn.disabled || btn.getAttribute('aria-disabled') === 'true' : null;
    input.focus();
    const method = insertAtCaret(input, text);
    const insertedNow = valueOf(input).includes(text.trim());
    await sleep(800);
    const after = valueOf(input);
    R.insert = {
      method,
      inputTag: input.tagName.toLowerCase(),
      reactKeys: reactKeys(input),
      inserted: insertedNow,
      keptAfter800ms: after.includes(text.trim()),
      lengthDelta: after.length - before.length,
      sendButtonDisabledBefore: btnBefore,
      sendButtonDisabledAfter: btn ? btn.disabled || btn.getAttribute('aria-disabled') === 'true' : null,
    };
    persist();
    log('삽입 결과', R.insert, '— 화면에 글자가 보이는지, 전송 버튼이 활성화됐는지 눈으로 확인하고 지울 것(보내지 말 것)');
    return R.insert;
  };

  // ---------- 7. 바깥 페이지와 postMessage 왕복 ----------
  const onMessage = (e) => {
    if (!e.data || e.data.__m0 !== 'ping') return;
    R.postMessage = { pingFrom: e.origin, at: new Date().toISOString() };
    persist();
    log('바깥 페이지 ping 수신', e.origin);
    e.source.postMessage({ __m0: 'pong', origin: location.origin }, e.origin);
  };
  window.addEventListener('message', onMessage);
  cleanups.push(() => window.removeEventListener('message', onMessage));

  // ---------- 실행 ----------
  inspect();
  compareKeys();
  persist();

  window.__m0 = {
    results: R,
    inspect,
    scrollTest,
    watchNext,
    stopWatch: () => stopWatch && stopWatch(),
    dropTest,
    insertTest,
    resetSnapshot: () => { sessionStorage.removeItem(SNAP_KEY); sessionStorage.removeItem(RESULT_KEY); log('스냅샷·결과 초기화'); },
    json: () => JSON.stringify(R, null, 2),
    cleanup: () => { cleanups.splice(0).forEach((f) => f()); },
  };
  log('준비 완료. 다음: await __m0.scrollTest()  /  결과 복사: copy(__m0.json())');
})();
