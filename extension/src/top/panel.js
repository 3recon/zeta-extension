// 채팅 열 좌우의 패널(v4, D86). 왼쪽 = 스토리 타임라인(사건 노선도 FR-22 · 직접 기억하기 FR-04 · 고치기 FR-11 · 지난 이야기 FR-29),
// 오른쪽 = 퀘스트(발행 FR-25 · 진행 FR-26 · 고정 FR-27 · 클리어 FR-28).
// Shadow DOM으로 제타 CSS와 분리한다. 위치는 채팅 iframe의 실제 위치를 따라간다.
// 본문은 채팅·LLM에서 온 글이므로 innerHTML에 넣지 않고 textContent로만 넣는다(아이콘 SVG는 코드 상수).
ZST.panel = (() => {
  const GAP = 12; // 채팅 열·창 가장자리와의 간격
  const MAX_W = 320;
  const MIN_W = 160; // 이보다 좁으면 숨긴다
  const FLASH_MS = 1600;

  const STATUS_TEXT = {
    connecting: '연결 중',
    connected: '연결됨',
    error: '새로고침 필요',
  };

  const svg = (body, size = 20) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
  const ICON = {
    timeline: svg('<line x1="6" y1="3" x2="6" y2="21"/><circle cx="6" cy="7" r="2" fill="currentColor"/><circle cx="6" cy="17" r="2" fill="currentColor"/><line x1="11" y1="7" x2="19" y2="7"/><line x1="11" y1="17" x2="17" y2="17"/>'),
    flag: svg('<path d="M4 22V4a1 1 0 0 1 1-1h11l-2 4 2 4H5"/>'),
    x: svg('<path d="M18 6L6 18M6 6l12 12"/>', 14),
    edit: svg('<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>', 13),
    gear: svg('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>', 13),
    source: svg('<path d="M7 8h10M7 12h6"/><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.4A8 8 0 1 1 21 12z"/>', 14),
    recall: svg('<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l3 2"/>', 14),
    star: svg('<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/>', 15),
    quest: svg('<path d="M4 22V4a1 1 0 0 1 1-1h11l-2 4 2 4H5"/>', 14),
    pin: svg('<path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z"/><circle cx="12" cy="10" r="2.5"/>', 12),
  };
  let host, root, left, right, timer;
  const state = { openEvents: new Set(), view: null, demo: false, draft: null, toNow: true, recallStyle: 'mix', openQuests: new Set(), seenQuests: new Set(), roomMenu: false, recap: null }; // toNow: 다음 그리기에서 노선도 맨 아래(지금 위치)로
  const handlers = {};

  // ── DOM 도구 ──────────────────────────────────────────
  const h = (tag, props, ...children) => {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (v == null || v === false) continue;
      if (k === 'class') e.className = v;
      else if (k === 'data') Object.assign(e.dataset, v);
      else if (k === 'vars') Object.entries(v).forEach(([n, x]) => e.style.setProperty(n, x));
      else if (k === 'html') e.innerHTML = v; // 코드 상수(아이콘)에만 쓴다
      else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v === true ? '' : v);
    }
    children.flat(Infinity).forEach((c) => { if (c != null && c !== false) e.append(c instanceof Node ? c : String(c)); });
    return e;
  };
  const $ = (sel) => root.querySelector(sel);
  const emoColor = (k) => (ZST.EMO.info[k] || ZST.EMO.info.anticipation).color;
  const stripQuotes = (s) => ZST.norm(s).replace(/^["'“‘(]+|["'”’)]+$/g, '');
  const emptyBox = (icon, title, desc, ...extra) => h('div', { class: 'empty' },
    h('div', { class: 'empty-icon', html: icon }), h('div', { class: 'empty-title' }, title), h('div', { class: 'empty-desc' }, desc), ...extra);

  // ── 회상 (FR-15, FR-06) ───────────────────────────────
  // 카드의 '회상 넣기' 버튼과 끌어 놓기에 같은 문장을 쓴다. 문장은 모델 없이 만든다.
  const recallText = (node) => ZST.recall.build(node, state.recallStyle, { events: (state.view && state.view.events) || [] });
  const recallBtn = (node) => h('button', {
    type: 'button', class: 'recall-btn', data: { act: 'recall' }, title: `${node.name} 회상 문장을 입력창에 넣어요`,
    onclick: (e) => { e.stopPropagation(); if (handlers.onRecall) handlers.onRecall(node.id, recallText(node)); },
  }, h('span', { class: 'ico-s', html: ICON.recall }), '회상 넣기');
  // FR-11 고치기·지우기
  const editBtn = (node) => h('button', {
    type: 'button', class: 'edit-btn', data: { act: 'edit' }, title: '고치기·지우기', 'aria-label': `${node.name} 고치기`, html: ICON.edit,
    onclick: (e) => { e.stopPropagation(); openEdit(node.id); },
  });
  const editedTag = (n) => (n.edited && Object.keys(n.edited).length ? h('span', { class: 'edited-tag', title: '손으로 고친 사건이에요. 자동으로 덮어쓰지 않아요.' }, '고침') : null);

  // FR-10 원문 보기: 카드 아이콘(툴팁 '원문 보기')
  const sourceBtn = (node) => h('button', {
    type: 'button', class: 'src-btn', data: { act: 'source' }, title: '원문 보기', 'aria-label': `${node.name} 원문 보기`, html: ICON.source,
    onclick: (e) => { e.stopPropagation(); if (handlers.onSource) handlers.onSource(node.id); },
  });
  // 카드를 채팅 입력창으로 끌어다 놓으면 회상 문장이 들어간다(바깥 → iframe 드롭은 M0에서 확인)
  const draggableCard = (node) => ({
    draggable: 'true',
    ondragstart: (e) => {
      if (e.target.closest && e.target.closest('button')) return;
      e.dataTransfer.setData('text/plain', recallText(node));
      e.dataTransfer.effectAllowed = 'copy';
      e.currentTarget.classList.add('dragging');
    },
    ondragend: (e) => e.currentTarget.classList.remove('dragging'),
  });

  // ── 뼈대 ──────────────────────────────────────────────
  const build = () => {
    host = document.createElement('div');
    host.id = 'zst-root';
    host.style.cssText = 'all: initial; position: fixed; top: 0; left: 0; width: 0; height: 0; z-index: 2147483000;';
    root = host.attachShadow({ mode: 'open' });
    root.innerHTML = `
      <style>${ZST.theme.css}</style>
      <aside class="panel" data-side="left" hidden aria-label="스토리 타임라인">
        <header class="head">
          <span class="title" title="스토리 타임라인"><span class="t-long">스토리 타임라인</span><span class="t-short">타임라인</span></span>
          <span class="chip count" data-role="turn" hidden></span>
          <span class="chip" data-role="status" data-state="connecting"><i class="dot"></i><span data-role="status-text">연결 중</span></span>
        </header>
        <div class="lead" data-role="left-lead">
          <section class="recap" data-role="recap" hidden aria-label="지난 이야기"></section>
          <section class="draft" data-role="draft" hidden></section>
        </div>
        <div class="body" data-role="left-body"></div>
        <div class="room-off" data-role="room-off" hidden>
          <div class="empty-title">이 채팅방에서는 꺼져 있어요</div>
          <div class="empty-desc">대화를 저장하지 않고 타임라인 기록과 퀘스트도 멈춰요.</div>
          <button type="button" class="btn sm primary" data-act="room-on">이 방에서 켜기</button>
        </div>
        <section class="room-settings" data-role="room-settings" hidden aria-label="이 채팅방 설정"></section>
        <footer class="foot">
          <div class="extract" data-role="extract"></div>
          <div class="foot-row"><span class="foot-text" data-role="room" hidden></span><button type="button" class="link" data-act="room-settings" title="이 채팅방에서 켜고 끌 기능" aria-expanded="false">이 방 설정</button></div>
        </footer>
        <div class="toast" data-role="toast" role="status" aria-live="polite"></div>
      </aside>
      <aside class="panel" data-side="right" hidden aria-label="퀘스트">
        <header class="head">
          <span class="title">퀘스트</span>
        </header>
        <div class="body">
          <section class="qpin" data-role="quests-pinned" hidden></section>
          <section data-role="quests" hidden></section>
          <div class="empty" data-role="quest-empty">
            <div class="empty-icon">${ICON.flag}</div>
            <div class="empty-title">아직 퀘스트가 없어요</div>
            <div class="empty-desc">타임라인에 쌓인 사건들이 서로 이어지면 이야기를 이끌 퀘스트가 여기에 발행돼요.</div>
          </div>
        </div>
        <footer class="foot foot-row">
          <span class="foot-text" data-role="quest-foot"></span>
          <button type="button" class="link" data-role="options">설정</button>
        </footer>
      </aside>
      <div class="edge" data-role="edge" hidden></div>
      <div class="overlay" data-role="srcpop" hidden role="dialog" aria-modal="true" aria-label="저장된 원문"></div>
      <div class="overlay" data-role="clear" hidden role="dialog" aria-modal="true" aria-label="퀘스트 클리어"></div>
    `;
    left = root.querySelector('[data-side="left"]');
    right = root.querySelector('[data-side="right"]');
    root.querySelector('[data-act="room-settings"]').addEventListener('click', () => { state.roomMenu = !state.roomMenu; renderRoomSettings(); });
    root.querySelector('[data-act="room-on"]').addEventListener('click', () => { if (handlers.onRoomSetting) handlers.onRoomSetting('enabled', true); });
    // 입력 칸에서 친 키가 제타 페이지 단축키로 새지 않게 한다
    ['keydown', 'keyup', 'keypress'].forEach((t) => root.addEventListener(t, (ev) => {
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(ev.target.tagName)) ev.stopPropagation();
    }));
    document.documentElement.appendChild(host);
    renderLeft();
  };

  // 제타 제목 줄의 위치(없으면 null). 패널 위쪽 끝과 머리 높이를 이 줄에 맞춘다(D100).
  const headerRect = (r) => {
    const H = ZST.SEL.top.header;
    let el = document.elementFromPoint(r.left + r.width / 2, H.probeY);
    while (el && el !== document.body && el !== document.documentElement) {
      if (el === host || el.tagName === 'IFRAME') return null;
      const b = el.getBoundingClientRect();
      if (b.top <= H.maxTop && b.height >= H.minH && b.height <= H.maxH && b.width >= r.width * 0.8) return b;
      el = el.parentElement;
    }
    return null;
  };

  // 채팅 iframe 기준으로 좌우 빈 공간에 맞춘다
  const layout = () => {
    if (!host) return;
    if (!document.documentElement.contains(host)) document.documentElement.appendChild(host);
    const frame = document.querySelector(ZST.SEL.top.chatFrame);
    const r = frame && frame.getBoundingClientRect();
    const active = !!ZST.room.id && r && r.width > 0;
    if (!active) { left.hidden = true; right.hidden = true; renderEdge(false); return; }

    const gapLeft = r.left - GAP * 2;
    const gapRight = window.innerWidth - r.right - GAP * 2;
    const w = Math.min(MAX_W, gapLeft, gapRight);
    const show = w >= MIN_W;
    left.hidden = !show;
    right.hidden = !show;
    renderEdge(!show);
    if (!show) return;
    left.style.width = right.style.width = `${w}px`;
    left.style.left = `${r.left - GAP - w}px`;
    right.style.left = `${r.right + GAP}px`;
    const hb = headerRect(r);
    [left, right].forEach((p) => {
      if (hb) {
        p.style.setProperty('--top', `${Math.max(0, Math.round(hb.top))}px`);
        p.style.setProperty('--head-h', `${Math.round(hb.height) - 1}px`); // 패널 테두리 1px만큼 뺀다
      } else {
        p.style.removeProperty('--top');
        p.style.removeProperty('--head-h');
      }
    });
    document.documentElement.dataset.zstHeader = hb ? `${Math.round(hb.top)},${Math.round(hb.height)}` : ''; // 자동화 검증용
  };

  const mount = () => {
    if (!host) build();
    layout();
    window.addEventListener('resize', layout);
    clearInterval(timer);
    timer = setInterval(layout, 500); // iframe이 늦게 생기거나 교체되는 경우 대비
  };

  const setStatus = (st, detail) => {
    if (!root) return;
    const chip = root.querySelector('[data-role="status"]');
    chip.dataset.state = st;
    chip.title = detail || '';
    root.querySelector('[data-role="status-text"]').textContent = STATUS_TEXT[st] || st;
    document.documentElement.dataset.zstStatus = st; // 자동화 검증용
  };

  const foot = { roomId: null, saved: null };
  const renderFoot = () => {
    if (!root) return;
    const parts = [];
    if (foot.roomId) parts.push(`채팅방 ${foot.roomId.slice(0, 8)}`);
    if (foot.roomId && foot.saved !== null) parts.push(`저장한 답변 ${foot.saved}개`);
    if (foot.roomId) parts.push(`v${ZST.version}`);
    root.querySelector('[data-role="room"]').textContent = parts.join(' · ');
  };

  const setRoom = (roomId) => {
    foot.roomId = roomId;
    foot.saved = null;
    state.view = null;
    state.draft = null;
    state.toNow = true;
    state.openQuests = new Set();
    state.openEvents = new Set();
    state.seenQuests = new Set();
    state.roomMenu = false;
    state.recap = null;
    renderFoot();
    if (root) { renderLeft(); renderQuests(); renderDraft(); renderClear(); renderRoomSettings(); renderRecap(); }
    layout();
  };

  // FR-07: 이 채팅방에 저장된 AI 답변 수
  const setSaved = (n) => {
    foot.saved = n;
    renderFoot();
    document.documentElement.dataset.zstSaved = String(n); // 자동화 검증용
  };

  const setDemo = (on) => { state.demo = !!on; if (root) renderLeft(); };

  // ── 왼쪽: 스토리 타임라인 = 사건 노선도 (FR-22) ────────
  // 방금 이 답변에서 기록된 사건(FR-03)은 'New'로 강조한다. 다음 답변이 오면 사라진다.
  const isFresh = (ev, v) => ev.recordedTurn === v.turn && ['auto', 'promoted', 'manual'].includes(ev.recordedBy);
  // 같은 장소에서 이어진 사건은 한 역으로 묶는다(D97). 장소가 없는 사건은 앞 역의 장소를 이어받아 그 역에 들어간다.
  // 카드는 제목 한 줄로 접어 두고, 지금 위치·방금 기록된 사건·사용자가 펼친 사건만 요약과 버튼까지 보인다.
  const samePlace = (a, b) => ZST.memKey(a || '') === ZST.memKey(b || '');
  function eventsView(v) {
    if (!v.events.length) return eventsEmpty(v);
    let lastPlace = '';
    const groups = [];
    v.events.forEach((ev) => {
      const place = ev.place || lastPlace;
      if (ev.place) lastPlace = ev.place;
      const g = groups[groups.length - 1];
      if (g && samePlace(g.place, place)) g.items.push({ ev, inherited: !ev.place });
      else groups.push({ place, inherited: !ev.place, items: [{ ev, inherited: !ev.place }] });
    });
    const curId = v.events[v.events.length - 1].id;
    const stopOf = ({ ev, inherited }) => {
      const cur = ev.id === curId;
      const turns = ev.lastTurn && ev.lastTurn !== ev.turn ? `${ev.turn}턴 · ${ev.lastTurn}턴 다시 등장` : `${ev.turn}턴`;
      const fresh = isFresh(ev, v);
      const open = cur || fresh || state.openEvents.has(ev.id);
      const toggle = (e) => {
        if (cur || fresh || (e.target.closest && e.target.closest('button'))) return;
        if (state.openEvents.has(ev.id)) state.openEvents.delete(ev.id); else state.openEvents.add(ev.id);
        renderLeft();
      };
      return h('li', { class: `stop${cur ? ' cur' : ''}${ev.state === 'resolved' ? ' done' : ''}${fresh ? ' fresh' : ''}${open ? ' open' : ''}${inherited ? ' inherited' : ''}`, data: { nodeId: ev.id, kind: 'event', state: ev.state } },
        h('div', { class: 'ev', title: open ? '채팅 입력창으로 끌어다 놓으면 회상 문장이 들어가요' : '눌러서 펼치기', 'aria-expanded': String(open), onclick: toggle, ...draggableCard(ev) },
          h('div', { class: 'ev-head' },
            h('div', { class: 'ev-name' }, ev.name),
            fresh ? h('span', { class: 'fresh-tag', data: { role: 'fresh' } }, ev.recordedBy === 'manual' ? '직접 기억함' : 'New') : null,
            h('span', { class: 'turn' }, turns),
          ),
          h('div', { class: 'ev-text' }, ev.summary),
          // 펼친 카드: 제목이 잘리지 않게 턴·버튼은 아래 줄에 둔다(D100)
          h('div', { class: 'ev-foot' },
            h('span', { class: 'foot-turn' }, turns),
            editedTag(ev),
            h('span', { class: 'card-acts' }, editBtn(ev), sourceBtn(ev), recallBtn(ev)))));
    };
    return h('ol', { class: 'line', data: { role: 'event-line' } }, groups.map((g) => {
      const cur = g.items.some((x) => x.ev.id === curId);
      const done = g.items.every((x) => x.ev.state === 'resolved');
      const first = g.items[0].ev.turn;
      const last = g.items[g.items.length - 1].ev.turn;
      return h('li', { class: `grp${cur ? ' cur' : ''}${done ? ' done' : ''}`, data: { role: 'station' } },
        h('i', { class: 'pin' }),
        h('div', { class: 'place' },
          h('span', { class: `place-name${g.inherited ? ' inherited' : ''}`, title: g.inherited ? '앞 장면의 장소를 이어받았어요' : null }, g.place || '장소 미상'),
          h('span', { class: 'turn' }, first === last ? `${first}턴` : `${first}~${last}턴`),
          cur ? h('span', { class: 'here' }, '지금 위치') : null),
        h('ul', { class: 'evs' }, g.items.map(stopOf)));
    }));
  }

  function eventsEmpty() {
    const canSeed = state.demo;
    return emptyBox(ICON.timeline, '아직 기록된 사건이 없어요', 'AI 답변이 끝나면 이야기의 흐름을 바꾸는 사건이 장소를 따라 알아서 기록돼요. 채팅 글을 골라 직접 기억할 수도 있어요.',
      canSeed ? h('button', { type: 'button', class: 'btn sm', data: { role: 'seed' }, onclick: () => handlers.onSeed && handlers.onSeed() }, '시연용 이야기 불러오기') : null,
      canSeed ? h('div', { class: 'empty-desc' }, '조선시대 RPG 1~41턴의 사건 7개를 채워요.') : null);
  }

  function renderLeft() {
    if (!root) return;
    const v = state.view || { events: [], turn: 0, queued: 0 };
    const turnChip = $('[data-role="turn"]');
    turnChip.hidden = !v.turn;
    turnChip.textContent = `${v.turn}턴`;
    const body = $('[data-role="left-body"]');
    const off = !!(state.view && state.view.settings && !state.view.settings.enabled);
    $('[data-role="room-off"]').hidden = !off;
    body.hidden = off;
    $('[data-role="left-lead"]').hidden = off;
    const top = body.scrollTop;
    body.replaceChildren(...[eventsView(v)].flat());
    if (state.toNow && v.events.length) {
      body.scrollTop = body.scrollHeight; // 노선도는 맨 아래가 지금 위치다
      state.toNow = false;
    } else {
      body.scrollTop = top;
    }
    const d = document.documentElement.dataset; // 자동화 검증용
    d.zstEvents = String(v.events.length);
    d.zstQueued = String(v.queued || 0);
    d.zstFresh = String(v.events.filter((e) => isFresh(e, v)).length);
  }

  // 타임라인의 사건으로 이동해 강조한다(새로 기록, 퀘스트 재료 칩, 지난 이야기)
  function reveal(id) {
    if (!root || !state.view) return;
    const node = state.view.events.find((n) => n.id === id);
    if (!node) return;
    state.toNow = false;
    state.openEvents.add(id);
    renderLeft();
    const el = $(`[data-role="left-body"] [data-node-id="${CSS.escape(id)}"]`);
    if (!el) return;
    el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    flash(el);
  }

  const flash = (el) => {
    el.classList.remove('flash');
    void el.offsetWidth; // 애니메이션 다시 시작
    el.classList.add('flash');
    setTimeout(() => el.classList.remove('flash'), FLASH_MS);
  };

  // 다시 등장한 사건(FR-08)을 살짝 강조한다
  const pulse = (ids) => {
    if (!root) return;
    ids.forEach((id) => {
      const el = $(`[data-role="left-body"] [data-node-id="${CSS.escape(id)}"]`);
      if (el) flash(el);
    });
  };

  // 짧은 알림(회상 넣기 결과 등)
  let toastT = null;
  const toast = (text, tone) => {
    if (!root) return;
    const el = $('[data-role="toast"]');
    el.textContent = text;
    el.dataset.tone = tone || '';
    el.classList.add('on');
    clearTimeout(toastT);
    toastT = setTimeout(() => el.classList.remove('on'), 2200);
  };

  // 퀘스트 시작 문장 / 상황 다시 알리기 문장 (FR-25, FR-27)
  const questText = (id, kind) => {
    const v = state.view;
    const Q = v && v.quests;
    const q = Q && [...Q.pinned, ...Q.active, ...Q.offers].find((x) => x.id === id);
    if (!q) return '';
    return kind === 'start' ? ZST.quests.startText(q) : ZST.quests.situationText(q, v.events, state.recallStyle, v.events);
  };

  const setRecallStyle = (style) => {
    state.recallStyle = ZST.recall.STYLES.includes(style) ? style : 'mix';
  };


  // FR-10: 원래 대화를 찾지 못했을 때 저장된 원문 팝업. info: store.sourceOf + reason
  const openSource = (info) => {
    if (!root || !info) return;
    const box = $('[data-role="srcpop"]');
    const close = () => { box.hidden = true; box.replaceChildren(); };
    const why = info.seeded
      ? '시연용 이야기에서 온 사건이라 원래 대화가 없어요. 저장된 글을 보여 드려요.'
      : info.reason === 'cancelled' ? '찾기를 멈췄어요. 저장된 글을 보여 드려요.'
        : '원래 대화를 찾지 못해 저장된 글을 보여 드려요.';
    const q = stripQuotes(info.quote || '');
    let body;
    if (info.text && q && info.text.includes(q)) {
      const i = info.text.indexOf(q);
      body = h('p', { class: 'src-text' }, info.text.slice(0, i), h('mark', null, q), info.text.slice(i + q.length));
    } else {
      body = h('p', { class: 'src-text' }, q ? h('mark', null, q) : '', info.text && info.text !== q ? [h('br'), h('br'), info.text] : null);
    }
    box.replaceChildren(h('div', { class: 'srcpop', data: { nodeId: info.id } },
      h('div', { class: 'src-head' }, h('span', { class: 'badge' }, '저장된 원문'),
        h('button', { type: 'button', class: 'x', 'aria-label': '닫기', html: ICON.x, data: { act: 'src-close' }, onclick: close })),
      h('div', { class: 'src-name' }, info.name),
      h('div', { class: 'src-meta' }, [`${info.turn}턴`, info.place].filter(Boolean).join(' · ')),
      body,
      h('div', { class: 'src-why' }, why),
      h('button', { type: 'button', class: 'btn primary wide', data: { act: 'src-ok' }, onclick: close }, '닫기')));
    box.hidden = false;
    box.onclick = (e) => { if (e.target === box) close(); };
    box.querySelector('[data-act="src-ok"]').focus({ preventScroll: true });
  };


  // ── 채팅방 설정 (FR-12) ───────────────────────────────
  const ROOM_OPTS = [
    ['enabled', '이 방에서 켜기', '끄면 대화를 저장하지 않아요'],
    ['autoRecord', '자동 기록', '답변마다 사건을 찾아 타임라인에 기록해요'],
    ['quests', '퀘스트 발행', '이어지는 사건들로 퀘스트를 발행해요'],
  ];
  function renderRoomSettings() {
    if (!root) return;
    const box = $('[data-role="room-settings"]');
    const btn = root.querySelector('[data-act="room-settings"]');
    btn.setAttribute('aria-expanded', String(state.roomMenu));
    btn.hidden = !foot.roomId;
    box.hidden = !state.roomMenu || !foot.roomId;
    if (box.hidden) return;
    const st = (state.view && state.view.settings) || { enabled: true, autoRecord: true, quests: true };
    box.replaceChildren(
      h('div', { class: 'rs-head' }, h('b', null, '이 채팅방 설정'),
        h('button', { type: 'button', class: 'x', 'aria-label': '닫기', html: ICON.x, onclick: () => { state.roomMenu = false; renderRoomSettings(); } })),
      ...ROOM_OPTS.map(([key, label, desc]) => h('button', {
        type: 'button', class: 'rs-row', role: 'switch', 'aria-checked': String(!!st[key]), data: { key },
        disabled: key !== 'enabled' && !st.enabled ? true : null,
        onclick: () => { if (handlers.onRoomSetting) handlers.onRoomSetting(key, !st[key]); },
      }, h('span', { class: 'rs-text' }, h('span', { class: 'rs-label' }, label), h('span', { class: 'rs-desc' }, desc)), h('i', { class: 'sw' }))));
  }

  // ── 지난 이야기 (FR-29) ───────────────────────────────
  const setRecap = (recap) => { state.recap = recap; renderRecap(); };
  function renderRecap() {
    if (!root) return;
    const box = $('[data-role="recap"]');
    const r = state.recap;
    box.hidden = !r;
    if (!r) { box.replaceChildren(); return; }
    box.replaceChildren(
      h('div', { class: 'q-k' }, h('span', { class: 'ico-s', html: ICON.timeline }), h('span', { class: 'recap-title' }, `지난 이야기 · ${r.hours >= 24 ? `${Math.floor(r.hours / 24)}일` : `${r.hours}시간`} 만이에요`),
        h('button', { type: 'button', class: 'x', 'aria-label': '닫기', html: ICON.x, data: { act: 'recap-close' }, onclick: () => setRecap(null) })),
      h('ol', { class: 'recap-list' }, r.events.map((e) => h('li', {
        class: 'recap-ev', role: 'button', tabindex: '0', onclick: () => reveal(e.id),
      }, h('span', { class: 'recap-turn' }, `${e.turn}턴${e.place ? ` · ${e.place}` : ''}`), h('span', null, e.name)))),
      r.here ? h('div', { class: 'recap-here' }, h('span', { class: 'ico-s', html: ICON.pin }), `지금 위치 · ${r.here}`) : null,
      ...r.quests.map((q) => h('div', { class: 'recap-q' }, h('span', { class: 'ico-s', html: ICON.star }), `${q.title} ${q.done}/${q.total}`)));
  }

  // ── 좁은 창: 중요 퀘스트 가장자리 배지 (FR-27) ────────
  let edgeOn = false;
  function renderEdge(panelsHidden = edgeOn) {
    if (!root) return;
    edgeOn = panelsHidden;
    const box = $('[data-role="edge"]');
    const pinned = (state.view && state.view.quests && state.view.quests.pinned) || [];
    const show = panelsHidden && !!ZST.room.id && pinned.length > 0 && !(state.view.settings && !state.view.settings.enabled);
    box.hidden = !show;
    if (!show) { box.replaceChildren(); return; }
    box.replaceChildren(...pinned.map((q) => {
      const done = q.conds.filter((c) => c.done).length;
      return h('div', { class: 'edge-q', tabindex: '0', 'aria-label': `중요 퀘스트 ${q.title} ${done}/${q.conds.length}`, title: q.conds.map((c) => `${c.done ? '✓' : '○'} ${c.text}`).join('\n') },
        h('span', { class: 'ico-s', html: ICON.star }), h('span', { class: 'edge-title' }, q.title), h('span', { class: 'edge-n' }, `${done}/${q.conds.length}`));
    }));
  }

  // ── 고치기 카드 (FR-11) ───────────────────────────────
  function openEdit(id) {
    const n = nodeById(id);
    if (!n) return;
    state.draft = { status: 'edit', node: n, confirmDelete: false };
    renderDraft();
  }

  // ── 오른쪽: 퀘스트 (FR-25 발행, FR-26 진행, FR-27 고정) ──
  const call = (name, ...args) => (e) => { if (e) e.stopPropagation(); if (handlers[name]) handlers[name](...args); };
  const nodeById = (id) => state.view && state.view.events.find((n) => n.id === id);
  // 퀘스트를 만든 사건들(서로 다른 턴). 누르면 타임라인의 그 역으로 간다.
  const materialChips = (q) => h('div', { class: 'from', data: { role: 'materials' } }, h('span', { class: 'from-label' }, '이어진 사건'), q.materials.map((id, i) => {
    const n = nodeById(id);
    const name = n ? n.name : q.materialNames[i];
    return h('button', {
      type: 'button', class: 'evchip', data: { goto: id }, title: n ? `타임라인에서 ${name} 보기` : name,
      onclick: (e) => { e.stopPropagation(); if (n) reveal(id); },
    }, h('span', { class: 'ico-s', html: ICON.flag }), n ? `${name} · ${n.turn}턴` : name);
  }));

  // 처음 보이는 카드만 미끄러져 들어온다(다시 그릴 때마다 깜빡이지 않게)
  const enter = (key) => {
    if (state.seenQuests.has(key)) return '';
    state.seenQuests.add(key);
    return ' in';
  };

  function offerCard(q) {
    return h('article', { class: `quest offer${enter(`o:${q.id}`)}`, data: { questId: q.id, status: 'offered' } },
      h('div', { class: 'q-k' }, h('span', { class: 'ico-s', html: ICON.quest }), '이어지는 사건에서 생긴 퀘스트',
        h('button', { type: 'button', class: 'x', 'aria-label': `${q.title} 거절`, title: '이 퀘스트는 받지 않기', html: ICON.x, data: { act: 'decline' }, onclick: call('onQuestDecline', q.id) })),
      h('div', { class: 'q-title' }, q.title),
      q.desc ? h('div', { class: 'q-desc' }, q.desc) : null,
      materialChips(q),
      h('div', { class: 'acts' },
        h('button', { type: 'button', class: 'btn sm ghost', data: { act: 'later' }, onclick: call('onQuestLater', q.id) }, '나중에'),
        h('button', { type: 'button', class: 'btn sm primary', data: { act: 'accept' }, onclick: (e) => { state.openQuests.add(q.id); call('onQuestAccept', q.id)(e); } }, '수락')));
  }

  function activeCard(q, pinned, finishing = false) {
    const done = q.conds.filter((c) => c.done).length;
    const open = pinned || finishing || state.openQuests.has(q.id);
    const pct = Math.round((done / q.conds.length) * 100);
    const toggleOpen = () => {
      if (pinned) return;
      if (state.openQuests.has(q.id)) state.openQuests.delete(q.id); else state.openQuests.add(q.id);
      renderQuests();
    };
    return h('article', { class: `quest active${pinned ? ' pinned' : ''}${open ? ' open' : ''}${finishing ? ' finishing' : ''}${enter(`a:${q.id}`)}`, data: { questId: q.id, status: finishing ? 'finishing' : 'active' } },
      h('div', { class: 'q-k' }, h('span', { class: 'ico-s', html: ICON.quest }), finishing ? '조건을 모두 채웠어요!' : pinned ? '중요 퀘스트' : '진행 중인 퀘스트',
        h('span', { class: 'q-count' }, `${done}/${q.conds.length}`),
        h('button', {
          type: 'button', class: `star${q.starred ? ' on' : ''}`, html: ICON.star, data: { act: 'star' }, 'aria-pressed': String(!!q.starred),
          'aria-label': q.starred ? '고정 풀기' : '중요 퀘스트로 고정', title: q.starred ? '고정 풀기' : '중요 퀘스트로 맨 위에 고정',
          onclick: call('onQuestStar', q.id, !q.starred),
        })),
      h('div', { class: `q-title${pinned ? '' : ' fold'}`, role: pinned ? null : 'button', tabindex: pinned ? null : '0', 'aria-expanded': pinned ? null : String(open), onclick: toggleOpen,
        onkeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggleOpen(); } } }, q.title),
      h('div', { class: 'bar', data: { role: 'progress' }, 'aria-label': `조건 ${q.conds.length}개 중 ${done}개 완료` }, h('i', { style: `width:${pct}%` })),
      open ? [
        q.desc ? h('div', { class: 'q-desc' }, q.desc) : null,
        h('ul', { class: 'conds' }, q.conds.map((c) => h('li', {
          class: `${c.done ? 'ok' : ''}${finishing && c.done && c.doneTurn === q.clearedTurn ? ' just' : ''}`, role: 'checkbox', tabindex: '0', 'aria-checked': String(c.done), data: { cond: String(c.id), manual: c.manual ? '1' : '' },
          title: c.manual ? '손으로 바꾼 조건이에요' : c.done ? `${c.doneTurn}턴에 이뤄졌어요` : '눌러서 직접 체크해요',
          onclick: call('onCondToggle', q.id, c.id),
          onkeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); call('onCondToggle', q.id, c.id)(e); } },
        }, h('span', { class: 'box' }), h('span', { class: 'cond-text' }, c.text), c.done && c.doneTurn ? h('span', { class: 'cond-turn' }, `${c.doneTurn}턴`) : null))),
        materialChips(q),
        finishing ? null : h('div', { class: 'acts' },
          h('button', { type: 'button', class: 'btn sm ghost', data: { act: 'abandon' }, onclick: call('onQuestAbandon', q.id) }, '포기'),
          q.start && !q.startUsed
            ? h('button', { type: 'button', class: 'btn sm primary', data: { act: 'start' }, onclick: call('onQuestText', q.id, 'start') }, '시작 문장 넣기')
            : h('button', { type: 'button', class: 'btn sm', data: { act: 'situation' }, title: '목표와 이어진 사건을 회상 문장으로 묶어 입력창에 넣어요', onclick: call('onQuestText', q.id, 'situation') }, '상황 다시 알리기')),
      ] : null);
  }

  function laterRow(q) {
    return h('li', { class: 'later', data: { questId: q.id, status: 'later' } },
      h('span', { class: 'later-title' }, q.title),
      h('button', { type: 'button', class: 'btn xs', data: { act: 'accept' }, onclick: (e) => { state.openQuests.add(q.id); call('onQuestAccept', q.id)(e); } }, '수락'),
      h('button', { type: 'button', class: 'x', 'aria-label': `${q.title} 거절`, html: ICON.x, data: { act: 'decline' }, onclick: call('onQuestDecline', q.id) }));
  }

  function renderQuests() {
    if (!root) return;
    const Q = (state.view && state.view.quests) || { pinned: [], offers: [], active: [], later: [] };
    const hold = clearHold && Q.clearQuest && Q.clearQuest.id === clearHold ? Q.clearQuest : null; // 방금 클리어: 체크된 모습을 잠깐 남긴다
    const pinned = hold && hold.starred ? [...Q.pinned, hold] : Q.pinned;
    const active = hold && !hold.starred ? [...Q.active, hold] : Q.active;
    const pin = $('[data-role="quests-pinned"]');
    pin.replaceChildren(...pinned.map((q) => activeCard(q, true, q === hold)));
    pin.hidden = !pinned.length;
    const box = $('[data-role="quests"]');
    const parts = [];
    if (Q.offers.length) parts.push(h('div', { class: 'sec' }, '새 퀘스트'), ...Q.offers.map(offerCard));
    if (active.length) parts.push(h('div', { class: 'sec' }, '진행 중인 퀘스트'), ...active.map((q) => activeCard(q, false, q === hold)));
    if (Q.later.length) parts.push(h('div', { class: 'sec' }, '나중에 볼 퀘스트'), h('ul', { class: 'later-list' }, Q.later.map(laterRow)));
    box.replaceChildren(...parts);
    box.hidden = !parts.length;
    const off = !!(state.view && state.view.settings && !state.view.settings.enabled);
    $('[data-role="quest-empty"]').hidden = !!(parts.length || pinned.length);
    $('[data-role="quest-foot"]').textContent = off ? '이 채팅방에서는 꺼져 있어요' : Q.cleared ? `클리어한 퀘스트 ${Q.cleared}개` : '';
    renderEdge();
    const d = document.documentElement.dataset; // 자동화 검증용
    d.zstQuests = `${Q.pinned.length + Q.active.length}/${Q.offers.length}/${Q.later.length}`;
  }

  // ── 클리어 카드 (FR-28) ───────────────────────────────
  // 화면에 진행 카드로 보이던 퀘스트가 방금 클리어되면, 마지막 조건이 체크된 카드를 잠깐 보여 준 뒤 클리어 카드를 띄운다(D93).
  // 새로고침 뒤처럼 진행 카드를 본 적 없는 클리어는 바로 띄운다.
  const CLEAR_HOLD_MS = 1400;
  let clearShown = null, clearHold = null, clearTimer = null;
  function holdClear(prev, next) {
    const c = next && next.quests && next.quests.clearCard;
    if (!c || clearShown === c.id || clearHold === c.id) return;
    const P = prev && prev.quests;
    const wasLive = !!P && [...P.pinned, ...P.active].some((q) => q.id === c.id);
    if (!wasLive) return;
    clearHold = c.id;
    clearTimeout(clearTimer);
    clearTimer = setTimeout(() => { clearTimer = null; clearHold = null; renderQuests(); renderClear(); }, CLEAR_HOLD_MS);
  }
  function renderClear() {
    if (!root) return;
    const box = $('[data-role="clear"]');
    const c = state.view && state.view.quests && state.view.quests.clearCard;
    if (!c) { box.hidden = true; box.replaceChildren(); clearShown = null; return; }
    if (clearShown === c.id || clearHold === c.id) return;
    clearShown = c.id;
    const close = () => { box.hidden = true; if (handlers.onClearClose) handlers.onClearClose(c.id); };
    // D83: 이야기가 아직 이어진다면 퀘스트를 진행 중으로 되돌린다
    const undo = () => { box.hidden = true; clearShown = null; if (handlers.onClearUndo) handlers.onClearUndo(c.id); };
    const grad = c.steps.map((x) => emoColor(x.emotion)).join(', ');
    box.replaceChildren(h('div', { class: 'clear', data: { questId: c.id } },
      h('span', { class: 'badge' }, '퀘스트 클리어'),
      h('h2', null, c.title),
      h('div', { class: 'sub' }, c.startTurn === c.endTurn ? `${c.endTurn}턴에 이야기가 끝났어요` : `${c.startTurn}턴에 시작된 이야기가 ${c.endTurn}턴에 끝났어요`),
      h('div', { class: 'journey', data: { role: 'clear-journey' }, vars: { '--grad': c.steps.length > 1 ? `linear-gradient(90deg, ${grad})` : emoColor(c.steps[0] ? c.steps[0].emotion : 'joy') } },
        c.steps.map((x) => h('div', { class: 'jstep', vars: { '--emo': emoColor(x.emotion) } },
          h('div', { class: 'd' }, String(x.turn)),
          h('b', null, ZST.EMO.info[x.emotion].ko),
          h('span', null, x.place ? [x.place, h('br'), x.line] : x.line)))),
      h('div', { class: 'clear-from', data: { role: 'clear-from' } }, `${c.materials.map((m) => `${m.turn}턴 ${m.name}`).join(' + ')}에서 시작된 이야기예요.`),
      (c.proof || []).length ? h('ul', { class: 'proof', data: { role: 'clear-proof' } }, c.proof.map((p) => h('li', null,
        h('b', null, `✓ ${p.text}`),
        p.evidence ? h('span', null, `“${p.evidence}”`) : p.manual ? h('span', null, '직접 체크했어요') : null))) : null,
      h('button', { type: 'button', class: 'btn primary wide', data: { act: 'clear-close' }, onclick: close }, '타임라인에서 보기'),
      h('button', { type: 'button', class: 'btn ghost wide undo', data: { act: 'clear-undo' }, onclick: undo }, '아직 안 끝났어요')));
    box.hidden = false;
    box.querySelector('[data-act="clear-close"]').focus({ preventScroll: true });
  }

  // 저장소의 화면용 값(store.view)으로 양쪽 패널을 다시 그린다
  const render = (view) => {
    if (view && view.events.length && !(state.view && state.view.events.length)) state.toNow = true; // 첫 사건이 생기면(불러오기 포함)
    holdClear(state.view, view);
    state.view = view;
    if (view) setSaved(view.aiCount);
    renderLeft();
    renderQuests();
    renderClear();
    renderRoomSettings();
  };

  const setExtractState = (st) => {
    if (!root) return;
    const box = root.querySelector('[data-role="extract"]');
    box.dataset.state = st ? st.state : '';
    if (!st) box.textContent = '';
    else if (st.state === 'running') box.textContent = '이번 답변에서 사건을 찾는 중이에요…';
    else if (st.state === 'error') box.textContent = `추출 실패 · ${st.error}`;
    else {
      const src = { claude: 'Claude', gemini: 'Gemini', local: '온디바이스' }[st.source] || '데모 모드';
      const parts = [st.recorded && `새로 기록 ${st.recorded}개`, st.merged && `다시 등장 ${st.merged}개`].filter(Boolean);
      box.textContent = parts.length ? `${src} · ${parts.join(' · ')}` : `${src} · 이번 답변에는 새로 기록할 사건이 없어요`;
    }
    document.documentElement.dataset.zstExtract = st ? st.state : ''; // 자동화 검증용
  };

  // ── 왼쪽: 직접 기억하기 확인 카드 (FR-04) ────────────
  // draft: { status: 'loading' | 'ready', selection, ref, node, error }
  const openDraft = (selection, ref) => {
    state.draft = { status: 'loading', selection, ref, node: null, error: null };
    renderDraft();
  };
  const fillDraft = (node, error) => {
    if (!state.draft) return;
    state.draft.status = 'ready';
    state.draft.node = node;
    state.draft.error = error || null;
    renderDraft();
  };
  const closeDraft = () => {
    state.draft = null;
    renderDraft();
  };

  // FR-11 고치기 카드: 이름·사연·장소·상태·지금 감정. 지우기는 두 번 눌러 확인(지운 사건은 다시 기록하지 않는다).
  function renderEdit(box, d) {
    const n = d.node;
    const seg = (field, options, cur, onPick) => h('div', { class: 'seg', role: 'radiogroup', data: { field } }, options.map(([val, label]) => h('button', {
      type: 'button', role: 'radio', class: 'seg-btn', 'aria-checked': String(val === cur), data: { value: String(val) },
      onclick: (e) => {
        e.currentTarget.parentElement.querySelectorAll('.seg-btn').forEach((b) => b.setAttribute('aria-checked', String(b === e.currentTarget)));
        onPick(val);
      },
    }, label)));
    const v = { state: n.state, emotion: n.emotion.emotion, intensity: n.emotion.intensity };
    const err = h('div', { class: 'draft-err', data: { role: 'draft-error' }, hidden: !d.error }, d.error || '');
    const nameInput = h('input', { type: 'text', data: { field: 'name' }, maxlength: '40', value: n.name });
    const summaryInput = h('textarea', { data: { field: 'summary' }, rows: '3', maxlength: '200' });
    summaryInput.value = n.summary || '';
    const placeInput = h('input', { type: 'text', data: { field: 'place' }, maxlength: '30', value: n.place || '', placeholder: '예: 주막' });
    const emoSelect = h('select', { data: { field: 'emotion' } }, ZST.EMO.keys.map((k) => h('option', { value: k, selected: k === v.emotion }, ZST.EMO.info[k].ko)));
    emoSelect.addEventListener('change', () => { v.emotion = emoSelect.value; });
    const del = h('button', {
      type: 'button', class: `btn sm ghost danger${d.confirmDelete ? ' armed' : ''}`, data: { act: 'delete' },
      onclick: () => {
        if (!d.confirmDelete) { d.confirmDelete = true; del.textContent = '정말 지울까요?'; del.classList.add('armed'); return; }
        if (handlers.onDelete) handlers.onDelete(n.id);
      },
    }, d.confirmDelete ? '정말 지울까요?' : '지우기');
    const save = () => {
      const name = ZST.norm(nameInput.value);
      if (!name) { err.hidden = false; err.textContent = '이름을 적어 주세요.'; nameInput.focus(); return; }
      if (handlers.onEditSave) handlers.onEditSave(n.id, { name, summary: summaryInput.value, place: placeInput.value, state: v.state, emotion: v.emotion, intensity: v.intensity });
    };
    box.replaceChildren(
      h('div', { class: 'draft-head' }, h('span', { class: 'draft-title' }, '사건 고치기'),
        h('button', { type: 'button', class: 'x', 'aria-label': '닫기', html: ICON.x, onclick: closeDraft })),
      err,
      h('label', { class: 'field' }, h('span', null, '이름'), nameInput),
      h('label', { class: 'field' }, h('span', null, '무슨 일이 있었나요'), summaryInput),
      h('label', { class: 'field' }, h('span', null, '장소'), placeInput),
      h('div', { class: 'field' }, h('span', null, '상태'), seg('state', ZST.EVENT_STATE.keys.map((k) => [k, ZST.EVENT_STATE.ko[k]]), v.state, (x) => { v.state = x; })),
      h('div', { class: 'field' }, h('span', null, '지금 감정'),
        h('div', { class: 'emo-row' }, emoSelect, seg('intensity', [[1, '약'], [2, '중'], [3, '강']], v.intensity, (x) => { v.intensity = x; }))),
      h('div', { class: 'edit-note' }, '고친 칸은 이야기가 이어져도 자동으로 바뀌지 않아요.'),
      h('div', { class: 'acts' }, del, h('span', { class: 'grow' }),
        h('button', { type: 'button', class: 'btn sm ghost', data: { act: 'cancel' }, onclick: closeDraft }, '취소'),
        h('button', { type: 'button', class: 'btn sm primary', data: { act: 'save' }, onclick: save }, '저장')),
    );
    nameInput.focus({ preventScroll: true });
  }

  function renderDraft() {
    if (!root) return;
    const box = $('[data-role="draft"]');
    const d = state.draft;
    box.hidden = !d;
    document.documentElement.dataset.zstDraft = d ? d.status : ''; // 자동화 검증용
    if (!d) { box.replaceChildren(); return; }
    if (d.status === 'edit') { renderEdit(box, d); return; }
    const src = h('div', { class: 'draft-src' }, `“${d.selection.length > 60 ? `${d.selection.slice(0, 60)}…` : d.selection}”`);
    const headEl = h('div', { class: 'draft-head' }, h('span', { class: 'draft-title' }, '직접 기억하기'),
      h('button', { type: 'button', class: 'x', 'aria-label': '닫기', html: ICON.x, onclick: closeDraft }));
    if (d.status === 'loading') {
      box.replaceChildren(headEl, src, h('div', { class: 'draft-loading' }, '고른 글로 내용을 채우는 중이에요…'));
      return;
    }
    const n = d.node || { kind: 'event', name: '', summary: '', place: '', emotion: { speaker: ZST.NARRATOR, emotion: 'anticipation', intensity: 1 } };
    const draft = { emotion: n.emotion.emotion, intensity: n.emotion.intensity };
    const seg = (field, options, cur, onPick) => h('div', { class: 'seg', role: 'radiogroup', data: { field } }, options.map(([val, label]) => h('button', {
      type: 'button', role: 'radio', class: 'seg-btn', 'aria-checked': String(val === cur), data: { value: String(val) },
      onclick: (e) => {
        e.currentTarget.parentElement.querySelectorAll('.seg-btn').forEach((b) => b.setAttribute('aria-checked', String(b === e.currentTarget)));
        onPick(val);
      },
    }, label)));
    const summaryLabel = h('span', null, '무슨 일이 있었나요');
    const placeRow = h('label', { class: 'field' }, h('span', null, '장소'),
      h('input', { type: 'text', data: { field: 'place' }, maxlength: '30', value: n.place || '', placeholder: '예: 주막' }));
    const err = h('div', { class: 'draft-err', data: { role: 'draft-error' }, hidden: !d.error }, d.error ? `자동으로 채우지 못했어요 · ${d.error}` : '');
    const nameInput = h('input', { type: 'text', data: { field: 'name' }, maxlength: '40', value: n.name || '', placeholder: '예: 장부 감추기' });
    const summaryInput = h('textarea', { data: { field: 'summary' }, rows: '2', maxlength: '200' });
    summaryInput.value = n.summary || '';
    const emoSelect = h('select', { data: { field: 'emotion' } }, ZST.EMO.keys.map((k) => h('option', { value: k, selected: k === draft.emotion }, ZST.EMO.info[k].ko)));
    emoSelect.addEventListener('change', () => { draft.emotion = emoSelect.value; });

    const save = () => {
      const name = ZST.norm(nameInput.value);
      if (!name) { err.hidden = false; err.textContent = '이름을 적어 주세요.'; nameInput.focus(); return; }
      const out = {
        ...n,
        kind: 'event',
        name,
        summary: ZST.norm(summaryInput.value) || name,
        place: ZST.norm(placeRow.querySelector('input').value),
        emotion: { speaker: n.emotion.speaker || ZST.NARRATOR, emotion: draft.emotion, intensity: draft.intensity },
        quote: n.quote || d.selection,
        reinject: n.reinject || ZST.norm(summaryInput.value) || name,
      };
      if (handlers.onDraftSave) handlers.onDraftSave(out, d.ref);
    };

    box.replaceChildren(
      headEl, src, err,
      h('label', { class: 'field' }, h('span', null, '이름'), nameInput),
      h('label', { class: 'field' }, summaryLabel, summaryInput),
      placeRow,
      h('div', { class: 'field' }, h('span', null, '감정'),
        h('div', { class: 'emo-row' }, emoSelect, seg('intensity', [[1, '약'], [2, '중'], [3, '강']], draft.intensity, (x) => { draft.intensity = x; }))),
      h('div', { class: 'acts' },
        h('button', { type: 'button', class: 'btn sm ghost', data: { act: 'cancel' }, onclick: closeDraft }, '취소'),
        h('button', { type: 'button', class: 'btn sm primary', data: { act: 'save' }, onclick: save }, '저장')),
    );
    nameInput.focus({ preventScroll: true });
  }

  const on = (name, fn) => { handlers[name] = fn; };
  const onOpenOptions = (fn) => {
    if (!root) build();
    root.querySelector('[data-role="options"]').addEventListener('click', fn);
  };

  return {
    mount, layout, setStatus, setRoom, setSaved, setDemo, render, reveal, pulse, toast, setRecallStyle, recallText, questText, openSource, setRecap, recallStyle: () => state.recallStyle, setExtractState,
    openDraft, fillDraft, closeDraft, on, onOpenOptions,
  };
})();
