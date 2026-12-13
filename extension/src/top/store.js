// FR-07: 채팅방별 저장. chrome.storage.local 의 zst:room:<채팅방 UUID>
// 가상 스크롤로 예전 메시지는 DOM에서 사라지므로 본문을 함께 저장한다.
// 레코드: { v, roomId, turns, messages[], nodes[], updatedAt }
// 노드(v3 기억, FR-02): 사건·물품. appearances = 등장할 때마다의 턴·감정·장소·원문(감정 여정, FR-08·FR-23).
//   status: suggested(후보) → confirmed(확정) | dismissed(넘김) | expired(5턴 무시로 사라짐, 다시 나오면 다시 후보)
ZST.store = (() => {
  const VERSION = 3;
  const MAX_MESSAGES = 300;
  const MAX_TEXT = 2000;
  const MAX_SEGMENT = 600;
  const EXPIRE_TURNS = 5; // FR-03: 이만큼 턴이 지나도록 그대로면 후보가 사라진다
  const keyOf = (roomId) => `zst:room:${roomId}`;
  let chain = Promise.resolve(); // 저장을 한 줄로 세워 동시 쓰기 충돌을 막는다

  const empty = (roomId) => ({ v: VERSION, roomId, turns: 0, messages: [], nodes: [], quests: [], updatedAt: null });
  const now = () => new Date().toISOString();
  const usage = (k, n) => { if (ZST.usage) ZST.usage.bump(k, n); };
  // FR-12 채팅방별 켜기·끄기
  const SETTINGS = Object.freeze({ enabled: true, autoCandidates: true, underline: true, quests: true });
  const settingsOf = (room) => ({ ...SETTINGS, ...(room.settings || {}) });
  const RECAP_MS = 6 * 3600 * 1000; // FR-29: 이만큼 지나 다시 들어오면 지난 이야기
  const uniq = (arr) => {
    const seen = new Set();
    return arr.filter((x) => x && !seen.has(ZST.memKey(x)) && seen.add(ZST.memKey(x)));
  };

  // ── 노드 ──────────────────────────────────────────────
  const appearanceOf = ({ turn, emotion, place, quote, sourceId, sourceHash }) => ({
    turn, emotion: { ...emotion }, place: place || '', quote: quote || '', sourceId: sourceId || null, sourceHash: sourceHash || null, at: now(),
  });

  // 등장 기록에서 파생 값(첫 턴·마지막 턴·지금 감정)을 다시 계산한다
  const refresh = (n) => {
    n.appearances.sort((a, b) => a.turn - b.turn);
    const first = n.appearances[0];
    const last = n.appearances[n.appearances.length - 1];
    if (first) n.turn = first.turn;
    if (last) { n.lastTurn = last.turn; n.emotion = { ...last.emotion }; }
    return n;
  };

  // M3 형식(사물·장소·인물·사건, 등장 기록 없음) → v3
  const migrateNode = (n) => {
    const kind = ZST.KIND.migrate(n.kind);
    if (!kind) return null;
    const out = {
      aliases: [], links: [], people: [], place: '', state: 'open', complete: false,
      ...n,
      kind,
      appearances: n.appearances || [appearanceOf({ turn: n.turn, emotion: n.emotion, quote: n.quote, sourceId: n.sourceId, sourceHash: n.sourceHash })],
      suggestedTurn: n.suggestedTurn != null ? n.suggestedTurn : n.turn,
    };
    if (out.status !== 'confirmed' && out.status !== 'dismissed' && out.status !== 'expired') out.status = 'suggested';
    return refresh(out);
  };

  const migrate = (room) => {
    if (!Array.isArray(room.quests)) room.quests = [];
    if (room.v === VERSION) return room;
    room.nodes = (room.nodes || []).map(migrateNode).filter(Boolean);
    room.v = VERSION;
    return room;
  };

  // 이름·별칭이 같은 노드 (FR-08)
  const findNode = (room, name, aliases = []) => {
    const keys = new Set([name, ...aliases].map(ZST.memKey).filter(Boolean));
    return room.nodes.find((n) => [n.name, ...(n.aliases || [])].some((x) => keys.has(ZST.memKey(x))));
  };

  const newNode = (roomId, v, app, extra) => refresh({
    id: `n-${ZST.hash(`${roomId}|${ZST.memKey(v.name)}`)}`,
    kind: v.kind,
    name: v.name,
    aliases: uniq(v.aliases || []).filter((a) => ZST.memKey(a) !== ZST.memKey(v.name)),
    summary: v.summary || v.name,
    place: v.kind === 'event' ? v.place || '' : '',
    people: v.kind === 'event' ? uniq(v.people || []) : [],
    state: v.kind === 'event' && ZST.EVENT_STATE.isKey(v.state) ? v.state : 'open',
    links: uniq(v.links || []),
    quote: v.quote || '',
    reinject: v.reinject || v.summary || v.name,
    emotion: { ...v.emotion },
    appearances: [app],
    sourceId: app.sourceId,
    sourceHash: app.sourceHash,
    suggestedTurn: app.turn,
    complete: false,
    createdAt: now(),
    ...extra,
  });

  // 같은 기억이 다시 나왔을 때 (FR-08): 등장 기록을 더하고 사연·상태·별칭을 갱신한다.
  // 손으로 고친 값(edited, FR-11)은 덮어쓰지 않는다. 같은 메시지에서 온 기록은 한 번만 남긴다.
  const mergeInto = (n, v, app) => {
    const edited = n.edited || {};
    const i = n.appearances.findIndex((a) => (app.sourceId && a.sourceId === app.sourceId) || (app.sourceHash && a.sourceHash === app.sourceHash));
    if (i >= 0) n.appearances[i] = app; else n.appearances.push(app);
    n.aliases = uniq([...n.aliases, ...(v.aliases || []), ...(ZST.memKey(v.name) !== ZST.memKey(n.name) ? [v.name] : [])])
      .filter((a) => ZST.memKey(a) !== ZST.memKey(n.name));
    n.links = uniq([...n.links, ...(v.links || [])]);
    if (n.kind === 'event') {
      n.people = uniq([...n.people, ...(v.people || [])]);
      if (!n.place && v.place && !edited.place) n.place = v.place;
      if (v.state === 'resolved' && !edited.state) n.state = 'resolved';
    }
    if (v.summary && !edited.summary) n.summary = v.summary;
    if (!n.quote && v.quote) n.quote = v.quote;
    if (!n.reinject && v.reinject) n.reinject = v.reinject;
    return refresh(n);
  };

  // FR-03: 5턴 동안 그대로인 후보는 사라진다
  const expire = (room) => {
    room.nodes.forEach((n) => {
      if (n.status === 'suggested' && room.turns - n.suggestedTurn >= EXPIRE_TURNS) {
        n.status = 'expired';
        n.expiredAt = now();
        usage('cand_expired');
      }
    });
  };

  // 지금 위치: 확정된 마지막 사건의 장소(없으면 그 앞 사건의 장소)
  const placeOf = (room) => {
    const evs = room.nodes.filter((n) => n.kind === 'event' && n.status === 'confirmed').sort((a, b) => a.turn - b.turn);
    for (let i = evs.length - 1; i >= 0; i--) if (evs[i].place) return evs[i].place;
    return '';
  };

  // 추출기에 줄 '이미 있는 기억' (넘긴 것은 빼서 다시 고르지 않게 한다)
  const memoryOf = (room) => room.nodes
    .filter((n) => n.status !== 'dismissed')
    .sort((a, b) => a.lastTurn - b.lastTurn)
    .map((n) => ({ kind: n.kind, name: n.name, aliases: n.aliases, state: n.state, place: n.place, summary: n.summary }));

  // 추출기에 줄 '열린 퀘스트' (FR-25·FR-26, Claude 모드)
  const questsOf = (room) => room.quests.filter(ZST.quests.isOpen).map((q) => ({
    id: q.id, title: q.title, status: q.status, materials: q.materialNames,
    conds: q.conds.map((c) => ({ text: c.text, done: c.done })),
  }));

  // 판정용 답변 본문: 화자 이름까지 넣는다('김 진사' 조건 등)
  const judgeText = (msg) => (msg.segments && msg.segments.length
    ? msg.segments.map((x) => (x.speaker ? `${x.speaker}: ${x.text}` : x.text)).join('\n')
    : msg.text);

  // 퀘스트 클리어 (FR-28): 재료 물품의 감정 여정에 마지막 단계(해결의 기쁨)를 더한다. 같은 턴에 이미 등장했으면 그 기록을 둔다.
  const onCleared = (room, ids) => (ids || []).forEach((qid) => {
    const q = room.quests.find((x) => x.id === qid);
    if (!q) return;
    const place = (q.resolve && q.resolve.place) || placeOf(room);
    room.nodes.filter((n) => q.materials.includes(n.id) && n.kind === 'item').forEach((n) => {
      if (n.appearances.some((a) => a.turn === q.clearedTurn)) return;
      n.appearances.push(appearanceOf({
        turn: q.clearedTurn, place, quote: (q.resolve && q.resolve.name) || q.title, sourceId: `quest-${q.id}`,
        emotion: { speaker: ZST.NARRATOR, emotion: 'joy', intensity: 2 },
      }));
      refresh(n);
    });
  });

  // 데모 퀘스트 제안: Claude 모드에서는 추출 응답이 제안한다
  const demoOffer = (room) => {
    if (ZST.isLlmSource(room.lastSource) || !settingsOf(room).quests) return null;
    const q = ZST.quests.demoOffer(room);
    if (q) usage('quest_offered');
    return q;
  };

  // ── 저장 ──────────────────────────────────────────────
  async function getRoom(roomId) {
    const v = await chrome.storage.local.get(keyOf(roomId));
    const raw = v[keyOf(roomId)];
    return migrate(raw ? { ...empty(roomId), v: raw.v || 2, ...raw } : empty(roomId));
  }

  const save = (room) => {
    if (room.messages.length > MAX_MESSAGES) room.messages = room.messages.slice(-MAX_MESSAGES);
    room.updatedAt = now();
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
    at: now(),
  });

  // 같은 메시지 찾기: ID 또는 본문 해시 (임시 키 local-reply-N은 세션마다 다시 쓰이므로 비교하지 않는다)
  const findIdx = (room, m) => room.messages.findIndex((x) => x.id === m.id || x.hash === m.hash);

  // 다시 생성된 답변에서 온 등장 기록을 뺀다. 그 답변에서만 나온 후보는 지운다(확정·넘긴 것은 둔다).
  const dropSource = (room, old) => {
    const fromOld = (a) => a.sourceId === old.id || a.sourceHash === old.hash;
    room.nodes = room.nodes.filter((n) => {
      if (!n.appearances.some(fromOld)) return true;
      const rest = n.appearances.filter((a) => !fromOld(a));
      if (rest.length) { n.appearances = rest; refresh(n); return true; }
      return n.status === 'confirmed' || n.status === 'dismissed';
    });
  };

  // 반환: 추출이 필요한 AI 레코드(ai)와 직전 사용자 메시지 본문(userText). 새 답변도 다시 생성도 아니면 ai = null
  async function applyExchange(roomId, { ai, user, regenerated, prevHash }) {
    const room = await getRoom(roomId);
    if (!settingsOf(room).enabled) return { added: 0, updated: 0, skipped: true, ai: null, aiCount: room.messages.filter((x) => x.role === 'ai').length, view: view(room) };
    let added = 0, updated = 0, target = null;

    if (regenerated && prevHash) {
      const i = room.messages.findIndex((x) => x.role === 'ai' && x.hash === prevHash);
      if (i >= 0) {
        const old = room.messages[i];
        room.messages[i] = { ...old, ...record(ai, 'ai', old.turn), regeneratedAt: now() };
        delete room.messages[i].emotions;
        delete room.messages[i].extract;
        dropSource(room, old);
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
      expire(room);
    }

    await save(room);
    const userRec = target && room.messages.filter((x) => x.role === 'user' && x.turn === target.turn).pop();
    return {
      added,
      updated,
      aiCount: room.messages.filter((x) => x.role === 'ai').length,
      ai: target,
      userText: userRec ? userRec.text : (user && user.text) || '',
      memory: memoryOf(room),
      place: placeOf(room),
      quests: questsOf(room),
      view: view(room),
    };
  }

  const addExchange = (roomId, payload) => serial(() => applyExchange(roomId, payload));

  // 추출 결과 반영 (FR-02·FR-14·FR-08). 그 사이 답변이 다시 생성됐으면(해시가 다르면) 버린다.
  async function applyExtraction(roomId, { aiId, hash }, result) {
    const room = await getRoom(roomId);
    const msg = room.messages.find((x) => x.id === aiId && x.hash === hash);
    if (!msg) return { applied: false, view: view(room) };
    msg.extract = result.ok
      ? { status: 'done', source: result.source, model: result.model || null, at: now() }
      : { status: 'error', code: result.code, error: result.error, at: now() };
    const merged = [];
    let cleared = [], offered = null;
    const opts = settingsOf(room);
    if (result.ok) {
      room.lastSource = result.source;
      msg.emotions = result.emotions;
      result.nodes.forEach((v) => {
        const app = appearanceOf({ turn: msg.turn, emotion: v.emotion, place: v.place, quote: v.quote, sourceId: msg.id, sourceHash: msg.hash });
        const ex = findNode(room, v.name, v.aliases);
        if (!ex) {
          if (!opts.autoCandidates) return; // 자동 후보를 끈 방: 이미 있는 기억만 이어 붙인다
          room.nodes.push(newNode(roomId, v, app, { status: 'suggested', source: result.source }));
          usage('cand_created');
          return;
        }
        if (ex.status === 'dismissed') return; // 넘긴 후보는 다시 제안하지 않는다
        if (ex.status === 'expired' && !opts.autoCandidates) return; // 자동 후보를 끈 방에서는 사라진 후보도 되살리지 않는다
        mergeInto(ex, v, app);
        if (ex.status === 'expired' || ex.status === 'suggested') { ex.status = 'suggested'; ex.suggestedTurn = msg.turn; }
        if (ex.status === 'confirmed') merged.push(ex.id);
      });
      // FR-26 진행 판정 → FR-25 제안 (같은 답변에서 제안된 퀘스트는 다음 답변부터 판정)
      const qs = result.quests || {};
      cleared = ZST.quests.judge(room, { text: judgeText(msg), turn: msg.turn, progress: ZST.isLlmSource(result.source) ? qs.progress || [] : null });
      onCleared(room, cleared);
      if (cleared.length) usage('quest_cleared', cleared.length);
      if (ZST.isLlmSource(result.source)) {
        offered = opts.quests ? (qs.offers || []).map((o) => ZST.quests.offer(room, o, result.source)).find(Boolean) || null : null;
        if (offered) usage('quest_offered');
      } else {
        offered = demoOffer(room);
      }
    }
    await save(room);
    return { applied: true, merged, cleared, offered: offered && offered.id, view: view(room) };
  }

  const setExtraction = (roomId, ref, result) => serial(() => applyExtraction(roomId, ref, result));

  // 후보 확정·넘기기 (FR-03)
  const setStatus = (roomId, id, status) => serial(async () => {
    const room = await getRoom(roomId);
    const n = room.nodes.find((x) => x.id === id);
    if (n && n.status !== 'confirmed') {
      n.status = status;
      if (status === 'confirmed') { n.confirmedAt = now(); usage('cand_confirmed'); demoOffer(room); }
      if (status === 'dismissed') { n.dismissedAt = now(); usage('cand_dismissed'); }
      await save(room);
    }
    return view(room);
  });
  const confirm = (roomId, id) => setStatus(roomId, id, 'confirmed');
  const dismiss = (roomId, id) => setStatus(roomId, id, 'dismissed');

  // 회상 넣기 사용 기록 (FR-06·FR-19): 몇 번, 마지막으로 몇 턴에 대화에 다시 엮었는지
  const noteRecall = (roomId, id) => serial(async () => {
    const room = await getRoom(roomId);
    const n = room.nodes.find((x) => x.id === id);
    if (n) {
      n.recalls = (n.recalls || 0) + 1;
      n.recalledTurn = room.turns;
      n.recalledAt = now();
      await save(room);
    }
    return { recalls: n ? n.recalls : 0 };
  });

  // FR-04: 사용자가 확인한 초안을 바로 확정 기억으로 저장한다. 같은 이름이 있으면 그 기억에 합친다.
  // ref: { id, hash } 고른 글이 있던 메시지. 저장된 메시지면 그 턴, 아니면 지금 턴.
  const addManual = (roomId, draft, ref = {}) => serial(async () => {
    const room = await getRoom(roomId);
    const msg = room.messages.find((x) => (ref.id && x.id === ref.id) || (ref.hash && x.hash === ref.hash));
    const turn = msg ? msg.turn : Math.max(1, room.turns);
    const app = appearanceOf({ turn, emotion: draft.emotion, place: draft.place, quote: draft.quote, sourceId: msg ? msg.id : ref.id, sourceHash: msg ? msg.hash : ref.hash });
    let n = findNode(room, draft.name, draft.aliases);
    if (n) {
      mergeInto(n, draft, app);
      n.status = 'confirmed';
      n.confirmedAt = n.confirmedAt || now();
    } else {
      n = newNode(roomId, draft, app, { status: 'confirmed', confirmedAt: now(), source: 'manual', manual: true });
      room.nodes.push(n);
    }
    usage('manual_added');
    demoOffer(room);
    await save(room);
    return { id: n.id, view: view(room) };
  });

  // 시연용 이야기 불러오기 (D53): 확정 기억이 없는 방에만 채운다
  const seedDemo = (roomId) => serial(async () => {
    const room = await getRoom(roomId);
    const S = ZST.DEMO_SEED;
    if (room.nodes.some((n) => n.status === 'confirmed')) return { ok: false, view: view(room) };
    const add = (v, apps) => {
      const ex = findNode(room, v.name, v.aliases);
      if (ex) room.nodes.splice(room.nodes.indexOf(ex), 1); // 같은 이름의 후보는 시연용 기억으로 바꾼다
      const n = newNode(roomId, v, apps[0], { status: 'confirmed', confirmedAt: now(), source: 'seed' });
      n.appearances = apps;
      room.nodes.push(refresh(n));
    };
    S.events.forEach((e) => add({ kind: 'event', ...e }, [appearanceOf({ ...e, sourceId: `seed-${e.turn}` })]));
    S.items.forEach((it) => add({ kind: 'item', ...it, emotion: it.appearances[0].emotion }, it.appearances.map((a) => appearanceOf({ ...a, sourceId: `seed-${a.turn}` }))));
    room.turns = Math.max(room.turns, S.turn);
    ZST.quests.demoOffer(room); // 쌓인 기억(장부 + 외상 부인)에서 첫 퀘스트가 생긴다
    await save(room);
    return { ok: true, view: view(room) };
  });

  // ── 퀘스트 동작 (FR-25~FR-28) ─────────────────────────
  const questAct = (action) => (roomId, id, arg) => serial(async () => {
    const room = await getRoom(roomId);
    const r = ZST.quests[action](room, id, arg);
    if (r.cleared) { onCleared(room, [id]); usage('quest_cleared'); }
    if (r.ok) {
      const k = { accept: 'quest_accepted', later: 'quest_later', decline: 'quest_declined', abandon: 'quest_abandoned' }[action];
      if (k) usage(k);
      await save(room);
    }
    return { ...r, view: view(room) };
  });
  const acceptQuest = questAct('accept');
  const laterQuest = questAct('later');
  const declineQuest = questAct('decline');
  const abandonQuest = questAct('abandon');
  const starQuest = questAct('star');
  const toggleCond = questAct('toggle');

  // 클리어 되돌리기(D83): onCleared가 재료 물품에 더한 '해결' 등장 기록도 지운다
  const reopenQuest = (roomId, id) => serial(async () => {
    const room = await getRoom(roomId);
    const r = ZST.quests.reopen(room, id);
    if (r.ok) {
      const q = room.quests.find((x) => x.id === id);
      room.nodes.filter((n) => q.materials.includes(n.id) && n.kind === 'item').forEach((n) => {
        const before = n.appearances.length;
        n.appearances = n.appearances.filter((a) => a.sourceId !== `quest-${id}`);
        if (n.appearances.length !== before) refresh(n);
      });
      usage('quest_reopened');
      await save(room);
    }
    return { ...r, view: view(room) };
  });
  const markQuestStart = questAct('markStart');

  // 클리어 카드를 닫으면: 재료 물품에 '이야기 완성', 노선도에 해결 사건 역을 더한다
  const finishQuest = (roomId, id) => serial(async () => {
    const room = await getRoom(roomId);
    const q = room.quests.find((x) => x.id === id);
    if (!q || q.status !== 'cleared' || q.finished) return { ok: false, view: view(room) };
    q.finished = true;
    const card = ZST.quests.clearCard(room, q);
    room.nodes.filter((n) => q.materials.includes(n.id) && n.kind === 'item').forEach((n) => { n.complete = true; n.completedTurn = q.clearedTurn; });
    const r = q.resolve || {};
    const name = r.name || q.title;
    let ev = findNode(room, name);
    if (ev && ev.kind === 'event' && ev.status !== 'dismissed') {
      ev.status = 'confirmed';
      ev.confirmedAt = ev.confirmedAt || now();
      ev.state = 'resolved';
      ev.links = uniq([...ev.links, ...q.materialNames]);
    } else {
      const v = {
        kind: 'event', name, summary: r.summary || `${q.title} — 퀘스트를 끝냈다`, place: r.place || placeOf(room), people: [],
        state: 'resolved', links: q.materialNames, quote: '', reinject: r.summary || q.title,
        emotion: { speaker: ZST.NARRATOR, emotion: 'joy', intensity: 2 },
      };
      ev = newNode(roomId, v, appearanceOf({ turn: q.clearedTurn, emotion: v.emotion, place: v.place, sourceId: `quest-${q.id}` }), { status: 'confirmed', confirmedAt: now(), source: 'quest' });
      room.nodes.push(ev);
    }
    q.resolvedNodeId = ev.id;
    await save(room);
    return { ok: true, itemId: card.item && card.item.id, eventId: ev.id, view: view(room) };
  });

  // ── 편집·삭제 (FR-11) ─────────────────────────────────
  // patch: { name, summary, place, state, emotion, intensity }. 바꾼 칸은 edited에 남겨 자동 갱신이 덮어쓰지 않게 한다.
  const editNode = (roomId, id, patch) => serial(async () => {
    const room = await getRoom(roomId);
    const n = room.nodes.find((x) => x.id === id);
    if (!n) return { ok: false, view: view(room) };
    const edited = { ...(n.edited || {}) };
    const name = ZST.norm(patch.name || '');
    if (name && name !== n.name) {
      const clash = room.nodes.find((x) => x !== n && x.status !== 'dismissed' && [x.name, ...(x.aliases || [])].some((a) => ZST.memKey(a) === ZST.memKey(name)));
      if (clash) return { ok: false, error: `이미 '${clash.name}' 기억이 있어요.`, view: view(room) };
      n.aliases = uniq([...n.aliases, n.name]).filter((a) => ZST.memKey(a) !== ZST.memKey(name)); // 예전 이름으로도 합쳐지게
      n.name = name;
      edited.name = true;
    }
    if (patch.summary != null && ZST.norm(patch.summary) && ZST.norm(patch.summary) !== n.summary) { n.summary = ZST.norm(patch.summary); n.reinject = n.summary; edited.summary = true; }
    if (n.kind === 'event' && patch.place != null && ZST.norm(patch.place) !== n.place) { n.place = ZST.norm(patch.place); edited.place = true; }
    if (n.kind === 'event' && ZST.EVENT_STATE.isKey(patch.state) && patch.state !== n.state) { n.state = patch.state; edited.state = true; }
    if (ZST.EMO.isKey(patch.emotion)) {
      const last = n.appearances[n.appearances.length - 1];
      const em = { ...last.emotion, emotion: patch.emotion, intensity: ZST.EMO.clampIntensity(patch.intensity || last.emotion.intensity) };
      if (em.emotion !== last.emotion.emotion || em.intensity !== last.emotion.intensity) { last.emotion = em; edited.emotion = true; }
    }
    n.edited = edited;
    n.editedAt = now();
    refresh(n);
    await save(room);
    return { ok: true, id: n.id, view: view(room) };
  });

  // 지우기: 노선도·도감에서 빼고 다시 제안하지 않는다(넘김과 같은 상태)
  const deleteNode = (roomId, id) => serial(async () => {
    const room = await getRoom(roomId);
    const n = room.nodes.find((x) => x.id === id);
    if (!n) return { ok: false, view: view(room) };
    n.status = 'dismissed';
    n.deletedAt = now();
    await save(room);
    return { ok: true, view: view(room) };
  });

  // ── 채팅방 설정 (FR-12) ───────────────────────────────
  const setRoomSetting = (roomId, key, value) => serial(async () => {
    const room = await getRoom(roomId);
    if (!(key in SETTINGS)) return { ok: false, view: view(room) };
    room.settings = { ...settingsOf(room), [key]: !!value };
    await save(room);
    return { ok: true, view: view(room) };
  });

  // ── 지난 이야기 (FR-29) ───────────────────────────────
  // 방에 들어올 때 부른다. 마지막 활동에서 6시간이 지났고 사건이 있으면 지난 이야기를 돌려준다. 들어온 시각을 남긴다.
  const visit = (roomId) => serial(async () => {
    const room = await getRoom(roomId);
    const last = Math.max(Date.parse(room.lastVisitAt || 0) || 0, Date.parse(room.updatedAt || 0) || 0);
    const events = room.nodes.filter((n) => n.kind === 'event' && n.status === 'confirmed').sort((a, b) => a.turn - b.turn || String(a.createdAt).localeCompare(String(b.createdAt)));
    let recap = null;
    if (last && Date.now() - last >= RECAP_MS && events.length && settingsOf(room).enabled) {
      recap = {
        hours: Math.floor((Date.now() - last) / 3600000),
        events: events.slice(-3).map((e) => ({ id: e.id, turn: e.turn, name: e.name, place: ZST.recall.placeOf(e, events) })),
        here: placeOf(room),
        quests: room.quests.filter((q) => q.status === 'active' && q.starred).map((q) => ({ id: q.id, title: q.title, done: q.conds.filter((c) => c.done).length, total: q.conds.length })),
      };
    }
    if (room.updatedAt || room.nodes.length) {
      room.lastVisitAt = now();
      await chrome.storage.local.set({ [keyOf(room.roomId)]: room }); // 방문은 활동이 아니므로 updatedAt은 두고 쓴다
    }
    return { recap, view: view(room) };
  });

  // ── 원문 (FR-10) ──────────────────────────────────────
  // 기억이 처음 나온 실제 메시지. 시연용·퀘스트로 생긴 기록은 실제 메시지가 없다.
  const realSource = (a) => !!a && !!(a.sourceId || a.sourceHash) && !/^(seed|quest)-/.test(a.sourceId || '');
  const sourceTarget = (n) => {
    const a = (n.appearances || []).find(realSource);
    return a ? { id: a.sourceId, hash: a.sourceHash, quote: a.quote || n.quote || '' } : null;
  };
  async function sourceOf(roomId, nodeId) {
    const room = await getRoom(roomId);
    const n = room.nodes.find((x) => x.id === nodeId);
    if (!n) return null;
    const a = (n.appearances || []).find(realSource) || n.appearances[0];
    const msg = realSource(a) && room.messages.find((m) => (a.sourceId && m.id === a.sourceId) || (a.sourceHash && m.hash === a.sourceHash));
    return {
      id: n.id, name: n.name, kind: n.kind,
      target: sourceTarget(n),
      turn: a ? a.turn : n.turn,
      place: (a && a.place) || n.place || ZST.recall.placeOf(n, room.nodes.filter((x) => x.kind === 'event' && x.status === 'confirmed').sort((x, y) => x.turn - y.turn)),
      quote: (a && a.quote) || n.quote || '',
      text: msg ? msg.text : '',
      seeded: !realSource(a),
    };
  }

  // ── 화면용 ────────────────────────────────────────────
  // 패널이 그릴 것: 후보(최근 제안 먼저, 같으면 강도 높은 것), 확정 사건(시간순), 확정 물품(처음 나온 순)
  const byTurn = (a, b) => a.turn - b.turn || String(a.createdAt).localeCompare(String(b.createdAt));
  function view(room) {
    const confirmed = room.nodes.filter((n) => n.status === 'confirmed');
    return {
      turn: room.turns,
      aiCount: room.messages.filter((x) => x.role === 'ai').length,
      place: placeOf(room),
      expireTurns: EXPIRE_TURNS,
      suggested: room.nodes
        .filter((n) => n.status === 'suggested')
        .sort((a, b) => b.suggestedTurn - a.suggestedTurn || b.emotion.intensity - a.emotion.intensity),
      events: confirmed.filter((n) => n.kind === 'event').sort(byTurn),
      items: confirmed.filter((n) => n.kind === 'item').sort(byTurn),
      quests: questView(room),
      settings: settingsOf(room),
    };
  }

  // 오른쪽 패널의 퀘스트: 고정(중요) → 제안 → 진행 → 나중에. 닫지 않은 클리어는 카드로 다시 띄운다.
  function questView(room) {
    const qs = room.quests;
    const byOffer = (a, b) => b.offeredTurn - a.offeredTurn;
    const pending = qs.find((q) => q.status === 'cleared' && !q.finished);
    return {
      pinned: qs.filter((q) => q.status === 'active' && q.starred),
      offers: qs.filter((q) => q.status === 'offered').sort(byOffer),
      active: qs.filter((q) => q.status === 'active' && !q.starred),
      later: qs.filter((q) => q.status === 'later').sort(byOffer),
      clearCard: pending ? ZST.quests.clearCard(room, pending) : null,
      cleared: qs.filter((q) => q.status === 'cleared').length,
    };
  }

  const roomView = async (roomId) => view(await getRoom(roomId));

  async function aiCount(roomId) {
    const room = await getRoom(roomId);
    return room.messages.filter((x) => x.role === 'ai').length;
  }

  async function context(roomId) {
    const room = await getRoom(roomId);
    return { memory: memoryOf(room), place: placeOf(room), quests: questsOf(room) };
  }

  return {
    getRoom, addExchange, setExtraction, confirm, dismiss, noteRecall, addManual,
    sourceOf, sourceTarget, editNode, deleteNode, setRoomSetting, visit, settingsOf,
    acceptQuest, laterQuest, declineQuest, abandonQuest, starQuest, toggleCond, reopenQuest, markQuestStart, finishQuest, seedDemo, roomView, aiCount, context, keyOf, EXPIRE_TURNS,
  };
})();
