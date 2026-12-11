// FR-07: 채팅방별 저장. chrome.storage.local 의 zst:room:<채팅방 UUID>
// 가상 스크롤로 예전 메시지는 DOM에서 사라지므로 본문을 함께 저장한다.
ZST.store = (() => {
  const MAX_MESSAGES = 300;
  const MAX_TEXT = 2000;
  const keyOf = (roomId) => `zst:room:${roomId}`;
  let chain = Promise.resolve(); // 저장을 한 줄로 세워 동시 쓰기 충돌을 막는다

  const empty = (roomId) => ({ roomId, turns: 0, messages: [], updatedAt: null });

  async function getRoom(roomId) {
    const v = await chrome.storage.local.get(keyOf(roomId));
    return v[keyOf(roomId)] || empty(roomId);
  }

  const record = (m, role, turn) => ({
    id: m.id,
    key: m.key,
    role,
    hash: m.hash,
    text: m.text.slice(0, MAX_TEXT),
    turn,
    at: new Date().toISOString(),
  });

  // 같은 메시지 찾기: ID 또는 본문 해시 (임시 키 local-reply-N은 세션마다 다시 쓰이므로 비교하지 않는다)
  const findIdx = (room, m) => room.messages.findIndex((x) => x.id === m.id || x.hash === m.hash);

  async function applyExchange(roomId, { ai, user, regenerated, prevHash }) {
    const room = await getRoom(roomId);
    let added = 0, updated = 0;

    if (regenerated && prevHash) {
      const i = room.messages.findIndex((x) => x.role === 'ai' && x.hash === prevHash);
      if (i >= 0) {
        room.messages[i] = { ...room.messages[i], ...record(ai, 'ai', room.messages[i].turn), regeneratedAt: new Date().toISOString() };
        updated++;
      }
    }

    if (!updated && findIdx(room, ai) < 0) {
      const turn = ++room.turns;
      if (user && findIdx(room, user) < 0) { room.messages.push(record(user, 'user', turn)); added++; }
      room.messages.push(record(ai, 'ai', turn));
      added++;
    }

    if (room.messages.length > MAX_MESSAGES) room.messages = room.messages.slice(-MAX_MESSAGES);
    room.updatedAt = new Date().toISOString();
    await chrome.storage.local.set({ [keyOf(roomId)]: room });
    return { added, updated, aiCount: room.messages.filter((x) => x.role === 'ai').length };
  }

  const addExchange = (roomId, payload) => {
    const p = chain.then(() => applyExchange(roomId, payload));
    chain = p.catch(() => {});
    return p;
  };

  async function aiCount(roomId) {
    const room = await getRoom(roomId);
    return room.messages.filter((x) => x.role === 'ai').length;
  }

  return { getRoom, addExchange, aiCount, keyOf };
})();
