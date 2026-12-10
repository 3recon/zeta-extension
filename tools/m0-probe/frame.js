// 채팅 iframe(frame.pingpong.ai/v2/index.html) 격리 월드: 점검 명령을 실행한다.
// 결과에는 대화 원문을 넣지 않는다(구조·길이·해시만).
(() => {
  if (window === window.top) return;
  if (location.pathname !== '/v2/index.html') return; // warm.html 등은 제외
  const ancestors = [...(location.ancestorOrigins || [])].concat(document.referrer ? [new URL(document.referrer).origin] : []);
  if (!ancestors.some((o) => /(^|\.)zeta-ai\.io$/.test(new URL(o).hostname))) return;

  const SEL = {
    message: '[data-key]',
    indexed: '[data-index]',
    loading: '[class*="message-loading"]',
    loadingLoose: '[class*="loading" i], [aria-busy="true"]',
    input: 'textarea, [contenteditable="true"], [contenteditable=""]',
  };
  const CUSTOM_TYPE = 'application/x-zeta-node';
  const SNAP_KEY = 'm0snap';
  const state = { drop: {}, watch: null, loadedAt: new Date().toISOString() };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  // ---------- 유틸 ----------
  const fnv = (s) => {
    let h = 0x811c9dc5;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
    return (h >>> 0).toString(16).padStart(8, '0');
  };
  const textOf = (el) => (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim();
  const pattern = (s) => String(s)
    .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, '<uuid>')
    .replace(/[0-9a-f]{16,}/gi, '<hex>')
    .replace(/\d+/g, 'N');
  const attrValues = (el) => {
    const o = {};
    for (const a of el.attributes) {
      if (a.name === 'class' || a.name === 'style') continue;
      o[a.name] = a.value.length > 80 ? a.value.slice(0, 80) + '…' : a.value;
    }
    return o;
  };
  const describe = (el) => el && el.nodeType === 1 ? {
    tag: el.tagName.toLowerCase(),
    classes: [...el.classList].slice(0, 10),
    attrs: attrValues(el),
  } : null;
  const cssPath = (el) => {
    const parts = [];
    let e = el;
    while (e && e.nodeType === 1 && parts.length < 7) {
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
  const range = (ms) => {
    const ix = ms.map(idxOf).filter((n) => n != null);
    return { domCount: ms.length, minIndex: ix.length ? Math.min(...ix) : null, maxIndex: ix.length ? Math.max(...ix) : null };
  };
  const latest = () => {
    const ms = messages().filter((m) => idxOf(m) != null);
    if (!ms.length) return messages().pop() || null;
    return ms.reduce((a, b) => (idxOf(b) > idxOf(a) ? b : a));
  };
  const findInput = () => {
    const all = [...document.querySelectorAll(SEL.input)].filter((e) => e.getClientRects().length);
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
  const btnDisabled = (b) => (b ? b.disabled || b.getAttribute('aria-disabled') === 'true' : null);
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

  // ---------- 명령 ----------
  const ping = () => ({
    path: location.pathname,
    loadedAt: state.loadedAt,
    readyState: document.readyState,
    bodyLen: document.body ? document.body.innerHTML.length : 0,
    dataKeyCount: document.querySelectorAll(SEL.message).length,
    ancestors,
  });

  const inspect = () => {
    const ms = messages();
    const keyPatterns = {};
    ms.forEach((m) => { const p = pattern(keyOf(m)); keyPatterns[p] = (keyPatterns[p] || 0) + 1; });
    const input = findInput();
    const sc = findScroller();
    return {
      messageCount: ms.length,
      indexedCount: document.querySelectorAll(SEL.indexed).length,
      keyAndIndexSameElement: `${ms.filter((m) => m.hasAttribute('data-index')).length}/${ms.length}`,
      ...range(ms),
      keyPatterns,
      sampleKeys: ms.slice(0, 3).concat(ms.slice(-3)).map(keyOf),
      firstMessage: describe(ms[0]),
      lastMessage: describe(ms[ms.length - 1]),
      messagePath: ms[0] ? cssPath(ms[0]) : null,
      lastTextLengths: ms.slice(-5).map((m) => textOf(m).length),
      loading: {
        strictPresent: !!document.querySelector(SEL.loading),
        looseCandidates: [...document.querySelectorAll(SEL.loadingLoose)].slice(0, 6).map(describe),
      },
      scroller: {
        path: cssPath(sc), describe: describe(sc), flexDirection: getComputedStyle(sc).flexDirection,
        scrollTop: Math.round(sc.scrollTop), scrollHeight: sc.scrollHeight, clientHeight: sc.clientHeight,
      },
      input: input ? {
        ...describe(input), path: cssPath(input), maxLength: input.maxLength > 0 ? input.maxLength : null,
        reactKeys: reactKeys(input), valueLen: valueOf(input).length, sendButton: describe(findSendButton(input)),
      } : null,
    };
  };

  // 임의 셀렉터 조사 (원문 대신 길이만)
  const query = ({ selector, limit = 10 }) => {
    const all = [...document.querySelectorAll(selector)];
    return {
      count: all.length,
      items: all.slice(0, limit).map((el) => {
        const r = el.getBoundingClientRect();
        return { ...describe(el), textLen: textOf(el).length, children: el.children.length, rect: [r.left, r.top, r.width, r.height].map(Math.round), path: cssPath(el) };
      }),
    };
  };

  // 텍스트 없이 태그·클래스·속성만 있는 트리
  const skeleton = ({ selector = 'body', depth = 6, maxChildren = 6, maxLines = 250 }) => {
    const root = document.querySelector(selector);
    if (!root) return { error: 'not found' };
    const lines = [];
    const label = (el) => {
      let s = el.tagName.toLowerCase();
      if (el.id) s += `#${el.id}`;
      const c = [...el.classList].slice(0, 3);
      if (c.length) s += '.' + c.join('.');
      for (const a of el.attributes) {
        if (/^(data-|role|aria-|type|contenteditable|placeholder)/.test(a.name)) s += `[${a.name}=${a.value.slice(0, 30)}]`;
      }
      const t = [...el.childNodes].filter((n) => n.nodeType === 3 && n.textContent.trim()).reduce((n, x) => n + x.textContent.trim().length, 0);
      if (t) s += ` (text ${t})`;
      return s;
    };
    const walk = (el, d) => {
      if (lines.length >= maxLines) return;
      lines.push('  '.repeat(d) + label(el) + (el.children.length ? ` {${el.children.length}}` : ''));
      if (d >= depth) return;
      const kids = [...el.children];
      kids.slice(0, maxChildren).forEach((k) => walk(k, d + 1));
      if (kids.length > maxChildren) lines.push('  '.repeat(d + 1) + `… +${kids.length - maxChildren}`);
    };
    walk(root, 0);
    return lines.join('\n');
  };

  const snapshotItems = () => messages().map((m) => ({ key: keyOf(m), index: idxOf(m), hash: fnv(textOf(m).slice(0, 300)), len: textOf(m).length }));
  const snapshotSave = async () => {
    const snap = { at: new Date().toISOString(), items: snapshotItems() };
    await chrome.storage.local.set({ [SNAP_KEY]: snap });
    return { saved: snap.items.length, at: snap.at };
  };
  const snapshotCompare = async () => {
    const prev = (await chrome.storage.local.get(SNAP_KEY))[SNAP_KEY];
    if (!prev) return { error: '저장된 스냅샷 없음' };
    const cur = snapshotItems();
    const byHash = new Map();
    prev.items.forEach((it) => { if (!byHash.has(it.hash)) byHash.set(it.hash, it); });
    let matched = 0, sameKey = 0, sameIndex = 0;
    const changed = [];
    cur.forEach((it) => {
      const p = byHash.get(it.hash);
      if (!p || it.len < 5) return;
      matched++;
      if (p.key === it.key) sameKey++; else if (changed.length < 8) changed.push({ before: p.key, after: it.key, indexBefore: p.index, indexAfter: it.index });
      if (p.index === it.index) sameIndex++;
    });
    return { snapshotAt: prev.at, prevCount: prev.items.length, curCount: cur.length, matched, sameKey, sameIndex, changed };
  };

  const scrollTest = async ({ steps = 20, waitMs = 900 }) => {
    const sc = findScroller();
    const reverse = /column-reverse/.test(getComputedStyle(sc).flexDirection);
    const seen = new Map();
    const take = () => {
      const ms = messages();
      ms.forEach((m) => seen.set(keyOf(m), idxOf(m)));
      return { ...range(ms), keys: new Set(ms.map(keyOf)), scrollTop: Math.round(sc.scrollTop), scrollHeight: sc.scrollHeight };
    };
    const strip = ({ keys, ...rest }) => rest;
    const first = take();
    const trace = [{ step: 0, ...strip(first) }];
    let still = 0;
    for (let i = 1; i <= steps && still < 3; i++) {
      const before = sc.scrollTop, beforeSeen = seen.size;
      sc.scrollBy({ top: -sc.clientHeight * 0.9 });
      await sleep(waitMs);
      const s = take();
      trace.push({ step: i, ...strip(s), seen: seen.size });
      still = Math.abs(sc.scrollTop - before) < 2 && seen.size === beforeSeen ? still + 1 : 0;
    }
    const top = take();
    const gone = [...first.keys].filter((k) => !top.keys.has(k)).length;
    const idx = [...seen.values()].filter((n) => n != null);
    for (let i = 0; i < 3; i++) { sc.scrollTop = reverse ? 0 : sc.scrollHeight; await sleep(waitMs); }
    const back = take();
    return {
      scrollerPath: cssPath(sc), reverse, reachedTop: still >= 3,
      initial: strip(first), atTop: strip(top), afterReturn: strip(back),
      totalKeysSeen: seen.size, minIndexSeen: idx.length ? Math.min(...idx) : null,
      initialRemovedAtTop: `${gone}/${first.keys.size}`, trace,
    };
  };

  const scrollToBottom = async () => {
    const sc = findScroller();
    const reverse = /column-reverse/.test(getComputedStyle(sc).flexDirection);
    for (let i = 0; i < 3; i++) { sc.scrollTop = reverse ? 0 : sc.scrollHeight; await sleep(400); }
    return range(messages());
  };

  const watchStart = () => {
    if (state.watch) state.watch.stop();
    const t0 = performance.now();
    const events = [];
    const ev = (type, extra = {}) => { if (events.length < 80) events.push({ t: Math.round(performance.now() - t0), type, ...extra }); };
    const info = () => { const m = latest(); return m ? { key: keyOf(m), index: idxOf(m), len: textOf(m).length } : null; };
    let loadingOn = !!document.querySelector(SEL.loading);
    let present = new Set(messages().map(keyOf));
    let lastLen = info()?.len ?? 0;
    const mo = new MutationObserver((muts) => {
      for (const m of muts) {
        if (m.type === 'attributes' && m.attributeName === 'data-key' && m.oldValue !== m.target.getAttribute('data-key')) {
          ev('key-changed-in-place', { from: m.oldValue, to: m.target.getAttribute('data-key') });
        }
      }
      const on = !!document.querySelector(SEL.loading);
      if (on !== loadingOn) {
        loadingOn = on;
        ev(on ? 'loading-appeared' : 'loading-gone', { loadingEl: on ? describe(document.querySelector(SEL.loading)) : undefined, latest: info() });
        if (!on) setTimeout(() => ev('2s-after-loading-gone', { latest: info() }), 2000);
      }
      const now = new Set(messages().map(keyOf));
      now.forEach((k) => {
        if (!present.has(k)) {
          const el = messages().find((x) => keyOf(x) === k);
          ev('message-added', { key: k, keyPattern: pattern(k), index: el && idxOf(el), len: el && textOf(el).length, el: describe(el) });
        }
      });
      present.forEach((k) => { if (!now.has(k)) ev('message-removed', { key: k }); });
      present = now;
      const l = info()?.len ?? 0;
      if (l !== lastLen && events.filter((e) => e.type === 'text-grew').length < 10) ev('text-grew', { len: l, loadingOn });
      lastLen = l;
    });
    mo.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeOldValue: true, attributeFilter: ['data-key', 'class', 'aria-busy'] });
    state.watch = { events, stop: () => { mo.disconnect(); state.watch.stopped = true; } };
    return { watching: true, loadingNow: loadingOn, latest: info() };
  };
  const watchGet = () => (state.watch ? { stopped: !!state.watch.stopped, events: state.watch.events } : { error: 'watch 없음' });
  const watchStop = () => { if (state.watch) state.watch.stop(); return watchGet(); };

  let dropOffs = [];
  const dropListen = ({ mode = 'native' }) => {
    dropOffs.forEach((f) => f());
    const input = findInput();
    if (!input) return { error: '입력창 없음' };
    const rec = { mode, events: [] };
    state.drop[mode] = rec;
    const on = (type, h) => { document.addEventListener(type, h, true); return () => document.removeEventListener(type, h, true); };
    let sawOver = false;
    dropOffs = [
      on('dragenter', (e) => { if (rec.events.length < 3) rec.events.push({ type: 'dragenter', types: [...(e.dataTransfer?.types || [])], onInput: input.contains(e.target) }); }),
      on('dragover', (e) => {
        if (!sawOver) { sawOver = true; rec.events.push({ type: 'dragover' }); }
        if (mode === 'manual' && input.contains(e.target)) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; }
      }),
      on('drop', (e) => {
        const dt = e.dataTransfer;
        const before = valueOf(input);
        const plain = dt?.getData('text/plain') || '';
        const custom = dt?.getData(CUSTOM_TYPE) || '';
        const d = {
          type: 'drop', target: describe(e.target), onInput: input.contains(e.target), types: [...(dt?.types || [])],
          textPlainLen: plain.length, customTypeLen: custom.length, caretBefore: input.selectionStart ?? null,
        };
        if (mode === 'manual' && d.onInput) {
          e.preventDefault();
          let payload = '';
          try { payload = JSON.parse(custom || '{}').text || ''; } catch { /* noop */ }
          d.insertMethod = insertAtCaret(input, payload || plain);
        }
        rec.events.push(d);
        setTimeout(() => { d.valueChanged = valueOf(input) !== before; d.lenAfter300 = valueOf(input).length; }, 300);
        setTimeout(() => { d.lenAfter1000 = valueOf(input).length; d.sendDisabledAfter = btnDisabled(findSendButton(input)); }, 1000);
      }),
    ];
    return { listening: mode };
  };
  const dropResult = () => state.drop;

  const insertTest = async ({ text = '(M0 입력 테스트) ' }) => {
    const input = findInput();
    if (!input) return { error: '입력창 없음' };
    const btn = findSendButton(input);
    const before = valueOf(input);
    const disabledBefore = btnDisabled(btn);
    input.focus();
    const method = insertAtCaret(input, text);
    const insertedNow = valueOf(input).includes(text.trim());
    await sleep(800);
    return {
      method, inputTag: input.tagName.toLowerCase(), reactKeys: reactKeys(input), insertedNow,
      keptAfter800ms: valueOf(input).includes(text.trim()), lengthDelta: valueOf(input).length - before.length,
      sendDisabledBefore: disabledBefore, sendDisabledAfter: btnDisabled(btn),
    };
  };

  const clearInput = async () => {
    const input = findInput();
    if (!input) return { error: '입력창 없음' };
    if (input.tagName === 'TEXTAREA' || input.tagName === 'INPUT') setNativeValue(input, '');
    else { input.focus(); document.execCommand('selectAll'); document.execCommand('delete'); }
    await sleep(300);
    return { valueLen: valueOf(input).length, sendDisabled: btnDisabled(findSendButton(input)) };
  };

  const commands = {
    ping, inspect, query, skeleton, snapshotSave, snapshotCompare, scrollTest, scrollToBottom,
    watchStart, watchGet, watchStop, dropListen, dropResult, insertTest, clearInput,
  };

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (!msg || msg.kind !== 'cmd') return false;
    const fn = commands[msg.cmd];
    if (!fn) { sendResponse({ error: `알 수 없는 명령: ${msg.cmd}`, commands: Object.keys(commands) }); return false; }
    Promise.resolve()
      .then(() => fn(msg.args || {}))
      .then((r) => sendResponse({ ok: true, result: r }), (e) => sendResponse({ error: String((e && e.stack) || e) }));
    return true;
  });

  chrome.runtime.sendMessage({ kind: 'frame-ready' }).catch(() => {});
})();
