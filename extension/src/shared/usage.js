// FR-19 사용 기록: 기능이 실제로 어떻게 쓰이는지 기기 안(chrome.storage.local)에만 센다.
// 대화 원문·기억 이름은 담지 않고 숫자만 센다. 외부로 보내지 않는다. 옵션 화면에서 요약을 보고 JSON으로 내보낸다.
ZST.usage = (() => {
  const KEY = 'zst:usage';
  const MAX_DAYS = 60;
  // 이름 → 화면 이름 (옵션 화면 요약 순서)
  const LABELS = Object.freeze({
    auto_recorded: '자동 기록',
    queued: '대기열에 둠',
    queue_promoted: '다시 등장으로 기록',
    queue_dropped: '대기열에서 버림',
    auto_deleted: '자동 기록 지움',
    manual_added: '직접 기억하기',
    manual_deleted: '직접 기억 지움',
    recall_mix: '채팅에 넣기 · 혼합',
    recall_summary: '채팅에 넣기 · 요약',
    recall_quote: '채팅에 넣기 · 원문',
    quest_offered: '퀘스트 발행',
    quest_accepted: '퀘스트 수락',
    quest_later: '퀘스트 나중에',
    quest_declined: '퀘스트 거절',
    quest_abandoned: '퀘스트 포기',
    quest_cleared: '퀘스트 클리어',
    quest_reopened: '클리어 되돌리기',
    source_found: '원문 이동 · 찾음',
    source_popup: '원문 이동 · 저장된 원문',
  });

  let chain = Promise.resolve();
  const day = () => new Date().toISOString().slice(0, 10);

  const read = async () => {
    const v = await chrome.storage.local.get(KEY);
    return v[KEY] || { v: 1, since: new Date().toISOString(), counts: {}, daily: {} };
  };

  // 같은 문맥에서는 차례로 쓴다(바깥 페이지·옵션 화면은 서로 다른 시간에 쓴다)
  function bump(name, n = 1) {
    if (!LABELS[name] || !n) return chain;
    chain = chain.then(async () => {
      const u = await read();
      u.counts[name] = (u.counts[name] || 0) + n;
      const d = day();
      u.daily[d] = u.daily[d] || {};
      u.daily[d][name] = (u.daily[d][name] || 0) + n;
      const days = Object.keys(u.daily).sort();
      days.slice(0, Math.max(0, days.length - MAX_DAYS)).forEach((k) => delete u.daily[k]);
      u.updatedAt = new Date().toISOString();
      await chrome.storage.local.set({ [KEY]: u });
    }).catch(() => {});
    return chain;
  }

  // 옵션 화면 요약
  function summary(u) {
    const c = u.counts || {};
    const g = (k) => c[k] || 0;
    // 기록 유지율 = 1 − 지움 ÷ 자동 기록(다시 등장 포함). 자동 기록이 얼마나 맞았는지 본다(FR-19, v4).
    const made = g('auto_recorded') + g('queue_promoted');
    const rate = made ? Math.max(0, Math.round((1 - g('auto_deleted') / made) * 100)) : null;
    return {
      since: u.since,
      rate,
      rows: Object.keys(LABELS).map((k) => ({ key: k, label: LABELS[k], n: g(k) })),
      recall: g('recall_mix') + g('recall_summary') + g('recall_quote'),
    };
  }

  const reset = () => chrome.storage.local.remove(KEY);

  return { KEY, LABELS, bump, read, summary, reset };
})();
