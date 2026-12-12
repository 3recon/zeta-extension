// FR-04 수동 추가: 채팅 메시지에서 글을 고르면 그 옆에 '기억하기' 버튼을 띄운다.
// 제타(React) 채팅 DOM에는 아무것도 끼우지 않는다. 버튼은 문서 최상위(documentElement)에 붙인 Shadow DOM 안에 그린다.
ZST.selectAdd = (() => {
  const S = ZST.SEL.frame;
  const MIN_LEN = 2;
  const MAX_LEN = 300;
  const BTN_H = 30;
  let host, btn, current = null, onAdd = () => {}, timer = null;

  const build = () => {
    host = document.createElement('div');
    host.id = 'zst-select';
    host.style.cssText = 'all: initial; position: fixed; top: 0; left: 0; width: 0; height: 0; z-index: 2147483000;';
    const root = host.attachShadow({ mode: 'open' });
    root.innerHTML = `
      <style>
        :host { all: initial; }
        button {
          all: unset; position: fixed; display: none; cursor: pointer; box-sizing: border-box;
          height: ${BTN_H}px; padding: 0 12px; border-radius: 9999px; align-items: center; gap: 6px;
          background: #6728ff; color: #fff; white-space: nowrap;
          font: 600 12px/1 "Pretendard Variable", Pretendard, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
          box-shadow: 0 6px 20px rgba(0, 0, 0, .45);
        }
        button.on { display: inline-flex; }
        button:hover { filter: brightness(1.12); }
      </style>
      <button type="button" data-role="remember" aria-label="고른 글 기억하기">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 5v14M5 12h14"/></svg>기억하기
      </button>`;
    btn = root.querySelector('button');
    btn.addEventListener('mousedown', (e) => e.preventDefault()); // 고른 글이 풀리지 않게
    btn.addEventListener('click', add);
    document.documentElement.appendChild(host);
  };

  const messageOf = (node) => {
    const el = node && (node.nodeType === 1 ? node : node.parentElement);
    const msg = el && el.closest(S.message);
    return msg && !S.ignoreKey.test(msg.getAttribute('data-key')) ? msg : null;
  };

  const hide = () => {
    current = null;
    if (btn) btn.classList.remove('on');
  };

  const check = () => {
    timer = null;
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || !sel.rangeCount) return hide();
    const text = ZST.norm(sel.toString());
    if (text.length < MIN_LEN || text.length > MAX_LEN) return hide();
    const range = sel.getRangeAt(0);
    const el = messageOf(range.startContainer);
    if (!el || el !== messageOf(range.endContainer) || ZST.msgs.roleOf(el) === 'other') return hide();
    if (!host || !document.documentElement.contains(host)) build();
    const r = range.getBoundingClientRect();
    btn.classList.add('on');
    const w = btn.offsetWidth || 90;
    const top = r.top - BTN_H - 8 >= 4 ? r.top - BTN_H - 8 : r.bottom + 8;
    const left = Math.min(Math.max(4, r.left + r.width / 2 - w / 2), window.innerWidth - w - 4);
    btn.style.top = `${Math.round(top)}px`;
    btn.style.left = `${Math.round(left)}px`;
    current = { text, el };
  };

  const schedule = () => { clearTimeout(timer); timer = setTimeout(check, 0); };

  function add() {
    if (!current) return;
    const { text, el } = current;
    const m = ZST.msgs.parse(el);
    onAdd({
      selection: text,
      message: { id: m.id, hash: m.hash, role: m.role, text: m.text, segments: m.role === 'ai' ? ZST.msgs.segmentsOf(el) : [] },
    });
    const sel = window.getSelection();
    if (sel) sel.removeAllRanges();
    hide();
  }

  const start = (fn) => {
    onAdd = fn;
    document.addEventListener('mouseup', schedule);
    document.addEventListener('keyup', (e) => { if (e.shiftKey || e.key === 'Shift') schedule(); });
    document.addEventListener('selectionchange', () => {
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed) hide();
    });
    document.addEventListener('scroll', hide, true); // 채팅 목록을 굴리면 버튼 위치가 어긋나므로 숨긴다
  };

  return { start, _check: check };
})();
