// 퀘스트 (FR-25 발행, FR-26 진행 판정, FR-27 중요 고정, FR-28 클리어). 바깥 페이지 저장소(store.js)가 쓴다.
// v4(D88): 퀘스트는 타임라인에 기록된 사건 2~3개가 이어질 때만 발행한다. 재료는 처음 나온 턴이 서로 다르고, 하나 이상은 해결되지 않아야 한다.
// 퀘스트는 채팅방 기록(room.quests)에 둔다(FR-07). 상태:
//   offered(제안) → active(진행) → cleared(클리어) → (카드를 닫으면 finished)
//   offered → later(나중에, 다시 수락 가능) | declined(거절, 같은 재료로 다시 제안 안 함)
//   active → abandoned(포기)
// 데모 모드: 미리 준비한 퀘스트(DEMO)를 재료 사건이 모두 기록되면 발행하고, 조건별 낱말로 판정한다(모델 없음).
// LLM 모드: 추출과 같은 호출에서 발행(quest_offers)과 판정(quest_progress)을 받는다(llm.js).
ZST.quests = (() => {
  const MAX_OPEN = 3; // 동시에 열린(제안 + 진행) 퀘스트
  const OFFER_GAP = 5; // 진행 중인 퀘스트 1개마다, 마지막 발행 뒤 쉬는 턴 (D95)
  const MAX_STARRED = 2;
  const MAX_CONDS = 4;
  const MIN_MATERIALS = 2;
  const MAX_MATERIALS = 3;

  // 조선시대 RPG 시연용 퀘스트. needs: 기록된 사건 이름(서로 다른 턴). cond: all(모두) + any(하나 이상) 낱말
  const DEMO = Object.freeze([
    {
      demoId: 'ledger-owner',
      title: '장부의 주인을 밝혀라',
      desc: '주모가 두려워하며 감춘 장부, 그리고 외상을 모른다고 버틴 김 진사. 장부가 정말 김 진사의 것인지 밝혀 보세요.',
      needs: ['장부 감추기', '외상 부인'],
      start: '김 진사를 불러 장부의 글씨와 그의 서찰을 나란히 대조해 보자고 청한다',
      conds: [
        { text: '사또가 장부를 다시 확인한다', all: ['사또', '장부'], any: ['확인', '들여다', '살핀', '살피', '살펴', '펼쳐', '펼친', '받아 들', '훑어'] },
        { text: '김 진사의 필체와 장부를 대조한다', all: [], any: ['필체', '글씨', '대조', '수결', '서찰'] },
        { text: '김 진사가 외상을 인정한다', all: ['김 진사'], any: ['자백', '인정', '실토', '털어놓', '이실직고', '제가 썼', '갚지 못한'] },
      ],
      resolve: { name: '김 진사의 자백', summary: '김 진사가 장부의 외상이 자기 것이라고 자백했다', place: '관아' },
    },
    {
      demoId: 'knife-owner',
      title: '은장도의 주인을 찾아라',
      desc: '저잣거리에서 사라진 여인이 떨어뜨린 은장도에는 양반가의 문양이 있었어요. 여인을 찾아 사연을 들어 보세요.',
      needs: ['사라진 여인', '은장도 소문'],
      start: '은장도를 품에 넣고 저잣거리 사람들에게 그 여인을 본 적 있는지 묻는다',
      conds: [
        { text: '여인의 행방을 수소문한다', all: ['여인'], any: ['행방', '어디', '본 적', '보았', '봤', '수소문'] },
        { text: '여인을 다시 만난다', all: ['여인'], any: ['다시 만', '마주', '찾았', '나타났', '나타나'] },
        { text: '은장도를 여인에게 돌려준다', all: ['은장도'], any: ['돌려', '건네', '되찾', '받아'] },
      ],
      resolve: { name: '은장도의 주인', summary: '사라졌던 여인에게 은장도를 돌려주었다', place: '' },
    },
  ]);

  const now = () => new Date().toISOString();
  const has = (text, w) => text.includes(w);
  const condMet = (c, text) => !!c && (c.all || []).every((w) => has(text, w)) && (!(c.any || []).length || c.any.some((w) => has(text, w)));

  const isOpen = (q) => q.status === 'offered' || q.status === 'active';
  const keyOf = (names) => names.map(ZST.memKey).sort().join('+');

  // 타임라인에 기록된 사건만 재료가 된다
  const findByName = (room, name) => {
    const k = ZST.memKey(name);
    return room.nodes.find((n) => n.kind === 'event' && n.status === 'confirmed' && [n.name, ...(n.aliases || [])].some((x) => ZST.memKey(x) === k));
  };

  // FR-25 재료 규칙(D88): 2~3개, 처음 나온 턴이 서로 다름, 하나 이상은 해결되지 않음. 지금 장면만으로 만든 퀘스트를 막는다.
  const linked = (materials) => materials.length >= MIN_MATERIALS
    && new Set(materials.map((n) => n.turn)).size === materials.length
    && materials.some((n) => n.state !== 'resolved');

  // 새 퀘스트. materials: 기록된 사건들
  function create(room, v, materials, source) {
    const names = materials.map((n) => n.name);
    return {
      id: `q-${ZST.hash(`${room.roomId}|${ZST.memKey(v.title)}`)}`,
      title: v.title,
      desc: v.desc || '',
      start: v.start || '',
      conds: v.conds.slice(0, MAX_CONDS).map((c, i) => ({ id: i, text: typeof c === 'string' ? c : c.text, done: false, manual: false, doneTurn: null })),
      materials: materials.map((n) => n.id),
      materialNames: names,
      key: keyOf(names),
      status: 'offered',
      starred: false,
      source,
      demoId: v.demoId || null,
      resolve: v.resolve || null,
      offeredTurn: room.turns,
      createdAt: now(),
    };
  }

  // 같은 재료(또는 같은 제목)로 이미 제안한 적이 있는가
  const used = (room, key, title) => room.quests.some((q) => q.key === key || ZST.memKey(q.title) === ZST.memKey(title));

  // 진행 중인 퀘스트가 있으면 마지막 발행 뒤 (진행 중 개수 × OFFER_GAP)턴은 새 퀘스트를 받지 않는다(D95).
  // 남은 턴 수를 돌려준다(0이면 발행 가능). 진행 중이 없으면 늘 0.
  function offerWait(room) {
    const active = room.quests.filter((q) => q.status === 'active').length;
    if (!active) return 0;
    const last = Math.max(0, ...room.quests.map((q) => q.offeredTurn || 0));
    return Math.max(0, last + active * OFFER_GAP - room.turns);
  }

  // 발행 1개를 받아들인다. 재료 규칙에 맞지 않거나, 열린 퀘스트가 3개이거나, 쉬는 턴이면 버린다(데모는 쉬지 않음).
  function offer(room, v, source) {
    if (!v || !v.title || !Array.isArray(v.conds) || v.conds.length < 1) return null;
    if (room.quests.filter(isOpen).length >= MAX_OPEN) return null;
    if (source !== 'demo' && offerWait(room) > 0) return null;
    const materials = [];
    (v.materials || v.needs || []).forEach((name) => {
      const n = findByName(room, name);
      if (n && !materials.includes(n)) materials.push(n);
    });
    if (materials.length > MAX_MATERIALS) materials.length = MAX_MATERIALS;
    if (!linked(materials)) return null;
    const key = keyOf(materials.map((n) => n.name));
    if (used(room, key, v.title)) return null;
    const q = create(room, v, materials, source);
    room.quests.push(q);
    return q;
  }

  // 데모: 재료 사건이 모두 기록된 준비된 퀘스트를 한 번에 1개만 발행한다
  function demoOffer(room) {
    for (const d of DEMO) {
      const ok = d.needs.every((name) => findByName(room, name));
      if (ok && !room.quests.some((q) => q.demoId === d.demoId)) {
        const q = offer(room, d, 'demo');
        if (q) return q;
      }
    }
    return null;
  }

  const allDone = (q) => q.conds.length > 0 && q.conds.every((c) => c.done);

  // 재료 사건 상태를 바꾼다. 손으로 고친 상태(edited.state)는 두고, 해결된 사건은 되돌리지 않는다.
  function setMaterialState(room, q, state) {
    q.materials.forEach((id) => {
      const n = room.nodes.find((x) => x.id === id);
      if (!n || n.kind !== 'event' || (n.edited && n.edited.state)) return;
      if (state === 'quest' && n.state === 'resolved') return;
      if (state === 'open' && n.state !== 'quest') return;
      n.state = state;
    });
  }

  function clear(room, q) {
    q.status = 'cleared';
    q.clearedTurn = room.turns;
    q.clearedAt = now();
    q.starred = false;
    setMaterialState(room, q, 'resolved');
  }

  // FR-26 판정. done: 조건 id 목록(Claude) 또는 null(데모: 낱말로 판정). 손으로 바꾼 조건은 건드리지 않는다.
  // 반환: 이번에 클리어된 퀘스트들
  function judge(room, { text, turn, progress }) {
    const cleared = [];
    room.quests.filter((q) => q.status === 'active' && (q.acceptedTurn == null || turn > q.acceptedTurn || progress)).forEach((q) => {
      let hits = [];
      let evidence = {};
      if (progress) {
        const p = progress.find((x) => x.questId === q.id);
        hits = p ? p.done : [];
        evidence = (p && p.evidence) || {};
      } else if (q.demoId) {
        const d = DEMO.find((x) => x.demoId === q.demoId);
        hits = d ? d.conds.map((c, i) => (condMet(c, text) ? i : -1)).filter((i) => i >= 0) : [];
      }
      hits.forEach((i) => {
        const c = q.conds[i];
        if (c && !c.done && !c.manual) { c.done = true; c.doneTurn = turn; c.evidence = evidence[i] || null; }
      });
      if (allDone(q)) { clear(room, q); cleared.push(q.id); }
    });
    return cleared;
  }

  // ── 사용자 동작 ───────────────────────────────────────
  const find = (room, id) => room.quests.find((q) => q.id === id);

  function accept(room, id) {
    const q = find(room, id);
    if (!q || (q.status !== 'offered' && q.status !== 'later')) return { ok: false };
    if (q.status === 'later' && room.quests.filter(isOpen).length >= MAX_OPEN) return { ok: false, error: '열린 퀘스트는 3개까지예요.' };
    q.status = 'active';
    q.acceptedTurn = room.turns;
    q.acceptedAt = now();
    setMaterialState(room, q, 'quest');
    return { ok: true };
  }

  function later(room, id) {
    const q = find(room, id);
    if (!q || q.status !== 'offered') return { ok: false };
    q.status = 'later';
    return { ok: true };
  }

  function decline(room, id) {
    const q = find(room, id);
    if (!q || (q.status !== 'offered' && q.status !== 'later')) return { ok: false };
    q.status = 'declined';
    q.declinedAt = now();
    return { ok: true };
  }

  function abandon(room, id) {
    const q = find(room, id);
    if (!q || q.status !== 'active') return { ok: false };
    q.status = 'abandoned';
    q.starred = false;
    q.abandonedAt = now();
    setMaterialState(room, q, 'open');
    return { ok: true };
  }

  function star(room, id, on) {
    const q = find(room, id);
    if (!q || q.status !== 'active') return { ok: false };
    if (on && !q.starred && room.quests.filter((x) => x.starred).length >= MAX_STARRED) return { ok: false, error: '중요 퀘스트는 2개까지 고정할 수 있어요.' };
    q.starred = !!on;
    return { ok: true };
  }

  // 손으로 체크·해제. 손으로 바꾼 값이 자동 판정보다 우선한다.
  function toggle(room, id, condId) {
    const q = find(room, id);
    const c = q && q.status === 'active' && q.conds.find((x) => x.id === condId);
    if (!c) return { ok: false };
    c.done = !c.done;
    c.manual = true;
    c.doneTurn = c.done ? room.turns : null;
    const cleared = allDone(q);
    if (cleared) clear(room, q);
    return { ok: true, cleared };
  }

  // 클리어 되돌리기(D83): 아직 이야기가 끝나지 않았다면 진행 중으로 돌린다. 클리어 카드를 닫기 전에만 된다.
  // 클리어된 턴에 자동으로 체크된 조건을 푼다(그런 조건이 없으면 그 턴에 체크된 조건을 모두 푼다).
  function reopen(room, id) {
    const q = find(room, id);
    if (!q || q.status !== 'cleared' || q.finished) return { ok: false };
    const atClear = q.conds.filter((c) => c.done && c.doneTurn === q.clearedTurn);
    const auto = atClear.filter((c) => !c.manual);
    (auto.length ? auto : atClear.length ? atClear : q.conds.filter((c) => c.done).slice(-1)).forEach((c) => {
      c.done = false; c.doneTurn = null; c.evidence = null; c.manual = false;
    });
    const turn = q.clearedTurn;
    q.status = 'active';
    q.clearedTurn = null;
    q.clearedAt = null;
    q.reopenedAt = now();
    q.materials.forEach((mid) => {
      const n = room.nodes.find((x) => x.id === mid);
      if (n && n.kind === 'event' && n.state === 'resolved' && !(n.edited && n.edited.state)) n.state = 'quest';
    });
    return { ok: true, turn };
  }

  // 시작 문장을 넣었다(다음부터는 '상황 다시 알리기')
  function markStart(room, id) {
    const q = find(room, id);
    if (!q) return { ok: false };
    q.startUsed = true;
    return { ok: true };
  }

  // ── 문장 ──────────────────────────────────────────────
  // 수락 뒤 넣는 퀘스트 시작 문장
  const startText = (q) => `(퀘스트: ${q.title}) ${q.start || q.conds.filter((c) => !c.done).map((c) => c.text)[0] || ''} `.replace(/\s+$/, ' ');

  // FR-27 상황 다시 알리기: 목표 + 남은 조건 + 재료 기억의 회상 문장
  function situationText(q, nodes, style, events) {
    const left = q.conds.filter((c) => !c.done).map((c) => c.text);
    const head = `(퀘스트: ${q.title}) ${left.length ? `남은 일: ${left.join(', ')}.` : '마지막 장면이에요.'}`;
    const mats = q.materials.map((id) => nodes.find((n) => n.id === id)).filter(Boolean).slice(0, 2);
    const recalls = mats.map((n) => ZST.recall.build(n, style === 'quote' ? 'summary' : style, { events }).trim());
    return `${[head, ...recalls].join(' ')} `;
  }

  // ── 클리어 카드 (FR-28) ───────────────────────────────
  // 재료 사건들이 거쳐 온 감정 흐름(시간순, 다시 등장 포함, 최대 3단계) + 마지막 단계 '클리어'(기쁨).
  // 3단계를 넘으면 처음 1개와 마지막 2개를 남긴다(시작 감정과 최근 감정이 보이게).
  function clearCard(room, q) {
    const mats = room.nodes.filter((n) => q.materials.includes(n.id));
    const clip = (s) => (s.length > 22 ? `${s.slice(0, 21)}…` : s);
    // 장소가 없는 사건은 타임라인처럼 앞 사건의 장소를 이어받는다
    const evs = room.nodes.filter((n) => n.kind === 'event' && n.status === 'confirmed').sort((a, b) => a.turn - b.turn);
    const placeOf = (n) => (ZST.recall ? ZST.recall.placeOf(n, evs) : n.place) || '';
    const seen = new Set();
    let steps = mats
      .flatMap((n) => (n.appearances || []).map((a) => ({ turn: a.turn, emotion: a.emotion.emotion, place: a.place || placeOf(n), line: clip(n.name) })))
      .sort((a, b) => a.turn - b.turn)
      .filter((x) => (seen.has(x.turn) ? false : seen.add(x.turn)));
    if (steps.length > 3) steps = [steps[0], ...steps.slice(-2)];
    const r = q.resolve || {};
    const lastPlace = steps.length ? steps[steps.length - 1].place : '';
    steps.push({ turn: q.clearedTurn, emotion: 'joy', place: r.place || lastPlace, line: clip(r.name || '퀘스트 클리어'), clear: true });
    const startTurn = Math.min(...mats.map((n) => n.turn), q.offeredTurn);
    // 클리어된 턴에 체크된 조건과 그 근거 문장(사용자가 정말 끝났는지 보고 되돌릴 수 있게)
    const proof = q.conds.filter((c) => c.done && c.doneTurn === q.clearedTurn).map((c) => ({ text: c.text, evidence: c.evidence || null, manual: !!c.manual }));
    return { id: q.id, title: q.title, startTurn, endTurn: q.clearedTurn, proof, materials: mats.map((n) => ({ id: n.id, name: n.name, turn: n.turn })), steps };
  }

  return {
    DEMO, MAX_OPEN, OFFER_GAP, MAX_STARRED, offerWait, MIN_MATERIALS, isOpen, linked, offer, demoOffer, judge, accept, later, decline, abandon, star, toggle, markStart, reopen,
    startText, situationText, clearCard, condMet,
  };
})();
