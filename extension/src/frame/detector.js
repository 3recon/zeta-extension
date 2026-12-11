// FR-01: AI 답변 생성 완료 감지.
// 완료 = 그 답변에 동작 버튼(다시 생성·수정)이 붙고 전송 버튼이 다시 켜진 상태가 CONFIRM_MS 동안 유지됨.
// 페이지를 열 때 있던 답변이나 위로 스크롤해 불러온 예전 답변은 처음부터 완료 상태라 알리지 않는다.
// 알리는 대상은 (1) 생성 중인 모습을 본 답변 (2) 이번 세션의 임시 키(local-reply-*) 답변 (3) 다시 생성돼 본문이 바뀐 답변.
ZST.detector = (() => {
  const S = ZST.SEL.frame;
  const SCAN_DEBOUNCE_MS = 150;
  const CONFIRM_MS = 300;

  const known = new Map(); // key → 마지막으로 본 해시
  const pending = new Set(); // 생성 중인 모습을 본 키
  const reported = new Map(); // key → 알린 해시
  let busySeen = false; // 마지막 알림 뒤 전송 버튼이 꺼진 적이 있는지
  let mo = null, scanTimer = null;
  const confirmTimers = new Map();
  let handler = () => {};

  const isCandidate = (m) => {
    if (!m.done || !m.text) return false;
    if (reported.get(m.key) === m.hash) return false;
    if (pending.has(m.key)) return true;
    if (S.localKey.test(m.key) && !reported.has(m.key)) return true;
    const prev = known.get(m.key);
    return prev !== undefined && prev !== m.hash && (reported.has(m.key) || busySeen); // 다시 생성
  };

  const confirm = (key, hash) => {
    confirmTimers.delete(key);
    const el = document.querySelector(`${S.message}[data-key="${CSS.escape(key)}"]`);
    if (!el || ZST.msgs.sendBusy()) return;
    const m = ZST.msgs.parse(el);
    if (m.role !== 'ai' || !m.done || m.hash !== hash) return; // 아직 바뀌는 중이면 다음 스캔에서 다시
    const prevHash = reported.get(key);
    const user = ZST.msgs.userBefore(el);
    reported.set(key, m.hash);
    known.set(key, m.hash);
    pending.delete(key);
    busySeen = false;
    const strip = (x) => x && { id: x.id, key: x.key, role: x.role, hash: x.hash, text: x.text };
    handler({ ai: { ...strip(m), segments: ZST.msgs.segmentsOf(el) }, user: strip(user), regenerated: prevHash !== undefined, prevHash: prevHash || null });
  };

  const scan = () => {
    scanTimer = null;
    const busy = ZST.msgs.sendBusy();
    if (busy) busySeen = true;
    for (const el of ZST.msgs.all()) {
      if (ZST.msgs.roleOf(el) !== 'ai') continue;
      const m = ZST.msgs.parse(el);
      if (!m.done) { pending.add(m.key); known.set(m.key, m.hash); continue; }
      if (!busy && isCandidate(m)) {
        clearTimeout(confirmTimers.get(m.key));
        confirmTimers.set(m.key, setTimeout(() => confirm(m.key, m.hash), CONFIRM_MS));
      } else if (!known.has(m.key)) {
        known.set(m.key, m.hash); // 처음 본 완료 답변(기존·예전 답변)은 기준값으로만 기록
      }
    }
  };

  const schedule = () => { if (!scanTimer) scanTimer = setTimeout(scan, SCAN_DEBOUNCE_MS); };

  const start = (onDone) => {
    handler = onDone;
    if (mo) return;
    mo = new MutationObserver(schedule);
    mo.observe(document.documentElement, {
      childList: true, subtree: true, characterData: true,
      attributes: true, attributeFilter: ['disabled', 'aria-disabled', 'class', 'data-key'],
    });
    scan();
  };

  return { start, _state: () => ({ known: known.size, pending: [...pending], reported: reported.size }) };
})();
