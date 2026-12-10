// 현재 채팅방 ID 감시 (FR-07 키). 제타는 SPA라 페이지가 그대로인 채 URL만 바뀐다.
ZST.room = (() => {
  const listeners = new Set();
  let current; // undefined = 아직 검사 전, null = 채팅방 아님
  let started = false;

  const parse = () => {
    const m = location.pathname.match(ZST.SEL.top.roomPath);
    return m ? m[1].toLowerCase() : null;
  };

  const check = () => {
    const id = parse();
    if (id === current) return;
    const prev = current;
    current = id;
    listeners.forEach((fn) => {
      try { fn(id, prev); } catch (e) { ZST.warn('room listener', e); }
    });
  };

  const start = () => {
    if (started) return;
    started = true;
    check();
    // Navigation API가 주 신호, 폴링은 놓친 변화 보조
    if (window.navigation) window.navigation.addEventListener('navigatesuccess', () => setTimeout(check, 0));
    window.addEventListener('popstate', check);
    setInterval(check, 500);
  };

  return {
    start,
    onChange: (fn) => listeners.add(fn),
    get id() { return current || null; },
  };
})();
