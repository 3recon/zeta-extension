// FR-07: 채팅방별 저장. chrome.storage.local 의 zst:room:<채팅방 UUID>
// 가상 스크롤로 예전 메시지는 DOM에서 사라지므로 본문을 함께 저장한다.
// 레코드: { roomId, turns, messages[], nodes[], updatedAt }
ZST.store = (() => {
  const MAX_MESSAGES = 300;
  const MAX_TEXT = 2000;
  const MAX_SEGMENT = 600;
  const keyOf = (roomId) => `zst:room:${roomId}`;
  let chain = Promise.resolve(); // 저장을 한 줄로 세워 동시 쓰기 충돌을 막는다

  const empty = (roomId) => ({ roomId, turns: 0, messages: [], nodes: [], updatedAt: null });

  async function getRoom(roomId) {
    const v = await chrome.storage.local.get(keyOf(roomId));
    return { ...empty(roomId), ...(v[keyOf(roomId)] || {}) };
  }

  const save = (room) => {
    if (room.messages.length > MAX_MESSAGES) room.messages = room.messages.slice(-MAX_MESSAGES);
    room.updatedAt = new Date().toISOString();
    return chrome.storage.local.set({ [keyOf(room.roomId)]: room });
  };

  // 같은 쓰기 줄에 세운다
  const serial = (fn) => {
    const p = chain.then(fn);
    chain = p.catch(() => {});
    return p;
  };

  const record = (m, role, turn) => ({
    id: m.id,
    key: m.key,
    role,
    hash: m.hash,
    text: m.text.slice(0, MAX_TEXT),
    ...(m.segments ? { segments: m.segments.map((s) => ({ speaker: s.speaker || null, text: s.text.slice(0, MAX_SEGMENT) })) } : {}),
    turn,
    at: new Date().toISOString(),
  });

  // 같은 메시지 찾기: ID 또는 본문 해시 (임시 키 local-reply-N은 세션마다 다시 쓰이므로 비교하지 않는다)
  const findIdx = (room, m) => room.messages.findIndex((x) => x.id === m.id || x.hash === m.hash);

  // 반환: 추출이 필요한 AI 레코드(ai)와 직전 사용자 메시지 본문(userText). 새 답변도 다시 생성도 아니면 ai = null
  async function applyExchange(roomId, { ai, user, regenerated, prevHash }) {
    const room = await getRoom(roomId);
    let added = 0, updated = 0, target = null;

    if (regenerated && prevHash) {
      const i = room.messages.findIndex((x) => x.role === 'ai' && x.hash === prevHash);
      if (i >= 0) {
        const old = room.messages[i];
        room.messages[i] = { ...old, ...record(ai, 'ai', old.turn), regeneratedAt: new Date().toISOString() };
        delete room.messages[i].emotions;
        delete room.messages[i].extract;
        // 바뀐 답변에서 나온 '제안' 후보는 지운다(확정된 노드는 둔다)
        room.nodes = room.nodes.filter((n) => !(n.status === 'suggested' && (n.sourceId === old.id || n.sourceHash === old.hash)));
        target = room.messages[i];
        updated++;
      }
    }

    if (!updated && findIdx(room, ai) < 0) {
      const turn = ++room.turns;
      if (user && findIdx(room, user) < 0) { room.messages.push(record(user, 'user', turn)); added++; }
      target = record(ai, 'ai', turn);
      room.messages.push(target);
      added++;
    }

    await save(room);
    const userRec = target && room.messages.filter((x) => x.role === 'user' && x.turn === target.turn).pop();
    return {
      added,
      updated,
      aiCount: room.messages.filter((x) => x.role === 'ai').length,
      ai: target,
      userText: userRec ? userRec.text : (user && user.text) || '',
      existingNames: room.nodes.map((n) => n.name),
    };
  }

  const addExchange = (roomId, payload) => serial(() => applyExchange(roomId, payload));

  // 추출 결과 반영 (FR-02·FR-14). 그 사이 답변이 다시 생성됐으면(해시가 다르면) 버린다.
  async function applyExtraction(roomId, { aiId, hash }, result) {
    const room = await getRoom(roomId);
    const msg = room.messages.find((x) => x.id === aiId && x.hash === hash);
    if (!msg) return { applied: false, nodes: suggestedOf(room) };
    msg.extract = result.ok
      ? { status: 'done', source: result.source, model: result.model || null, at: new Date().toISOString() }
      : { status: 'error', code: result.code, error: result.error, at: new Date().toISOString() };
    if (result.ok) {
      msg.emotions = result.emotions;
      const names = new Set(room.nodes.map((n) => n.name));
      result.nodes.forEach((n) => {
        if (names.has(n.name)) return; // D26: 같은 이름은 새로 만들지 않는다 (병합은 FR-08)
        names.add(n.name);
        room.nodes.push({
          id: `n-${ZST.hash(`${roomId}|${msg.id}|${n.name}`)}`,
          ...n,
          turn: msg.turn,
          sourceId: msg.id,
          sourceHash: msg.hash,
          status: 'suggested',
          source: result.source,
          createdAt: new Date().toISOString(),
        });
      });
    }
    await save(room);
    return { applied: true, nodes: suggestedOf(room) };
  }

  const setExtraction = (roomId, ref, result) => serial(() => applyExtraction(roomId, ref, result));

  // 제안 후보: 강도 높은 것 먼저(FR-16), 같으면 최근 턴 먼저
  const suggestedOf = (room) => room.nodes
    .filter((n) => n.status === 'suggested')
    .sort((a, b) => b.emotion.intensity - a.emotion.intensity || b.turn - a.turn);

  async function aiCount(roomId) {
    const room = await getRoom(roomId);
    return room.messages.filter((x) => x.role === 'ai').length;
  }

  async function suggestions(roomId) {
    return suggestedOf(await getRoom(roomId));
  }

  return { getRoom, addExchange, setExtraction, aiCount, suggestions, keyOf };
})();
