// 채팅 열 좌우의 패널. 왼쪽 = 스토리 타임라인(사건 노선도 FR-22 · 물품 도감 FR-23), 오른쪽 = 새 기억(후보 FR-03 · 수동 추가 FR-04).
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
    spark: svg('<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/><path d="M19 17l.7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7z"/>'),
    book: svg('<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5z"/><path d="M4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5"/>'),
    knife: svg('<path d="M14 4l6 6-9 9-3-3z"/><path d="M8 16l-4 4"/>'),
    ring: svg('<circle cx="12" cy="14" r="6"/><path d="M9 5l3-3 3 3-3 3z"/>'),
    box: svg('<path d="M21 8l-9-5-9 5 9 5z"/><path d="M3 8v8l9 5 9-5V8"/><path d="M12 13v8"/>'),
    lock: svg('<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>'),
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
  // 물품 이름으로 고르는 종류 아이콘 (노드 이미지 FR-13 전까지)
  const itemIcon = (name) => {
    if (/장부|책|편지|서찰|서신|족자|지도|문서|일기/.test(name)) return ICON.book;
    if (/검|칼|도$|장도|비수|창|활/.test(name)) return ICON.knife;
    if (/반지|가락지|비녀|목걸이|팔찌|노리개/.test(name)) return ICON.ring;
    return ICON.box;
  };

  let host, root, left, right, timer;
  const state = { tab: 'events', onlyOpen: false, view: null, demo: false, draft: null, toNow: true, recallStyle: 'mix', openQuests: new Set(), seenQuests: new Set(), roomMenu: false, recap: null }; // toNow: 다음 그리기에서 노선도 맨 아래(지금 위치)로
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
  const emoChip = (e) => h('span', { class: 'emo-chip', vars: { '--emo': emoColor(e.emotion) } }, ZST.EMO.info[e.emotion].ko);
  const stripQuotes = (s) => ZST.norm(s).replace(/^["'“‘(]+|["'”’)]+$/g, '');
  const linked = (a, b) => [b.name, ...(b.aliases || [])].some((x) => (a.links || []).some((l) => ZST.memKey(l) === ZST.memKey(x)));
  const related = (node, pool) => pool.filter((o) => linked(node, o) || linked(o, node));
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
  const editedTag = (n) => (n.edited && Object.keys(n.edited).length ? h('span', { class: 'edited-tag', title: '손으로 고친 기억이에요. 자동으로 덮어쓰지 않아요.' }, '고침') : null);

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
        <nav class="tabs" role="tablist">
          <button type="button" class="tab" role="tab" data-tab="events">사건 <span class="n" data-role="events-n">0</span></button>
          <button type="button" class="tab" role="tab" data-tab="items">물품 <span class="n" data-role="items-n">0</span></button>
        </nav>
        <div class="body" data-role="left-body"></div>
        <div class="room-off" data-role="room-off" hidden>
          <div class="empty-title">이 채팅방에서는 꺼져 있어요</div>
          <div class="empty-desc">대화를 저장하지 않고 밑줄·퀘스트도 보이지 않아요.</div>
          <button type="button" class="btn sm primary" data-act="room-on">이 방에서 켜기</button>
        </div>
        <section class="room-settings" data-role="room-settings" hidden aria-label="이 채팅방 설정"></section>
        <footer class="foot foot-row"><span class="foot-text" data-role="room"></span><button type="button" class="link" data-act="room-settings" title="이 채팅방에서 켜고 끌 기능" aria-expanded="false">이 방 설정</button></footer>
        <div class="toast" data-role="toast" role="status" aria-live="polite"></div>
      </aside>
      <aside class="panel" data-side="right" hidden aria-label="이야기 잇기">
        <header class="head">
          <span class="title">이야기 잇기</span>
          <span class="chip count" data-role="count">0</span>
        </header>
        <div class="body">
          <section class="recap" data-role="recap" hidden aria-label="지난 이야기"></section>
          <section class="qpin" data-role="quests-pinned" hidden></section>
          <section class="draft" data-role="draft" hidden></section>
          <section data-role="quests" hidden></section>
          <div class="sec" data-role="cand-title" hidden>새 기억 <span class="sec-note">흐릿함 = 제안</span></div>
          <div class="empty" data-role="suggest-empty">
            <div class="empty-icon">${ICON.spark}</div>
            <div class="empty-title">새 기억을 기다리는 중이에요</div>
            <div class="empty-desc">AI 답변이 끝나면 기억해 둘 만한 사건과 물품이 여기에 떠요. 기억이 쌓이면 이야기를 이끌 퀘스트도 생겨요.</div>
          </div>
          <ul class="list" data-role="suggest-list" hidden></ul>
        </div>
        <footer class="foot foot-row">
          <span class="extract" data-role="extract"></span>
          <button type="button" class="link" data-role="options">설정</button>
        </footer>
      </aside>
      <div class="edge" data-role="edge" hidden></div>
      <div class="overlay" data-role="srcpop" hidden role="dialog" aria-modal="true" aria-label="저장된 원문"></div>
      <div class="overlay" data-role="clear" hidden role="dialog" aria-modal="true" aria-label="퀘스트 클리어"></div>
    `;
    left = root.querySelector('[data-side="left"]');
    right = root.querySelector('[data-side="right"]');
    root.querySelectorAll('.tab').forEach((b) => b.addEventListener('click', () => setTab(b.dataset.tab)));
    root.querySelector('[data-act="room-settings"]').addEventListener('click', () => { state.roomMenu = !state.roomMenu; renderRoomSettings(); });
    root.querySelector('[data-act="room-on"]').addEventListener('click', () => { if (handlers.onRoomSetting) handlers.onRoomSetting('enabled', true); });
    // 입력 칸에서 친 키가 제타 페이지 단축키로 새지 않게 한다
    ['keydown', 'keyup', 'keypress'].forEach((t) => root.addEventListener(t, (ev) => {
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(ev.target.tagName)) ev.stopPropagation();
    }));
    document.documentElement.appendChild(host);
    renderLeft();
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
    state.seenQuests = new Set();
    state.roomMenu = false;
    state.recap = null;
    renderFoot();
    if (root) { renderLeft(); renderRight(); renderDraft(); renderClear(); renderRoomSettings(); renderRecap(); }
    layout();
  };

  // FR-07: 이 채팅방에 저장된 AI 답변 수
  const setSaved = (n) => {
    foot.saved = n;
    renderFoot();
    document.documentElement.dataset.zstSaved = String(n); // 자동화 검증용
  };

  const setDemo = (on) => { state.demo = !!on; if (root) renderLeft(); };

  // ── 왼쪽: 사건 노선도 (FR-22) ─────────────────────────
  function eventsView(v) {
    if (!v.events.length) return eventsEmpty(v);
    // 장소가 없는 사건은 앞 역의 장소를 흐리게 이어받는다
    let lastPlace = '';
    const stations = v.events.map((ev) => {
      const inherited = !ev.place;
      const place = ev.place || lastPlace;
      if (ev.place) lastPlace = ev.place;
      return { ev, place, inherited };
    });
    const curId = v.events[v.events.length - 1].id;
    const list = state.onlyOpen ? stations.filter((s) => s.ev.state !== 'resolved') : stations;

    const filter = h('div', { class: 'filter' },
      h('span', null, '장소를 따라 이어진 사건'),
      h('button', {
        type: 'button', class: `toggle${state.onlyOpen ? ' on' : ''}`, data: { role: 'open-only' }, 'aria-pressed': String(state.onlyOpen),
        onclick: () => { state.onlyOpen = !state.onlyOpen; renderLeft(); },
      }, '진행 중만'));

    const line = h('ol', { class: 'line', data: { role: 'event-line' } }, list.map(({ ev, place, inherited }) => {
      const cur = ev.id === curId;
      const turns = ev.lastTurn && ev.lastTurn !== ev.turn ? `${ev.turn}턴 · ${ev.lastTurn}턴 다시 등장` : `${ev.turn}턴`;
      const items = related(ev, v.items);
      return h('li', { class: `stop${cur ? ' cur' : ''}${ev.state === 'resolved' ? ' done' : ''}`, data: { nodeId: ev.id, kind: 'event' } },
        h('i', { class: 'pin' }),
        h('div', { class: 'place' },
          h('span', { class: `place-name${inherited ? ' inherited' : ''}`, title: inherited ? '앞 장면의 장소를 이어받았어요' : null }, place || '장소 미상'),
          h('span', { class: 'turn' }, turns),
          cur ? h('span', { class: 'here' }, '지금 위치') : null),
        h('div', { class: 'ev', vars: { '--emo': emoColor(ev.emotion.emotion) }, title: '채팅 입력창으로 끌어다 놓으면 회상 문장이 들어가요', ...draggableCard(ev) },
          h('div', { class: 'ev-head' }, h('div', { class: 'ev-name' }, ev.name), h('span', { class: 'card-acts' }, editBtn(ev), sourceBtn(ev), recallBtn(ev))),
          h('div', { class: 'ev-text' }, ev.summary),
          h('div', { class: 'meta' },
            emoChip(ev.emotion),
            h('span', { class: `st st-${ev.state}` }, ZST.EVENT_STATE.ko[ev.state] || ''),
            editedTag(ev),
            items.map((it) => h('button', {
              type: 'button', class: 'itemchip', data: { goto: it.id }, title: `물품 도감에서 ${it.name} 보기`,
              onclick: () => reveal(it.id),
            }, h('span', { class: 'ico-s', html: itemIcon(it.name) }), it.name)))));
    }));
    return [filter, list.length ? line : h('div', { class: 'empty-note' }, '진행 중인 사건이 없어요.')];
  }

  function eventsEmpty(v) {
    const canSeed = state.demo && !v.items.length;
    return emptyBox(ICON.timeline, '아직 사건이 없어요', '오른쪽 후보를 누르면 사건이 장소를 따라 역으로 이어져요.',
      canSeed ? h('button', { type: 'button', class: 'btn sm', data: { role: 'seed' }, onclick: () => handlers.onSeed && handlers.onSeed() }, '시연용 이야기 불러오기') : null,
      canSeed ? h('div', { class: 'empty-desc' }, '조선시대 RPG 1~41턴의 사건 6개와 물품 3개를 채워요.') : null);
  }

  // ── 왼쪽: 물품 도감 (FR-23) ───────────────────────────
  const MAX_JOURNEY = 6;
  function itemsView(v) {
    const head = h('div', { class: 'dex-head' }, h('b', null, '물품 도감'), h('span', null, `${v.items.length}개 · 사건과 감정이 얽힌 물건`));
    const cards = v.items.map((it) => {
      const apps = it.appearances.slice(-MAX_JOURNEY);
      const evs = related(it, v.events);
      return h('article', { class: `mem${it.complete ? ' complete' : ''}`, data: { nodeId: it.id, kind: 'item' }, title: '채팅 입력창으로 끌어다 놓으면 회상 문장이 들어가요', ...draggableCard(it) },
        h('div', { class: 'mem-top' },
          h('div', { class: 'ico', html: itemIcon(it.name) }),
          h('div', { class: 'mem-text' }, h('div', { class: 'nm-row' }, h('div', { class: 'nm' }, it.name), h('span', { class: 'card-acts' }, editBtn(it), sourceBtn(it), recallBtn(it))), h('div', { class: 'ctx' }, it.summary))),
        it.quote ? h('div', { class: 'quote' }, stripQuotes(it.quote)) : null,
        h('div', { class: 'flow', data: { role: 'journey' } },
          it.appearances.length > MAX_JOURNEY ? h('span', { class: 'arrow' }, '…') : null,
          apps.map((a, i) => [
            i ? h('span', { class: 'arrow' }, '→') : null,
            h('span', { class: 'step', title: [a.place, stripQuotes(a.quote)].filter(Boolean).join(' · ') }, emoChip(a.emotion), h('span', { class: 'step-turn' }, `${a.turn}턴`)),
          ]),
          it.complete ? h('span', { class: 'complete-tag' }, '이야기 완성') : null,
          editedTag(it)),
        evs.length ? h('div', { class: 'links' }, h('span', { class: 'links-label' }, '얽힌 사건'),
          evs.map((ev) => h('button', {
            type: 'button', class: 'evchip', data: { goto: ev.id }, title: `사건 노선도에서 ${ev.name} 보기`,
            onclick: () => reveal(ev.id),
          }, h('span', { class: 'ico-s', html: ICON.flag }), ev.name))) : null);
    });
    const locked = h('div', { class: 'mem locked' }, h('div', { class: 'ico', html: ICON.lock }), h('div', { class: 'locked-text' }, '이야기가 이어지면 새 물품이 등록돼요'));
    return [head, ...cards, locked];
  }

  function renderLeft() {
    if (!root) return;
    const v = state.view || { events: [], items: [], turn: 0 };
    root.querySelectorAll('.tab').forEach((b) => {
      const on = b.dataset.tab === state.tab;
      b.classList.toggle('on', on);
      b.setAttribute('aria-selected', String(on));
    });
    $('[data-role="events-n"]').textContent = String(v.events.length);
    $('[data-role="items-n"]').textContent = String(v.items.length);
    const turnChip = $('[data-role="turn"]');
    turnChip.hidden = !v.turn;
    turnChip.textContent = `${v.turn}턴`;
    const body = $('[data-role="left-body"]');
    const off = !!(state.view && state.view.settings && !state.view.settings.enabled);
    $('[data-role="room-off"]').hidden = !off;
    body.hidden = off;
    root.querySelector('.tabs').hidden = off;
    const top = body.scrollTop;
    body.dataset.tab = state.tab;
    body.replaceChildren(...[state.tab === 'events' ? eventsView(v) : itemsView(v)].flat());
    if (state.tab === 'events' && state.toNow && v.events.length) {
      body.scrollTop = body.scrollHeight; // 노선도는 맨 아래가 지금 위치다
      state.toNow = false;
    } else {
      body.scrollTop = top;
    }
    const d = document.documentElement.dataset; // 자동화 검증용
    d.zstEvents = String(v.events.length);
    d.zstItems = String(v.items.length);
  }

  const setTab = (tab) => {
    if (state.tab === tab) return;
    state.tab = tab;
    state.toNow = tab === 'events';
    $('[data-role="left-body"]').scrollTop = 0;
    renderLeft();
  };

  // 카드로 이동해 강조한다 (탭 사이 이동, 확정 직후)
  function reveal(id) {
    if (!root || !state.view) return;
    const node = [...state.view.events, ...state.view.items].find((n) => n.id === id);
    if (!node) return;
    if (node.kind === 'event' && state.onlyOpen && node.state === 'resolved') state.onlyOpen = false;
    setTab(node.kind === 'event' ? 'events' : 'items');
    state.toNow = false;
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

  // 다시 등장한 기억(FR-08)을 탭을 바꾸지 않고 살짝 강조한다
  const pulse = (ids) => {
    if (!root) return;
    ids.forEach((id) => {
      const el = $(`[data-role="left-body"] [data-node-id="${CSS.escape(id)}"]`);
      if (el) flash(el);
    });
  };

  // 채팅 속 밑줄에 커서가 올라가면(FR-24, US-04) 그 카드가 있는 탭으로 옮겨 보이는 위치로 스크롤하고 강조한다
  let hoverAt = 0;
  const hover = (id) => {
    if (!root || !state.view) return;
    const node = [...state.view.events, ...state.view.items].find((n) => n.id === id);
    if (!node) return;
    const tab = node.kind === 'event' ? 'events' : 'items';
    if (node.kind === 'event' && state.onlyOpen && node.state === 'resolved') { state.onlyOpen = false; renderLeft(); }
    if (state.tab !== tab) { setTab(tab); state.toNow = false; }
    const el = $(`[data-role="left-body"] [data-node-id="${CSS.escape(id)}"]`);
    if (!el) return;
    el.classList.add('hot');
    clearTimeout(el._hotT);
    el._hotT = setTimeout(() => el.classList.remove('hot'), FLASH_MS);
    const now = Date.now();
    if (now - hoverAt > 400) el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    hoverAt = now;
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
    return kind === 'start' ? ZST.quests.startText(q) : ZST.quests.situationText(q, [...v.events, ...v.items], state.recallStyle, v.events);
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
      ? '시연용 이야기에서 온 기억이라 원래 대화가 없어요. 저장된 글을 보여 드려요.'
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
    ['autoCandidates', '새 기억 후보', '답변마다 사건·물품 후보를 찾아요'],
    ['underline', '채팅 속 밑줄', '기억한 이름에 밑줄과 사연을 보여 줘요'],
    ['quests', '퀘스트 제안', '쌓인 기억으로 퀘스트를 제안해요'],
  ];
  function renderRoomSettings() {
    if (!root) return;
    const box = $('[data-role="room-settings"]');
    const btn = root.querySelector('[data-act="room-settings"]');
    btn.setAttribute('aria-expanded', String(state.roomMenu));
    btn.hidden = !foot.roomId;
    box.hidden = !state.roomMenu || !foot.roomId;
    if (box.hidden) return;
    const st = (state.view && state.view.settings) || { enabled: true, autoCandidates: true, underline: true, quests: true };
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
    renderRight();
    $('[data-role="draft"]').scrollIntoView({ block: 'nearest' });
  }

  // ── 오른쪽: 퀘스트 (FR-25 제안, FR-26 진행, FR-27 고정) ──
  const call = (name, ...args) => (e) => { if (e) e.stopPropagation(); if (handlers[name]) handlers[name](...args); };
  const nodeById = (id) => state.view && [...state.view.events, ...state.view.items].find((n) => n.id === id);
  const materialChips = (q) => h('div', { class: 'from' }, q.materials.map((id, i) => {
    const n = nodeById(id);
    const name = n ? n.name : q.materialNames[i];
    return h('button', {
      type: 'button', class: n && n.kind === 'item' ? 'itemchip' : 'evchip', data: { goto: id }, title: n ? `${name} 보기` : name,
      onclick: (e) => { e.stopPropagation(); if (n) reveal(id); },
    }, h('span', { class: 'ico-s', html: n && n.kind === 'item' ? itemIcon(name) : ICON.flag }), n ? `${name} · ${n.turn}턴` : name);
  }));

  // 처음 보이는 카드만 미끄러져 들어온다(다시 그릴 때마다 깜빡이지 않게)
  const enter = (key) => {
    if (state.seenQuests.has(key)) return '';
    state.seenQuests.add(key);
    return ' in';
  };

  function offerCard(q) {
    return h('article', { class: `quest offer${enter(`o:${q.id}`)}`, data: { questId: q.id, status: 'offered' } },
      h('div', { class: 'q-k' }, h('span', { class: 'ico-s', html: ICON.quest }), '내 이야기에서 생긴 퀘스트',
        h('button', { type: 'button', class: 'x', 'aria-label': `${q.title} 거절`, title: '이 퀘스트는 받지 않기', html: ICON.x, data: { act: 'decline' }, onclick: call('onQuestDecline', q.id) })),
      h('div', { class: 'q-title' }, q.title),
      q.desc ? h('div', { class: 'q-desc' }, q.desc) : null,
      materialChips(q),
      h('div', { class: 'acts' },
        h('button', { type: 'button', class: 'btn sm ghost', data: { act: 'later' }, onclick: call('onQuestLater', q.id) }, '나중에'),
        h('button', { type: 'button', class: 'btn sm primary', data: { act: 'accept' }, onclick: (e) => { state.openQuests.add(q.id); call('onQuestAccept', q.id)(e); } }, '수락')));
  }

  function activeCard(q, pinned) {
    const done = q.conds.filter((c) => c.done).length;
    const open = pinned || state.openQuests.has(q.id);
    const pct = Math.round((done / q.conds.length) * 100);
    const toggleOpen = () => {
      if (pinned) return;
      if (state.openQuests.has(q.id)) state.openQuests.delete(q.id); else state.openQuests.add(q.id);
      renderQuests();
    };
    return h('article', { class: `quest active${pinned ? ' pinned' : ''}${open ? ' open' : ''}${enter(`a:${q.id}`)}`, data: { questId: q.id, status: 'active' } },
      h('div', { class: 'q-k' }, h('span', { class: 'ico-s', html: ICON.quest }), pinned ? '중요 퀘스트' : '진행 중인 퀘스트',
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
          class: c.done ? 'ok' : '', role: 'checkbox', tabindex: '0', 'aria-checked': String(c.done), data: { cond: String(c.id), manual: c.manual ? '1' : '' },
          title: c.manual ? '손으로 바꾼 조건이에요' : c.done ? `${c.doneTurn}턴에 이뤄졌어요` : '눌러서 직접 체크해요',
          onclick: call('onCondToggle', q.id, c.id),
          onkeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); call('onCondToggle', q.id, c.id)(e); } },
        }, h('span', { class: 'box' }), h('span', { class: 'cond-text' }, c.text), c.done && c.doneTurn ? h('span', { class: 'cond-turn' }, `${c.doneTurn}턴`) : null))),
        materialChips(q),
        h('div', { class: 'acts' },
          h('button', { type: 'button', class: 'btn sm ghost', data: { act: 'abandon' }, onclick: call('onQuestAbandon', q.id) }, '포기'),
          q.start && !q.startUsed
            ? h('button', { type: 'button', class: 'btn sm primary', data: { act: 'start' }, onclick: call('onQuestText', q.id, 'start') }, '시작 문장 넣기')
            : h('button', { type: 'button', class: 'btn sm', data: { act: 'situation' }, title: '목표와 재료 기억을 회상 문장으로 묶어 입력창에 넣어요', onclick: call('onQuestText', q.id, 'situation') }, '상황 다시 알리기')),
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
    const pin = $('[data-role="quests-pinned"]');
    pin.replaceChildren(...Q.pinned.map((q) => activeCard(q, true)));
    pin.hidden = !Q.pinned.length;
    const box = $('[data-role="quests"]');
    const parts = [];
    if (Q.offers.length) parts.push(h('div', { class: 'sec' }, '새 퀘스트'), ...Q.offers.map(offerCard));
    if (Q.active.length) parts.push(h('div', { class: 'sec' }, '진행 중인 퀘스트'), ...Q.active.map((q) => activeCard(q, false)));
    if (Q.later.length) parts.push(h('div', { class: 'sec' }, '나중에 볼 퀘스트'), h('ul', { class: 'later-list' }, Q.later.map(laterRow)));
    box.replaceChildren(...parts);
    box.hidden = !parts.length;
    renderEdge();
    const d = document.documentElement.dataset; // 자동화 검증용
    d.zstQuests = `${Q.pinned.length + Q.active.length}/${Q.offers.length}/${Q.later.length}`;
  }

  // ── 클리어 카드 (FR-28) ───────────────────────────────
  let clearShown = null;
  function renderClear() {
    if (!root) return;
    const box = $('[data-role="clear"]');
    const c = state.view && state.view.quests && state.view.quests.clearCard;
    if (!c) { box.hidden = true; box.replaceChildren(); clearShown = null; return; }
    if (clearShown === c.id) return;
    clearShown = c.id;
    const close = () => { box.hidden = true; if (handlers.onClearClose) handlers.onClearClose(c.id, c.item && c.item.id); };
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
      c.item ? h('div', { class: 'reward' }, h('div', { class: 'ico', html: itemIcon(c.item.name) }),
        h('div', null, h('b', null, `물품 도감 · ${c.item.name}`), h('br'), `감정 여정 ${c.steps.length}단계가 이어져 이야기가 완성됐어요.`)) : null,
      (c.proof || []).length ? h('ul', { class: 'proof', data: { role: 'clear-proof' } }, c.proof.map((p) => h('li', null,
        h('b', null, `✓ ${p.text}`),
        p.evidence ? h('span', null, `“${p.evidence}”`) : p.manual ? h('span', null, '직접 체크했어요') : null))) : null,
      h('button', { type: 'button', class: 'btn primary wide', data: { act: 'clear-close' }, onclick: close }, c.item ? '도감에서 보기' : '노선도에서 보기'),
      h('button', { type: 'button', class: 'btn ghost wide undo', data: { act: 'clear-undo' }, onclick: undo }, '아직 안 끝났어요')));
    box.hidden = false;
    box.querySelector('[data-act="clear-close"]').focus({ preventScroll: true });
  }

  // ── 오른쪽: 후보 (FR-03) ─────────────────────────────
  function candItem(n, v) {
    const info = ZST.EMO.info[n.emotion.emotion];
    const remain = Math.max(1, v.expireTurns - (v.turn - n.suggestedTurn));
    const confirm = () => handlers.onConfirm && handlers.onConfirm(n.id);
    return h('li', {
      class: 'cand', role: 'button', tabindex: '0', title: '눌러서 기억하기', data: { nodeId: n.id, emotion: n.emotion.emotion, kind: n.kind },
      vars: { '--emo': info.color },
      onclick: confirm,
      onkeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); confirm(); } },
    },
      h('div', { class: 'cand-top' },
        h('span', { class: 'kind' }, ZST.KIND.ko[n.kind]),
        h('span', { class: 'name' }, n.name),
        h('button', {
          type: 'button', class: 'x', 'aria-label': `${n.name} 넘기기`, title: '넘기기', html: ICON.x, data: { role: 'dismiss' },
          onclick: (e) => { e.stopPropagation(); if (handlers.onDismiss) handlers.onDismiss(n.id); },
        })),
      h('div', { class: 'emo' }, h('i', { class: 'emo-dot' }), h('span', { class: 'emo-label' }, `${info.ko} ${n.emotion.intensity}`), h('span', { class: 'emo-who' }, n.emotion.speaker)),
      h('div', { class: 'summary' }, n.summary),
      h('div', { class: 'cand-foot' },
        h('span', { class: 'turn' }, [`${n.lastTurn || n.turn}턴`, n.kind === 'event' && n.place ? n.place : ''].filter(Boolean).join(' · ')),
        h('span', { class: 'expire', data: { left: String(remain) } }, remain === 1 ? '다음 턴에 사라져요' : `${remain}턴 뒤 사라져요`)));
  }

  function renderRight() {
    if (!root) return;
    const list = $('[data-role="suggest-list"]');
    const nodes = state.view ? state.view.suggested : [];
    list.replaceChildren(...nodes.map((n) => candItem(n, state.view)));
    list.hidden = !nodes.length;
    renderQuests();
    const Q = (state.view && state.view.quests) || { pinned: [], offers: [], active: [], later: [] };
    const hasQuest = !!(Q.pinned.length || Q.offers.length || Q.active.length || Q.later.length);
    $('[data-role="suggest-empty"]').hidden = !!nodes.length || !!state.draft || hasQuest;
    $('[data-role="cand-title"]').hidden = !nodes.length || !hasQuest;
    $('[data-role="count"]').textContent = String(nodes.length + Q.offers.length);
    document.documentElement.dataset.zstSuggest = String(nodes.length); // 자동화 검증용
  }

  // 저장소의 화면용 값(store.view)으로 양쪽 패널을 다시 그린다
  const render = (view) => {
    if (view && view.events.length && !(state.view && state.view.events.length)) state.toNow = true; // 첫 사건이 생기면(불러오기 포함)
    state.view = view;
    if (view) setSaved(view.aiCount);
    renderLeft();
    renderRight();
    renderClear();
    renderRoomSettings();
  };

  const setExtractState = (st) => {
    if (!root) return;
    const box = root.querySelector('[data-role="extract"]');
    box.dataset.state = st ? st.state : '';
    if (!st) box.textContent = '';
    else if (st.state === 'running') box.textContent = '기억할 것을 찾는 중이에요…';
    else if (st.state === 'error') box.textContent = `추출 실패 · ${st.error}`;
    else {
      const src = { claude: 'Claude', gemini: 'Gemini', local: '온디바이스' }[st.source] || '데모 모드';
      box.textContent = st.merged ? `${src} · 후보 ${st.count - st.merged}개 · 다시 등장 ${st.merged}개` : `${src} · 후보 ${st.count}개 찾음`;
    }
    document.documentElement.dataset.zstExtract = st ? st.state : ''; // 자동화 검증용
  };

  // ── 오른쪽: 기억하기 확인 카드 (FR-04) ───────────────
  // draft: { status: 'loading' | 'ready', selection, ref, node, error }
  const openDraft = (selection, ref) => {
    state.draft = { status: 'loading', selection, ref, node: null, error: null };
    renderDraft();
    renderRight();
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
    renderRight();
  };

  // FR-11 고치기 카드: 이름·사연·(사건이면)장소·상태·지금 감정. 종류는 바꾸지 않는다. 지우기는 두 번 눌러 확인.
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
      h('div', { class: 'draft-head' }, h('span', { class: 'draft-title' }, '기억 고치기'),
        h('span', { class: 'kind-tag' }, ZST.KIND.ko[n.kind]),
        h('button', { type: 'button', class: 'x', 'aria-label': '닫기', html: ICON.x, onclick: closeDraft })),
      err,
      h('label', { class: 'field' }, h('span', null, '이름'), nameInput),
      h('label', { class: 'field' }, h('span', null, n.kind === 'item' ? '사연 한 줄' : '무슨 일이 있었나요'), summaryInput),
      n.kind === 'event' ? h('label', { class: 'field' }, h('span', null, '장소'), placeInput) : null,
      n.kind === 'event' ? h('div', { class: 'field' }, h('span', null, '상태'), seg('state', ZST.EVENT_STATE.keys.map((k) => [k, ZST.EVENT_STATE.ko[k]]), v.state, (x) => { v.state = x; })) : null,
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
    const headEl = h('div', { class: 'draft-head' }, h('span', { class: 'draft-title' }, '기억하기'),
      h('button', { type: 'button', class: 'x', 'aria-label': '닫기', html: ICON.x, onclick: closeDraft }));
    if (d.status === 'loading') {
      box.replaceChildren(headEl, src, h('div', { class: 'draft-loading' }, '고른 글로 내용을 채우는 중이에요…'));
      return;
    }
    const n = d.node || { kind: 'event', name: '', summary: '', place: '', emotion: { speaker: ZST.NARRATOR, emotion: 'anticipation', intensity: 1 } };
    const draft = { kind: n.kind, emotion: n.emotion.emotion, intensity: n.emotion.intensity };
    const seg = (field, options, cur, onPick) => h('div', { class: 'seg', role: 'radiogroup', data: { field } }, options.map(([val, label]) => h('button', {
      type: 'button', role: 'radio', class: 'seg-btn', 'aria-checked': String(val === cur), data: { value: String(val) },
      onclick: (e) => {
        e.currentTarget.parentElement.querySelectorAll('.seg-btn').forEach((b) => b.setAttribute('aria-checked', String(b === e.currentTarget)));
        onPick(val);
      },
    }, label)));
    const summaryLabel = h('span', null, n.kind === 'item' ? '사연 한 줄' : '무슨 일이 있었나요');
    const placeRow = h('label', { class: 'field', hidden: n.kind === 'item' }, h('span', null, '장소'),
      h('input', { type: 'text', data: { field: 'place' }, maxlength: '30', value: n.place || '', placeholder: '예: 주막' }));
    const setKind = (k) => {
      draft.kind = k;
      summaryLabel.textContent = k === 'item' ? '사연 한 줄' : '무슨 일이 있었나요';
      placeRow.hidden = k === 'item';
    };
    const err = h('div', { class: 'draft-err', data: { role: 'draft-error' }, hidden: !d.error }, d.error ? `자동으로 채우지 못했어요 · ${d.error}` : '');
    const nameInput = h('input', { type: 'text', data: { field: 'name' }, maxlength: '40', value: n.name || '', placeholder: '예: 장부' });
    const summaryInput = h('textarea', { data: { field: 'summary' }, rows: '2', maxlength: '200' });
    summaryInput.value = n.summary || '';
    const emoSelect = h('select', { data: { field: 'emotion' } }, ZST.EMO.keys.map((k) => h('option', { value: k, selected: k === draft.emotion }, ZST.EMO.info[k].ko)));
    emoSelect.addEventListener('change', () => { draft.emotion = emoSelect.value; });

    const save = () => {
      const name = ZST.norm(nameInput.value);
      if (!name) { err.hidden = false; err.textContent = '이름을 적어 주세요.'; nameInput.focus(); return; }
      const out = {
        ...n,
        kind: draft.kind,
        name,
        summary: ZST.norm(summaryInput.value) || name,
        place: draft.kind === 'event' ? ZST.norm(placeRow.querySelector('input').value) : '',
        emotion: { speaker: n.emotion.speaker || ZST.NARRATOR, emotion: draft.emotion, intensity: draft.intensity },
        quote: n.quote || d.selection,
        reinject: n.reinject || ZST.norm(summaryInput.value) || name,
      };
      if (handlers.onDraftSave) handlers.onDraftSave(out, d.ref);
    };

    box.replaceChildren(
      headEl, src, err,
      seg('kind', [['event', '사건'], ['item', '물품']], n.kind, setKind),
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
    mount, layout, setStatus, setRoom, setSaved, setDemo, render, reveal, pulse, hover, toast, setRecallStyle, recallText, questText, openSource, setRecap, recallStyle: () => state.recallStyle, setExtractState,
    openDraft, fillDraft, closeDraft, on, onOpenOptions,
  };
})();
