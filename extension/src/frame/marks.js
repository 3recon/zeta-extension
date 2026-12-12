// FR-24 채팅 속 밑줄과 사연 + FR-06 회상 넣기(입력창).
// - 밑줄: AI 메시지 글에서 확정 기억의 이름·별칭을 찾아 CSS Custom Highlight API로 칠한다. 제타(React) DOM은 바꾸지 않는다.
//   지원하지 않는 브라우저면 밑줄 없이 패널만 쓴다.
// - 사연: 밑줄 위에 커서가 오면 문서 최상위에 붙인 Shadow DOM 툴팁을 띄운다. 모델은 부르지 않는다.
// - 회상 넣기: 입력창(React) 값은 네이티브 setter로 바꾸고 input 이벤트를 보낸다. 마지막 커서 위치에 넣는다.
ZST.marks = (() => {
  const S = ZST.SEL.frame;
  const HL = 'zst-mem';
  const HL_HOT = 'zst-mem-hot';
  const RECALC_MS = 150;
  const HIDE_MS = 220;
  const PARTICLE = /^(?:을|를|이|가|은|는|의|에|에서|에게|께|께서|도|와|과|로|으로|만|까지|부터|처럼|이다|였|이었|이라|라|이나|나|랑|이랑|하고|이며|며)(?![가-힣])/;
  const supported = typeof Highlight === 'function' && typeof CSS !== 'undefined' && !!CSS.highlights;

  let nodes = []; // 바깥에서 받은 확정 기억 (MEMORY_SYNC)
  let byId = new Map();
  let matcher = null; // { re, idOf }
  let entries = []; // { range, id }
  let mo = null, recalcTimer = null, hideTimer = null, raf = 0;
  let tipHost = null, tip = null, hotId = null, hotRange = null;
  let lastCaret = null;
  const hooks = { onHover: () => {}, onRecall: () => {}, onSource: null };
  const stats = { marks: 0, lastMs: 0, maxMs: 0 };

  // ── 밑줄 ──────────────────────────────────────────────
  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  const buildMatcher = () => {
    const terms = [];
    const idOf = new Map();
    nodes.forEach((n) => [n.name, ...(n.aliases || [])].forEach((t) => {
      const term = ZST.norm(t);
      if (term.length < 2 || idOf.has(term)) return;
      idOf.set(term, n.id);
      terms.push(term);
    }));
    if (!terms.length) return null;
    terms.sort((a, b) => b.length - a.length); // 긴 이름 먼저('외상 장부' > '장부')
    return { re: new RegExp(terms.map(esc).join('|'), 'g'), idOf };
  };

  // 앞은 한글이 아니고, 뒤는 끝·한글 아님·조사여야 한다('장부를' O, '장부상' X)
  const boundaryOk = (text, i, len) => {
    if (i > 0 && /[가-힣]/.test(text[i - 1])) return false;
    const rest = text.slice(i + len);
    return !rest || !/^[가-힣]/.test(rest) || PARTICLE.test(rest);
  };

  const aiTextRoots = () => ZST.msgs.all()
    .filter((el) => ZST.msgs.roleOf(el) === 'ai')
    .map((el) => el.querySelector(S.aiText))
    .filter(Boolean);

  function recalc() {
    recalcTimer = null;
    if (!supported) return;
    const t0 = performance.now();
    entries = [];
    const roots = matcher ? aiTextRoots() : [];
    if (matcher) {
      for (const root of roots) {
        const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
        for (let tn = walker.nextNode(); tn; tn = walker.nextNode()) {
          const text = tn.data;
          if (!text || text.length < 2) continue;
          matcher.re.lastIndex = 0;
          let m;
          while ((m = matcher.re.exec(text))) {
            if (!boundaryOk(text, m.index, m[0].length)) continue;
            const range = new Range();
            range.setStart(tn, m.index);
            range.setEnd(tn, m.index + m[0].length);
            entries.push({ range, id: matcher.idOf.get(m[0]) });
          }
        }
      }
    }
    CSS.highlights.set(HL, new Highlight(...entries.map((e) => e.range)));
    if (hotRange && !entries.some((e) => e.range === hotRange)) hide(true);
    const ms = performance.now() - t0;
    stats.marks = entries.length;
    stats.lastMs = ms;
    stats.maxMs = Math.max(stats.maxMs, ms);
    const d = document.documentElement.dataset; // 자동화 검증용(성능: 메시지당 10ms)
    d.zstMarkMs = ms.toFixed(3);
    d.zstMarks = String(entries.length);
    d.zstMarkMsgs = String(roots.length);
  }

  const schedule = () => { if (!recalcTimer) recalcTimer = setTimeout(recalc, RECALC_MS); };

  const installStyle = () => {
    const css = `
      ::highlight(${HL}) {
        text-decoration-line: underline; text-decoration-style: dotted;
        text-decoration-color: rgba(167, 153, 255, .95); text-decoration-thickness: 2px; text-underline-offset: 3px;
        background-color: rgba(124, 103, 255, .07);
      }
      ::highlight(${HL_HOT}) { background-color: rgba(124, 103, 255, .3); }`;
    try {
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(css);
      document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
    } catch {
      const st = document.createElement('style');
      st.textContent = css;
      (document.head || document.documentElement).appendChild(st);
    }
  };

  // ── 툴팁 ──────────────────────────────────────────────
  const EMO = {
    joy: ['기쁨', '#f5c84c'], trust: ['신뢰', '#8fd16a'], fear: ['두려움', '#3fbf8f'], surprise: ['놀람', '#46b3e6'],
    sadness: ['슬픔', '#6b8cff'], disgust: ['혐오', '#b77ee0'], anger: ['분노', '#f05f5f'], anticipation: ['기대', '#f59a4c'],
  };
  const KIND = { event: '사건', item: '물품' };

  const buildTip = () => {
    tipHost = document.createElement('div');
    tipHost.id = 'zst-tip';
    tipHost.style.cssText = 'all: initial; position: fixed; top: 0; left: 0; width: 0; height: 0; z-index: 2147483001;';
    const root = tipHost.attachShadow({ mode: 'open' });
    root.innerHTML = `
      <style>
        :host { all: initial; }
        * { box-sizing: border-box; }
        .tip {
          position: fixed; display: none; width: 260px; max-width: calc(100vw - 16px); padding: 12px;
          background: #212122; color: #fff; border: 1px solid rgba(124, 103, 255, .35); border-radius: 12px;
          box-shadow: 0 10px 30px rgba(0, 0, 0, .5);
          font: 400 13px/1.5 "Pretendard Variable", Pretendard, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; letter-spacing: -0.01em;
          cursor: grab;
        }
        .tip.on { display: block; }
        .top { display: flex; align-items: center; gap: 6px; }
        .kind { flex: none; height: 20px; padding: 0 8px; border-radius: 9999px; display: inline-flex; align-items: center; background: #3e3e41; color: rgba(255,255,255,.7); font-size: 10px; font-weight: 500; }
        .name { font-size: 14px; font-weight: 600; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .first { margin-top: 4px; font-size: 11px; color: #a799ff; font-weight: 600; }
        .sum { margin-top: 4px; font-size: 12px; color: rgba(255,255,255,.7); word-break: keep-all; }
        .journey { display: flex; flex-wrap: wrap; align-items: center; gap: 4px; margin-top: 8px; }
        .emo { height: 20px; padding: 0 8px; border-radius: 9999px; display: inline-flex; align-items: center; gap: 4px; font-size: 11px; font-weight: 600; color: var(--emo); background: color-mix(in srgb, var(--emo) 14%, transparent); }
        .t { font-size: 11px; color: #595b63; }
        .acts { display: flex; justify-content: flex-end; gap: 6px; margin-top: 10px; }
        button { all: unset; cursor: pointer; height: 28px; padding: 0 12px; border-radius: 9999px; display: inline-flex; align-items: center; font-family: inherit; font-size: 12px; font-weight: 600; line-height: 1; background: #3e3e41; color: #fff; }
        button.primary { background: #6728ff; }
        button:hover { filter: brightness(1.15); }
        .hint { margin-top: 6px; font-size: 10px; color: #595b63; text-align: right; }
      </style>
      <div class="tip" role="tooltip" draggable="true"></div>`;
    tip = root.querySelector('.tip');
    tip.addEventListener('mouseenter', cancelHide);
    tip.addEventListener('mouseleave', () => scheduleHide());
    tip.addEventListener('dragstart', (e) => {
      const n = byId.get(hotId);
      if (!n) return;
      e.dataTransfer.setData('text/plain', n.recall);
      e.dataTransfer.effectAllowed = 'copy';
    });
    document.documentElement.appendChild(tipHost);
  };

  const el = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  };

  function renderTip(n) {
    tip.replaceChildren();
    const top = el('div', 'top');
    top.append(el('span', 'kind', KIND[n.kind] || ''), el('span', 'name', n.name));
    const first = el('div', 'first', `첫 등장 ${n.turn}턴${n.place ? ` · ${n.place}` : ''}`);
    const journey = el('div', 'journey');
    (n.journey || []).slice(-5).forEach((j, i) => {
      if (i) journey.append(el('span', 't', '→'));
      const [ko, color] = EMO[j.emotion] || EMO.anticipation;
      const chip = el('span', 'emo', ko);
      chip.style.setProperty('--emo', color);
      journey.append(chip, el('span', 't', `${j.turn}턴`));
    });
    const acts = el('div', 'acts');
    if (hooks.onSource) {
      const src = el('button', '', '원문 보기');
      src.dataset.act = 'source';
      src.addEventListener('click', () => { hide(true); hooks.onSource(n.id); });
      acts.append(src);
    }
    const rec = el('button', 'primary', '회상 넣기');
    rec.dataset.act = 'recall';
    rec.addEventListener('click', () => {
      const r = insert(n.recall);
      hooks.onRecall(n.id, r.ok);
      hide(true);
    });
    acts.append(rec);
    tip.append(top, first, el('div', 'sum', n.summary || ''), journey, acts, el('div', 'hint', '입력창으로 끌어다 놓아도 돼요'));
  }

  function show(entry) {
    const n = byId.get(entry.id);
    if (!n) return;
    cancelHide();
    if (!tipHost || !document.documentElement.contains(tipHost)) buildTip();
    if (hotId !== entry.id || hotRange !== entry.range) {
      hotId = entry.id;
      hotRange = entry.range;
      renderTip(n);
      CSS.highlights.set(HL_HOT, new Highlight(entry.range));
      tip.classList.add('on');
      const r = entry.range.getBoundingClientRect();
      const w = tip.offsetWidth;
      const h = tip.offsetHeight;
      const below = r.bottom + 8 + h <= window.innerHeight - 4;
      tip.style.top = `${Math.round(below ? r.bottom + 8 : Math.max(4, r.top - h - 8))}px`;
      tip.style.left = `${Math.round(Math.min(Math.max(4, r.left), window.innerWidth - w - 4))}px`;
      hooks.onHover(entry.id);
    }
  }

  const cancelHide = () => { clearTimeout(hideTimer); hideTimer = null; };
  function hide(now) {
    cancelHide();
    const run = () => {
      hideTimer = null;
      hotId = null;
      hotRange = null;
      if (tip) tip.classList.remove('on');
      if (supported) CSS.highlights.delete(HL_HOT);
    };
    if (now) run(); else hideTimer = setTimeout(run, HIDE_MS);
  }
  const scheduleHide = () => { if (hotId && !hideTimer) hide(false); };

  // 커서 아래 글자가 어느 밑줄에 속하는지 (Highlight는 요소가 아니라서 직접 판정한다)
  const caretAt = (x, y) => {
    if (document.caretPositionFromPoint) {
      const p = document.caretPositionFromPoint(x, y);
      return p && { node: p.offsetNode, offset: p.offset };
    }
    const r = document.caretRangeFromPoint && document.caretRangeFromPoint(x, y);
    return r && { node: r.startContainer, offset: r.startOffset };
  };

  const hit = (x, y) => {
    if (!entries.length) return null;
    const c = caretAt(x, y);
    if (!c || c.node.nodeType !== 3) return null;
    const inside = (rg) => [...rg.getClientRects()].some((b) => x >= b.left - 1 && x <= b.right + 1 && y >= b.top - 1 && y <= b.bottom + 1);
    return entries.find((e) => e.range.startContainer === c.node && c.offset >= e.range.startOffset && c.offset <= e.range.endOffset && inside(e.range)) || null;
  };

  const onMove = (ev) => {
    if (raf) return;
    const { clientX: x, clientY: y } = ev;
    const overTip = tipHost && ev.composedPath().includes(tipHost);
    raf = requestAnimationFrame(() => {
      raf = 0;
      if (overTip) { cancelHide(); return; }
      const e = hit(x, y);
      if (e) show(e); else if (hotId) scheduleHide();
    });
  };

  // ── 회상 넣기 (FR-06) ────────────────────────────────
  const input = () => document.querySelector(S.input);
  const setNative = (ta, v) => {
    const proto = ta instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(ta, v);
    ta.dispatchEvent(new Event('input', { bubbles: true }));
  };

  // 마지막 커서 위치에 넣는다. 앞 글자가 공백이 아니면 띄어 쓴다.
  function insert(text) {
    const ta = input();
    if (!ta || !text) return { ok: false, error: 'no-input' };
    const v = ta.value;
    const focused = document.activeElement === ta;
    const start = focused ? ta.selectionStart : lastCaret ? Math.min(lastCaret.start, v.length) : v.length;
    const end = focused ? ta.selectionEnd : lastCaret ? Math.min(lastCaret.end, v.length) : v.length;
    const before = v.slice(0, start);
    const piece = before && !/\s$/.test(before) ? ` ${text}` : text;
    const next = before + piece + v.slice(end);
    setNative(ta, next.slice(0, ta.maxLength > 0 ? ta.maxLength : undefined));
    const caret = Math.min(start + piece.length, ta.value.length);
    ta.focus({ preventScroll: true });
    ta.setSelectionRange(caret, caret);
    lastCaret = { start: caret, end: caret };
    return { ok: true, length: ta.value.length };
  }

  const trackCaret = (ev) => {
    const ta = ev.target;
    if (!(ta instanceof HTMLTextAreaElement) || !ta.matches(S.input)) return;
    lastCaret = { start: ta.selectionStart, end: ta.selectionEnd };
  };

  // ── 시작·동기화 ───────────────────────────────────────
  function setNodes(list) {
    nodes = Array.isArray(list) ? list : [];
    byId = new Map(nodes.map((n) => [n.id, n]));
    matcher = buildMatcher();
    if (hotId && !byId.has(hotId)) hide(true);
    recalc();
  }

  function start(opts = {}) {
    Object.assign(hooks, opts);
    if (supported) installStyle();
    mo = new MutationObserver(schedule);
    mo.observe(document.body || document.documentElement, { childList: true, subtree: true, characterData: true });
    document.addEventListener('mousemove', onMove, { passive: true });
    // 커서가 채팅 iframe 밖(패널·바깥 페이지)으로 나가면 iframe에는 mousemove가 더 오지 않는다
    document.documentElement.addEventListener('mouseleave', () => scheduleHide());
    window.addEventListener('blur', () => scheduleHide());
    document.addEventListener('scroll', () => hide(true), true);
    ['keyup', 'click', 'select', 'input', 'focusout'].forEach((t) => document.addEventListener(t, trackCaret, true));
  }

  return { start, setNodes, insert, supported, stats, _entries: () => entries.map((e) => ({ id: e.id, text: e.range.toString() })) };
})();
